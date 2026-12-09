import crypto from 'node:crypto';
import type { Request } from 'express';
import type { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';

export type AuditExecutor = Pick<typeof db, 'insert'>;

export interface AuditEntryMeta {
  actorRole?: string | null;
  actorName?: string | null;
  liveId?: string | null;
  itemId?: string | null;
  outcome?: 'SUCCESS' | 'BLOCKED' | 'FAILED';
}

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|credential|apikey|api_key|authorization|cookie|passcode|private_?key|turn_?cred|turn_?user|sdp|ice_?candidate)/i;

const IMAGE_DATA_URI_PATTERN = /^data:image\/[a-z0-9.+-]+;base64,/i;
const MAX_STRING_LENGTH = 360;
const MAX_ARRAY_ITEMS = 20;
const MAX_DEPTH = 4;
const MAX_PAYLOAD_BYTES = 3800;

function sanitizeNode(value: unknown, depth: number, keyHint?: string): unknown {
  if (keyHint && SENSITIVE_KEY_PATTERN.test(keyHint)) {
    return '[REDACTED]';
  }

  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean' || typeof value === 'number') {
    return Number.isFinite(value as number) || typeof value === 'boolean' ? value : null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string') {
    if (IMAGE_DATA_URI_PATTERN.test(value)) {
      return '[OMITTED_IMAGE_DATA]';
    }
    if (value.length > MAX_STRING_LENGTH) {
      return `${value.slice(0, MAX_STRING_LENGTH)}…`;
    }
    return value;
  }

  if (depth >= MAX_DEPTH) {
    return '[DEPTH_LIMIT]';
  }

  if (Array.isArray(value)) {
    const sliced = value
      .slice(0, MAX_ARRAY_ITEMS)
      .map((item) => sanitizeNode(item, depth + 1));
    if (value.length > MAX_ARRAY_ITEMS) {
      sliced.push(`… (+${value.length - MAX_ARRAY_ITEMS} itens)`);
    }
    return sliced;
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>);
    for (const [k, v] of entries) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        continue;
      }
      if (v === undefined) continue;
      out[k] = sanitizeNode(v, depth + 1, k);
    }
    return out;
  }

  return String(value).slice(0, MAX_STRING_LENGTH);
}

export function sanitizeAuditValue(
  value: unknown,
  maxBytes: number = MAX_PAYLOAD_BYTES
): unknown {
  if (value === null || value === undefined) return null;
  const cleaned = sanitizeNode(value, 0);
  try {
    const serialized = JSON.stringify(cleaned);
    if (!serialized) return null;
    if (Buffer.byteLength(serialized, 'utf8') <= maxBytes) {
      return cleaned;
    }
    return {
      _truncated: true,
      approxBytes: Buffer.byteLength(serialized, 'utf8'),
      preview: serialized.slice(0, Math.max(200, Math.floor(maxBytes / 2))),
    };
  } catch {
    return null;
  }
}

function normalizeForComparison(val: unknown): string {
  if (val === undefined || val === null) return 'null';
  if (val instanceof Date) return JSON.stringify(val.toISOString());
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

export function computeAuditDiff<T extends Record<string, unknown>>(
  before: T,
  after: T,
  fields: readonly (keyof T)[]
): {
  changed: boolean;
  oldDiff: Record<string, unknown>;
  newDiff: Record<string, unknown>;
} {
  const oldDiff: Record<string, unknown> = {};
  const newDiff: Record<string, unknown> = {};
  let changed = false;

  for (const field of fields) {
    const prevVal = before[field];
    const nextVal = after[field];
    if (normalizeForComparison(prevVal) !== normalizeForComparison(nextVal)) {
      changed = true;
      const key = String(field);
      oldDiff[key] = prevVal ?? null;
      newDiff[key] = nextVal ?? null;
    }
  }

  return { changed, oldDiff, newDiff };
}

export function getAuditActorId(req: Request): string | null {
  if (req.authUser?.id) return req.authUser.id;
  if (req.integrationAuth?.id) return `integration:${req.integrationAuth.id}`;
  return null;
}

export function getAuditActorDisplayName(req: Request, fallback = 'Searchy'): string {
  if (req.authUser?.name) return req.authUser.name;
  if (req.integrationAuth?.name) return `${req.integrationAuth.name} (Automação)`;
  return fallback;
}

export function extractAuditActorMeta(req: Request): Pick<AuditEntryMeta, 'actorRole' | 'actorName'> {
  if (req.authUser) {
    return {
      actorRole: req.authUser.role || null,
      actorName: req.authUser.name || null,
    };
  }
  if (req.integrationAuth) {
    return {
      actorRole: 'INTEGRATION',
      actorName: `${req.integrationAuth.name} (Integração)`,
    };
  }
  return {
    actorRole: null,
    actorName: null,
  };
}

function attachAuditMeta(value: unknown, meta?: AuditEntryMeta): unknown {
  if (!meta) return value;
  const context: Record<string, unknown> = {};
  if (meta.actorRole) context.actorRole = meta.actorRole;
  if (meta.actorName) context.actorName = meta.actorName;
  if (meta.liveId) context.liveId = meta.liveId;
  if (meta.itemId) context.itemId = meta.itemId;
  context.outcome = meta.outcome || 'SUCCESS';

  if (Object.keys(context).length === 0) return value;

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return { ...(value as Record<string, unknown>), _meta: context };
  }
  if (value === null || value === undefined) {
    return { _meta: context };
  }
  return { value, _meta: context };
}

export async function recordAuditEntry(
  executor: AuditExecutor,
  actorId: string | null,
  action: string,
  entityType: string,
  entityId: string,
  oldValue: unknown,
  newValue: unknown,
  ipAddress?: string,
  meta?: AuditEntryMeta
): Promise<void> {
  const sanitizedOld = sanitizeAuditValue(oldValue);
  const sanitizedNew = sanitizeAuditValue(attachAuditMeta(newValue, meta));
  const cleanIp =
    typeof ipAddress === 'string' && ipAddress.trim()
      ? ipAddress.trim().slice(0, 64)
      : null;

  await executor.insert(schema.auditLogs).values({
    id: crypto.randomUUID(),
    actorId,
    action: String(action).trim().slice(0, 80),
    entityType: String(entityType).trim().slice(0, 60),
    entityId: String(entityId).trim().slice(0, 120),
    oldValue: sanitizedOld,
    newValue: sanitizedNew,
    ipAddress: cleanIp,
    createdAt: new Date(),
  });
}
