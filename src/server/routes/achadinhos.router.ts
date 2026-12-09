import crypto from 'node:crypto';
import { Router, Request, Response, NextFunction } from 'express';
import { and, desc, eq, or, sql } from 'drizzle-orm';
import { ZodError } from 'zod';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { requireStaffOrScope } from '../middleware/auth.middleware.ts';
import { sendError, sendSuccess } from '../../shared/presentation/response.ts';
import { AppError } from '../../shared/domain/result.ts';
import {
  AchadinhoRecord,
  createAchadinhoSchema,
  detectPartnerSourceLabel,
  fetchLinkMetadataSchema,
  isValidExternalHttpUrl,
  normalizeAchadinhoCode,
  registerAchadinhoClickSchema,
  suggestNextAchadinhoCode,
  updateAchadinhoSchema,
} from '../../shared/domain/liveHighlight.ts';
import { extractLinkMetadata } from '../services/linkMetadata.service.ts';
import {
  computeAuditDiff,
  extractAuditActorMeta,
  getAuditActorId,
  recordAuditEntry,
} from '../services/audit.service.ts';

export const achadinhosRouter = Router();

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
      console.error('[ACHADINHOS API ERROR]', err);
      return sendError(
        res,
        err instanceof Error ? err : new Error('Erro interno no módulo de Achadinhos.'),
        500
      );
    });
  };
}

function serializeAchadinho(row: typeof schema.achadinhos.$inferSelect): AchadinhoRecord {
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description,
    categoryTag: row.categoryTag,
    imageUrl: row.imageUrl,
    priceLabel: row.priceLabel,
    sourceLabel: row.sourceLabel,
    couponCode: row.couponCode,
    destinationType: row.destinationType,
    destinationUrl: row.destinationUrl,
    clickCount: row.clickCount,
    liveClickCount: row.liveClickCount,
    pageClickCount: row.pageClickCount,
    isPublished: row.isPublished,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const ACHADINHO_AUDITED_FIELDS = [
  'code',
  'title',
  'description',
  'categoryTag',
  'priceLabel',
  'sourceLabel',
  'couponCode',
  'destinationType',
  'destinationUrl',
] as const;

// ==========================================
// ROTAS PÚBLICAS — /achadinhos
// ==========================================

achadinhosRouter.get(
  '/achadinhos',
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const sourceFilter = String(req.query.source || '').trim().toLowerCase();
    const tagFilter = String(req.query.tag || '').trim().toLowerCase();
    const codeFilter = normalizeAchadinhoCode(String(req.query.code || ''));

    const allPublished = await db
      .select()
      .from(schema.achadinhos)
      .where(
        and(eq(schema.achadinhos.isPublished, true), eq(schema.achadinhos.isActive, true))
      )
      .orderBy(desc(schema.achadinhos.createdAt));

    const sourcesSet = new Set<string>();
    const tagsSet = new Set<string>();
    for (const row of allPublished) {
      if (row.sourceLabel.trim()) sourcesSet.add(row.sourceLabel.trim());
      if (row.categoryTag.trim()) tagsSet.add(row.categoryTag.trim());
    }

    const filtered = allPublished.filter((row) => {
      if (codeFilter && row.code !== codeFilter) {
        return false;
      }
      if (sourceFilter && row.sourceLabel.trim().toLowerCase() !== sourceFilter) {
        return false;
      }
      if (tagFilter && row.categoryTag.trim().toLowerCase() !== tagFilter) {
        return false;
      }
      if (q) {
        const normalizedQ = normalizeAchadinhoCode(q);
        const haystack = [
          row.code,
          row.title,
          row.description,
          row.sourceLabel,
          row.categoryTag,
          row.couponCode,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q) && (!normalizedQ || !row.code.includes(normalizedQ))) {
          return false;
        }
      }
      return true;
    });

    return sendSuccess(
      res,
      filtered.map(serializeAchadinho),
      200,
      {
        totalPublished: allPublished.length,
        filteredCount: filtered.length,
        sources: Array.from(sourcesSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
        tags: Array.from(tagsSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      }
    );
  })
);

achadinhosRouter.post(
  '/achadinhos/:id/click',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return sendError(res, AppError.validation('Identificador do achadinho ausente.'));
    }

    const parsed = registerAchadinhoClickSchema.parse(req.body || {});
    const isLive = parsed.source === 'LIVE';

    const [updated] = await db
      .update(schema.achadinhos)
      .set({
        clickCount: sql`${schema.achadinhos.clickCount} + 1`,
        liveClickCount: isLive
          ? sql`${schema.achadinhos.liveClickCount} + 1`
          : schema.achadinhos.liveClickCount,
        pageClickCount: isLive
          ? schema.achadinhos.pageClickCount
          : sql`${schema.achadinhos.pageClickCount} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.achadinhos.id, id), eq(schema.achadinhos.isActive, true)))
      .returning({
        id: schema.achadinhos.id,
        clickCount: schema.achadinhos.clickCount,
        liveClickCount: schema.achadinhos.liveClickCount,
        pageClickCount: schema.achadinhos.pageClickCount,
      });

    if (!updated) {
      return sendError(res, AppError.notFound('Achadinho', id));
    }

    return sendSuccess(res, updated);
  })
);

achadinhosRouter.get(
  '/achadinhos/:codeOrId/go',
  asyncHandler(async (req, res) => {
    const rawParam = String(req.params.codeOrId || '').trim();
    if (!rawParam) {
      return sendError(res, AppError.validation('Código do achadinho ausente.'));
    }

    const normalizedCode = normalizeAchadinhoCode(rawParam);
    const sourceRaw = String(req.query.source || 'PAGE').toUpperCase();
    const isLive = sourceRaw === 'LIVE';

    const [found] = await db
      .select()
      .from(schema.achadinhos)
      .where(
        and(
          eq(schema.achadinhos.isActive, true),
          or(
            eq(schema.achadinhos.id, rawParam),
            eq(schema.achadinhos.code, normalizedCode)
          )
        )
      )
      .limit(1);

    if (!found) {
      return res.redirect(302, '/achadinhos');
    }

    if (!isValidExternalHttpUrl(found.destinationUrl)) {
      return sendError(
        res,
        AppError.validation('O link de destino deste achadinho não é válido para redirecionamento.')
      );
    }

    await db
      .update(schema.achadinhos)
      .set({
        clickCount: sql`${schema.achadinhos.clickCount} + 1`,
        liveClickCount: isLive
          ? sql`${schema.achadinhos.liveClickCount} + 1`
          : schema.achadinhos.liveClickCount,
        pageClickCount: isLive
          ? schema.achadinhos.pageClickCount
          : sql`${schema.achadinhos.pageClickCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(schema.achadinhos.id, found.id));

    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    return res.redirect(302, found.destinationUrl);
  })
);

// ==========================================
// ROTAS ADMINISTRATIVAS — RBAC
// ==========================================

achadinhosRouter.get(
  '/admin/achadinhos',
  requireStaffOrScope(
    ['OWNER', 'EDITOR', 'OPERATOR'],
    ['achadinhos:write', 'catalog:read', 'live:prepare', 'live:operate']
  ),
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select()
      .from(schema.achadinhos)
      .orderBy(desc(schema.achadinhos.createdAt));

    const items = rows.map(serializeAchadinho);
    const nextSuggestedCode = suggestNextAchadinhoCode(items.map((item) => item.code));
    const publishedCount = items.filter((item) => item.isPublished && item.isActive).length;
    const totalClicks = items.reduce((acc, item) => acc + item.clickCount, 0);
    const liveClicks = items.reduce((acc, item) => acc + item.liveClickCount, 0);
    const pageClicks = items.reduce((acc, item) => acc + item.pageClickCount, 0);

    return sendSuccess(res, items, 200, {
      nextSuggestedCode,
      totalCount: items.length,
      publishedCount,
      totalClicks,
      liveClicks,
      pageClicks,
    });
  })
);

achadinhosRouter.post(
  '/admin/achadinhos/fetch-metadata',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'achadinhos:write'),
  asyncHandler(async (req, res) => {
    const parsed = fetchLinkMetadataSchema.parse(req.body || {});
    const result = await extractLinkMetadata(parsed.url);
    return sendSuccess(res, result);
  })
);

achadinhosRouter.post(
  '/admin/achadinhos',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'achadinhos:write'),
  asyncHandler(async (req, res) => {
    const parsed = createAchadinhoSchema.parse(req.body || {});

    const created = await db.transaction(async (tx) => {
      const existingCodes = await tx
        .select({ code: schema.achadinhos.code })
        .from(schema.achadinhos);
      const codeSet = new Set(existingCodes.map((r) => r.code));

      let finalCode = parsed.code;
      if (!finalCode) {
        finalCode = suggestNextAchadinhoCode(existingCodes.map((r) => r.code));
        while (codeSet.has(finalCode)) {
          const numeric = Number.parseInt(finalCode, 10);
          finalCode = Number.isFinite(numeric)
            ? String(numeric + 1).padStart(3, '0')
            : `${finalCode}-${crypto.randomUUID().slice(0, 3).toUpperCase()}`;
        }
      } else if (codeSet.has(finalCode)) {
        throw AppError.conflict(
          `Já existe um achadinho cadastrado com o código #${finalCode}.`
        );
      }

      const sourceLabel =
        parsed.sourceLabel.trim() || detectPartnerSourceLabel(parsed.destinationUrl);
      const now = new Date();
      const id = `ach-${crypto.randomUUID().slice(0, 10)}`;

      const [row] = await tx
        .insert(schema.achadinhos)
        .values({
          id,
          code: finalCode,
          title: parsed.title,
          description: parsed.description,
          categoryTag: parsed.categoryTag,
          imageUrl: parsed.imageUrl,
          priceLabel: parsed.priceLabel,
          sourceLabel,
          couponCode: parsed.couponCode,
          destinationType: parsed.destinationType,
          destinationUrl: parsed.destinationUrl,
          clickCount: 0,
          liveClickCount: 0,
          pageClickCount: 0,
          isPublished: parsed.isPublished,
          isActive: parsed.isActive,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await recordAuditEntry(
        tx,
        getAuditActorId(req),
        'ACHADINHO_CREATED',
        'Achadinho',
        row.id,
        null,
        {
          code: row.code,
          title: row.title,
          sourceLabel: row.sourceLabel,
          priceLabel: row.priceLabel || null,
          couponCode: row.couponCode || null,
          isPublished: row.isPublished,
          isActive: row.isActive,
          hasImage: Boolean(row.imageUrl),
        },
        req.ip,
        {
          ...extractAuditActorMeta(req),
          itemId: row.id,
          outcome: 'SUCCESS',
        }
      );

      return row;
    });

    return sendSuccess(res, serializeAchadinho(created), 201);
  })
);

achadinhosRouter.put(
  '/admin/achadinhos/:id',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'achadinhos:write'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return sendError(res, AppError.validation('Identificador do achadinho ausente.'));
    }

    const parsed = updateAchadinhoSchema.parse(req.body || {});

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.achadinhos)
        .where(eq(schema.achadinhos.id, id))
        .limit(1);

      if (!existing) {
        throw AppError.notFound('Achadinho', id);
      }

      if (parsed.code && parsed.code !== existing.code) {
        const [conflict] = await tx
          .select({ id: schema.achadinhos.id })
          .from(schema.achadinhos)
          .where(eq(schema.achadinhos.code, parsed.code))
          .limit(1);
        if (conflict && conflict.id !== id) {
          throw AppError.conflict(
            `Já existe um achadinho cadastrado com o código #${parsed.code}.`
          );
        }
      }

      const nextDestinationUrl = parsed.destinationUrl ?? existing.destinationUrl;
      const nextSourceLabel =
        parsed.sourceLabel !== undefined
          ? parsed.sourceLabel.trim() || detectPartnerSourceLabel(nextDestinationUrl)
          : existing.sourceLabel;

      const nextValues = {
        code: parsed.code ?? existing.code,
        title: parsed.title ?? existing.title,
        description: parsed.description ?? existing.description,
        categoryTag: parsed.categoryTag ?? existing.categoryTag,
        imageUrl: parsed.imageUrl ?? existing.imageUrl,
        priceLabel: parsed.priceLabel ?? existing.priceLabel,
        sourceLabel: nextSourceLabel,
        couponCode: parsed.couponCode ?? existing.couponCode,
        destinationType: parsed.destinationType ?? existing.destinationType,
        destinationUrl: nextDestinationUrl,
        isPublished: parsed.isPublished ?? existing.isPublished,
        isActive: parsed.isActive ?? existing.isActive,
      };

      const contentDiff = computeAuditDiff(
        existing as unknown as Record<string, unknown>,
        nextValues as unknown as Record<string, unknown>,
        ACHADINHO_AUDITED_FIELDS
      );
      const imageChanged = nextValues.imageUrl !== existing.imageUrl;
      const publishedChanged = nextValues.isPublished !== existing.isPublished;
      const activeChanged = nextValues.isActive !== existing.isActive;

      // Proteção anti-duplicação (clique repetido sem mudança real)
      if (!contentDiff.changed && !imageChanged && !publishedChanged && !activeChanged) {
        return existing;
      }

      const [row] = await tx
        .update(schema.achadinhos)
        .set({
          ...nextValues,
          updatedAt: new Date(),
        })
        .where(eq(schema.achadinhos.id, id))
        .returning();

      const actorMeta = {
        ...extractAuditActorMeta(req),
        itemId: row.id,
        outcome: 'SUCCESS' as const,
      };

      // Se o achadinho foi arquivado, limpa destaque ativo na live com estado explícito NONE
      if (activeChanged && !row.isActive) {
        await tx
          .update(schema.liveSessions)
          .set({
            activeHighlightType: 'NONE',
            activeAchadinhoId: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.liveSessions.activeAchadinhoId, row.id));

        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'ACHADINHO_ARCHIVED',
          'Achadinho',
          row.id,
          { code: existing.code, isActive: existing.isActive },
          { code: row.code, title: row.title, isActive: false },
          req.ip,
          actorMeta
        );
      }

      if (publishedChanged) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          row.isPublished ? 'ACHADINHO_PUBLISHED' : 'ACHADINHO_UNPUBLISHED',
          'Achadinho',
          row.id,
          { code: existing.code, isPublished: existing.isPublished },
          { code: row.code, title: row.title, isPublished: row.isPublished },
          req.ip,
          actorMeta
        );
      }

      if (contentDiff.changed || imageChanged || (activeChanged && row.isActive)) {
        const oldPayload: Record<string, unknown> = {
          code: existing.code,
          ...contentDiff.oldDiff,
        };
        const newPayload: Record<string, unknown> = {
          code: row.code,
          ...contentDiff.newDiff,
        };
        if (imageChanged) {
          oldPayload.hadImage = Boolean(existing.imageUrl);
          newPayload.imageChanged = true;
          newPayload.hasImage = Boolean(row.imageUrl);
        }
        if (activeChanged && row.isActive) {
          oldPayload.isActive = false;
          newPayload.isActive = true;
        }

        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'ACHADINHO_UPDATED',
          'Achadinho',
          row.id,
          oldPayload,
          newPayload,
          req.ip,
          actorMeta
        );
      }

      return row;
    });

    return sendSuccess(res, serializeAchadinho(updated));
  })
);

achadinhosRouter.delete(
  '/admin/achadinhos/:id',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'achadinhos:write'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      return sendError(res, AppError.validation('Identificador do achadinho ausente.'));
    }

    await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.achadinhos)
        .where(eq(schema.achadinhos.id, id))
        .limit(1);

      if (!existing) {
        throw AppError.notFound('Achadinho', id);
      }

      // Se este achadinho estiver destacado em alguma sessão de live, limpa com estado explícito NONE
      await tx
        .update(schema.liveSessions)
        .set({
          activeHighlightType: 'NONE',
          activeAchadinhoId: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.activeAchadinhoId, id));

      await tx.delete(schema.achadinhos).where(eq(schema.achadinhos.id, id));

      await recordAuditEntry(
        tx,
        getAuditActorId(req),
        'ACHADINHO_ARCHIVED',
        'Achadinho',
        id,
        {
          code: existing.code,
          title: existing.title,
          sourceLabel: existing.sourceLabel,
          isPublished: existing.isPublished,
        },
        { permanentlyRemoved: true },
        req.ip,
        {
          ...extractAuditActorMeta(req),
          itemId: id,
          outcome: 'SUCCESS',
        }
      );
    });

    return sendSuccess(res, { id, deleted: true });
  })
);
