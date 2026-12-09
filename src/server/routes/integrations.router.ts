import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { ZodError, z } from 'zod';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { requireRole, requireStaffOrScope } from '../middleware/auth.middleware.ts';
import { sendError, sendSuccess } from '../../shared/presentation/response.ts';
import { AppError } from '../../shared/domain/result.ts';
import {
  INTEGRATION_SCOPE_CATALOG,
  catalogDraftRequestSchema,
  createIntegrationTokenSchema,
  updateAiVisionSettingsSchema,
  updateIntegrationTokenSchema,
} from '../../shared/domain/integrations.ts';
import {
  generateIntegrationToken,
  getLiveAutomationPauseSnapshot,
  serializeIntegrationToken,
  setLiveAutomationPaused,
} from '../services/integrationAuth.service.ts';
import {
  computeAuditDiff,
  extractAuditActorMeta,
  getAuditActorId,
  recordAuditEntry,
} from '../services/audit.service.ts';
import {
  generateCatalogDraftFromImage,
  getAiVisionAdminSettingsPayload,
  getAiVisionStatus,
  isSafeHttpsEndpoint,
  setCachedAiVisionRuntimeSettings,
} from '../services/aiVision.service.ts';

export const integrationsRouter = Router();

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      if (err instanceof AppError) {
        return sendError(res, err);
      }
      if (err instanceof ZodError) {
        return sendError(
          res,
          AppError.validation(err.issues[0]?.message || 'Dados inválidos.', {
            issues: err.issues,
          })
        );
      }
      console.error('[INTEGRATIONS API ERROR]', err);
      return sendError(
        res,
        new AppError('INTERNAL_ERROR', 'Erro interno ao processar a solicitação.', 500)
      );
    });
  };
}

async function countActiveLiveOperateTokens(): Promise<number> {
  const rows = await db
    .select({
      scopes: schema.integrationTokens.scopes,
      expiresAt: schema.integrationTokens.expiresAt,
    })
    .from(schema.integrationTokens)
    .where(
      and(
        eq(schema.integrationTokens.isActive, true),
        eq(schema.integrationTokens.isPaused, false),
        isNull(schema.integrationTokens.revokedAt)
      )
    );
  const now = Date.now();
  return rows.filter((row) => {
    if (row.expiresAt && row.expiresAt.getTime() <= now) return false;
    return Array.isArray(row.scopes) && row.scopes.includes('live:operate');
  }).length;
}

// ==========================================
// 1. GESTÃO DE CHAVES REVOGÁVEIS (EXCLUSIVO OWNER)
// ==========================================

integrationsRouter.get(
  '/admin/integrations/tokens',
  requireRole('OWNER'),
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select()
      .from(schema.integrationTokens)
      .orderBy(desc(schema.integrationTokens.createdAt));

    const livePause = getLiveAutomationPauseSnapshot();
    const activeLiveOperateTokensCount = await countActiveLiveOperateTokens();

    return sendSuccess(res, rows.map(serializeIntegrationToken), 200, {
      scopeCatalog: INTEGRATION_SCOPE_CATALOG,
      liveAutomation: {
        ...livePause,
        activeLiveOperateTokensCount,
      },
      aiVision: await getAiVisionStatus(),
    });
  })
);

integrationsRouter.post(
  '/admin/integrations/tokens',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const parsed = createIntegrationTokenSchema.parse(req.body || {});
    const { rawToken, tokenPrefix, tokenHash } = generateIntegrationToken();
    const now = new Date();
    const expiresAt =
      parsed.expiresInHours && parsed.expiresInHours > 0
        ? new Date(now.getTime() + parsed.expiresInHours * 60 * 60 * 1000)
        : null;
    const tokenId = `int-${crypto.randomUUID().slice(0, 10)}`;

    const created = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(schema.integrationTokens)
        .values({
          id: tokenId,
          name: parsed.name,
          tokenPrefix,
          tokenHash,
          scopes: Array.from(new Set(parsed.scopes)),
          isActive: true,
          isPaused: false,
          rateLimitPerMinute: parsed.rateLimitPerMinute,
          usageCount: 0,
          expiresAt,
          createdBy: req.authUser!.id,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'INTEGRATION_TOKEN_CREATED',
        'IntegrationToken',
        tokenId,
        null,
        {
          name: inserted.name,
          tokenPrefix: inserted.tokenPrefix,
          scopes: inserted.scopes,
          rateLimitPerMinute: inserted.rateLimitPerMinute,
          expiresAt: inserted.expiresAt ? inserted.expiresAt.toISOString() : null,
        },
        req.ip,
        { ...extractAuditActorMeta(req), itemId: tokenId, outcome: 'SUCCESS' }
      );

      return inserted;
    });

    return sendSuccess(
      res,
      {
        token: serializeIntegrationToken(created),
        rawToken,
      },
      201
    );
  })
);

integrationsRouter.patch(
  '/admin/integrations/tokens/:id',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const tokenId = String(req.params.id || '').trim();
    if (!tokenId) {
      return sendError(res, AppError.validation('ID da chave é obrigatório.'));
    }
    const parsed = updateIntegrationTokenSchema.parse(req.body || {});

    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.integrationTokens)
        .where(eq(schema.integrationTokens.id, tokenId))
        .limit(1);

      if (!current) {
        throw AppError.notFound('IntegrationToken', tokenId);
      }
      if (!current.isActive || current.revokedAt) {
        throw AppError.validation('Chaves revogadas não podem ser reativadas. Gere uma nova chave.');
      }

      const nextScopes = parsed.scopes ? Array.from(new Set(parsed.scopes)) : current.scopes;
      const nextPaused = parsed.isPaused !== undefined ? parsed.isPaused : current.isPaused;
      const nextName = parsed.name !== undefined ? parsed.name : current.name;
      const nextRate =
        parsed.rateLimitPerMinute !== undefined
          ? parsed.rateLimitPerMinute
          : current.rateLimitPerMinute;

      const [saved] = await tx
        .update(schema.integrationTokens)
        .set({
          name: nextName,
          scopes: nextScopes,
          isPaused: nextPaused,
          rateLimitPerMinute: nextRate,
          updatedAt: new Date(),
        })
        .where(eq(schema.integrationTokens.id, tokenId))
        .returning();

      const diff = computeAuditDiff(
        current as unknown as Record<string, unknown>,
        saved as unknown as Record<string, unknown>,
        ['name', 'scopes', 'isPaused', 'rateLimitPerMinute'] as const
      );

      if (diff.changed) {
        const action =
          current.isPaused !== saved.isPaused
            ? saved.isPaused
              ? 'INTEGRATION_TOKEN_PAUSED'
              : 'INTEGRATION_TOKEN_RESUMED'
            : 'INTEGRATION_TOKEN_UPDATED';

        await recordAuditEntry(
          tx,
          req.authUser!.id,
          action,
          'IntegrationToken',
          tokenId,
          diff.oldDiff,
          diff.newDiff,
          req.ip,
          { ...extractAuditActorMeta(req), itemId: tokenId, outcome: 'SUCCESS' }
        );
      }

      return saved;
    });

    return sendSuccess(res, serializeIntegrationToken(updated));
  })
);

integrationsRouter.delete(
  '/admin/integrations/tokens/:id',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const tokenId = String(req.params.id || '').trim();
    if (!tokenId) {
      return sendError(res, AppError.validation('ID da chave é obrigatório.'));
    }

    const revoked = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.integrationTokens)
        .where(eq(schema.integrationTokens.id, tokenId))
        .limit(1);

      if (!current) {
        throw AppError.notFound('IntegrationToken', tokenId);
      }

      if (!current.isActive && current.revokedAt) {
        return current;
      }

      const now = new Date();
      const [saved] = await tx
        .update(schema.integrationTokens)
        .set({
          isActive: false,
          isPaused: true,
          revokedAt: now,
          updatedAt: now,
        })
        .where(eq(schema.integrationTokens.id, tokenId))
        .returning();

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'INTEGRATION_TOKEN_REVOKED',
        'IntegrationToken',
        tokenId,
        { name: current.name, isActive: current.isActive, scopes: current.scopes },
        { isActive: false, revokedAt: now.toISOString() },
        req.ip,
        { ...extractAuditActorMeta(req), itemId: tokenId, outcome: 'SUCCESS' }
      );

      return saved;
    });

    return sendSuccess(res, serializeIntegrationToken(revoked));
  })
);

// ==========================================
// 2. CONTROLE RÁPIDO DE PAUSA NA SALA DA LIVE
// ==========================================

integrationsRouter.get(
  '/admin/integrations/live-status',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const pause = getLiveAutomationPauseSnapshot();
    const activeLiveOperateTokensCount = await countActiveLiveOperateTokens();
    return sendSuccess(res, {
      ...pause,
      activeLiveOperateTokensCount,
    });
  })
);

integrationsRouter.post(
  '/admin/integrations/live-pause',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const body = z.object({ paused: z.boolean() }).parse(req.body || {});
    const prev = getLiveAutomationPauseSnapshot();
    const next = setLiveAutomationPaused(body.paused, req.authUser!.name);

    if (prev.paused !== next.paused) {
      await recordAuditEntry(
        db,
        req.authUser!.id,
        next.paused ? 'LIVE_AUTOMATION_PAUSED' : 'LIVE_AUTOMATION_RESUMED',
        'LiveSession',
        'live-main-1',
        { liveAutomationPaused: prev.paused },
        { liveAutomationPaused: next.paused },
        req.ip,
        {
          ...extractAuditActorMeta(req),
          liveId: 'live-main-1',
          outcome: 'SUCCESS',
        }
      );
    }

    const activeLiveOperateTokensCount = await countActiveLiveOperateTokens();
    return sendSuccess(res, {
      ...next,
      activeLiveOperateTokensCount,
    });
  })
);

// Auto-descoberta para cliente externo autenticado via chave de integração (ex.: Muse)
integrationsRouter.get(
  '/admin/integrations/me',
  asyncHandler(async (req, res) => {
    if (!req.integrationAuth) {
      return sendError(
        res,
        new AppError('UNAUTHORIZED', 'Informe uma chave de integração válida no header Bearer.', 401)
      );
    }
    const pause = getLiveAutomationPauseSnapshot();
    return sendSuccess(res, {
      id: req.integrationAuth.id,
      name: req.integrationAuth.name,
      scopes: req.integrationAuth.scopes,
      rateLimitPerMinute: req.integrationAuth.rateLimitPerMinute,
      liveAutomationPaused: pause.paused,
    });
  })
);

// ==========================================
// 3. VISÃO IA PLUGÁVEL (META MUSE / GEMINI VISION)
// ==========================================

integrationsRouter.get(
  '/admin/ai/status',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], ['catalog:read', 'catalog:write', 'live:prepare']),
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, await getAiVisionStatus());
  })
);

integrationsRouter.get(
  '/admin/ai/settings',
  requireRole('OWNER'),
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, await getAiVisionAdminSettingsPayload());
  })
);

integrationsRouter.put(
  '/admin/ai/settings',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const parsed = updateAiVisionSettingsSchema.parse(req.body || {});
    const normalizedBaseUrl = parsed.museApiBaseUrl.trim().replace(/\/+$/, '');
    if (!isSafeHttpsEndpoint(normalizedBaseUrl)) {
      return sendError(
        res,
        AppError.validation(
          'A URL base do Muse deve usar HTTPS público válido (ex.: https://api.meta.ai/v1).'
        )
      );
    }

    const nextSettings = {
      provider: parsed.provider,
      museEnabled: parsed.museEnabled,
      museMode: parsed.museMode,
      museAllowedOperations: Array.from(new Set(parsed.museAllowedOperations)),
      museApiBaseUrl: normalizedBaseUrl,
      museModel: parsed.museModel.trim(),
    };

    await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(schema.storeSettings)
        .where(eq(schema.storeSettings.id, 'settings-main'))
        .limit(1);

      if (!row?.config) {
        throw AppError.notFound('StoreSettings', 'settings-main');
      }

      const prevSettings = row.config.aiVisionSettings || null;
      const updatedConfig: schema.StoreSettingsConfig = {
        ...row.config,
        aiVisionSettings: nextSettings,
      };

      await tx
        .update(schema.storeSettings)
        .set({ config: updatedConfig, updatedAt: new Date() })
        .where(eq(schema.storeSettings.id, 'settings-main'));

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'AI_VISION_SETTINGS_UPDATED',
        'StoreSettings',
        'settings-main',
        prevSettings,
        nextSettings,
        req.ip,
        { ...extractAuditActorMeta(req), outcome: 'SUCCESS' }
      );
    });

    setCachedAiVisionRuntimeSettings(nextSettings);
    return sendSuccess(res, await getAiVisionAdminSettingsPayload());
  })
);

integrationsRouter.post(
  '/admin/ai/catalog-draft',
  requireStaffOrScope(['OWNER', 'EDITOR'], ['catalog:write']),
  asyncHandler(async (req, res) => {
    const parsed = catalogDraftRequestSchema.parse(req.body || {});
    const suggestion = await generateCatalogDraftFromImage({
      imageDataUrl: parsed.imageDataUrl,
      fileName: parsed.fileName,
      availableCategories: parsed.availableCategories,
      preferredProvider: parsed.preferredProvider,
    });

    await recordAuditEntry(
      db,
      getAuditActorId(req),
      'AI_CATALOG_DRAFT_GENERATED',
      'Product',
      `draft-${Date.now()}`,
      null,
      {
        provider: suggestion.provider,
        model: suggestion.model,
        fileName: parsed.fileName || null,
        suggestedName: suggestion.name,
        categoryName: suggestion.categoryName,
        colorName: suggestion.colorName,
        confidence: suggestion.confidence,
      },
      req.ip,
      { ...extractAuditActorMeta(req), outcome: 'SUCCESS' }
    );

    return sendSuccess(res, suggestion);
  })
);
