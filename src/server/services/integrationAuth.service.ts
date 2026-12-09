import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import type {
  IntegrationScope,
  IntegrationTokenPublic,
} from '../../shared/domain/integrations.ts';

export const INTEGRATION_TOKEN_PREFIX = 'srch_int_';

export interface VerifiedIntegrationAuth {
  id: string;
  name: string;
  scopes: IntegrationScope[];
  rateLimitPerMinute: number;
}

export type IntegrationVerifyFailure =
  | 'INVALID'
  | 'PAUSED'
  | 'REVOKED'
  | 'EXPIRED'
  | 'RATE_LIMITED';

export type IntegrationVerifyResult =
  | { ok: true; auth: VerifiedIntegrationAuth }
  | { ok: false; reason: IntegrationVerifyFailure };

// Sliding-window rate limit in memory per token ID (lightweight for 1 GB VM)
const tokenWindowHits = new Map<string, number[]>();

// Quick pause switch controlled by the Live Director during a broadcast
let liveAutomationPaused = false;
let liveAutomationPausedBy: string | null = null;
let liveAutomationPausedAt: string | null = null;

export function isLiveAutomationPaused(): boolean {
  return liveAutomationPaused;
}

export function setLiveAutomationPaused(paused: boolean, actorName?: string | null): {
  paused: boolean;
  pausedBy: string | null;
  pausedAt: string | null;
} {
  liveAutomationPaused = Boolean(paused);
  liveAutomationPausedBy = paused ? actorName || 'Operador' : null;
  liveAutomationPausedAt = paused ? new Date().toISOString() : null;
  return {
    paused: liveAutomationPaused,
    pausedBy: liveAutomationPausedBy,
    pausedAt: liveAutomationPausedAt,
  };
}

export function getLiveAutomationPauseSnapshot(): {
  paused: boolean;
  pausedBy: string | null;
  pausedAt: string | null;
} {
  return {
    paused: liveAutomationPaused,
    pausedBy: liveAutomationPausedBy,
    pausedAt: liveAutomationPausedAt,
  };
}

export function hashIntegrationToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateIntegrationToken(): {
  rawToken: string;
  tokenPrefix: string;
  tokenHash: string;
} {
  const randomPart = crypto.randomBytes(32).toString('base64url');
  const rawToken = `${INTEGRATION_TOKEN_PREFIX}${randomPart}`;
  const tokenPrefix = rawToken.slice(0, 16);
  const tokenHash = hashIntegrationToken(rawToken);
  return { rawToken, tokenPrefix, tokenHash };
}

export function serializeIntegrationToken(
  row: typeof schema.integrationTokens.$inferSelect
): IntegrationTokenPublic {
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: Array.isArray(row.scopes) ? row.scopes : [],
    isActive: row.isActive,
    isPaused: row.isPaused,
    rateLimitPerMinute: row.rateLimitPerMinute,
    usageCount: row.usageCount,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    lastUsedIp: row.lastUsedIp || null,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function checkTokenRateLimit(tokenId: string, limitPerMinute: number): boolean {
  const now = Date.now();
  const windowStart = now - 60_000;
  const existing = tokenWindowHits.get(tokenId) || [];
  const recent = existing.filter((ts) => ts > windowStart);

  if (recent.length >= limitPerMinute) {
    tokenWindowHits.set(tokenId, recent);
    return false;
  }

  recent.push(now);
  tokenWindowHits.set(tokenId, recent);
  return true;
}

export async function verifyIntegrationToken(
  rawToken: string,
  ipAddress?: string
): Promise<IntegrationVerifyResult> {
  if (!rawToken.startsWith(INTEGRATION_TOKEN_PREFIX) || rawToken.length < 28) {
    return { ok: false, reason: 'INVALID' };
  }

  const candidateHash = hashIntegrationToken(rawToken);
  const [row] = await db
    .select()
    .from(schema.integrationTokens)
    .where(eq(schema.integrationTokens.tokenHash, candidateHash))
    .limit(1);

  if (!row) {
    return { ok: false, reason: 'INVALID' };
  }

  const expectedBuf = Buffer.from(row.tokenHash, 'hex');
  const actualBuf = Buffer.from(candidateHash, 'hex');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { ok: false, reason: 'INVALID' };
  }

  if (!row.isActive || row.revokedAt) {
    return { ok: false, reason: 'REVOKED' };
  }

  if (row.expiresAt && row.expiresAt.getTime() <= Date.now()) {
    return { ok: false, reason: 'EXPIRED' };
  }

  if (row.isPaused) {
    return { ok: false, reason: 'PAUSED' };
  }

  if (!checkTokenRateLimit(row.id, row.rateLimitPerMinute)) {
    return { ok: false, reason: 'RATE_LIMITED' };
  }

  // Update telemetry asynchronously without blocking request path on write contention
  const cleanIp = typeof ipAddress === 'string' ? ipAddress.trim().slice(0, 64) : null;
  void db
    .update(schema.integrationTokens)
    .set({
      usageCount: sql`${schema.integrationTokens.usageCount} + 1`,
      lastUsedAt: new Date(),
      lastUsedIp: cleanIp,
    })
    .where(eq(schema.integrationTokens.id, row.id))
    .catch(() => {
      // Non-fatal telemetry update
    });

  return {
    ok: true,
    auth: {
      id: row.id,
      name: row.name,
      scopes: Array.isArray(row.scopes) ? row.scopes : [],
      rateLimitPerMinute: row.rateLimitPerMinute,
    },
  };
}
