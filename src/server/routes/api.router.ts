import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, Request, Response, NextFunction } from 'express';
import { and, desc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { seedDatabaseIfEmpty } from '../../db/seed.ts';
import {
  getAuthStatus,
  hashPassword,
  isStaffRole,
  signGuestOrderToken,
  signSessionToken,
  verifyEnvAdminPasscode,
  verifyGuestOrderToken,
  verifyPassword,
} from '../auth/auth.service.ts';
import {
  optionalAuth,
  requireAuth,
  requireRole,
  requireStaffOrScope,
} from '../middleware/auth.middleware.ts';
import { sendSuccess, sendError } from '../../shared/presentation/response.ts';
import { AppError } from '../../shared/domain/result.ts';
import { formatBRL } from '../../shared/domain/money.ts';
import {
  createDefaultStudioLayout,
  getReadableTextColor,
  StudioLayoutState,
} from '../../shared/domain/studio.ts';
import {
  indexProductEmbedding,
  reindexAllProducts,
  getEmbeddingCoverageStats,
  semanticSearchProducts,
  visualSearchProducts,
  getProductRecommendations,
  getEmbeddingConfig,
  updateEmbeddingConfig,
  clearQueryVectorCache,
  clearAllProductVectors,
} from '../services/embedding.service.ts';
import {
  measureAppFootprint,
  runConsumptionBenchmark,
} from '../services/usageEstimator.service.ts';
import { FREE_TIER_DEFAULT_EMBEDDING_CONFIG } from '../../shared/domain/embeddingConfig.ts';
import {
  DEFAULT_LIVE_QUICK_REPLIES,
  LivePlaybackMode,
  LiveQuickReply,
  LiveStoryboardEnrichedScene,
  LiveStoryboardScene,
  resolveSceneForElapsedSeconds,
} from '../../shared/domain/liveStoryboard.ts';
import {
  VOICE_HARD_MAX_LISTENERS,
  liveVoiceSignaling,
} from '../services/liveVoiceSignaling.service.ts';
import {
  normalizePricingProtection,
  PricingProtectionConfig,
} from '../../shared/domain/pricingAudit.ts';
import {
  applyPricingAuditAutoFix,
  executePricingAudit,
  getPricingProtectionConfig,
  runPreAuditGuard,
  updatePricingProtectionConfig,
} from '../services/pricingAudit.service.ts';
import {
  evaluateCheckoutPricingGuardTx,
  validateCartCouponInGuard,
} from '../services/pricingGuard.service.ts';
import {
  AchadinhoRecord,
  LiveHighlight,
  LiveHighlightKind,
} from '../../shared/domain/liveHighlight.ts';
import { achadinhosRouter } from './achadinhos.router.ts';
import { integrationsRouter } from './integrations.router.ts';
import { isLiveAutomationPaused } from '../services/integrationAuth.service.ts';
import {
  computeAuditDiff,
  extractAuditActorMeta,
  getAuditActorDisplayName,
  getAuditActorId,
  recordAuditEntry,
} from '../services/audit.service.ts';

export const apiRouter = Router();

const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      if (err instanceof AppError) {
        return sendError(res, err);
      }
      if (err instanceof z.ZodError) {
        const firstIssue = err.issues[0];
        return sendError(
          res,
          AppError.validation(firstIssue?.message || 'Dados de entrada inválidos.', {
            issues: err.issues,
          })
        );
      }
      console.error('[API ERROR]', err);
      return sendError(
        res,
        new AppError('INTERNAL_ERROR', 'Erro interno ao processar a solicitação.', 500)
      );
    });
  };

function isSafeImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/uploads/')
  )
    return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeImageUrl(value: string | undefined | null, fallback: string): string {
  if (!value || typeof value !== 'string') return fallback;
  return isSafeImageUrl(value) ? value.trim() : fallback;
}

const UPLOADS_DIR = path.resolve(process.env.STORAGE_PATH || path.resolve(process.cwd(), 'uploads'));

function detectImageMagicBytes(buf: Buffer): { ext: string; mimeType: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  // WEBP: "RIFF" .... "WEBP"
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { ext: 'webp', mimeType: 'image/webp' };
  }
  // GIF87a / GIF89a
  const head6 = buf.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') {
    return { ext: 'gif', mimeType: 'image/gif' };
  }
  return null;
}

function escapeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function toSlug(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '');
}

async function releaseExpiredReservationsTx(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
  const expired = await tx
    .select()
    .from(schema.inventoryReservations)
    .where(
      and(
        eq(schema.inventoryReservations.status, 'ACTIVE'),
        lt(schema.inventoryReservations.expiresAt, new Date())
      )
    );

  for (const resv of expired) {
    await tx
      .update(schema.inventory)
      .set({
        reservedQuantity: sql`GREATEST(0, ${schema.inventory.reservedQuantity} - ${resv.quantity})`,
        updatedAt: new Date(),
      })
      .where(eq(schema.inventory.variantId, resv.variantId));

    await tx
      .update(schema.inventoryReservations)
      .set({ status: 'EXPIRED' })
      .where(eq(schema.inventoryReservations.id, resv.id));
  }
}

// recordAuditEntry centralizado em ../services/audit.service.ts

// Garantir schema + seed + auth opcional antes das rotas
apiRouter.use(
  asyncHandler(async (_req, _res, next) => {
    await ensureDbAndSeed();
    next();
  })
);
apiRouter.use(optionalAuth);

async function ensureDbAndSeed() {
  await seedDatabaseIfEmpty();
}

// ==========================================
// 0. AUTENTICAÇÃO, PRIMEIRO ACESSO & SESSÃO
// ==========================================
apiRouter.get(
  '/auth/status',
  asyncHandler(async (_req, res) => {
    const status = await getAuthStatus();
    return sendSuccess(res, status);
  })
);

const claimOwnerSchema = z.object({
  name: z.string().trim().min(2, 'Nome deve ter pelo menos 2 caracteres.'),
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(8, 'A senha do Proprietário deve ter pelo menos 8 caracteres.'),
});

apiRouter.post(
  '/auth/claim-owner',
  asyncHandler(async (req, res) => {
    const parsed = claimOwnerSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    if (envPasscode) {
      return sendError(
        res,
        new AppError(
          'OWNER_LOCKED',
          'O acesso de Proprietário está configurado por variável de ambiente do servidor.',
          409
        )
      );
    }

    const createdUser = await db.transaction(async (tx) => {
      const existingOwners = await tx
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(and(eq(schema.users.role, 'OWNER'), eq(schema.users.ownerClaimed, true)))
        .limit(1);

      if (existingOwners.length > 0) {
        throw new AppError(
          'OWNER_ALREADY_CLAIMED',
          'A conta de Proprietário já foi configurada. Faça login com suas credenciais.',
          409
        );
      }

      const existingEmail = await tx
        .select()
        .from(schema.users)
        .where(eq(schema.users.email, normalizedEmail))
        .limit(1);

      const passwordHash = hashPassword(parsed.password);
      const now = new Date();

      if (existingEmail[0]) {
        const [updated] = await tx
          .update(schema.users)
          .set({
            name: parsed.name,
            passwordHash,
            role: 'OWNER',
            ownerClaimed: true,
            isActive: true,
            updatedAt: now,
          })
          .where(eq(schema.users.id, existingEmail[0].id))
          .returning();

        await recordAuditEntry(
          tx,
          updated.id,
          'OWNER_CLAIMED',
          'User',
          updated.id,
          null,
          { email: updated.email, role: 'OWNER' },
          req.ip
        );
        return updated;
      }

      const userId = `u-owner-${crypto.randomUUID().slice(0, 8)}`;
      const [inserted] = await tx
        .insert(schema.users)
        .values({
          id: userId,
          name: parsed.name,
          email: normalizedEmail,
          passwordHash,
          cpf: '',
          phone: '',
          role: 'OWNER',
          ownerClaimed: true,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      await recordAuditEntry(
        tx,
        inserted.id,
        'OWNER_CLAIMED',
        'User',
        inserted.id,
        null,
        { email: inserted.email, role: 'OWNER' },
        req.ip
      );

      return inserted;
    });

    const sessionUser = {
      id: createdUser.id,
      email: createdUser.email,
      name: createdUser.name,
      role: createdUser.role,
    };
    const token = signSessionToken(sessionUser);

    return sendSuccess(res, { token, user: sessionUser }, 201);
  })
);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome completo.'),
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(6, 'A senha deve ter pelo menos 6 caracteres.'),
  cpf: z.string().trim().max(20).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
});

apiRouter.post(
  '/auth/register',
  asyncHandler(async (req, res) => {
    const parsed = registerSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const existing = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      return sendError(
        res,
        new AppError('EMAIL_IN_USE', 'Já existe uma conta cadastrada com este e-mail.', 409)
      );
    }

    const now = new Date();
    const userId = `u-cust-${crypto.randomUUID().slice(0, 8)}`;
    const [created] = await db
      .insert(schema.users)
      .values({
        id: userId,
        name: parsed.name,
        email: normalizedEmail,
        passwordHash: hashPassword(parsed.password),
        cpf: parsed.cpf,
        phone: parsed.phone,
        role: 'CUSTOMER', // Nunca aceitar role enviada pelo cliente
        ownerClaimed: false,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await recordAuditEntry(
      db,
      created.id,
      'CUSTOMER_REGISTERED',
      'User',
      created.id,
      null,
      { email: created.email },
      req.ip
    );

    const sessionUser = {
      id: created.id,
      email: created.email,
      name: created.name,
      role: created.role,
    };
    const token = signSessionToken(sessionUser);

    return sendSuccess(res, { token, user: sessionUser }, 201);
  })
);

const loginSchema = z.object({
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(1, 'Senha obrigatória.'),
});

apiRouter.post(
  '/auth/login',
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const rows = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, normalizedEmail))
      .limit(1);

    const user = rows[0];

    // Se ADMIN_PASSCODE estiver configurado no ambiente, ele permite acesso de Proprietário
    if (verifyEnvAdminPasscode(parsed.password)) {
      if (user && user.role === 'OWNER' && user.isActive) {
        const sessionUser = {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
        };
        return sendSuccess(res, { token: signSessionToken(sessionUser), user: sessionUser });
      }
      if (!user) {
        const owners = await db
          .select()
          .from(schema.users)
          .where(eq(schema.users.role, 'OWNER'))
          .limit(1);
        if (owners.length === 0) {
          const now = new Date();
          const [createdOwner] = await db
            .insert(schema.users)
            .values({
              id: `u-owner-${crypto.randomUUID().slice(0, 8)}`,
              name: 'Proprietário Searchy',
              email: normalizedEmail,
              passwordHash: '',
              cpf: '',
              phone: '',
              role: 'OWNER',
              ownerClaimed: true,
              isActive: true,
              createdAt: now,
              updatedAt: now,
            })
            .returning();
          const sessionUser = {
            id: createdOwner.id,
            email: createdOwner.email,
            name: createdOwner.name,
            role: createdOwner.role,
          };
          return sendSuccess(res, { token: signSessionToken(sessionUser), user: sessionUser });
        }
      }
    }

    if (!user || !user.isActive || !user.passwordHash || !verifyPassword(parsed.password, user.passwordHash)) {
      return sendError(
        res,
        new AppError('INVALID_CREDENTIALS', 'E-mail ou senha inválidos.', 401)
      );
    }

    const sessionUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    };
    const token = signSessionToken(sessionUser);

    await recordAuditEntry(db, user.id, 'USER_LOGIN', 'User', user.id, null, { role: user.role }, req.ip);

    return sendSuccess(res, { token, user: sessionUser });
  })
);

apiRouter.get(
  '/auth/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const [fullUser] = await db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        phone: schema.users.phone,
        cpf: schema.users.cpf,
      })
      .from(schema.users)
      .where(eq(schema.users.id, req.authUser!.id))
      .limit(1);

    if (!fullUser) {
      return sendError(res, new AppError('UNAUTHORIZED', 'Sessão expirada.', 401));
    }

    return sendSuccess(res, { user: fullUser });
  })
);

apiRouter.post('/auth/logout', (_req: Request, res: Response) => {
  return sendSuccess(res, { loggedOut: true });
});

// ==========================================
// 1. HEALTHCHECK & METADATA
// ==========================================
apiRouter.get(
  '/health',
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      environment: process.env.NODE_ENV || 'development',
      currency: 'BRL',
      database: 'PostgreSQL 16 (Embedded PGlite + Drizzle ORM)',
    });
  })
);

// ==========================================
// 2. CATÁLOGO DE MODA & MEDIDAS
// ==========================================
apiRouter.get(
  '/categories',
  asyncHandler(async (_req, res) => {
    const activeCategories = await db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.isActive, true))
      .orderBy(schema.categories.position);

    return sendSuccess(res, activeCategories);
  })
);

apiRouter.get(
  '/products',
  asyncHandler(async (req, res) => {
    const { category, q, sort } = req.query;

    const allCats = await db.select().from(schema.categories);
    let filteredProducts = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.isActive, true));

    if (category && typeof category === 'string') {
      const cat = allCats.find((c) => c.slug === category || c.id === category);
      if (cat) {
        filteredProducts = filteredProducts.filter((p) => p.categoryId === cat.id);
      } else {
        return sendSuccess(res, []);
      }
    }

    if (q && typeof q === 'string' && q.trim()) {
      const query = q.trim().toLowerCase();
      filteredProducts = filteredProducts.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.description.toLowerCase().includes(query) ||
          p.fabricDetails.toLowerCase().includes(query)
      );
    }

    if (filteredProducts.length === 0) {
      return sendSuccess(res, []);
    }

    const prodIds = filteredProducts.map((p) => p.id);
    const variants = await db
      .select()
      .from(schema.productVariants)
      .where(
        and(inArray(schema.productVariants.productId, prodIds), eq(schema.productVariants.isActive, true))
      );
    const images = await db
      .select()
      .from(schema.productImages)
      .where(inArray(schema.productImages.productId, prodIds))
      .orderBy(schema.productImages.position);

    const enriched = filteredProducts.map((product) => {
      const prodVariants = variants.filter((v) => v.productId === product.id);
      const prodImages = images.filter((img) => img.productId === product.id);
      const coverImage = prodImages.find((img) => img.isCover)?.url || prodImages[0]?.url || '';

      const minPrice =
        prodVariants.length > 0
          ? Math.min(...prodVariants.map((v) => v.promoPriceCents || v.priceCents))
          : 0;
      const maxPrice =
        prodVariants.length > 0 ? Math.max(...prodVariants.map((v) => v.priceCents)) : 0;
      const pixPriceCents = Math.round(minPrice * 0.95);
      const promoPercent =
        maxPrice > minPrice && maxPrice > 0
          ? Math.round(((maxPrice - minPrice) / maxPrice) * 100)
          : 0;

      const colors = Array.from(
        new Set(prodVariants.map((v) => JSON.stringify({ name: v.colorName, hex: v.colorHex })))
      ).map((str) => JSON.parse(str));
      const sizes = Array.from(new Set(prodVariants.map((v) => v.size)));

      return {
        id: product.id,
        categoryId: product.categoryId,
        name: product.name,
        slug: product.slug,
        description: product.description,
        fabricDetails: product.fabricDetails,
        coverImage,
        images: prodImages.map((img) => img.url),
        minPriceCents: minPrice,
        maxPriceCents: maxPrice,
        minPriceFormatted: formatBRL(minPrice),
        pixPriceCents,
        pixPriceFormatted: formatBRL(pixPriceCents),
        promoPercent,
        colors,
        sizes,
        variantCount: prodVariants.length,
      };
    });

    if (sort === 'price_asc') {
      enriched.sort((a, b) => a.minPriceCents - b.minPriceCents);
    } else if (sort === 'price_desc') {
      enriched.sort((a, b) => b.minPriceCents - a.minPriceCents);
    }

    return sendSuccess(res, enriched);
  })
);

apiRouter.get(
  '/products/:slug',
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug);
    const prodRows = await db
      .select()
      .from(schema.products)
      .where(and(eq(schema.products.slug, slug), eq(schema.products.isActive, true)))
      .limit(1);

    const product = prodRows[0];
    if (!product) {
      return sendError(res, AppError.notFound('Produto', slug));
    }

    const [catRows, variantRows, imageRows, reviewRows] = await Promise.all([
      db.select().from(schema.categories).where(eq(schema.categories.id, product.categoryId)).limit(1),
      db
        .select()
        .from(schema.productVariants)
        .where(
          and(
            eq(schema.productVariants.productId, product.id),
            eq(schema.productVariants.isActive, true)
          )
        ),
      db
        .select()
        .from(schema.productImages)
        .where(eq(schema.productImages.productId, product.id))
        .orderBy(schema.productImages.position),
      db
        .select()
        .from(schema.reviews)
        .where(eq(schema.reviews.productId, product.id))
        .orderBy(desc(schema.reviews.createdAt)),
    ]);

    const variantIds = variantRows.map((v) => v.id);
    const invRows =
      variantIds.length > 0
        ? await db.select().from(schema.inventory).where(inArray(schema.inventory.variantId, variantIds))
        : [];

    const variants = variantRows.map((variant) => {
      const inv = invRows.find((i) => i.variantId === variant.id);
      const availableStock = inv ? Math.max(0, inv.totalQuantity - inv.reservedQuantity) : 0;
      const { costPriceCents: _omitCost, minSalePriceCents: _omitMinSale, ...publicVariant } = variant;
      return {
        ...publicVariant,
        priceFormatted: formatBRL(variant.priceCents),
        promoPriceFormatted: variant.promoPriceCents ? formatBRL(variant.promoPriceCents) : null,
        availableStock,
        isAvailable: availableStock > 0,
      };
    });

    const fitCounts = { SMALLER: 0, TRUE_TO_SIZE: 0, LARGER: 0 };
    let ratingSum = 0;
    for (const r of reviewRows) {
      fitCounts[r.fitFeedback] = (fitCounts[r.fitFeedback] || 0) + 1;
      ratingSum += r.rating;
    }
    const totalReviews = reviewRows.length;
    const fitPercentages =
      totalReviews > 0
        ? {
            smaller: Math.round((fitCounts.SMALLER / totalReviews) * 100),
            trueToSize: Math.round((fitCounts.TRUE_TO_SIZE / totalReviews) * 100),
            larger: Math.round((fitCounts.LARGER / totalReviews) * 100),
          }
        : { smaller: 0, trueToSize: 0, larger: 0 };
    const avgRating = totalReviews > 0 ? (ratingSum / totalReviews).toFixed(1) : '5.0';
    const category = catRows[0] || null;

    return sendSuccess(res, {
      ...product,
      category: category ? { id: category.id, name: category.name, slug: category.slug } : null,
      sizeChart: category?.sizeChartTemplate || null,
      images: imageRows,
      variants,
      reviews: {
        items: reviewRows,
        total: totalReviews,
        averageRating: parseFloat(avgRating),
        fitDistribution: fitCounts,
        fitPercentages,
      },
    });
  })
);

apiRouter.get(
  '/products/:slug/recommendations',
  asyncHandler(async (req, res) => {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return sendError(res, AppError.validation('Slug do produto é obrigatório.'));
    }
    const recommendations = await getProductRecommendations(slug);
    return sendSuccess(res, recommendations);
  })
);

const semanticSearchSchema = z.object({
  query: z.string().max(300).optional().default(''),
  category: z.string().max(120).nullable().optional(),
});

apiRouter.post(
  '/search/semantic',
  asyncHandler(async (req, res) => {
    const parsed = semanticSearchSchema.parse(req.body || {});
    const result = await semanticSearchProducts({
      query: parsed.query,
      categorySlug: parsed.category ?? null,
    });
    return sendSuccess(res, result);
  })
);

const visualSearchSchema = z.object({
  imageBase64: z.string().min(10, 'Envie uma foto válida.'),
  mimeType: z.string().min(3, 'Tipo MIME da imagem é obrigatório.'),
  refinementText: z.string().max(240).optional(),
  category: z.string().max(120).nullable().optional(),
});

apiRouter.post(
  '/search/visual',
  asyncHandler(async (req, res) => {
    const parsed = visualSearchSchema.parse(req.body || {});
    try {
      const result = await visualSearchProducts({
        imageBase64: parsed.imageBase64,
        mimeType: parsed.mimeType,
        refinementText: parsed.refinementText,
        categorySlug: parsed.category ?? null,
      });
      return sendSuccess(res, result);
    } catch (err: any) {
      const msg = String(err?.message || 'Imagem inválida.');
      return sendError(res, AppError.validation(msg));
    }
  })
);

// ==========================================
// 3. FRETE & CORREIOS / LOGÍSTICA D2C
// ==========================================
const shippingSchema = z.object({
  zipCode: z.string().min(8, 'CEP inválido. Forneça um CEP com 8 dígitos.'),
  itemsSubtotalCents: z.coerce.number().min(0).optional().default(0),
});

apiRouter.post(
  '/shipping/calculate',
  asyncHandler(async (req, res) => {
    const parsed = shippingSchema.parse(req.body);
    const cleanZip = parsed.zipCode.replace(/\D/g, '');
    if (cleanZip.length !== 8) {
      return sendError(res, AppError.validation('CEP inválido. Forneça um CEP com 8 dígitos.'));
    }

    const settingsRow = await db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 'settings-main'))
      .limit(1);

    const freeShippingThreshold = settingsRow[0]?.config?.freeShippingThresholdCents || 29900;
    const isSaoPaulo = cleanZip.startsWith('0');
    const isSudeste = ['0', '1', '2', '3'].includes(cleanZip[0]);
    const qualifiesFreeShipping = parsed.itemsSubtotalCents >= freeShippingThreshold && isSudeste;

    const standardPriceCents = qualifiesFreeShipping
      ? 0
      : isSaoPaulo
        ? 1490
        : isSudeste
          ? 1990
          : 2890;
    const expressPriceCents = isSaoPaulo ? 2290 : isSudeste ? 2990 : 4290;

    return sendSuccess(res, {
      zipCode: cleanZip,
      options: [
        {
          serviceId: 'standard',
          name: 'PAC / Envio Padrão',
          carrier: 'Correios / Transportadora',
          priceCents: standardPriceCents,
          priceFormatted: standardPriceCents === 0 ? 'GRÁTIS' : formatBRL(standardPriceCents),
          estimatedDays: isSaoPaulo ? 3 : isSudeste ? 5 : 8,
          isFree: standardPriceCents === 0,
        },
        {
          serviceId: 'express',
          name: 'SEDEX Express',
          carrier: 'Correios',
          priceCents: expressPriceCents,
          priceFormatted: formatBRL(expressPriceCents),
          estimatedDays: isSaoPaulo ? 1 : isSudeste ? 2 : 4,
          isFree: false,
        },
      ],
    });
  })
);

// ==========================================
// 4. CUPONS E MOTOR DE PREÇOS
// ==========================================
const couponValidateSchema = z.object({
  code: z.string().trim().min(1, 'Código de cupom obrigatório.'),
  subtotalCents: z.coerce.number().min(0).optional().default(0),
  items: z
    .array(
      z.object({
        variantId: z.string().trim().min(1),
        quantity: z.coerce.number().int().positive(),
        fromLive: z.boolean().optional(),
        liveSceneId: z.string().nullable().optional(),
      })
    )
    .optional(),
});

apiRouter.post(
  '/coupons/validate',
  asyncHandler(async (req, res) => {
    const parsed = couponValidateSchema.parse(req.body);
    const normalized = parsed.code.toUpperCase();

    const rows = await db
      .select()
      .from(schema.coupons)
      .where(and(eq(schema.coupons.code, normalized), eq(schema.coupons.isActive, true)))
      .limit(1);

    const coupon = rows[0];
    if (!coupon) {
      return sendError(res, new AppError('INVALID_COUPON', 'Cupom inválido ou expirado.', 404));
    }

    const now = new Date();
    if (
      (coupon.startsAt && coupon.startsAt > now) ||
      (coupon.expiresAt && coupon.expiresAt < now) ||
      (coupon.totalUsageLimit !== null && coupon.usageCount >= coupon.totalUsageLimit)
    ) {
      return sendError(res, new AppError('INVALID_COUPON', 'Cupom expirado ou esgotado.', 422));
    }

    let guardItems:
      | {
          variant: typeof schema.productVariants.$inferSelect;
          quantity: number;
          fromLive?: boolean;
          liveSceneId?: string | null;
        }[]
      | undefined;

    if (parsed.items && parsed.items.length > 0) {
      const varIds = Array.from(new Set(parsed.items.map((i) => i.variantId)));
      const varRows = await db
        .select()
        .from(schema.productVariants)
        .where(inArray(schema.productVariants.id, varIds));
      const varMap = new Map(varRows.map((v) => [v.id, v]));
      guardItems = parsed.items
        .map((it) => {
          const v = varMap.get(it.variantId);
          if (!v) return null;
          return {
            variant: v,
            quantity: it.quantity,
            fromLive: Boolean(it.fromLive),
            liveSceneId: it.liveSceneId ?? null,
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));
    }

    const allocation = await validateCartCouponInGuard({
      conn: db,
      coupon: {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minOrderCents: coupon.minOrderCents,
        maxDiscountCents: coupon.maxDiscountCents,
        allowWithPromo: Boolean(coupon.allowWithPromo),
        allowInLive: Boolean(coupon.allowInLive),
      },
      items: guardItems,
      fallbackSubtotalCents: Math.max(0, parsed.subtotalCents),
    });

    if (!allocation.valid) {
      return sendError(
        res,
        new AppError(
          'INVALID_COUPON',
          allocation.rejectedReason || 'Cupom não elegível para este carrinho.',
          422
        )
      );
    }

    return sendSuccess(res, {
      valid: true,
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      discountCents: allocation.discountCents,
      discountFormatted: formatBRL(allocation.discountCents),
      allowWithPromo: Boolean(coupon.allowWithPromo),
      allowInLive: Boolean(coupon.allowInLive),
      cappedByCostGuard: allocation.cappedByCostGuard,
      excludedPromoItemsCount: allocation.excludedPromoItemsCount,
      excludedLiveItemsCount: allocation.excludedLiveItemsCount,
      warningMessage: allocation.warningMessage || null,
    });
  })
);

apiRouter.get(
  '/coupons/active',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const rows = await db
      .select()
      .from(schema.coupons)
      .where(eq(schema.coupons.isActive, true))
      .orderBy(desc(schema.coupons.createdAt));

    const validPublic = rows
      .filter((c) => {
        if (c.startsAt && c.startsAt > now) return false;
        if (c.expiresAt && c.expiresAt < now) return false;
        if (c.totalUsageLimit !== null && c.usageCount >= c.totalUsageLimit) return false;
        return true;
      })
      .map((c) => ({
        id: c.id,
        code: c.code,
        discountType: c.discountType,
        discountValue: c.discountValue,
        minOrderCents: c.minOrderCents,
        minOrderFormatted: formatBRL(c.minOrderCents),
        allowWithPromo: Boolean(c.allowWithPromo),
        allowInLive: Boolean(c.allowInLive),
        expiresAt: c.expiresAt,
      }));

    return sendSuccess(res, validPublic);
  })
);

// ==========================================
// 5. CHECKOUT, RESERVA ATÔMICA & PEDIDOS (ACID)
// ==========================================
const reserveSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().positive(),
      })
    )
    .min(1, 'Itens obrigatórios para reserva.'),
});

apiRouter.post(
  '/checkout/reserve',
  asyncHandler(async (req, res) => {
    const parsed = reserveSchema.parse(req.body);

    const reservationIds = await db.transaction(async (tx) => {
      await releaseExpiredReservationsTx(tx);

      const ids: string[] = [];
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

      for (const item of parsed.items) {
        const updated = await tx
          .update(schema.inventory)
          .set({
            reservedQuantity: sql`${schema.inventory.reservedQuantity} + ${item.quantity}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.inventory.variantId, item.variantId),
              gte(
                sql`${schema.inventory.totalQuantity} - ${schema.inventory.reservedQuantity}`,
                item.quantity
              )
            )
          )
          .returning();

        if (updated.length === 0) {
          throw AppError.outOfStock(
            `Estoque insuficiente para a variante selecionada (${item.variantId}).`
          );
        }

        const resId = crypto.randomUUID();
        await tx.insert(schema.inventoryReservations).values({
          id: resId,
          variantId: item.variantId,
          orderId: null,
          quantity: item.quantity,
          status: 'ACTIVE',
          expiresAt,
          createdAt: new Date(),
        });
        ids.push(resId);
      }

      return ids;
    });

    return sendSuccess(res, {
      reservationIds,
      expiresInMinutes: 15,
    });
    broadcastLiveUpdate().catch(() => {});
  })
);

const checkoutOrderSchema = z.object({
  items: z
    .array(
      z.object({
        variantId: z.string().min(1),
        quantity: z.number().int().positive(),
        fromLive: z.boolean().optional(),
        liveSceneId: z.string().nullable().optional(),
      })
    )
    .min(1, 'O carrinho não pode estar vazio.'),
  shippingAddress: z.object({
    recipientName: z.string().trim().min(2, 'Nome do destinatário obrigatório.'),
    email: z.string().trim().email().optional(),
    zipCode: z.string().trim().min(8, 'CEP obrigatório.'),
    street: z.string().trim().min(2, 'Endereço obrigatório.'),
    number: z.string().trim().min(1, 'Número obrigatório.'),
    complement: z.string().optional().default(''),
    neighborhood: z.string().trim().min(1, 'Bairro obrigatório.'),
    city: z.string().trim().min(1, 'Cidade obrigatória.'),
    state: z.string().trim().min(2).max(2),
  }),
  shippingService: z.enum(['standard', 'express']).optional().default('standard'),
  couponCode: z.string().nullable().optional(),
  paymentMethod: z.enum(['PIX', 'CREDIT_CARD']).optional().default('PIX'),
  installments: z.coerce.number().int().min(1).max(12).optional().default(1),
  reservationIds: z.array(z.string()).optional().default([]),
  idempotencyKey: z.string().trim().min(8).optional(),
});

apiRouter.post(
  '/checkout/orders',
  asyncHandler(async (req, res) => {
    const parsed = checkoutOrderSchema.parse(req.body);

    const result = await db.transaction(async (tx) => {
      if (parsed.idempotencyKey) {
        const existingOrder = await tx
          .select()
          .from(schema.orders)
          .where(eq(schema.orders.idempotencyKey, parsed.idempotencyKey))
          .limit(1);

        if (existingOrder[0]) {
          const [existingPayment] = await tx
            .select()
            .from(schema.payments)
            .where(eq(schema.payments.orderId, existingOrder[0].id))
            .limit(1);

          return {
            orderId: existingOrder[0].id,
            displayId: existingOrder[0].displayId,
            totalCents: existingOrder[0].totalCents,
            totalFormatted: formatBRL(existingOrder[0].totalCents),
            guestOrderToken: signGuestOrderToken(existingOrder[0].id),
            payment: existingPayment
              ? {
                  method: existingPayment.paymentMethod,
                  pixCode: existingPayment.pixCode,
                  pixQrCode: existingPayment.pixQrCode,
                  installments: existingPayment.installments,
                  expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
                }
              : null,
          };
        }
      }

      await releaseExpiredReservationsTx(tx);

      const loadedGuardItems: {
        variant: typeof schema.productVariants.$inferSelect;
        productName: string;
        quantity: number;
        fromLive?: boolean;
        liveSceneId?: string | null;
      }[] = [];

      const activeReservationsForRequest =
        parsed.reservationIds.length > 0
          ? await tx
              .select()
              .from(schema.inventoryReservations)
              .where(
                and(
                  inArray(schema.inventoryReservations.id, parsed.reservationIds),
                  eq(schema.inventoryReservations.status, 'ACTIVE')
                )
              )
          : [];

      const orderId = crypto.randomUUID();
      const displayId = `SRC-${Math.floor(100000 + Math.random() * 900000)}`;
      const reservationExpiresAt = new Date(Date.now() + 15 * 60 * 1000);

      for (const item of parsed.items) {
        const [variant] = await tx
          .select()
          .from(schema.productVariants)
          .where(
            and(
              eq(schema.productVariants.id, item.variantId),
              eq(schema.productVariants.isActive, true)
            )
          )
          .limit(1);

        if (!variant) {
          throw AppError.validation(`Variante inválida ou inativa: ${item.variantId}`);
        }

        const [product] = await tx
          .select()
          .from(schema.products)
          .where(
            and(eq(schema.products.id, variant.productId), eq(schema.products.isActive, true))
          )
          .limit(1);

        if (!product) {
          throw AppError.validation(`Produto indisponível para venda: ${variant.sku}`);
        }

        const matchingRes = activeReservationsForRequest.find(
          (r) => r.variantId === variant.id && r.quantity >= item.quantity
        );

        if (matchingRes) {
          await tx
            .update(schema.inventoryReservations)
            .set({ orderId })
            .where(eq(schema.inventoryReservations.id, matchingRes.id));
        } else {
          // Reserva atômica garantida no PostgreSQL
          const updatedInv = await tx
            .update(schema.inventory)
            .set({
              reservedQuantity: sql`${schema.inventory.reservedQuantity} + ${item.quantity}`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(schema.inventory.variantId, variant.id),
                gte(
                  sql`${schema.inventory.totalQuantity} - ${schema.inventory.reservedQuantity}`,
                  item.quantity
                )
              )
            )
            .returning();

          if (updatedInv.length === 0) {
            throw AppError.outOfStock(
              `Estoque insuficiente para "${product.name}" (Tam ${variant.size} - ${variant.colorName}).`
            );
          }

          await tx.insert(schema.inventoryReservations).values({
            id: crypto.randomUUID(),
            variantId: variant.id,
            orderId,
            quantity: item.quantity,
            status: 'ACTIVE',
            expiresAt: reservationExpiresAt,
            createdAt: new Date(),
          });
        }

        loadedGuardItems.push({
          variant,
          productName: product.name,
          quantity: item.quantity,
          fromLive: Boolean(item.fromLive),
          liveSceneId: item.liveSceneId ?? null,
        });
      }

      const [settingsRow] = await tx
        .select()
        .from(schema.storeSettings)
        .where(eq(schema.storeSettings.id, 'settings-main'))
        .limit(1);

      const activePricingConfig = normalizePricingProtection(settingsRow?.config?.pricingProtection);

      let eligibleCoupon: typeof schema.coupons.$inferSelect | null = null;
      if (parsed.couponCode && parsed.couponCode.trim()) {
        const normalizedCode = parsed.couponCode.trim().toUpperCase();
        const [coupon] = await tx
          .select()
          .from(schema.coupons)
          .where(and(eq(schema.coupons.code, normalizedCode), eq(schema.coupons.isActive, true)))
          .limit(1);

        const nowCheck = new Date();
        const couponValidTime =
          coupon &&
          (!coupon.startsAt || coupon.startsAt <= nowCheck) &&
          (!coupon.expiresAt || coupon.expiresAt >= nowCheck) &&
          (coupon.totalUsageLimit === null || coupon.usageCount < coupon.totalUsageLimit);

        if (coupon && couponValidTime) {
          eligibleCoupon = coupon;
        }
      }

      const pricingGuard = await evaluateCheckoutPricingGuardTx({
        tx,
        items: loadedGuardItems,
        coupon: eligibleCoupon,
        config: activePricingConfig,
      });

      const subtotalCents = pricingGuard.subtotalCents;
      const discountCents = pricingGuard.discountCents;
      const appliedCouponId = pricingGuard.appliedCouponId;

      if (appliedCouponId) {
        await tx
          .update(schema.coupons)
          .set({ usageCount: sql`${schema.coupons.usageCount} + 1` })
          .where(eq(schema.coupons.id, appliedCouponId));
      }

      const freeThreshold = settingsRow?.config?.freeShippingThresholdCents || 29900;
      const cleanZip = parsed.shippingAddress.zipCode.replace(/\D/g, '');
      const isSaoPaulo = cleanZip.startsWith('0');
      const isSudeste = ['0', '1', '2', '3'].includes(cleanZip[0]);
      const isFreeStandard = subtotalCents >= freeThreshold && isSudeste;

      const shippingCents =
        parsed.shippingService === 'express'
          ? isSaoPaulo
            ? 2290
            : isSudeste
              ? 2990
              : 4290
          : isFreeStandard
            ? 0
            : isSaoPaulo
              ? 1490
              : isSudeste
                ? 1990
                : 2890;

      const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);
      const pricingSnapshot = pricingGuard.buildOrderSnapshot(shippingCents);
      const now = new Date();
      const actorUserId = req.authUser ? req.authUser.id : null;
      const guestEmail =
        req.authUser?.email || parsed.shippingAddress.email?.toLowerCase() || null;

      await tx.insert(schema.orders).values({
        id: orderId,
        displayId,
        userId: actorUserId,
        guestEmail,
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'PENDING',
        returnStatus: 'NONE',
        subtotalCents,
        discountCents,
        shippingCents,
        totalCents,
        couponId: appliedCouponId,
        shippingService: parsed.shippingService,
        shippingAddress: parsed.shippingAddress,
        pricingSnapshot,
        idempotencyKey: parsed.idempotencyKey || null,
        createdAt: now,
        updatedAt: now,
      });

      for (const it of pricingGuard.resolvedItems) {
        await tx.insert(schema.orderItems).values({
          id: crypto.randomUUID(),
          orderId,
          ...it,
        });
      }

      const paymentId = crypto.randomUUID();
      const pixCode = `00020126580014br.gov.bcb.pix0136searchy-pix-key-${orderId}520400005303986540${(
        totalCents / 100
      ).toFixed(2)}5802BR5926SEARCHY BY EDSON GRUBERT6009SAO PAULO62070503***6304E8A9`;
      const pixQrCode = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(
        pixCode
      )}`;

      await tx.insert(schema.payments).values({
        id: paymentId,
        orderId,
        paymentMethod: parsed.paymentMethod,
        status: 'PENDING',
        amountCents: totalCents,
        installments: Math.min(6, Math.max(1, parsed.installments)),
        gatewayName: 'MercadoPago / Asaas Adapter',
        gatewayTransactionId: `gw-tx-${Date.now()}`,
        pixQrCode,
        pixCode,
        createdAt: now,
      });

      await recordAuditEntry(
        tx,
        actorUserId || guestEmail || 'GUEST_CHECKOUT',
        'ORDER_CREATED',
        'Order',
        orderId,
        null,
        { totalCents, displayId },
        req.ip
      );

      return {
        orderId,
        displayId,
        totalCents,
        totalFormatted: formatBRL(totalCents),
        guestOrderToken: signGuestOrderToken(orderId),
        payment: {
          method: parsed.paymentMethod,
          pixCode,
          pixQrCode,
          installments: Math.min(6, Math.max(1, parsed.installments)),
          expiresAt: new Date(Date.now() + 15 * 60000).toISOString(),
        },
      };
    });

    broadcastLiveUpdate().catch(() => {});
    return sendSuccess(res, result, 201);
  })
);

// ==========================================
// 6. SIMULAÇÃO DE WEBHOOK DE PAGAMENTO (ACID)
// ==========================================
const simulateConfirmSchema = z.object({
  orderId: z.string().min(1),
  guestToken: z.string().optional(),
});

apiRouter.post(
  '/payments/simulate-confirm',
  asyncHandler(async (req, res) => {
    const { orderId, guestToken } = simulateConfirmSchema.parse(req.body);

    const outcome = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, orderId))
        .limit(1);

      if (!order) {
        throw AppError.notFound('Pedido', orderId);
      }

      const isOwner = Boolean(req.authUser && order.userId && order.userId === req.authUser.id);
      const isStaff = isStaffRole(req.authUser?.role);
      const isValidGuest = Boolean(guestToken && verifyGuestOrderToken(guestToken, order.id));

      if (!isOwner && !isStaff && !isValidGuest) {
        throw new AppError(
          'FORBIDDEN',
          'Você não tem autorização para confirmar o pagamento deste pedido.',
          403
        );
      }

      if (order.paymentStatus === 'PAID') {
        return {
          orderId,
          orderStatus: order.orderStatus,
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          message: 'Pagamento já confirmado anteriormente.',
        };
      }

      const now = new Date();
      await tx
        .update(schema.orders)
        .set({
          orderStatus: 'CONFIRMED',
          paymentStatus: 'PAID',
          fulfillmentStatus: 'PACKING',
          updatedAt: now,
        })
        .where(eq(schema.orders.id, orderId));

      await tx
        .update(schema.payments)
        .set({
          status: 'PAID',
          paidAt: now,
        })
        .where(eq(schema.payments.orderId, orderId));

      const activeReservations = await tx
        .select()
        .from(schema.inventoryReservations)
        .where(
          and(
            eq(schema.inventoryReservations.orderId, orderId),
            eq(schema.inventoryReservations.status, 'ACTIVE')
          )
        );

      for (const resv of activeReservations) {
        await tx
          .update(schema.inventory)
          .set({
            totalQuantity: sql`GREATEST(0, ${schema.inventory.totalQuantity} - ${resv.quantity})`,
            reservedQuantity: sql`GREATEST(0, ${schema.inventory.reservedQuantity} - ${resv.quantity})`,
            updatedAt: now,
          })
          .where(eq(schema.inventory.variantId, resv.variantId));

        await tx
          .update(schema.inventoryReservations)
          .set({ status: 'CONVERTED' })
          .where(eq(schema.inventoryReservations.id, resv.id));
      }

      await recordAuditEntry(
        tx,
        req.authUser?.id || 'PAYMENT_GATEWAY',
        'PAYMENT_CONFIRMED',
        'Order',
        orderId,
        { status: order.paymentStatus },
        { status: 'PAID' },
        req.ip
      );

      return {
        orderId,
        orderStatus: 'CONFIRMED',
        paymentStatus: 'PAID',
        fulfillmentStatus: 'PACKING',
        message: 'Pagamento confirmado com sucesso e estoque baixado definitivamente.',
      };
    });

    return sendSuccess(res, outcome);
  })
);

// ==========================================
// 7. CONSULTA DE PEDIDO & HISTÓRICO (ISOLAMENTO DE DADOS)
// ==========================================
apiRouter.get(
  '/orders/:id',
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const guestToken = typeof req.query.guestToken === 'string' ? req.query.guestToken : undefined;

    const [order] = await db
      .select()
      .from(schema.orders)
      .where(sql`${schema.orders.id} = ${id} OR ${schema.orders.displayId} = ${id}`)
      .limit(1);

    if (!order) {
      return sendError(res, AppError.notFound('Pedido', id));
    }

    const isOwner = Boolean(req.authUser && order.userId && order.userId === req.authUser.id);
    const isStaff = isStaffRole(req.authUser?.role);
    const isValidGuest = Boolean(guestToken && verifyGuestOrderToken(guestToken, order.id));

    if (!isOwner && !isStaff && !isValidGuest) {
      return sendError(
        res,
        new AppError('FORBIDDEN', 'Acesso negado ao pedido solicitado.', req.authUser ? 403 : 401)
      );
    }

    const [items, [payment]] = await Promise.all([
      db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
      db.select().from(schema.payments).where(eq(schema.payments.orderId, order.id)).limit(1),
    ]);

    return sendSuccess(res, {
      ...order,
      totalFormatted: formatBRL(order.totalCents),
      subtotalFormatted: formatBRL(order.subtotalCents),
      discountFormatted: formatBRL(order.discountCents),
      shippingFormatted: formatBRL(order.shippingCents),
      items: items.map((item) => ({
        ...item,
        unitPriceFormatted: formatBRL(item.unitPriceCents),
        totalFormatted: formatBRL(item.totalCents),
      })),
      payment: payment || null,
    });
  })
);

apiRouter.get(
  '/customer/orders',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userOrders = await db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.userId, req.authUser!.id))
      .orderBy(desc(schema.orders.createdAt));

    if (userOrders.length === 0) {
      return sendSuccess(res, []);
    }

    const orderIds = userOrders.map((o) => o.id);
    const [allItems, allReturns] = await Promise.all([
      db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, orderIds)),
      db
        .select()
        .from(schema.returnRequests)
        .where(inArray(schema.returnRequests.orderId, orderIds))
        .orderBy(desc(schema.returnRequests.createdAt)),
    ]);

    const enriched = userOrders.map((order) => {
      const items = allItems.filter((i) => i.orderId === order.id);
      const latestReturn = allReturns.find((r) => r.orderId === order.id) || null;
      return {
        ...order,
        totalFormatted: formatBRL(order.totalCents),
        itemsCount: items.reduce((acc, it) => acc + it.quantity, 0),
        itemsPreview: items.map((i) => `${i.productName} (${i.size})`).join(', '),
        items: items.map((it) => ({
          ...it,
          unitPriceFormatted: formatBRL(it.unitPriceCents),
          totalFormatted: formatBRL(it.totalCents),
        })),
        latestReturn,
      };
    });

    return sendSuccess(res, enriched);
  })
);

const guestLookupSchema = z.object({
  displayId: z.string().trim().min(3, 'Informe o número do pedido.'),
  email: z.string().trim().email('Informe um e-mail válido.'),
});

apiRouter.post(
  '/orders/lookup',
  asyncHandler(async (req, res) => {
    const parsed = guestLookupSchema.parse(req.body);
    const normalizedDisplayId = parsed.displayId.replace(/^#/, '').toUpperCase();
    const normalizedEmail = parsed.email.toLowerCase();

    const [order] = await db
      .select()
      .from(schema.orders)
      .where(sql`UPPER(${schema.orders.displayId}) = ${normalizedDisplayId}`)
      .limit(1);

    if (!order) {
      return sendError(
        res,
        AppError.notFound('Pedido não localizado para este número e e-mail.', normalizedDisplayId)
      );
    }

    let ownerEmail = '';
    if (order.userId) {
      const [owner] = await db
        .select({ email: schema.users.email })
        .from(schema.users)
        .where(eq(schema.users.id, order.userId))
        .limit(1);
      ownerEmail = owner?.email?.toLowerCase() || '';
    }

    const addressEmail = order.shippingAddress?.email?.toLowerCase() || '';
    const guestEmail = order.guestEmail?.toLowerCase() || '';

    if (
      normalizedEmail !== guestEmail &&
      normalizedEmail !== addressEmail &&
      normalizedEmail !== ownerEmail
    ) {
      return sendError(
        res,
        AppError.notFound('Pedido não localizado para este número e e-mail.', normalizedDisplayId)
      );
    }

    const [items, [latestReturn]] = await Promise.all([
      db.select().from(schema.orderItems).where(eq(schema.orderItems.orderId, order.id)),
      db
        .select()
        .from(schema.returnRequests)
        .where(eq(schema.returnRequests.orderId, order.id))
        .orderBy(desc(schema.returnRequests.createdAt))
        .limit(1),
    ]);

    return sendSuccess(res, {
      id: order.id,
      displayId: order.displayId,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      returnStatus: order.returnStatus,
      shippingService: order.shippingService,
      totalFormatted: formatBRL(order.totalCents),
      createdAt: order.createdAt,
      itemsCount: items.reduce((acc, it) => acc + it.quantity, 0),
      itemsPreview: items.map((i) => `${i.productName} (${i.size})`).join(', '),
      cityState: `${order.shippingAddress?.city || ''}/${order.shippingAddress?.state || ''}`,
      latestReturn: latestReturn || null,
    });
  })
);

// ==========================================
// 8. TROCAS E DEVOLUÇÕES
// ==========================================
const returnSchema = z.object({
  orderId: z.string().min(1),
  type: z.enum(['SIZE_EXCHANGE', 'COLOR_EXCHANGE', 'FULL_RETURN']).optional().default('SIZE_EXCHANGE'),
  reason: z.string().trim().min(3).max(500).optional(),
  requestedItems: z
    .array(
      z.object({
        variantId: z.string().optional(),
        currentSize: z.string(),
        desiredSize: z.string().optional(),
        quantity: z.number().int().positive(),
      })
    )
    .optional()
    .default([]),
});

apiRouter.post(
  '/returns',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = returnSchema.parse(req.body);

    const created = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(eq(schema.orders.id, parsed.orderId))
        .limit(1);

      if (!order) {
        throw AppError.notFound('Pedido', parsed.orderId);
      }

      if (order.userId !== req.authUser!.id && !isStaffRole(req.authUser!.role)) {
        throw new AppError(
          'FORBIDDEN',
          'Você só pode solicitar troca para pedidos da sua conta.',
          403
        );
      }

      const returnId = crypto.randomUUID();
      const trackingCode = `LOG-${Math.floor(100000 + Math.random() * 900000)}`;

      const [returnReq] = await tx
        .insert(schema.returnRequests)
        .values({
          id: returnId,
          orderId: order.id,
          userId: req.authUser!.id,
          type: parsed.type,
          status: 'REQUESTED',
          reason: parsed.reason || 'Troca de tamanho de peça de vestuário.',
          requestedItems: parsed.requestedItems,
          trackingCode,
          createdAt: new Date(),
        })
        .returning();

      await tx
        .update(schema.orders)
        .set({ returnStatus: 'REQUESTED', updatedAt: new Date() })
        .where(eq(schema.orders.id, order.id));

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'RETURN_REQUESTED',
        'ReturnRequest',
        returnReq.id,
        null,
        returnReq,
        req.ip
      );

      return returnReq;
    });

    return sendSuccess(res, created, 201);
  })
);

// ==========================================
// 9. PAINEL ADMINISTRATIVO & AUDITORIA (RBAC)
// ==========================================
apiRouter.get(
  '/admin/dashboard',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const [allOrders, allVariants, allInventory, allProducts, recentAudits] = await Promise.all([
      db.select().from(schema.orders),
      db.select().from(schema.productVariants),
      db.select().from(schema.inventory),
      db.select().from(schema.products),
      db.select().from(schema.auditLogs).orderBy(desc(schema.auditLogs.createdAt)).limit(20),
    ]);

    const paidOrdersList = allOrders.filter((o) => o.paymentStatus === 'PAID');
    const totalRevenue = paidOrdersList.reduce((acc, o) => acc + o.totalCents, 0);
    const totalOrders = allOrders.length;
    const paidOrders = paidOrdersList.length;
    const averageTicket = paidOrders > 0 ? Math.round(totalRevenue / paidOrders) : 0;

    const lowStockVariants = allVariants
      .map((v) => {
        const inv = allInventory.find((i) => i.variantId === v.id);
        const available = inv ? inv.totalQuantity - inv.reservedQuantity : 0;
        const prod = allProducts.find((p) => p.id === v.productId);
        return {
          variantId: v.id,
          productName: prod?.name || '',
          sku: v.sku,
          color: v.colorName,
          size: v.size,
          available,
        };
      })
      .filter((v) => v.available <= 3);

    return sendSuccess(res, {
      metrics: {
        totalRevenueCents: totalRevenue,
        totalRevenueFormatted: formatBRL(totalRevenue),
        totalOrders,
        paidOrders,
        averageTicketCents: averageTicket,
        averageTicketFormatted: formatBRL(averageTicket),
        conversionRate: totalOrders > 0 ? `${((paidOrders / totalOrders) * 100).toFixed(1)}%` : '0%',
      },
      lowStockAlerts: lowStockVariants,
      recentAudits,
    });
  })
);

const adjustInventorySchema = z.object({
  variantId: z.string().min(1),
  totalQuantity: z.coerce.number().int().min(0).optional(),
  mode: z.enum(['ENTRY', 'EXIT', 'SET']).optional(),
  quantity: z.coerce.number().int().min(0).optional(),
  reason: z.string().trim().max(240).optional(),
});

async function handleInventoryAdjustmentTx(
  req: Request,
  parsed: z.infer<typeof adjustInventorySchema>
) {
  return db.transaction(async (tx) => {
    const [inv] = await tx
      .select()
      .from(schema.inventory)
      .where(eq(schema.inventory.variantId, parsed.variantId))
      .limit(1);

    if (!inv) {
      throw AppError.notFound('Inventário para a variante', parsed.variantId);
    }

    const [variant] = await tx
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.id, parsed.variantId))
      .limit(1);

    const previousTotal = inv.totalQuantity;
    let nextTotal = previousTotal;
    let movementType: schema.InventoryMovementType = 'ADJUSTMENT';

    if (parsed.mode && parsed.quantity !== undefined) {
      if (parsed.mode === 'ENTRY') {
        nextTotal = previousTotal + parsed.quantity;
        movementType = 'ENTRY';
      } else if (parsed.mode === 'EXIT') {
        nextTotal = previousTotal - parsed.quantity;
        movementType = 'EXIT';
      } else {
        nextTotal = parsed.quantity;
        movementType = 'ADJUSTMENT';
      }
    } else if (parsed.totalQuantity !== undefined) {
      nextTotal = parsed.totalQuantity;
      movementType =
        nextTotal > previousTotal ? 'ENTRY' : nextTotal < previousTotal ? 'EXIT' : 'ADJUSTMENT';
    } else {
      throw AppError.validation('Informe a quantidade para movimentação de estoque.');
    }

    if (nextTotal < 0) {
      throw AppError.validation('A movimentação resultaria em estoque negativo.');
    }

    if (nextTotal < inv.reservedQuantity) {
      throw AppError.validation(
        `Não é possível ajustar estoque total (${nextTotal}) abaixo da quantidade reservada (${inv.reservedQuantity}).`
      );
    }

    const now = new Date();
    const [updated] = await tx
      .update(schema.inventory)
      .set({ totalQuantity: nextTotal, updatedAt: now })
      .where(eq(schema.inventory.id, inv.id))
      .returning();

    const delta = nextTotal - previousTotal;
    await tx.insert(schema.inventoryMovements).values({
      id: `mov-${crypto.randomUUID().slice(0, 10)}`,
      variantId: parsed.variantId,
      productId: variant?.productId || '',
      type: movementType,
      quantityDelta: delta,
      previousTotal,
      newTotal: nextTotal,
      reason:
        parsed.reason ||
        (movementType === 'ENTRY'
          ? 'Entrada manual de estoque'
          : movementType === 'EXIT'
            ? 'Saída manual / baixa'
            : 'Ajuste manual de inventário'),
      actorId: req.authUser?.id || null,
      createdAt: now,
    });

    await recordAuditEntry(
      tx,
      req.authUser!.id,
      'INVENTORY_MANUAL_ADJUST',
      'Inventory',
      inv.id,
      { total: previousTotal },
      { total: updated.totalQuantity, type: movementType, delta },
      req.ip
    );

    return {
      variantId: parsed.variantId,
      totalQuantity: updated.totalQuantity,
      reservedQuantity: updated.reservedQuantity,
      availableQuantity: updated.totalQuantity - updated.reservedQuantity,
      delta,
      type: movementType,
    };
  });
}

apiRouter.patch(
  '/admin/inventory/adjust',
  requireRole('OWNER', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = adjustInventorySchema.parse(req.body);
    const result = await handleInventoryAdjustmentTx(req, parsed);
    return sendSuccess(res, result);
  })
);

apiRouter.post(
  '/admin/inventory/adjust',
  requireRole('OWNER', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = adjustInventorySchema.parse(req.body);
    const result = await handleInventoryAdjustmentTx(req, parsed);
    return sendSuccess(res, result);
  })
);

apiRouter.get(
  '/admin/inventory/movements',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const [movements, allProducts, allVariants, allUsers] = await Promise.all([
      db
        .select()
        .from(schema.inventoryMovements)
        .orderBy(desc(schema.inventoryMovements.createdAt))
        .limit(150),
      db.select().from(schema.products),
      db.select().from(schema.productVariants),
      db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users),
    ]);

    const enriched = movements.map((m) => {
      const variant = allVariants.find((v) => v.id === m.variantId);
      const product = allProducts.find((p) => p.id === (m.productId || variant?.productId));
      const actor = allUsers.find((u) => u.id === m.actorId);
      return {
        ...m,
        productName: product?.name || 'Produto removido',
        sku: variant?.sku || '—',
        colorName: variant?.colorName || '',
        size: variant?.size || '',
        actorName: actor?.name || m.actorId || 'SYSTEM',
      };
    });

    return sendSuccess(res, enriched);
  })
);

// ==========================================
// 10. CONFIGURAÇÕES DA LOJA & IDENTIDADE VISUAL
// ==========================================
apiRouter.get(
  '/store-settings',
  asyncHandler(async (_req, res) => {
    const [row] = await db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 'settings-main'))
      .limit(1);

    const embCfg = await getEmbeddingConfig();
    if (!row?.config) {
      return sendSuccess(res, null);
    }

    const {
      embeddingSettings: _omitEmb,
      pricingProtection: _omitPp,
      aiVisionSettings: _omitAiVision,
      ...publicStoreConfig
    } = row.config;

    return sendSuccess(res, {
      ...publicStoreConfig,
      embeddingFeatures: {
        enabled: embCfg.enabled,
        semanticSearchEnabled: embCfg.enabled && embCfg.semanticSearchEnabled,
        visualSearchEnabled: embCfg.enabled && embCfg.visualSearchEnabled,
        recommendationsEnabled: embCfg.recommendationsEnabled,
      },
    });
  })
);

apiRouter.put(
  '/admin/store-settings',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const updates = req.body;
    if (!updates || typeof updates !== 'object') {
      return sendError(res, AppError.validation('Dados de configuração inválidos.'));
    }

    const updatedConfig = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(schema.storeSettings)
        .where(eq(schema.storeSettings.id, 'settings-main'))
        .limit(1);

      const current = row?.config;
      if (!current) {
        throw AppError.notFound('StoreSettings', 'settings-main');
      }

      const next: schema.StoreSettingsConfig = {
        ...current,
        storeName:
          updates.storeName !== undefined ? String(updates.storeName).trim() : current.storeName,
        storeSubtitle:
          updates.storeSubtitle !== undefined
            ? String(updates.storeSubtitle).trim()
            : current.storeSubtitle,
        storeTagline:
          updates.storeTagline !== undefined
            ? String(updates.storeTagline).trim()
            : current.storeTagline,
        freeShippingThresholdCents:
          updates.freeShippingThresholdCents !== undefined
            ? Math.max(0, Number(updates.freeShippingThresholdCents) || 0)
            : current.freeShippingThresholdCents,
        announcementBar: updates.announcementBar
          ? { ...current.announcementBar, ...updates.announcementBar }
          : current.announcementBar,
        contact: updates.contact ? { ...current.contact, ...updates.contact } : current.contact,
        heroBanners: Array.isArray(updates.heroBanners)
          ? updates.heroBanners.map((b: any, idx: number) => ({
              id: String(b.id || `banner-${idx + 1}`),
              title: String(b.title || 'Destaque Searchy'),
              subtitle: String(b.subtitle || 'Moda Autoral de Alta Qualidade'),
              tag: String(b.tag || 'DESTAQUE'),
              img: sanitizeImageUrl(
                b.img,
                '/src/assets/images/searchy_hero_collection_1796440651830.jpg'
              ),
              linkCategory: b.linkCategory ? String(b.linkCategory) : '',
              isActive: b.isActive !== undefined ? Boolean(b.isActive) : true,
            }))
          : current.heroBanners,
        embeddingSettings: current.embeddingSettings,
        pricingProtection: current.pricingProtection,
        aiVisionSettings: current.aiVisionSettings,
      };

      await tx
        .update(schema.storeSettings)
        .set({ config: next, updatedAt: new Date() })
        .where(eq(schema.storeSettings.id, 'settings-main'));

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'STORE_SETTINGS_UPDATED',
        'StoreSettings',
        'settings-main',
        current,
        next,
        req.ip
      );

      return next;
    });

    return sendSuccess(res, updatedConfig);
  })
);

// ==========================================
// 11. GESTÃO COMPLETA DE PRODUTOS (CRUD)
// ==========================================
apiRouter.get(
  '/admin/products',
  requireStaffOrScope(
    ['OWNER', 'EDITOR', 'OPERATOR'],
    ['catalog:read', 'catalog:write', 'live:prepare']
  ),
  asyncHandler(async (_req, res) => {
    const [allProducts, allCategories, allVariants, allImages, allInventory, allEmbeddings] = await Promise.all([
      db.select().from(schema.products).orderBy(desc(schema.products.createdAt)),
      db.select().from(schema.categories),
      db.select().from(schema.productVariants),
      db.select().from(schema.productImages).orderBy(schema.productImages.position),
      db.select().from(schema.inventory),
      db.select({
        productId: schema.productEmbeddings.productId,
        status: schema.productEmbeddings.status,
        errorMessage: schema.productEmbeddings.errorMessage,
        updatedAt: schema.productEmbeddings.updatedAt,
      }).from(schema.productEmbeddings),
    ]);

    const embeddingMap = new Map(allEmbeddings.map((e) => [e.productId, e]));

    const enriched = allProducts.map((product) => {
      const category = allCategories.find((c) => c.id === product.categoryId);
      const variants = allVariants.filter((v) => v.productId === product.id);
      const images = allImages.filter((img) => img.productId === product.id);
      const coverImage = images.find((img) => img.isCover)?.url || images[0]?.url || '';
      const emb = embeddingMap.get(product.id);

      const totalStock = variants.reduce((sum, v) => {
        const inv = allInventory.find((i) => i.variantId === v.id);
        return sum + (inv ? inv.totalQuantity : 0);
      }, 0);

      const minPrice =
        variants.length > 0 ? Math.min(...variants.map((v) => v.promoPriceCents || v.priceCents)) : 0;
      const maxPrice = variants.length > 0 ? Math.max(...variants.map((v) => v.priceCents)) : 0;

      return {
        ...product,
        categoryName: category?.name || 'Sem Categoria',
        coverImage,
        images,
        variants: variants.map((v) => {
          const inv = allInventory.find((i) => i.variantId === v.id);
          return {
            ...v,
            stock: inv ? inv.totalQuantity : 0,
            availableStock: inv ? Math.max(0, inv.totalQuantity - inv.reservedQuantity) : 0,
            priceFormatted: formatBRL(v.priceCents),
            promoPriceFormatted: v.promoPriceCents ? formatBRL(v.promoPriceCents) : null,
          };
        }),
        variantCount: variants.length,
        totalStock,
        minPriceFormatted: formatBRL(minPrice),
        maxPriceFormatted: formatBRL(maxPrice),
        embeddingStatus: emb?.status || 'PENDING',
        embeddingError: emb?.errorMessage || null,
      };
    });

    return sendSuccess(res, enriched);
  })
);

apiRouter.get(
  '/admin/embeddings/status',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const stats = await getEmbeddingCoverageStats();
    return sendSuccess(res, stats);
  })
);

const embeddingConfigPatchSchema = z.object({
  enabled: z.boolean().optional(),
  semanticSearchEnabled: z.boolean().optional(),
  visualSearchEnabled: z.boolean().optional(),
  recommendationsEnabled: z.boolean().optional(),
  useSavedVectorsInRecommendations: z.boolean().optional(),
  autoIndexOnSave: z.boolean().optional(),
  includeProductImageInIndex: z.boolean().optional(),
  outputDimensionality: z
    .coerce
    .number()
    .refine((v) => [256, 768, 1536, 3072].includes(v), 'Dimensão deve ser 256, 768, 1536 ou 3072.')
    .optional(),
  taskTypeMode: z.enum(['auto', 'semantic_similarity', 'none']).optional(),
  minSimilarityThreshold: z.coerce.number().min(0.15).max(0.75).optional(),
  lexicalBoostWeight: z.coerce.number().min(0).max(0.3).optional(),
  maxSemanticResults: z.coerce.number().int().min(4).max(24).optional(),
  maxVisualResults: z.coerce.number().int().min(2).max(16).optional(),
  recommendationsLimit: z.coerce.number().int().min(2).max(6).optional(),
  reindexDelayMs: z.coerce.number().int().min(150).max(2000).optional(),
  dailyRequestSoftLimit: z.coerce.number().int().min(20).max(1500).optional(),
  queryCacheTtlMinutes: z.coerce.number().int().min(5).max(1440).optional(),
  fallbackBehavior: z.enum(['keyword_and_vectors', 'keyword_only']).optional(),
  resetToDefaults: z.boolean().optional(),
});

apiRouter.put(
  '/admin/embeddings/config',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const parsed = embeddingConfigPatchSchema.parse(req.body || {});
    const payload = parsed.resetToDefaults ? FREE_TIER_DEFAULT_EMBEDDING_CONFIG : (parsed as any);
    const { previous, current } = await updateEmbeddingConfig(payload);

    await recordAuditEntry(
      db,
      req.authUser!.id,
      parsed.resetToDefaults ? 'EMBEDDING_CONFIG_RESET' : 'EMBEDDING_CONFIG_UPDATED',
      'EmbeddingConfig',
      'settings-main',
      previous,
      current,
      req.ip
    );

    const stats = await getEmbeddingCoverageStats();
    return sendSuccess(res, { config: current, stats });
  })
);

apiRouter.post(
  '/admin/embeddings/toggle',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const currentCfg = await getEmbeddingConfig();
    const targetEnabled =
      req.body?.enabled !== undefined ? Boolean(req.body.enabled) : !currentCfg.enabled;

    const { previous, current } = await updateEmbeddingConfig({ enabled: targetEnabled });

    await recordAuditEntry(
      db,
      req.authUser!.id,
      targetEnabled ? 'EMBEDDING_ENABLED' : 'EMBEDDING_DISABLED',
      'EmbeddingConfig',
      'settings-main',
      { enabled: previous.enabled },
      { enabled: current.enabled },
      req.ip
    );

    const stats = await getEmbeddingCoverageStats();
    return sendSuccess(res, { config: current, stats });
  })
);

apiRouter.post(
  '/admin/embeddings/reindex',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const force = Boolean(req.body?.force);
    const productId = req.body?.productId ? String(req.body.productId).trim() : null;

    if (productId) {
      const result = await indexProductEmbedding(productId, { force });
      const stats = await getEmbeddingCoverageStats();
      return sendSuccess(res, {
        totalProducts: 1,
        indexedCount: result.status === 'INDEXED' ? 1 : 0,
        skippedCount: result.status === 'SKIPPED' ? 1 : 0,
        failedCount: result.status === 'ERROR' ? 1 : 0,
        quotaExceeded: Boolean(result.quotaExceeded),
        disabled: result.status === 'DISABLED',
        lastError: result.status === 'ERROR' || result.status === 'DISABLED' ? result.message || null : null,
        stats,
      });
    }

    const summary = await reindexAllProducts({ force });
    const stats = await getEmbeddingCoverageStats();
    return sendSuccess(res, {
      ...summary,
      stats,
    });
  })
);

apiRouter.post(
  '/admin/embeddings/clear-cache',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const cleared = clearQueryVectorCache();
    await recordAuditEntry(
      db,
      req.authUser!.id,
      'EMBEDDING_CACHE_CLEARED',
      'EmbeddingCache',
      'memory',
      null,
      cleared,
      req.ip
    );
    const stats = await getEmbeddingCoverageStats();
    return sendSuccess(res, { ...cleared, stats });
  })
);

apiRouter.delete(
  '/admin/embeddings/vectors',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const result = await clearAllProductVectors();
    await recordAuditEntry(
      db,
      req.authUser!.id,
      'EMBEDDING_VECTORS_CLEARED',
      'ProductEmbeddings',
      'all',
      null,
      result,
      req.ip
    );
    const stats = await getEmbeddingCoverageStats();
    return sendSuccess(res, { ...result, stats });
  })
);

apiRouter.get(
  '/admin/usage/footprint',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const snapshot = await measureAppFootprint();
    return sendSuccess(res, snapshot);
  })
);

const usageBenchmarkSchema = z.object({
  simulatedSearches: z.coerce.number().int().min(10).max(500).optional().default(100),
  includeLiveApiProbe: z.boolean().optional().default(false),
});

apiRouter.post(
  '/admin/usage/benchmark',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = usageBenchmarkSchema.parse(req.body || {});
    if (
      parsed.includeLiveApiProbe &&
      req.authUser!.role !== 'OWNER' &&
      req.authUser!.role !== 'MANAGER' &&
      req.authUser!.role !== 'EDITOR'
    ) {
      return sendError(
        res,
        new AppError(
          'FORBIDDEN',
          'Apenas OWNER, MANAGER ou EDITOR podem disparar chamada real de teste à API Gemini.',
          403
        )
      );
    }

    const result = await runConsumptionBenchmark({
      simulatedSearches: parsed.simulatedSearches,
      includeLiveApiProbe: parsed.includeLiveApiProbe,
    });

    if (parsed.includeLiveApiProbe) {
      await recordAuditEntry(
        db,
        req.authUser!.id,
        'USAGE_LIVE_PROBE_EXECUTED',
        'UsageBenchmark',
        'gemini-embedding-2',
        null,
        {
          executed: result.liveProbe.executed,
          reason: result.liveProbe.reason,
          latencyMs: result.liveProbe.latencyMs,
        },
        req.ip
      );
    }

    return sendSuccess(res, result);
  })
);

apiRouter.post(
  '/admin/products',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'catalog:write'),
  asyncHandler(async (req, res) => {
    const {
      name,
      slug,
      categoryId,
      description = '',
      fabricDetails = '',
      careInstructions = '',
      isActive = true,
      images = [],
      variants = [],
    } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      return sendError(res, AppError.validation('Nome do produto é obrigatório.'));
    }

    const generatedSlug = slug && String(slug).trim() ? toSlug(String(slug)) : toSlug(name);
    const productId = `prod-${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date();

    const newProduct = await db.transaction(async (tx) => {
      const [firstCategory] = await tx.select().from(schema.categories).limit(1);
      const targetCatId = categoryId || firstCategory?.id || 'cat-1';

      const [inserted] = await tx
        .insert(schema.products)
        .values({
          id: productId,
          categoryId: targetCatId,
          name: name.trim(),
          slug: generatedSlug,
          description: String(description).trim(),
          fabricDetails: String(fabricDetails).trim(),
          careInstructions: String(careInstructions).trim(),
          isActive: Boolean(isActive),
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const validImages = Array.isArray(images)
        ? images.filter((img: any) => img?.url && isSafeImageUrl(String(img.url)))
        : [];

      if (validImages.length > 0) {
        await tx.insert(schema.productImages).values(
          validImages.map((img: any, idx: number) => ({
            id: `img-${crypto.randomUUID().slice(0, 8)}`,
            productId,
            variantId: null,
            url: String(img.url).trim(),
            altText: String(img.altText || inserted.name),
            position: idx + 1,
            isCover: img.isCover !== undefined ? Boolean(img.isCover) : idx === 0,
            isModelPhoto: true,
          }))
        );
      } else {
        await tx.insert(schema.productImages).values({
          id: `img-${crypto.randomUUID().slice(0, 8)}`,
          productId,
          variantId: null,
          url: '/src/assets/images/product_vestido_linho_1796440652245.jpg',
          altText: inserted.name,
          position: 1,
          isCover: true,
          isModelPhoto: true,
        });
      }

      const variantInputs =
        Array.isArray(variants) && variants.length > 0
          ? variants
          : ['P', 'M', 'G'].map((sz, idx) => ({
              size: sz,
              colorName: 'Terracota Natural',
              colorHex: '#C86D51',
              priceCents: 29900,
              promoPriceCents: null,
              stockQuantity: 10 + idx * 5,
            }));

      for (let idx = 0; idx < variantInputs.length; idx++) {
        const v = variantInputs[idx];
        const variantId = `var-${crypto.randomUUID().slice(0, 8)}`;
        const sku =
          v.sku ||
          `SKU-${generatedSlug.slice(0, 5).toUpperCase()}-${v.size || 'UN'}-${crypto
            .randomUUID()
            .slice(0, 4)
            .toUpperCase()}`;

        await tx.insert(schema.productVariants).values({
          id: variantId,
          productId,
          sku,
          colorName: v.colorName || 'Preto Clássico',
          colorHex: v.colorHex || '#171717',
          size: v.size || 'M',
          priceCents: Math.max(0, Number(v.priceCents) || 24900),
          promoPriceCents: v.promoPriceCents ? Math.max(0, Number(v.promoPriceCents)) : null,
          costPriceCents:
            v.costPriceCents !== undefined && v.costPriceCents !== null && v.costPriceCents !== ''
              ? Math.max(0, Number(v.costPriceCents))
              : null,
          minSalePriceCents:
            v.minSalePriceCents !== undefined &&
            v.minSalePriceCents !== null &&
            v.minSalePriceCents !== ''
              ? Math.max(0, Number(v.minSalePriceCents))
              : null,
          barcode: v.barcode || `789${Math.floor(1000000000 + Math.random() * 9000000000)}`,
          weightGrams: Number(v.weightGrams) || 350,
          heightCm: 5,
          widthCm: 25,
          depthCm: 35,
          isActive: true,
          createdAt: now,
        });

        await tx.insert(schema.inventory).values({
          id: `inv-${variantId}`,
          variantId,
          totalQuantity: Math.max(
            0,
            Number(v.stockQuantity !== undefined ? v.stockQuantity : v.stock ?? 15)
          ),
          reservedQuantity: 0,
          updatedAt: now,
        });
      }

      await recordAuditEntry(
        tx,
        getAuditActorId(req),
        'PRODUCT_CREATED',
        'Product',
        productId,
        null,
        inserted,
        req.ip,
        { ...extractAuditActorMeta(req), itemId: productId, outcome: 'SUCCESS' }
      );

      const preAudit = await runPreAuditGuard(tx, { filterProductId: productId });

      return { inserted, preAudit: preAudit.report };
    });

    void getEmbeddingConfig()
      .then((cfg) => {
        if (cfg.enabled && cfg.autoIndexOnSave) {
          return indexProductEmbedding(newProduct.inserted.id, { configOverride: cfg });
        }
        return null;
      })
      .catch((err) => {
        console.error('[EMBEDDING AUTO-INDEX CREATE]', newProduct.inserted.id, err);
      });

    return sendSuccess(
      res,
      { ...newProduct.inserted, preAudit: newProduct.preAudit },
      201
    );
  })
);

const BULK_TEST_MARKER = '[LOTE-TESTE-LIVE]';

const bulkImportItemSchema = z.object({
  name: z.string().trim().min(2).max(120),
  categoryId: z.string().trim().min(1).max(80).optional(),
  imageUrl: z.string().trim().min(1).max(600),
  description: z.string().trim().max(500).optional().default(''),
  fabricDetails: z.string().trim().max(240).optional().default('Tecido premium • Lote catálogo'),
  colorName: z.string().trim().min(1).max(40).optional().default('Natural'),
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional()
    .default('#27272A'),
  priceCents: z.coerce.number().int().min(100).max(50000000),
  promoPriceCents: z.coerce.number().int().min(100).max(50000000).nullable().optional(),
  costPriceCents: z.coerce.number().int().min(0).max(50000000).nullable().optional(),
  sizes: z.array(z.string().trim().min(1).max(12)).min(1).max(6).optional().default(['P', 'M', 'G']),
  stockPerSize: z.coerce.number().int().min(0).max(9999).optional().default(12),
  isTestBatch: z.boolean().optional().default(true),
});

const bulkImportBodySchema = z.object({
  items: z.array(bulkImportItemSchema).min(1).max(25),
});

apiRouter.post(
  '/admin/products/bulk-import',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'catalog:write'),
  asyncHandler(async (req, res) => {
    const parsed = bulkImportBodySchema.parse(req.body);
    const now = new Date();

    const createdProducts = await db.transaction(async (tx) => {
      const allCategories = await tx.select().from(schema.categories);
      const validCatIds = new Set(allCategories.map((c) => c.id));
      const fallbackCatId = allCategories[0]?.id || 'cat-1';

      const created: Array<{ id: string; name: string; slug: string; imageUrl: string }> = [];

      for (const item of parsed.items) {
        if (!isSafeImageUrl(item.imageUrl)) {
          throw AppError.validation(`URL de imagem inválida para "${item.name}".`);
        }

        const productId = `prod-${crypto.randomUUID().slice(0, 8)}`;
        const uniqueSuffix = crypto.randomUUID().slice(0, 4);
        const generatedSlug = `${toSlug(item.name).slice(0, 60)}-${uniqueSuffix}`;
        const targetCatId =
          item.categoryId && validCatIds.has(item.categoryId)
            ? item.categoryId
            : fallbackCatId;

        const safePromo =
          item.promoPriceCents && item.promoPriceCents < item.priceCents
            ? item.promoPriceCents
            : null;

        const careNote = item.isTestBatch
          ? `${BULK_TEST_MARKER} Lavagem delicada à mão.`
          : 'Lavagem delicada à mão.';

        const [inserted] = await tx
          .insert(schema.products)
          .values({
            id: productId,
            categoryId: targetCatId,
            name: item.name,
            slug: generatedSlug,
            description:
              item.description ||
              `${item.name} — peça preparada para apresentação em Live Commerce Searchy.`,
            fabricDetails: item.fabricDetails,
            careInstructions: careNote,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        await tx.insert(schema.productImages).values({
          id: `img-${crypto.randomUUID().slice(0, 8)}`,
          productId,
          variantId: null,
          url: item.imageUrl,
          altText: inserted.name,
          position: 1,
          isCover: true,
          isModelPhoto: true,
        });

        for (const sz of item.sizes) {
          const variantId = `var-${crypto.randomUUID().slice(0, 8)}`;
          const sku = `LIVE-${generatedSlug.slice(0, 5).toUpperCase()}-${sz.toUpperCase()}-${crypto
            .randomUUID()
            .slice(0, 4)
            .toUpperCase()}`;

          await tx.insert(schema.productVariants).values({
            id: variantId,
            productId,
            sku,
            colorName: item.colorName,
            colorHex: item.colorHex,
            size: sz,
            priceCents: item.priceCents,
            promoPriceCents: safePromo,
            costPriceCents: item.costPriceCents ?? null,
            minSalePriceCents: null,
            barcode: `789${Math.floor(1000000000 + Math.random() * 9000000000)}`,
            weightGrams: 350,
            heightCm: 5,
            widthCm: 25,
            depthCm: 35,
            isActive: true,
            createdAt: now,
          });

          await tx.insert(schema.inventory).values({
            id: `inv-${variantId}`,
            variantId,
            totalQuantity: item.stockPerSize,
            reservedQuantity: 0,
            updatedAt: now,
          });
        }

        created.push({
          id: inserted.id,
          name: inserted.name,
          slug: inserted.slug,
          imageUrl: item.imageUrl,
        });
      }

      await recordAuditEntry(
        tx,
        getAuditActorId(req),
        'PRODUCTS_BULK_IMPORTED',
        'Product',
        `batch-${Date.now()}`,
        null,
        { count: created.length },
        req.ip,
        { ...extractAuditActorMeta(req), outcome: 'SUCCESS' }
      );

      return created;
    });

    return sendSuccess(res, { count: createdProducts.length, products: createdProducts }, 201);
  })
);

apiRouter.delete(
  '/admin/products/bulk-cleanup-demo',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const result = await db.transaction(async (tx) => {
      const allProds = await tx
        .select({ id: schema.products.id, careInstructions: schema.products.careInstructions })
        .from(schema.products);

      const testProductIds = allProds
        .filter((p) => (p.careInstructions || '').includes(BULK_TEST_MARKER))
        .map((p) => p.id);

      if (testProductIds.length === 0) {
        return { deletedCount: 0, skippedWithOrdersCount: 0 };
      }

      const testVariants = await tx
        .select({ id: schema.productVariants.id, productId: schema.productVariants.productId })
        .from(schema.productVariants)
        .where(inArray(schema.productVariants.productId, testProductIds));

      const testVariantIds = testVariants.map((v) => v.id);
      const referencedProductIds = new Set<string>();

      if (testVariantIds.length > 0) {
        const usedOrderItems = await tx
          .select({ variantId: schema.orderItems.variantId })
          .from(schema.orderItems)
          .where(inArray(schema.orderItems.variantId, testVariantIds));

        const usedVariantSet = new Set(usedOrderItems.map((oi) => oi.variantId));
        for (const v of testVariants) {
          if (usedVariantSet.has(v.id)) {
            referencedProductIds.add(v.productId);
          }
        }
      }

      const deletableProductIds = testProductIds.filter((id) => !referencedProductIds.has(id));
      if (deletableProductIds.length > 0) {
        const deletableVariantIds = testVariants
          .filter((v) => deletableProductIds.includes(v.productId))
          .map((v) => v.id);

        if (deletableVariantIds.length > 0) {
          await tx
            .delete(schema.inventory)
            .where(inArray(schema.inventory.variantId, deletableVariantIds));
          await tx
            .delete(schema.productVariants)
            .where(inArray(schema.productVariants.id, deletableVariantIds));
        }

        await tx
          .delete(schema.productImages)
          .where(inArray(schema.productImages.productId, deletableProductIds));

        await tx
          .delete(schema.products)
          .where(inArray(schema.products.id, deletableProductIds));
      }

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'PRODUCTS_BULK_DEMO_CLEANED',
        'Product',
        'bulk-cleanup-demo',
        null,
        {
          deletedCount: deletableProductIds.length,
          skippedWithOrdersCount: referencedProductIds.size,
        },
        req.ip
      );

      return {
        deletedCount: deletableProductIds.length,
        skippedWithOrdersCount: referencedProductIds.size,
      };
    });

    return sendSuccess(res, result);
  })
);

apiRouter.put(
  '/admin/products/:id',
  requireStaffOrScope(['OWNER', 'EDITOR'], 'catalog:write'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const {
      name,
      slug,
      categoryId,
      description,
      fabricDetails,
      careInstructions,
      isActive,
      images,
      variants,
    } = req.body;

    const updatedProduct = await db.transaction(async (tx) => {
      const [product] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, id))
        .limit(1);

      if (!product) {
        throw AppError.notFound('Produto', id);
      }

      const now = new Date();
      const [saved] = await tx
        .update(schema.products)
        .set({
          name: name !== undefined ? String(name).trim() : product.name,
          slug: slug !== undefined ? toSlug(String(slug)) : product.slug,
          categoryId: categoryId !== undefined ? categoryId : product.categoryId,
          description: description !== undefined ? String(description).trim() : product.description,
          fabricDetails:
            fabricDetails !== undefined ? String(fabricDetails).trim() : product.fabricDetails,
          careInstructions:
            careInstructions !== undefined
              ? String(careInstructions).trim()
              : product.careInstructions,
          isActive: isActive !== undefined ? Boolean(isActive) : product.isActive,
          updatedAt: now,
        })
        .where(eq(schema.products.id, id))
        .returning();

      if (Array.isArray(images)) {
        await tx.delete(schema.productImages).where(eq(schema.productImages.productId, id));
        const validImages = images.filter((img: any) => img?.url && isSafeImageUrl(String(img.url)));
        if (validImages.length > 0) {
          await tx.insert(schema.productImages).values(
            validImages.map((img: any, idx: number) => ({
              id: img.id || `img-${crypto.randomUUID().slice(0, 8)}`,
              productId: id,
              variantId: null,
              url: String(img.url).trim(),
              altText: String(img.altText || saved.name),
              position: idx + 1,
              isCover: img.isCover !== undefined ? Boolean(img.isCover) : idx === 0,
              isModelPhoto: true,
            }))
          );
        }
      }

      if (Array.isArray(variants)) {
        const existingVariants = await tx
          .select()
          .from(schema.productVariants)
          .where(eq(schema.productVariants.productId, id));

        for (const v of variants) {
          if (v.id && existingVariants.some((ev) => ev.id === v.id)) {
            await tx
              .update(schema.productVariants)
              .set({
                colorName: v.colorName,
                colorHex: v.colorHex,
                size: v.size,
                sku: v.sku,
                priceCents: v.priceCents !== undefined ? Number(v.priceCents) : undefined,
                promoPriceCents:
                  v.promoPriceCents !== undefined
                    ? v.promoPriceCents
                      ? Number(v.promoPriceCents)
                      : null
                    : undefined,
                costPriceCents:
                  v.costPriceCents !== undefined
                    ? v.costPriceCents !== null && v.costPriceCents !== ''
                      ? Math.max(0, Number(v.costPriceCents))
                      : null
                    : undefined,
                minSalePriceCents:
                  v.minSalePriceCents !== undefined
                    ? v.minSalePriceCents !== null && v.minSalePriceCents !== ''
                      ? Math.max(0, Number(v.minSalePriceCents))
                      : null
                    : undefined,
                isActive: v.isActive !== undefined ? Boolean(v.isActive) : undefined,
              })
              .where(eq(schema.productVariants.id, v.id));

            if (v.stock !== undefined || v.stockQuantity !== undefined) {
              const targetQty = Math.max(0, Number(v.stock !== undefined ? v.stock : v.stockQuantity));
              const [currentInv] = await tx
                .select()
                .from(schema.inventory)
                .where(eq(schema.inventory.variantId, v.id))
                .limit(1);

              const [updatedInv] = await tx
                .update(schema.inventory)
                .set({
                  totalQuantity: sql`GREATEST(${schema.inventory.reservedQuantity}, ${targetQty})`,
                  updatedAt: now,
                })
                .where(eq(schema.inventory.variantId, v.id))
                .returning();

              if (currentInv && updatedInv && updatedInv.totalQuantity !== currentInv.totalQuantity) {
                const delta = updatedInv.totalQuantity - currentInv.totalQuantity;
                await tx.insert(schema.inventoryMovements).values({
                  id: `mov-${crypto.randomUUID().slice(0, 10)}`,
                  variantId: v.id,
                  productId: id,
                  type: delta > 0 ? 'ENTRY' : 'EXIT',
                  quantityDelta: delta,
                  previousTotal: currentInv.totalQuantity,
                  newTotal: updatedInv.totalQuantity,
                  reason: 'Edição na ficha do produto',
                  actorId: req.authUser?.id || null,
                  createdAt: now,
                });
              }
            }
          } else {
            const newVarId = `var-${crypto.randomUUID().slice(0, 8)}`;
            await tx.insert(schema.productVariants).values({
              id: newVarId,
              productId: id,
              sku:
                v.sku ||
                `SKU-${saved.slug.slice(0, 5).toUpperCase()}-${v.size || 'UN'}-${crypto
                  .randomUUID()
                  .slice(0, 4)
                  .toUpperCase()}`,
              colorName: v.colorName || 'Padrão',
              colorHex: v.colorHex || '#171717',
              size: v.size || 'M',
              priceCents: Number(v.priceCents) || 24900,
              promoPriceCents: v.promoPriceCents ? Number(v.promoPriceCents) : null,
              costPriceCents:
                v.costPriceCents !== undefined && v.costPriceCents !== null && v.costPriceCents !== ''
                  ? Math.max(0, Number(v.costPriceCents))
                  : null,
              minSalePriceCents:
                v.minSalePriceCents !== undefined &&
                v.minSalePriceCents !== null &&
                v.minSalePriceCents !== ''
                  ? Math.max(0, Number(v.minSalePriceCents))
                  : null,
              barcode: `789${Math.floor(1000000000 + Math.random() * 9000000000)}`,
              weightGrams: 350,
              heightCm: 5,
              widthCm: 25,
              depthCm: 35,
              isActive: true,
              createdAt: now,
            });
            const initQty = Math.max(0, Number(v.stock !== undefined ? v.stock : v.stockQuantity || 10));
            await tx.insert(schema.inventory).values({
              id: `inv-${newVarId}`,
              variantId: newVarId,
              totalQuantity: initQty,
              reservedQuantity: 0,
              updatedAt: now,
            });
            await tx.insert(schema.inventoryMovements).values({
              id: `mov-${crypto.randomUUID().slice(0, 10)}`,
              variantId: newVarId,
              productId: id,
              type: 'ENTRY',
              quantityDelta: initQty,
              previousTotal: 0,
              newTotal: initQty,
              reason: 'Nova variante adicionada ao produto',
              actorId: req.authUser?.id || null,
              createdAt: now,
            });
          }
        }
      }

      await recordAuditEntry(
        tx,
        getAuditActorId(req),
        'PRODUCT_UPDATED',
        'Product',
        id,
        product,
        saved,
        req.ip,
        { ...extractAuditActorMeta(req), itemId: id, outcome: 'SUCCESS' }
      );

      const preAudit = await runPreAuditGuard(tx, { filterProductId: id });

      return { saved, preAudit: preAudit.report };
    });

    void getEmbeddingConfig()
      .then((cfg) => {
        if (cfg.enabled && cfg.autoIndexOnSave) {
          return indexProductEmbedding(updatedProduct.saved.id, { configOverride: cfg });
        }
        return null;
      })
      .catch((err) => {
        console.error('[EMBEDDING AUTO-INDEX UPDATE]', updatedProduct.saved.id, err);
      });

    return sendSuccess(res, { ...updatedProduct.saved, preAudit: updatedProduct.preAudit });
  })
);

apiRouter.patch(
  '/admin/products/:id/toggle',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [product] = await db
      .select()
      .from(schema.products)
      .where(eq(schema.products.id, id))
      .limit(1);

    if (!product) return sendError(res, AppError.notFound('Produto', id));

    const [updated] = await db
      .update(schema.products)
      .set({ isActive: !product.isActive, updatedAt: new Date() })
      .where(eq(schema.products.id, id))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'PRODUCT_TOGGLED',
      'Product',
      id,
      { isActive: product.isActive },
      { isActive: updated.isActive },
      req.ip
    );

    return sendSuccess(res, { id: updated.id, isActive: updated.isActive });
  })
);

apiRouter.delete(
  '/admin/products/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [deleted] = await db
      .delete(schema.products)
      .where(eq(schema.products.id, id))
      .returning();

    if (!deleted) return sendError(res, AppError.notFound('Produto', id));

    await recordAuditEntry(db, req.authUser!.id, 'PRODUCT_DELETED', 'Product', id, deleted, null, req.ip);
    return sendSuccess(res, { id, deleted: true });
  })
);

apiRouter.post(
  '/admin/products/:id/duplicate',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const sourceId = String(req.params.id);
    const duplicated = await db.transaction(async (tx) => {
      const [source] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, sourceId))
        .limit(1);

      if (!source) throw AppError.notFound('Produto', sourceId);

      const [sourceImages, sourceVariants] = await Promise.all([
        tx
          .select()
          .from(schema.productImages)
          .where(eq(schema.productImages.productId, sourceId))
          .orderBy(schema.productImages.position),
        tx.select().from(schema.productVariants).where(eq(schema.productVariants.productId, sourceId)),
      ]);

      const now = new Date();
      const suffix = crypto.randomUUID().slice(0, 6);
      const newProductId = `prod-${crypto.randomUUID().slice(0, 8)}`;
      const newSlug = `${source.slug}-copia-${suffix}`;

      const [inserted] = await tx
        .insert(schema.products)
        .values({
          id: newProductId,
          categoryId: source.categoryId,
          name: `${source.name} (Cópia)`,
          slug: newSlug,
          description: source.description,
          fabricDetails: source.fabricDetails,
          careInstructions: source.careInstructions,
          isActive: false,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      if (sourceImages.length > 0) {
        await tx.insert(schema.productImages).values(
          sourceImages.map((im) => ({
            id: `img-${crypto.randomUUID().slice(0, 8)}`,
            productId: newProductId,
            variantId: null,
            url: im.url,
            altText: im.altText,
            position: im.position,
            isCover: im.isCover,
            isModelPhoto: im.isModelPhoto,
          }))
        );
      }

      for (const v of sourceVariants) {
        const newVarId = `var-${crypto.randomUUID().slice(0, 8)}`;
        const newSku = `${v.sku}-CP${suffix.slice(0, 3).toUpperCase()}`;
        await tx.insert(schema.productVariants).values({
          id: newVarId,
          productId: newProductId,
          sku: newSku,
          colorName: v.colorName,
          colorHex: v.colorHex,
          size: v.size,
          priceCents: v.priceCents,
          promoPriceCents: v.promoPriceCents,
          barcode: '',
          weightGrams: v.weightGrams,
          heightCm: v.heightCm,
          widthCm: v.widthCm,
          depthCm: v.depthCm,
          isActive: v.isActive,
          createdAt: now,
        });
        await tx.insert(schema.inventory).values({
          id: `inv-${newVarId}`,
          variantId: newVarId,
          totalQuantity: 0,
          reservedQuantity: 0,
          updatedAt: now,
        });
      }

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'PRODUCT_DUPLICATED',
        'Product',
        newProductId,
        { sourceId },
        { id: newProductId, slug: newSlug },
        req.ip
      );

      return inserted;
    });

    void getEmbeddingConfig()
      .then((cfg) => {
        if (cfg.enabled && cfg.autoIndexOnSave) {
          return indexProductEmbedding(duplicated.id, { configOverride: cfg });
        }
        return null;
      })
      .catch((err) => {
        console.error('[EMBEDDING AUTO-INDEX DUPLICATE]', duplicated.id, err);
      });

    return sendSuccess(res, duplicated, 201);
  })
);

apiRouter.get(
  '/admin/products/export/csv',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const [allProducts, allCategories, allVariants, allInventory] = await Promise.all([
      db.select().from(schema.products).orderBy(schema.products.name),
      db.select().from(schema.categories),
      db.select().from(schema.productVariants),
      db.select().from(schema.inventory),
    ]);

    const headers = [
      'Produto ID',
      'Nome',
      'Slug',
      'Categoria',
      'Status',
      'SKU',
      'Cor',
      'Hex',
      'Tamanho',
      'Preço (BRL)',
      'Preço Promo (BRL)',
      'Estoque Total',
      'Reservado',
      'Disponível',
    ];

    const lines: string[] = [headers.map(escapeCsvCell).join(';')];

    for (const prod of allProducts) {
      const cat = allCategories.find((c) => c.id === prod.categoryId);
      const variants = allVariants.filter((v) => v.productId === prod.id);

      for (const v of variants) {
        const inv = allInventory.find((i) => i.variantId === v.id);
        const total = inv?.totalQuantity ?? 0;
        const reserved = inv?.reservedQuantity ?? 0;
        const available = Math.max(0, total - reserved);

        lines.push(
          [
            prod.id,
            prod.name,
            prod.slug,
            cat?.name || '',
            prod.isActive ? 'PUBLICADO' : 'OCULTO',
            v.sku,
            v.colorName,
            v.colorHex,
            v.size,
            (v.priceCents / 100).toFixed(2),
            v.promoPriceCents ? (v.promoPriceCents / 100).toFixed(2) : '',
            total,
            reserved,
            available,
          ]
            .map(escapeCsvCell)
            .join(';')
        );
      }
    }

    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="catalogo-searchy-skus.csv"');
    return res.status(200).send(csvContent);
  })
);

// ==========================================
// 12. GESTÃO DE CATEGORIAS / TIPOS (CRUD)
// ==========================================
apiRouter.get(
  '/admin/categories',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const [allCats, allProds] = await Promise.all([
      db.select().from(schema.categories).orderBy(schema.categories.position),
      db.select({ id: schema.products.id, categoryId: schema.products.categoryId }).from(schema.products),
    ]);

    const enriched = allCats.map((c) => ({
      ...c,
      productCount: allProds.filter((p) => p.categoryId === c.id).length,
    }));

    return sendSuccess(res, enriched);
  })
);

apiRouter.post(
  '/admin/categories',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const { name, slug, description = '', imageUrl = '', position, isActive = true } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return sendError(res, AppError.validation('Nome da categoria é obrigatório.'));
    }

    const generatedSlug = slug && String(slug).trim() ? toSlug(String(slug)) : toSlug(name);
    const allCats = await db.select({ id: schema.categories.id }).from(schema.categories);

    const [newCategory] = await db
      .insert(schema.categories)
      .values({
        id: `cat-${crypto.randomUUID().slice(0, 8)}`,
        parentId: null,
        name: name.trim(),
        slug: generatedSlug,
        description: String(description).trim(),
        imageUrl: sanitizeImageUrl(
          imageUrl,
          '/src/assets/images/product_vestido_linho_1796440652245.jpg'
        ),
        position: Number(position) || allCats.length + 1,
        isActive: Boolean(isActive),
        createdAt: new Date(),
        sizeChartTemplate: {
          title: `Guia de Medidas — ${name.trim()}`,
          instructions: 'Meça rente ao corpo sem apertar. Medidas em centímetros (cm).',
          columns: ['Tamanho', 'Busto (cm)', 'Cintura (cm)', 'Quadril (cm)'],
          rows: [
            { size: 'P', 'Busto (cm)': '84 - 88', 'Cintura (cm)': '64 - 68', 'Quadril (cm)': '94 - 98' },
            { size: 'M', 'Busto (cm)': '88 - 94', 'Cintura (cm)': '68 - 74', 'Quadril (cm)': '98 - 104' },
            { size: 'G', 'Busto (cm)': '94 - 100', 'Cintura (cm)': '74 - 80', 'Quadril (cm)': '104 - 110' },
          ],
        },
      })
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'CATEGORY_CREATED',
      'Category',
      newCategory.id,
      null,
      newCategory,
      req.ip
    );
    return sendSuccess(res, newCategory, 201);
  })
);

apiRouter.put(
  '/admin/categories/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [category] = await db
      .select()
      .from(schema.categories)
      .where(eq(schema.categories.id, id))
      .limit(1);

    if (!category) return sendError(res, AppError.notFound('Categoria', id));

    const { name, slug, description, imageUrl, position, isActive } = req.body;

    const [updated] = await db
      .update(schema.categories)
      .set({
        name: name !== undefined ? String(name).trim() : category.name,
        slug: slug !== undefined ? toSlug(String(slug)) : category.slug,
        description: description !== undefined ? String(description).trim() : category.description,
        imageUrl:
          imageUrl !== undefined
            ? sanitizeImageUrl(String(imageUrl), category.imageUrl)
            : category.imageUrl,
        position: position !== undefined ? Number(position) : category.position,
        isActive: isActive !== undefined ? Boolean(isActive) : category.isActive,
      })
      .where(eq(schema.categories.id, id))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'CATEGORY_UPDATED',
      'Category',
      id,
      category,
      updated,
      req.ip
    );
    return sendSuccess(res, updated);
  })
);

apiRouter.delete(
  '/admin/categories/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const linkedProducts = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(eq(schema.products.categoryId, id))
      .limit(1);

    if (linkedProducts.length > 0) {
      return sendError(
        res,
        AppError.validation(
          'Não é possível excluir esta categoria porque existem produtos associados a ela.'
        )
      );
    }

    const [deleted] = await db
      .delete(schema.categories)
      .where(eq(schema.categories.id, id))
      .returning();

    if (!deleted) return sendError(res, AppError.notFound('Categoria', id));

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'CATEGORY_DELETED',
      'Category',
      id,
      deleted,
      null,
      req.ip
    );
    return sendSuccess(res, { id, deleted: true });
  })
);

// ==========================================
// 13. GESTÃO DE CUPONS DE DESCONTO (CRUD)
// ==========================================
apiRouter.get(
  '/admin/coupons',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (_req, res) => {
    const rows = await db.select().from(schema.coupons).orderBy(desc(schema.coupons.createdAt));
    return sendSuccess(res, rows);
  })
);

apiRouter.post(
  '/admin/coupons',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const {
      code,
      discountType = 'PERCENT',
      discountValue,
      minOrderCents = 0,
      maxDiscountCents,
      allowWithPromo = false,
      allowInLive = false,
      isActive = true,
    } = req.body;

    if (!code || typeof code !== 'string' || !code.trim()) {
      return sendError(res, AppError.validation('Código de cupom é obrigatório.'));
    }

    const normalized = code.trim().toUpperCase();
    const existing = await db
      .select({ id: schema.coupons.id })
      .from(schema.coupons)
      .where(eq(schema.coupons.code, normalized))
      .limit(1);

    if (existing.length > 0) {
      return sendError(res, AppError.validation('Já existe um cupom com este código.'));
    }

    const createdResult = await db.transaction(async (tx) => {
      const [newCoupon] = await tx
        .insert(schema.coupons)
        .values({
          id: `coup-${crypto.randomUUID().slice(0, 8)}`,
          code: normalized,
          discountType: discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
          discountValue: Math.max(1, Number(discountValue) || 10),
          minOrderCents: Math.max(0, Number(minOrderCents) || 0),
          maxDiscountCents: maxDiscountCents ? Number(maxDiscountCents) : null,
          totalUsageLimit: null,
          usageCount: 0,
          perUserLimit: 1,
          startsAt: new Date(),
          expiresAt: null,
          allowWithPromo: Boolean(allowWithPromo),
          allowInLive: Boolean(allowInLive),
          isActive: Boolean(isActive),
          createdAt: new Date(),
        })
        .returning();

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'COUPON_CREATED',
        'Coupon',
        newCoupon.id,
        null,
        newCoupon,
        req.ip
      );

      const preAudit = await runPreAuditGuard(tx, { filterCouponId: newCoupon.id });
      return { newCoupon, preAudit: preAudit.report };
    });

    return sendSuccess(
      res,
      { ...createdResult.newCoupon, preAudit: createdResult.preAudit },
      201
    );
  })
);

apiRouter.put(
  '/admin/coupons/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const {
      code,
      discountType,
      discountValue,
      minOrderCents,
      maxDiscountCents,
      allowWithPromo,
      allowInLive,
      isActive,
    } = req.body;

    const updatedResult = await db.transaction(async (tx) => {
      const [coupon] = await tx
        .select()
        .from(schema.coupons)
        .where(eq(schema.coupons.id, id))
        .limit(1);

      if (!coupon) throw AppError.notFound('Cupom', id);

      const [updated] = await tx
        .update(schema.coupons)
        .set({
          code: code !== undefined ? String(code).trim().toUpperCase() : coupon.code,
          discountType:
            discountType !== undefined
              ? discountType === 'FIXED'
                ? 'FIXED'
                : 'PERCENT'
              : coupon.discountType,
          discountValue:
            discountValue !== undefined ? Math.max(1, Number(discountValue)) : coupon.discountValue,
          minOrderCents:
            minOrderCents !== undefined ? Math.max(0, Number(minOrderCents)) : coupon.minOrderCents,
          maxDiscountCents:
            maxDiscountCents !== undefined
              ? maxDiscountCents
                ? Number(maxDiscountCents)
                : null
              : coupon.maxDiscountCents,
          allowWithPromo:
            allowWithPromo !== undefined ? Boolean(allowWithPromo) : coupon.allowWithPromo,
          allowInLive: allowInLive !== undefined ? Boolean(allowInLive) : coupon.allowInLive,
          isActive: isActive !== undefined ? Boolean(isActive) : coupon.isActive,
        })
        .where(eq(schema.coupons.id, id))
        .returning();

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'COUPON_UPDATED',
        'Coupon',
        id,
        coupon,
        updated,
        req.ip
      );

      const preAudit = await runPreAuditGuard(tx, { filterCouponId: id });
      return { updated, preAudit: preAudit.report };
    });

    return sendSuccess(res, { ...updatedResult.updated, preAudit: updatedResult.preAudit });
  })
);

apiRouter.delete(
  '/admin/coupons/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [deleted] = await db
      .delete(schema.coupons)
      .where(eq(schema.coupons.id, id))
      .returning();

    if (!deleted) return sendError(res, AppError.notFound('Cupom', id));

    await recordAuditEntry(db, req.authUser!.id, 'COUPON_DELETED', 'Coupon', id, deleted, null, req.ip);
    return sendSuccess(res, { id, deleted: true });
  })
);

// ==========================================
// 14. GESTÃO DE PEDIDOS & LOGÍSTICA
// ==========================================
apiRouter.get(
  '/admin/orders',
  requireRole('OWNER', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const [allOrders, allItems, allPayments, allUsers] = await Promise.all([
      db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)),
      db.select().from(schema.orderItems),
      db.select().from(schema.payments),
      db
        .select({
          id: schema.users.id,
          name: schema.users.name,
          email: schema.users.email,
        })
        .from(schema.users),
    ]);

    const enriched = allOrders.map((order) => {
      const items = allItems.filter((i) => i.orderId === order.id);
      const payment = allPayments.find((p) => p.orderId === order.id);
      const user = allUsers.find((u) => u.id === order.userId);
      return {
        ...order,
        customerName: order.shippingAddress?.recipientName || user?.name || 'Cliente Searchy',
        customerEmail: user?.email || order.guestEmail || 'cliente@searchygrubert.com.br',
        totalFormatted: formatBRL(order.totalCents),
        subtotalFormatted: formatBRL(order.subtotalCents),
        discountFormatted: formatBRL(order.discountCents),
        shippingFormatted: formatBRL(order.shippingCents),
        itemsCount: items.reduce((sum, it) => sum + it.quantity, 0),
        items: items.map((it) => ({
          ...it,
          unitPriceFormatted: formatBRL(it.unitPriceCents),
          totalFormatted: formatBRL(it.totalCents),
        })),
        payment: payment || null,
      };
    });

    return sendSuccess(res, enriched);
  })
);

const orderStatusUpdateSchema = z.object({
  orderStatus: z
    .enum(['PENDING_PAYMENT', 'CONFIRMED', 'PROCESSING', 'COMPLETED', 'CANCELLED'])
    .optional(),
  paymentStatus: z
    .enum(['PENDING', 'PAID', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'])
    .optional(),
  fulfillmentStatus: z.enum(['PENDING', 'PACKING', 'SHIPPED', 'DELIVERED']).optional(),
});

apiRouter.patch(
  '/admin/orders/:id/status',
  requireRole('OWNER', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const parsed = orderStatusUpdateSchema.parse(req.body);

    const updated = await db.transaction(async (tx) => {
      const [order] = await tx
        .select()
        .from(schema.orders)
        .where(sql`${schema.orders.id} = ${id} OR ${schema.orders.displayId} = ${id}`)
        .limit(1);

      if (!order) throw AppError.notFound('Pedido', id);

      const now = new Date();
      const [saved] = await tx
        .update(schema.orders)
        .set({
          orderStatus: parsed.orderStatus ?? order.orderStatus,
          paymentStatus: parsed.paymentStatus ?? order.paymentStatus,
          fulfillmentStatus: parsed.fulfillmentStatus ?? order.fulfillmentStatus,
          updatedAt: now,
        })
        .where(eq(schema.orders.id, order.id))
        .returning();

      if (parsed.paymentStatus) {
        await tx
          .update(schema.payments)
          .set({
            status: parsed.paymentStatus === 'PARTIALLY_REFUNDED' ? 'REFUNDED' : parsed.paymentStatus,
          })
          .where(eq(schema.payments.orderId, order.id));
      }

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'ORDER_STATUS_CHANGED',
        'Order',
        order.id,
        {
          orderStatus: order.orderStatus,
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
        },
        {
          orderStatus: saved.orderStatus,
          paymentStatus: saved.paymentStatus,
          fulfillmentStatus: saved.fulfillmentStatus,
        },
        req.ip
      );

      return saved;
    });

    return sendSuccess(res, updated);
  })
);

// ==========================================
// 15. EQUIPE, PAPÉIS (RBAC) & AUDITORIA (APENAS PROPRIETÁRIO)
// ==========================================
apiRouter.get(
  '/admin/users',
  requireRole('OWNER'),
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        isActive: schema.users.isActive,
        ownerClaimed: schema.users.ownerClaimed,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .orderBy(desc(schema.users.createdAt));

    return sendSuccess(res, rows);
  })
);

const createStaffSchema = z.object({
  name: z.string().trim().min(2, 'Nome obrigatório.'),
  email: z.string().trim().email('E-mail inválido.'),
  password: z.string().min(6, 'Senha deve ter pelo menos 6 caracteres.'),
  role: z.enum(['OWNER', 'MANAGER', 'EDITOR', 'OPERATOR', 'CUSTOMER']),
});

apiRouter.post(
  '/admin/users',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const parsed = createStaffSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const existing = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, normalizedEmail))
      .limit(1);

    if (existing.length > 0) {
      return sendError(
        res,
        new AppError('EMAIL_IN_USE', 'Já existe um usuário com este e-mail.', 409)
      );
    }

    const now = new Date();
    const [created] = await db
      .insert(schema.users)
      .values({
        id: `u-staff-${crypto.randomUUID().slice(0, 8)}`,
        name: parsed.name,
        email: normalizedEmail,
        passwordHash: hashPassword(parsed.password),
        cpf: '',
        phone: '',
        role: parsed.role,
        ownerClaimed: parsed.role === 'OWNER',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        isActive: schema.users.isActive,
        createdAt: schema.users.createdAt,
      });

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'USER_CREATED_BY_OWNER',
      'User',
      created.id,
      null,
      { email: created.email, role: created.role },
      req.ip
    );

    return sendSuccess(res, created, 201);
  })
);

const updateRoleSchema = z.object({
  role: z.enum(['OWNER', 'MANAGER', 'EDITOR', 'OPERATOR', 'CUSTOMER']).optional(),
  isActive: z.boolean().optional(),
});

apiRouter.patch(
  '/admin/users/:id/role',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const targetId = String(req.params.id);
    const parsed = updateRoleSchema.parse(req.body);

    const updated = await db.transaction(async (tx) => {
      const [target] = await tx
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, targetId))
        .limit(1);

      if (!target) throw AppError.notFound('Usuário', targetId);

      // Impede remover o último Proprietário ativo
      if (
        target.role === 'OWNER' &&
        ((parsed.role && parsed.role !== 'OWNER') || parsed.isActive === false)
      ) {
        const owners = await tx
          .select({ id: schema.users.id })
          .from(schema.users)
          .where(and(eq(schema.users.role, 'OWNER'), eq(schema.users.isActive, true)));

        if (owners.length <= 1) {
          throw AppError.validation(
            'Não é possível rebaixar ou desativar o único Proprietário ativo da loja.'
          );
        }
      }

      const [saved] = await tx
        .update(schema.users)
        .set({
          role: parsed.role ?? target.role,
          isActive: parsed.isActive ?? target.isActive,
          updatedAt: new Date(),
        })
        .where(eq(schema.users.id, targetId))
        .returning({
          id: schema.users.id,
          name: schema.users.name,
          email: schema.users.email,
          role: schema.users.role,
          isActive: schema.users.isActive,
        });

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'USER_ROLE_UPDATED',
        'User',
        targetId,
        { role: target.role, isActive: target.isActive },
        { role: saved.role, isActive: saved.isActive },
        req.ip
      );

      return saved;
    });

    return sendSuccess(res, updated);
  })
);

const auditLogsQuerySchema = z.object({
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(60).optional(),
  actorId: z.string().trim().max(80).optional(),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

apiRouter.get(
  '/admin/audit-logs',
  requireRole('OWNER'),
  asyncHandler(async (req, res) => {
    const parsed = auditLogsQuerySchema.parse(req.query || {});
    const limit = parsed.limit ?? 100;
    const conditions = [];

    if (parsed.action) {
      conditions.push(eq(schema.auditLogs.action, parsed.action));
    }
    if (parsed.entityType) {
      conditions.push(eq(schema.auditLogs.entityType, parsed.entityType));
    }
    if (parsed.actorId) {
      conditions.push(eq(schema.auditLogs.actorId, parsed.actorId));
    }
    if (parsed.from) {
      const fromDate = new Date(parsed.from);
      if (!Number.isNaN(fromDate.getTime())) {
        conditions.push(gte(schema.auditLogs.createdAt, fromDate));
      }
    }
    if (parsed.to) {
      const toDate = new Date(parsed.to);
      if (!Number.isNaN(toDate.getTime())) {
        conditions.push(lte(schema.auditLogs.createdAt, toDate));
      }
    }

    const searchTerm = parsed.q?.toLowerCase() || '';
    const fetchLimit = searchTerm ? Math.min(500, limit * 4) : limit;

    const baseQuery = db.select().from(schema.auditLogs);
    const rawLogs =
      conditions.length > 0
        ? await baseQuery
            .where(and(...conditions))
            .orderBy(desc(schema.auditLogs.createdAt))
            .limit(fetchLimit)
        : await baseQuery.orderBy(desc(schema.auditLogs.createdAt)).limit(fetchLimit);

    const [allStaffUsers, distinctActionRows, distinctEntityRows] = await Promise.all([
      db
        .select({
          id: schema.users.id,
          name: schema.users.name,
          email: schema.users.email,
          role: schema.users.role,
        })
        .from(schema.users),
      db
        .selectDistinct({ action: schema.auditLogs.action })
        .from(schema.auditLogs)
        .orderBy(schema.auditLogs.action),
      db
        .selectDistinct({ entityType: schema.auditLogs.entityType })
        .from(schema.auditLogs)
        .orderBy(schema.auditLogs.entityType),
    ]);

    const userMap = new Map(allStaffUsers.map((u) => [u.id, u]));

    const enriched = rawLogs
      .map((log) => {
        const user = log.actorId ? userMap.get(log.actorId) : undefined;
        const rawMeta =
          log.newValue &&
          typeof log.newValue === 'object' &&
          !Array.isArray(log.newValue) &&
          '_meta' in (log.newValue as Record<string, unknown>)
            ? ((log.newValue as Record<string, unknown>)._meta as Record<string, unknown> | undefined)
            : undefined;

        const actorName =
          user?.name ||
          (typeof rawMeta?.actorName === 'string' ? rawMeta.actorName : null) ||
          (log.actorId ? log.actorId : 'SYSTEM');
        const actorRole =
          user?.role || (typeof rawMeta?.actorRole === 'string' ? rawMeta.actorRole : null);
        const liveId =
          typeof rawMeta?.liveId === 'string'
            ? rawMeta.liveId
            : log.entityType === 'LiveSession'
              ? log.entityId
              : null;
        const itemId =
          typeof rawMeta?.itemId === 'string'
            ? rawMeta.itemId
            : log.entityType === 'Achadinho' || log.entityType === 'Product'
              ? log.entityId
              : null;
        const outcome = typeof rawMeta?.outcome === 'string' ? rawMeta.outcome : 'SUCCESS';

        return {
          ...log,
          actorName,
          actorRole,
          actorEmail: user?.email || null,
          liveId,
          itemId,
          outcome,
        };
      })
      .filter((entry) => {
        if (!searchTerm) return true;
        const haystack = [
          entry.action,
          entry.entityType,
          entry.entityId,
          entry.actorName,
          entry.actorRole || '',
          entry.liveId || '',
          entry.itemId || '',
          entry.ipAddress || '',
          entry.oldValue ? JSON.stringify(entry.oldValue) : '',
          entry.newValue ? JSON.stringify(entry.newValue) : '',
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(searchTerm);
      })
      .slice(0, limit);

    return sendSuccess(res, enriched, 200, {
      total: enriched.length,
      filters: {
        actions: distinctActionRows.map((r) => r.action),
        entityTypes: distinctEntityRows.map((r) => r.entityType),
        actors: allStaffUsers
          .filter((u) => isStaffRole(u.role))
          .map((u) => ({ id: u.id, name: u.name, role: u.role })),
      },
    });
  })
);

// ==========================================
// 16. LIVE COMMERCE EM TEMPO REAL (SSE BROADCAST)
// ==========================================
const liveSseClients: Response[] = [];

function extractYoutubeId(urlOrId: string): string {
  if (!urlOrId) return '5D0i7mtlqLs';
  const clean = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) {
    return clean;
  }
  const patterns = [
    /(?:youtube\.com\/live\/|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtube-nocookie\.com\/embed\/|youtu\.be\/|studio\.youtube\.com\/video\/)([a-zA-Z0-9_-]{11})/,
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /(?:\/v\/|\/u\/\w\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  return clean;
}

async function enrichLiveCatalogBatch(productIds: string[]) {
  const uniqueIds = Array.from(new Set(productIds.filter(Boolean)));
  if (uniqueIds.length === 0) {
    return new Map<string, any>();
  }

  const [productRows, variantRows, imageRows, categoryRows] = await Promise.all([
    db.select().from(schema.products).where(inArray(schema.products.id, uniqueIds)),
    db
      .select()
      .from(schema.productVariants)
      .where(
        and(
          inArray(schema.productVariants.productId, uniqueIds),
          eq(schema.productVariants.isActive, true)
        )
      ),
    db
      .select()
      .from(schema.productImages)
      .where(inArray(schema.productImages.productId, uniqueIds))
      .orderBy(schema.productImages.position),
    db.select().from(schema.categories),
  ]);

  const variantIds = variantRows.map((v) => v.id);
  const invRows =
    variantIds.length > 0
      ? await db.select().from(schema.inventory).where(inArray(schema.inventory.variantId, variantIds))
      : [];

  const catMap = new Map(categoryRows.map((c) => [c.id, c]));
  const resultMap = new Map<string, any>();

  for (const p of productRows) {
    const variants = variantRows.filter((v) => v.productId === p.id);
    const images = imageRows.filter((img) => img.productId === p.id);
    const category = catMap.get(p.categoryId);

    const mappedVariants = variants.map((v) => {
      const inv = invRows.find((i) => i.variantId === v.id);
      const availableStock = inv ? inv.totalQuantity - inv.reservedQuantity : 10;
      return {
        id: v.id,
        sku: v.sku,
        size: v.size,
        colorName: v.colorName,
        colorHex: v.colorHex,
        priceCents: v.priceCents,
        promoPriceCents: v.promoPriceCents,
        availableStock: Math.max(0, availableStock),
        isAvailable: availableStock > 0,
      };
    });

    resultMap.set(p.id, {
      product: p,
      category,
      images,
      variants: mappedVariants,
    });
  }

  return resultMap;
}

function buildLiveProductPayload(
  entry: any,
  discountPercent: number,
  customLivePriceCents?: number | null
) {
  if (!entry) return null;
  const { product, category, images, variants } = entry;
  const primaryVariant = variants[0];
  const basePrice = primaryVariant ? primaryVariant.priceCents : 29900;
  const normalizedDiscount = Math.min(90, Math.max(0, Number(discountPercent) || 0));

  let livePriceCents =
    normalizedDiscount > 0
      ? Math.round(basePrice * (1 - normalizedDiscount / 100))
      : primaryVariant?.promoPriceCents || basePrice;

  if (typeof customLivePriceCents === 'number' && customLivePriceCents > 0) {
    livePriceCents = customLivePriceCents;
  }

  const effectiveDiscountPercent =
    basePrice > 0 && livePriceCents < basePrice
      ? Math.round(((basePrice - livePriceCents) / basePrice) * 100)
      : normalizedDiscount;

  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    categoryName: category?.name || 'Coleção Searchy',
    categorySlug: category?.slug || 'moda-feminina',
    description: product.description,
    composition: product.careInstructions,
    fabric: product.fabricDetails,
    originalPriceCents: basePrice,
    originalPriceFormatted: formatBRL(basePrice),
    livePriceCents,
    livePriceFormatted: formatBRL(livePriceCents),
    discountPercent: effectiveDiscountPercent,
    savingsCents: Math.max(0, basePrice - livePriceCents),
    savingsFormatted: formatBRL(Math.max(0, basePrice - livePriceCents)),
    primaryImage:
      images[0]?.url ||
      '/src/assets/images/product_vestido_linho_1796440652245.jpg',
    images: images.map((i: any) => i.url),
    variants: variants.map((v: any) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      colorName: v.colorName,
      colorHex: v.colorHex,
      availableStock: v.availableStock,
      isAvailable: v.isAvailable,
    })),
  };
}

async function getEnrichedLiveSession() {
  const [session] = await db
    .select()
    .from(schema.liveSessions)
    .where(eq(schema.liveSessions.id, 'live-main-1'))
    .limit(1);

  if (!session) {
    return null;
  }

  const rawStoryboard: LiveStoryboardScene[] = Array.isArray(session.storyboard)
    ? [...session.storyboard].sort((a, b) => (a.startSeconds || 0) - (b.startSeconds || 0))
    : [];

  const playbackMode: LivePlaybackMode =
    session.playbackMode === 'VIDEO_TIME_AUTO' ||
    session.playbackMode === 'SERVER_PREMIERE_AUTO'
      ? session.playbackMode
      : 'LIVE_MANUAL';

  const timelineStartedAtMs = session.timelineStartedAt
    ? new Date(session.timelineStartedAt).getTime()
    : Date.now();
  const serverElapsedSeconds =
    playbackMode === 'SERVER_PREMIERE_AUTO'
      ? Math.max(0, Math.floor((Date.now() - timelineStartedAtMs) / 1000))
      : 0;

  let effectiveSceneId = session.activeSceneId || null;
  let effectiveProductId = session.activeProductId || null;
  let effectiveVariantId = session.activeVariantId || null;
  let effectiveDiscount = session.flashDiscountPercent ?? 20;
  let effectiveCustomPrice: number | null = null;
  let effectivePinnedMessage = session.pinnedMessage || '';

  let activeAchadinhoRecord: AchadinhoRecord | null = null;
  const isManualAchadinhoActive =
    playbackMode === 'LIVE_MANUAL' &&
    session.activeHighlightType === 'ACHADINHO' &&
    Boolean(session.activeAchadinhoId);

  if (isManualAchadinhoActive && session.activeAchadinhoId) {
    const [achRow] = await db
      .select()
      .from(schema.achadinhos)
      .where(
        and(
          eq(schema.achadinhos.id, session.activeAchadinhoId),
          eq(schema.achadinhos.isActive, true)
        )
      )
      .limit(1);

    if (achRow) {
      activeAchadinhoRecord = {
        id: achRow.id,
        code: achRow.code,
        title: achRow.title,
        description: achRow.description,
        categoryTag: achRow.categoryTag,
        imageUrl: achRow.imageUrl,
        priceLabel: achRow.priceLabel,
        sourceLabel: achRow.sourceLabel,
        couponCode: achRow.couponCode,
        destinationType: achRow.destinationType,
        destinationUrl: achRow.destinationUrl,
        clickCount: achRow.clickCount,
        liveClickCount: achRow.liveClickCount,
        pageClickCount: achRow.pageClickCount,
        isPublished: achRow.isPublished,
        isActive: achRow.isActive,
        createdAt: achRow.createdAt.toISOString(),
        updatedAt: achRow.updatedAt.toISOString(),
      };
      effectiveProductId = null;
      effectiveVariantId = null;
      effectiveSceneId = null;
    }
  } else if (playbackMode === 'SERVER_PREMIERE_AUTO' && rawStoryboard.length > 0) {
    const matched = resolveSceneForElapsedSeconds(rawStoryboard, serverElapsedSeconds);
    if (matched) {
      effectiveSceneId = matched.id;
      effectiveProductId = matched.productId;
      effectiveVariantId = matched.variantId || null;
      effectiveDiscount = matched.discountPercent ?? effectiveDiscount;
      effectiveCustomPrice = matched.customLivePriceCents ?? null;
      if (matched.pinnedMessage) {
        effectivePinnedMessage = matched.pinnedMessage;
      }
    } else {
      effectiveSceneId = null;
      effectiveProductId = null;
      effectiveVariantId = null;
    }
  } else if (effectiveSceneId && rawStoryboard.length > 0) {
    const selectedScene = rawStoryboard.find((s) => s.id === effectiveSceneId);
    if (selectedScene && selectedScene.productId === effectiveProductId) {
      effectiveCustomPrice = selectedScene.customLivePriceCents ?? null;
    }
  }

  const productIdsNeeded = [
    ...(effectiveProductId ? [effectiveProductId] : []),
    ...rawStoryboard.map((s) => s.productId),
  ];

  const batchMap = await enrichLiveCatalogBatch(productIdsNeeded);

  const activeProduct =
    !activeAchadinhoRecord && effectiveProductId
      ? buildLiveProductPayload(
          batchMap.get(effectiveProductId),
          effectiveDiscount,
          effectiveCustomPrice
        )
      : null;

  const highlightedAtIso = session.highlightedAt
    ? new Date(session.highlightedAt).toISOString()
    : null;

  let resolvedHighlightType: LiveHighlightKind = 'NONE';
  let activeHighlight: LiveHighlight | null = null;
  if (activeAchadinhoRecord) {
    resolvedHighlightType = 'ACHADINHO';
    activeHighlight = {
      type: 'ACHADINHO',
      achadinho: activeAchadinhoRecord,
      highlightedAt: highlightedAtIso,
    };
  } else if (activeProduct) {
    resolvedHighlightType = 'PRODUCT';
    activeHighlight = {
      type: 'LOCAL_PRODUCT',
      productId: activeProduct.id,
      highlightedAt: highlightedAtIso,
    };
  }

  const enrichedStoryboard: LiveStoryboardEnrichedScene[] = rawStoryboard
    .map((scene) => {
      const entry = batchMap.get(scene.productId);
      const payload = buildLiveProductPayload(
        entry,
        scene.discountPercent ?? 20,
        scene.customLivePriceCents ?? null
      );
      if (!payload) return null;
      return {
        ...scene,
        productName: payload.name,
        productSlug: payload.slug,
        categoryName: payload.categoryName,
        primaryImage: payload.primaryImage,
        originalPriceCents: payload.originalPriceCents,
        originalPriceFormatted: payload.originalPriceFormatted,
        livePriceCents: payload.livePriceCents,
        livePriceFormatted: payload.livePriceFormatted,
        discountPercent: payload.discountPercent,
        variants: payload.variants,
      };
    })
    .filter((item): item is LiveStoryboardEnrichedScene => Boolean(item));

  const chatRows = await db
    .select()
    .from(schema.liveChatMessages)
    .where(eq(schema.liveChatMessages.sessionId, session.id))
    .orderBy(desc(schema.liveChatMessages.createdAt))
    .limit(50);

  const quickReplies: LiveQuickReply[] =
    Array.isArray(session.quickReplies) && session.quickReplies.length > 0
      ? session.quickReplies
      : DEFAULT_LIVE_QUICK_REPLIES;

  return {
    ...session,
    playbackMode,
    activeHighlightType: resolvedHighlightType,
    activeSceneId: effectiveSceneId,
    activeProductId: activeProduct ? effectiveProductId : null,
    activeAchadinhoId: activeAchadinhoRecord ? activeAchadinhoRecord.id : null,
    activeVariantId: activeProduct ? effectiveVariantId : null,
    flashDiscountPercent: activeProduct?.discountPercent ?? effectiveDiscount,
    pinnedMessage: effectivePinnedMessage,
    storyboard: rawStoryboard,
    enrichedStoryboard,
    quickReplies,
    serverElapsedSeconds,
    youtubeVideoId: extractYoutubeId(session.youtubeUrl || session.youtubeVideoId),
    activeProduct,
    activeHighlight,
    voiceNarration: liveVoiceSignaling.getPublicState(),
    chatMessages: chatRows.reverse(),
  };
}

let lastPremiereSceneBroadcastKey: string | null = null;
let cachedPublicSseFrame: string | null = null;
let cachedPublicSseAt = 0;
let lastBroadcastedSseFrame: string | null = null;
let broadcastInFlight: Promise<void> | null = null;
let broadcastPending = false;

function buildPublicLiveSseFrame(
  payload: Awaited<ReturnType<typeof getEnrichedLiveSession>>
): string {
  if (!payload) return '';
  // Remove campos administrativos/internos (respostas rápidas e notas privadas da apresentadora) do stream público SSE
  const sanitizedStoryboard = Array.isArray(payload.storyboard)
    ? payload.storyboard.map(({ hostNote: _hn, ...rest }) => rest)
    : [];
  const sanitizedEnriched = Array.isArray(payload.enrichedStoryboard)
    ? payload.enrichedStoryboard.map(({ hostNote: _hn, ...rest }) => rest)
    : [];
  const { quickReplies: _qr, ...publicPayload } = payload;
  return `data: ${JSON.stringify({
    ...publicPayload,
    storyboard: sanitizedStoryboard,
    enrichedStoryboard: sanitizedEnriched,
  })}\n\n`;
}

let broadcastForceNext = false;

async function runBroadcastLiveUpdateOnce(forceSend = false) {
  if (liveSseClients.length === 0) {
    cachedPublicSseFrame = null;
    cachedPublicSseAt = 0;
    lastBroadcastedSseFrame = null;
    return;
  }

  const payload = await getEnrichedLiveSession();
  if (!payload) return;
  lastPremiereSceneBroadcastKey = `${payload.playbackMode}:${payload.activeHighlightType}:${payload.activeSceneId || ''}:${payload.activeProductId || ''}:${payload.activeAchadinhoId || ''}`;
  const frame = buildPublicLiveSseFrame(payload);
  cachedPublicSseFrame = frame;
  cachedPublicSseAt = Date.now();

  if (!forceSend && frame === lastBroadcastedSseFrame) return;
  lastBroadcastedSseFrame = frame;

  for (let i = liveSseClients.length - 1; i >= 0; i--) {
    const client = liveSseClients[i];
    try {
      client.write(frame);
    } catch {
      liveSseClients.splice(i, 1);
    }
  }
}

async function broadcastLiveUpdate(forceSend = false) {
  if (forceSend) broadcastForceNext = true;
  if (broadcastInFlight) {
    broadcastPending = true;
    return broadcastInFlight;
  }

  broadcastInFlight = (async () => {
    try {
      const initialForce = broadcastForceNext;
      broadcastForceNext = false;
      await runBroadcastLiveUpdateOnce(initialForce);
      while (broadcastPending) {
        broadcastPending = false;
        const nextForce = broadcastForceNext;
        broadcastForceNext = false;
        await runBroadcastLiveUpdateOnce(nextForce);
      }
    } finally {
      broadcastInFlight = null;
    }
  })();

  return broadcastInFlight;
}

liveVoiceSignaling.setOnStateChange(() => {
  broadcastLiveUpdate().catch(() => {});
});

// Sincronizador automático do Relógio Central para Estreias Programadas (SERVER_PREMIERE_AUTO)
setInterval(async () => {
  if (liveSseClients.length === 0) return;
  try {
    const [row] = await db
      .select({
        playbackMode: schema.liveSessions.playbackMode,
        storyboard: schema.liveSessions.storyboard,
        timelineStartedAt: schema.liveSessions.timelineStartedAt,
      })
      .from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, 'live-main-1'))
      .limit(1);

    if (!row || row.playbackMode !== 'SERVER_PREMIERE_AUTO' || !row.timelineStartedAt) {
      return;
    }

    const storyboard = Array.isArray(row.storyboard) ? row.storyboard : [];
    if (storyboard.length === 0) return;

    const elapsed = Math.max(
      0,
      Math.floor((Date.now() - new Date(row.timelineStartedAt).getTime()) / 1000)
    );
    const matched = resolveSceneForElapsedSeconds(storyboard, elapsed);
    const nextKey = `SERVER_PREMIERE_AUTO:PRODUCT:${matched?.id || ''}:${matched?.productId || ''}:`;

    if (nextKey !== lastPremiereSceneBroadcastKey) {
      await broadcastLiveUpdate();
    }
  } catch {
    // Silencioso em loop de fundo
  }
}, 2000);

apiRouter.get(
  '/live/current',
  asyncHandler(async (_req, res) => {
    const session = await getEnrichedLiveSession();
    return sendSuccess(res, session);
  })
);

apiRouter.get(
  '/app/live/manifest',
  asyncHandler(async (req, res) => {
    const session = await getEnrichedLiveSession();
    const baseUrl =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`;
    const cleanBase = baseUrl.replace(/\/$/, '');

    return sendSuccess(res, {
      platform: 'Searchy Live Commerce API v1',
      readyForMobileApp: true,
      baseUrl: cleanBase,
      deepLinkWeb: `${cleanBase}/?tab=live`,
      deepLinkActiveProduct: session?.activeProduct
        ? `${cleanBase}/?tab=live&produto=${session.activeProduct.slug}`
        : `${cleanBase}/?tab=live`,
      appSchemePattern: 'searchy://live?produto={slug}&cena={sceneId}',
      endpoints: {
        currentSession: '/api/v1/live/current',
        realtimeStreamSse: '/api/v1/live/stream',
        sendChat: '/api/v1/live/chat',
        sendReaction: '/api/v1/live/react',
        createOrder: '/api/v1/checkout/orders',
      },
      sessionSummary: session
        ? {
            id: session.id,
            title: session.title,
            status: session.status,
            playbackMode: session.playbackMode,
            youtubeVideoId: session.youtubeVideoId,
            activeSceneId: session.activeSceneId,
            activeProductSlug: session.activeProduct?.slug || null,
            storyboardCount: session.storyboard.length,
          }
        : null,
    });
  })
);

apiRouter.get(
  '/live/stream',
  asyncHandler(async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    liveSseClients.push(res);
    await db
      .update(schema.liveSessions)
      .set({ viewerCount: sql`${schema.liveSessions.viewerCount} + 1` })
      .where(eq(schema.liveSessions.id, 'live-main-1'));

    let wroteInitial = false;
    if (cachedPublicSseFrame && Date.now() - cachedPublicSseAt < 1500) {
      res.write(cachedPublicSseFrame);
      wroteInitial = true;
    }
    broadcastLiveUpdate(!wroteInitial).catch(() => {});

    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeatTimer);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(heartbeatTimer);
      const idx = liveSseClients.indexOf(res);
      if (idx !== -1) liveSseClients.splice(idx, 1);
      db.update(schema.liveSessions)
        .set({ viewerCount: sql`GREATEST(0, ${schema.liveSessions.viewerCount} - 1)` })
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .then(() => broadcastLiveUpdate())
        .catch(() => {});
    });
  })
);

// =========================================================================
// NARRAÇÃO AO VIVO WEBRTC P2P (SOMENTE VOZ · UNILATERAL: HOST FALA, CLIENTE ESCUTA)
// =========================================================================

const voiceStartSchema = z.object({
  hostName: z.string().trim().max(60).optional(),
  maxListeners: z.coerce.number().int().min(1).max(VOICE_HARD_MAX_LISTENERS).optional(),
  anchorVideoSeconds: z.coerce.number().min(0).max(86400).optional(),
  isVideoPlaying: z.boolean().optional(),
});

const voiceSyncSchema = z.object({
  hostId: z.string().trim().min(1).max(80).optional(),
  isMuted: z.boolean().optional(),
  isSpeaking: z.boolean().optional(),
  maxListeners: z.coerce.number().int().min(1).max(VOICE_HARD_MAX_LISTENERS).optional(),
  anchorVideoSeconds: z.coerce.number().min(0).max(86400).optional(),
  isVideoPlaying: z.boolean().optional(),
});

const voiceHostSignalSchema = z.object({
  hostId: z.string().trim().min(1).max(80),
  targetListenerId: z.string().trim().min(1).max(80),
  signalType: z.enum(['offer', 'ice']),
  sdp: z.string().max(24000).optional(),
  candidate: z
    .object({
      candidate: z.string().max(2048),
      sdpMid: z.string().max(100).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(128).nullable().optional(),
    })
    .optional(),
});

const voiceListenerJoinSchema = z.object({
  displayName: z.string().trim().max(40).optional(),
});

const voiceListenerSignalSchema = z.object({
  listenerId: z.string().trim().min(1).max(80),
  listenerToken: z.string().trim().min(16).max(128),
  signalType: z.enum(['answer', 'ice']),
  sdp: z.string().max(24000).optional(),
  candidate: z
    .object({
      candidate: z.string().max(2048),
      sdpMid: z.string().max(100).nullable().optional(),
      sdpMLineIndex: z.number().int().min(0).max(64).nullable().optional(),
      usernameFragment: z.string().max(128).nullable().optional(),
    })
    .optional(),
});

const voiceListenerLeaveSchema = z.object({
  listenerId: z.string().trim().min(1).max(80),
  listenerToken: z.string().trim().min(16).max(128),
});

apiRouter.get(
  '/live/voice/state',
  asyncHandler(async (_req, res) => {
    return sendSuccess(res, {
      state: liveVoiceSignaling.getPublicState(),
      iceServers: liveVoiceSignaling.getIceServers(),
    });
  })
);

apiRouter.post(
  '/admin/live/voice/start',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = voiceStartSchema.parse(req.body || {});
    const prevState = liveVoiceSignaling.getPublicState();
    const started = liveVoiceSignaling.startHostSession({
      hostUserId: req.authUser!.id,
      hostName: parsed.hostName || req.authUser!.name || 'Apresentador Searchy',
      maxListeners: parsed.maxListeners,
      anchorVideoSeconds: parsed.anchorVideoSeconds,
      isVideoPlaying: parsed.isVideoPlaying,
    });

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'LIVE_VOICE_STARTED',
      'LiveSession',
      'live-main-1',
      {
        voiceActive: prevState.active,
        connectedListeners: prevState.connectedListeners,
      },
      {
        voiceActive: true,
        hostName: started.state.hostName,
        maxListeners: started.state.maxListeners,
        isVideoPlaying: Boolean(parsed.isVideoPlaying ?? true),
      },
      req.ip,
      {
        ...extractAuditActorMeta(req),
        liveId: 'live-main-1',
        outcome: 'SUCCESS',
      }
    );

    return sendSuccess(res, started, 201);
  })
);

apiRouter.post(
  '/admin/live/voice/sync',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = voiceSyncSchema.parse(req.body || {});
    const state = liveVoiceSignaling.updateHostSession(parsed);
    if (!state) {
      return sendError(res, new AppError('NOT_FOUND', 'Nenhuma narração ativa para sincronizar.', 404));
    }
    return sendSuccess(res, state);
  })
);

apiRouter.post(
  '/admin/live/voice/signal',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const parsed = voiceHostSignalSchema.parse(req.body || {});
    const delivered = liveVoiceSignaling.relayFromHost(parsed);
    if (!delivered) {
      return sendError(res, new AppError('NOT_FOUND', 'Ouvinte ou sessão não encontrada.', 404));
    }
    return sendSuccess(res, { delivered: true });
  })
);

apiRouter.post(
  '/admin/live/voice/stop',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const hostId = typeof req.body?.hostId === 'string' ? req.body.hostId.slice(0, 80) : undefined;
    const prevState = liveVoiceSignaling.getPublicState();
    const state = liveVoiceSignaling.stopHostSession(hostId);

    if (prevState.active) {
      await recordAuditEntry(
        db,
        req.authUser!.id,
        'LIVE_VOICE_ENDED',
        'LiveSession',
        'live-main-1',
        {
          voiceActive: true,
          hostName: prevState.hostName,
          connectedListeners: prevState.connectedListeners,
        },
        {
          voiceActive: false,
        },
        req.ip,
        {
          ...extractAuditActorMeta(req),
          liveId: 'live-main-1',
          outcome: 'SUCCESS',
        }
      );
    }

    return sendSuccess(res, state);
  })
);

apiRouter.get(
  '/admin/live/voice/host-stream',
  asyncHandler(async (req, res) => {
    const hostId = typeof req.query.hostId === 'string' ? req.query.hostId : '';
    const ticket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
    if (!hostId || !ticket) {
      return sendError(res, AppError.unauthorized('Ticket de sinalização do apresentador ausente.'));
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const attached = liveVoiceSignaling.attachHostStream(hostId, ticket, res);
    if (!attached) {
      res.write(`event: voice-error\ndata: ${JSON.stringify({ code: 'INVALID_HOST_TICKET' })}\n\n`);
      res.end();
      return;
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      liveVoiceSignaling.detachHostStream(hostId, res);
    });
  })
);

apiRouter.post(
  '/live/voice/join',
  asyncHandler(async (req, res) => {
    const parsed = voiceListenerJoinSchema.parse(req.body || {});
    const result = liveVoiceSignaling.joinListener(parsed.displayName);
    return sendSuccess(res, result);
  })
);

apiRouter.get(
  '/live/voice/listener-stream',
  asyncHandler(async (req, res) => {
    const listenerId = typeof req.query.listenerId === 'string' ? req.query.listenerId : '';
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    if (!listenerId || !token) {
      return sendError(res, AppError.unauthorized('Credenciais do ouvinte ausentes.'));
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const attached = liveVoiceSignaling.attachListenerStream(listenerId, token, res);
    if (!attached) {
      res.write(`event: voice-ended\ndata: ${JSON.stringify({ reason: 'INVALID_OR_ENDED' })}\n\n`);
      res.end();
      return;
    }

    const heartbeat = setInterval(() => {
      try {
        res.write(`: keepalive ${Date.now()}\n\n`);
      } catch {
        clearInterval(heartbeat);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(heartbeat);
      liveVoiceSignaling.removeListener(listenerId, token);
    });
  })
);

apiRouter.post(
  '/live/voice/signal',
  asyncHandler(async (req, res) => {
    const parsed = voiceListenerSignalSchema.parse(req.body || {});
    const delivered = liveVoiceSignaling.relayFromListener(parsed);
    if (!delivered) {
      return sendError(res, new AppError('NOT_FOUND', 'Sessão de voz encerrada ou token inválido.', 404));
    }
    return sendSuccess(res, { delivered: true });
  })
);

apiRouter.post(
  '/live/voice/leave',
  asyncHandler(async (req, res) => {
    const parsed = voiceListenerLeaveSchema.parse(req.body || {});
    liveVoiceSignaling.removeListener(parsed.listenerId, parsed.listenerToken);
    return sendSuccess(res, { left: true });
  })
);

const chatMsgSchema = z.object({
  userName: z.string().trim().max(60).optional(),
  message: z.string().trim().min(1, 'Mensagem não pode ser vazia.').max(300),
  isHost: z.boolean().optional(),
});

apiRouter.post(
  '/live/chat',
  asyncHandler(async (req, res) => {
    const parsed = chatMsgSchema.parse(req.body);
    const integrationCanHostChat = Boolean(
      req.integrationAuth?.scopes.includes('live:operate') && !isLiveAutomationPaused()
    );
    const verifiedHost = Boolean(
      parsed.isHost && (isStaffRole(req.authUser?.role) || integrationCanHostChat)
    );

    const [newMsg] = await db
      .insert(schema.liveChatMessages)
      .values({
        id: `msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        sessionId: 'live-main-1',
        userName:
          parsed.userName ||
          getAuditActorDisplayName(req, 'Espectador'),
        message: parsed.message,
        isHost: verifiedHost,
        createdAt: new Date(),
      })
      .returning();

    await broadcastLiveUpdate();
    return sendSuccess(res, newMsg, 201);
  })
);

apiRouter.post(
  '/live/react',
  asyncHandler(async (_req, res) => {
    const [updated] = await db
      .update(schema.liveSessions)
      .set({ likeCount: sql`${schema.liveSessions.likeCount} + 1` })
      .where(eq(schema.liveSessions.id, 'live-main-1'))
      .returning({ likeCount: schema.liveSessions.likeCount });

    await broadcastLiveUpdate();
    return sendSuccess(res, { likeCount: updated?.likeCount || 1 });
  })
);

apiRouter.delete(
  '/admin/live/chat/:id',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:operate'),
  asyncHandler(async (req, res) => {
    const msgId = String(req.params.id || '').trim();
    if (!msgId) {
      return sendError(res, AppError.validation('ID da mensagem é obrigatório.'));
    }

    await db.transaction(async (tx) => {
      const [removed] = await tx
        .delete(schema.liveChatMessages)
        .where(eq(schema.liveChatMessages.id, msgId))
        .returning();

      if (removed) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_CHAT_MESSAGE_DELETED',
          'LiveChatMessage',
          msgId,
          {
            id: removed.id,
            author: removed.userName,
            isHost: removed.isHost,
            preview: removed.message.slice(0, 120),
          },
          null,
          req.ip,
          {
            ...extractAuditActorMeta(req),
            liveId: removed.sessionId || 'live-main-1',
            outcome: 'SUCCESS',
          }
        );
      }
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

apiRouter.post(
  '/admin/live/reset-demo',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const activeViewers = Math.max(1, liveSseClients.length);

    await db.transaction(async (tx) => {
      const [prevSession] = await tx
        .select({
          viewerCount: schema.liveSessions.viewerCount,
          likeCount: schema.liveSessions.likeCount,
        })
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);

      const deletedMessages = await tx
        .delete(schema.liveChatMessages)
        .where(eq(schema.liveChatMessages.sessionId, 'live-main-1'))
        .returning({ id: schema.liveChatMessages.id });

      await tx
        .update(schema.liveSessions)
        .set({
          viewerCount: activeViewers,
          likeCount: 0,
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'));

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'LIVE_CHAT_CLEARED',
        'LiveSession',
        'live-main-1',
        {
          deletedMessagesCount: deletedMessages.length,
          viewerCount: prevSession?.viewerCount ?? 0,
          likeCount: prevSession?.likeCount ?? 0,
        },
        {
          deletedMessagesCount: deletedMessages.length,
          viewerCount: activeViewers,
          likeCount: 0,
          chatCleared: true,
        },
        req.ip,
        {
          ...extractAuditActorMeta(req),
          liveId: 'live-main-1',
          outcome: 'SUCCESS',
        }
      );
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

const storyboardSceneSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(120),
  productId: z.string().trim().min(1),
  variantId: z.string().trim().nullable().optional(),
  discountPercent: z.coerce.number().min(0).max(90),
  customLivePriceCents: z.coerce.number().int().positive().nullable().optional(),
  startSeconds: z.coerce.number().int().min(0).max(86400),
  endSeconds: z.coerce.number().int().min(1).max(86400).nullable().optional(),
  cycleNumber: z.coerce.number().int().min(1).max(200).optional(),
  pinnedMessage: z.string().trim().max(300).optional(),
  hostNote: z.string().trim().max(300).optional(),
});

const quickReplySchema = z.object({
  id: z.string().trim().min(1).max(60),
  label: z.string().trim().min(1).max(60),
  message: z.string().trim().min(1).max(300),
});

apiRouter.put(
  '/admin/live/storyboard',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:prepare'),
  asyncHandler(async (req, res) => {
    const schemaBody = z.object({
      playbackMode: z
        .enum(['LIVE_MANUAL', 'VIDEO_TIME_AUTO', 'SERVER_PREMIERE_AUTO'])
        .optional(),
      storyboard: z.array(storyboardSceneSchema).max(180).optional(),
      quickReplies: z.array(quickReplySchema).max(20).optional(),
    });
    const parsed = schemaBody.parse(req.body);

    const preAudit = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);
      if (!current) throw AppError.notFound('LiveSession', 'live-main-1');

      const prevStoryboard = Array.isArray(current.storyboard) ? current.storyboard : [];
      const prevQuickReplies = Array.isArray(current.quickReplies) ? current.quickReplies : [];
      const sortedStoryboard = parsed.storyboard
        ? [...parsed.storyboard].sort((a, b) => a.startSeconds - b.startSeconds)
        : prevStoryboard;
      const nextQuickReplies = parsed.quickReplies ?? prevQuickReplies;
      const nextMode = parsed.playbackMode ?? current.playbackMode;

      const modeChanged = nextMode !== current.playbackMode;
      const storyboardChanged =
        parsed.storyboard !== undefined &&
        JSON.stringify(sortedStoryboard) !== JSON.stringify(prevStoryboard);
      const quickRepliesChanged =
        parsed.quickReplies !== undefined &&
        JSON.stringify(nextQuickReplies) !== JSON.stringify(prevQuickReplies);

      if (modeChanged || storyboardChanged || quickRepliesChanged) {
        await tx
          .update(schema.liveSessions)
          .set({
            playbackMode: nextMode,
            storyboard: sortedStoryboard,
            quickReplies: nextQuickReplies,
            timelineStartedAt:
              parsed.playbackMode === 'SERVER_PREMIERE_AUTO' && !current.timelineStartedAt
                ? new Date()
                : current.timelineStartedAt,
            updatedAt: new Date(),
          })
          .where(eq(schema.liveSessions.id, 'live-main-1'));

        const actorMeta = extractAuditActorMeta(req);

        if (modeChanged) {
          await recordAuditEntry(
            tx,
            getAuditActorId(req),
            'LIVE_MODE_CHANGED',
            'LiveSession',
            'live-main-1',
            { playbackMode: current.playbackMode },
            { playbackMode: nextMode },
            req.ip,
            { ...actorMeta, liveId: 'live-main-1', outcome: 'SUCCESS' }
          );
        }

        if (storyboardChanged || quickRepliesChanged) {
          await recordAuditEntry(
            tx,
            getAuditActorId(req),
            'LIVE_STORYBOARD_UPDATED',
            'LiveSession',
            'live-main-1',
            {
              sceneCount: prevStoryboard.length,
              quickReplyCount: prevQuickReplies.length,
            },
            {
              sceneCount: sortedStoryboard.length,
              quickReplyCount: nextQuickReplies.length,
              storyboardChanged,
              quickRepliesChanged,
              sceneIdsSample: sortedStoryboard.slice(0, 10).map((s) => s.id),
            },
            req.ip,
            { ...actorMeta, liveId: 'live-main-1', outcome: 'SUCCESS' }
          );
        }
      }

      return runPreAuditGuard(tx, { filterLiveOnly: true });
    });

    await broadcastLiveUpdate();
    const enriched = await getEnrichedLiveSession();
    return sendSuccess(res, enriched ? { ...enriched, preAudit: preAudit.report } : enriched);
  })
);

apiRouter.post(
  '/admin/live/premiere/start',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({
          status: schema.liveSessions.status,
          playbackMode: schema.liveSessions.playbackMode,
        })
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);

      await tx
        .update(schema.liveSessions)
        .set({
          status: 'LIVE',
          playbackMode: 'SERVER_PREMIERE_AUTO',
          timelineStartedAt: new Date(),
          startedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'));

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'LIVE_STARTED',
        'LiveSession',
        'live-main-1',
        {
          status: current?.status || null,
          playbackMode: current?.playbackMode || null,
        },
        {
          status: 'LIVE',
          playbackMode: 'SERVER_PREMIERE_AUTO',
          premiereRestarted: true,
        },
        req.ip,
        {
          ...extractAuditActorMeta(req),
          liveId: 'live-main-1',
          outcome: 'SUCCESS',
        }
      );
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

apiRouter.post(
  '/admin/live/storyboard/trigger/:sceneId',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:operate'),
  asyncHandler(async (req, res) => {
    const sceneId = String(req.params.sceneId || '').trim();

    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);
      if (!current) throw AppError.notFound('LiveSession', 'live-main-1');

      const storyboard = Array.isArray(current.storyboard) ? current.storyboard : [];
      const scene = storyboard.find((s) => s.id === sceneId);
      if (!scene) {
        throw AppError.notFound('Cena do Storyboard', sceneId);
      }

      const [product] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, scene.productId))
        .limit(1);

      const nextDiscount = scene.discountPercent ?? current.flashDiscountPercent;
      const nextMode =
        current.playbackMode === 'SERVER_PREMIERE_AUTO' ? 'LIVE_MANUAL' : current.playbackMode;
      const alreadyActive =
        current.activeHighlightType === 'PRODUCT' &&
        current.activeSceneId === scene.id &&
        current.activeProductId === scene.productId &&
        (current.activeVariantId || null) === (scene.variantId || null) &&
        current.flashDiscountPercent === nextDiscount &&
        current.playbackMode === nextMode;

      await tx
        .update(schema.liveSessions)
        .set({
          playbackMode: nextMode,
          activeHighlightType: 'PRODUCT',
          activeAchadinhoId: null,
          activeSceneId: scene.id,
          activeProductId: scene.productId,
          activeVariantId: scene.variantId || null,
          flashDiscountPercent: nextDiscount,
          pinnedMessage:
            scene.pinnedMessage ||
            `NO AR: ${product?.name || scene.title} com ${scene.discountPercent}% OFF na Live!`,
          highlightedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'));

      if (!alreadyActive) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_SCENE_TRIGGERED',
          'LiveSession',
          'live-main-1',
          {
            highlightType: current.activeHighlightType || 'NONE',
            sceneId: current.activeSceneId || null,
            itemId: current.activeAchadinhoId || current.activeProductId || null,
          },
          {
            highlightType: 'PRODUCT',
            sceneId: scene.id,
            title: scene.title,
            itemId: scene.productId,
            discountPercent: nextDiscount,
          },
          req.ip,
          {
            ...extractAuditActorMeta(req),
            liveId: 'live-main-1',
            itemId: scene.productId,
            outcome: 'SUCCESS',
          }
        );
      }
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

apiRouter.post(
  '/admin/live/storyboard/next',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:operate'),
  asyncHandler(async (req, res) => {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);
      if (!current) throw AppError.notFound('LiveSession', 'live-main-1');

      const storyboard = Array.isArray(current.storyboard)
        ? [...current.storyboard].sort((a, b) => a.startSeconds - b.startSeconds)
        : [];
      if (storyboard.length === 0) {
        throw AppError.validation('O Storyboard ainda não possui cenas cadastradas.');
      }

      const currIdx = storyboard.findIndex((s) => s.id === current.activeSceneId);
      const nextScene =
        currIdx >= 0 && currIdx + 1 < storyboard.length ? storyboard[currIdx + 1] : storyboard[0];

      const [product] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, nextScene.productId))
        .limit(1);

      const nextDiscount = nextScene.discountPercent ?? current.flashDiscountPercent;
      const alreadyActive =
        current.activeHighlightType === 'PRODUCT' &&
        current.activeSceneId === nextScene.id &&
        current.activeProductId === nextScene.productId &&
        current.playbackMode === 'LIVE_MANUAL';

      await tx
        .update(schema.liveSessions)
        .set({
          playbackMode: 'LIVE_MANUAL',
          activeHighlightType: 'PRODUCT',
          activeAchadinhoId: null,
          activeSceneId: nextScene.id,
          activeProductId: nextScene.productId,
          activeVariantId: nextScene.variantId || null,
          flashDiscountPercent: nextDiscount,
          pinnedMessage:
            nextScene.pinnedMessage ||
            `NO AR: ${product?.name || nextScene.title} com ${nextScene.discountPercent}% OFF na Live!`,
          highlightedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'));

      if (!alreadyActive) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_SCENE_TRIGGERED',
          'LiveSession',
          'live-main-1',
          {
            highlightType: current.activeHighlightType || 'NONE',
            sceneId: current.activeSceneId || null,
            itemId: current.activeAchadinhoId || current.activeProductId || null,
          },
          {
            highlightType: 'PRODUCT',
            sceneId: nextScene.id,
            title: nextScene.title,
            itemId: nextScene.productId,
            discountPercent: nextDiscount,
            viaNextStep: true,
          },
          req.ip,
          {
            ...extractAuditActorMeta(req),
            liveId: 'live-main-1',
            itemId: nextScene.productId,
            outcome: 'SUCCESS',
          }
        );
      }
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

apiRouter.get(
  '/admin/live/sales',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const recentOrders = await db
      .select()
      .from(schema.orders)
      .orderBy(desc(schema.orders.createdAt))
      .limit(20);

    const orderIds = recentOrders.map((o) => o.id);
    const userIds = recentOrders
      .map((o) => o.userId)
      .filter((id): id is string => Boolean(id));

    const [itemRows, paymentRows, userRows, activeReservations] = await Promise.all([
      orderIds.length > 0
        ? db.select().from(schema.orderItems).where(inArray(schema.orderItems.orderId, orderIds))
        : Promise.resolve([]),
      orderIds.length > 0
        ? db.select().from(schema.payments).where(inArray(schema.payments.orderId, orderIds))
        : Promise.resolve([]),
      userIds.length > 0
        ? db.select().from(schema.users).where(inArray(schema.users.id, userIds))
        : Promise.resolve([]),
      db
        .select()
        .from(schema.inventoryReservations)
        .where(
          and(
            eq(schema.inventoryReservations.status, 'ACTIVE'),
            gte(schema.inventoryReservations.expiresAt, new Date())
          )
        ),
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const sales = recentOrders.map((o) => {
      const orderUser = o.userId ? userMap.get(o.userId) : undefined;
      const pay = paymentRows.find((p) => p.orderId === o.id);
      const items = itemRows
        .filter((it) => it.orderId === o.id)
        .map((it) => ({
          productName: it.productName,
          size: it.size,
          colorName: it.colorName,
          quantity: it.quantity,
          totalFormatted: formatBRL(it.totalCents),
        }));

      return {
        orderId: o.id,
        displayId: o.displayId,
        customerName: o.shippingAddress?.recipientName || orderUser?.name || 'Cliente',
        customerPhone: orderUser?.phone || '',
        customerEmail: o.shippingAddress?.email || o.guestEmail || orderUser?.email || '',
        orderStatus: o.orderStatus,
        paymentStatus: o.paymentStatus,
        paymentMethod: pay?.paymentMethod || 'PIX',
        totalCents: o.totalCents,
        totalFormatted: formatBRL(o.totalCents),
        createdAt: o.createdAt,
        items,
      };
    });

    return sendSuccess(res, {
      sales,
      activeReservationsCount: activeReservations.reduce((acc, r) => acc + r.quantity, 0),
    });
  })
);

apiRouter.put(
  '/admin/live/session',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:prepare'),
  asyncHandler(async (req, res) => {
    const {
      title,
      description,
      youtubeUrl,
      status,
      playbackMode,
      flashDiscountPercent,
      pinnedMessage,
    } = req.body;

    const preAudit = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);

      if (!current) throw AppError.notFound('LiveSession', 'live-main-1');

      const nextYoutubeUrl = youtubeUrl !== undefined ? String(youtubeUrl).trim() : current.youtubeUrl;
      const nextMode: LivePlaybackMode =
        playbackMode === 'VIDEO_TIME_AUTO' ||
        playbackMode === 'SERVER_PREMIERE_AUTO' ||
        playbackMode === 'LIVE_MANUAL'
          ? playbackMode
          : current.playbackMode;
      const nextStatus = status !== undefined ? status : current.status;

      const [updated] = await tx
        .update(schema.liveSessions)
        .set({
          title: title !== undefined ? String(title) : current.title,
          description: description !== undefined ? String(description) : current.description,
          youtubeUrl: nextYoutubeUrl,
          youtubeVideoId: extractYoutubeId(nextYoutubeUrl),
          status: nextStatus,
          playbackMode: nextMode,
          flashDiscountPercent:
            flashDiscountPercent !== undefined
              ? Math.min(90, Math.max(0, Number(flashDiscountPercent)))
              : current.flashDiscountPercent,
          pinnedMessage: pinnedMessage !== undefined ? String(pinnedMessage) : current.pinnedMessage,
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .returning();

      const actorMeta = extractAuditActorMeta(req);
      const statusChanged = current.status !== updated.status;
      const modeChanged = current.playbackMode !== updated.playbackMode;

      if (statusChanged && updated.status === 'LIVE') {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_STARTED',
          'LiveSession',
          'live-main-1',
          { status: current.status },
          { status: updated.status, playbackMode: updated.playbackMode },
          req.ip,
          { ...actorMeta, liveId: 'live-main-1', outcome: 'SUCCESS' }
        );
      } else if (statusChanged && updated.status === 'ENDED') {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_ENDED',
          'LiveSession',
          'live-main-1',
          { status: current.status },
          { status: updated.status },
          req.ip,
          { ...actorMeta, liveId: 'live-main-1', outcome: 'SUCCESS' }
        );
      }

      if (modeChanged) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_MODE_CHANGED',
          'LiveSession',
          'live-main-1',
          { playbackMode: current.playbackMode },
          { playbackMode: updated.playbackMode },
          req.ip,
          { ...actorMeta, liveId: 'live-main-1', outcome: 'SUCCESS' }
        );
      }

      const settingsFields = [
        'title',
        'description',
        'youtubeVideoId',
        'flashDiscountPercent',
        'pinnedMessage',
        ...(statusChanged && updated.status !== 'LIVE' && updated.status !== 'ENDED'
          ? (['status'] as const)
          : ([] as const)),
      ] as const;

      const settingsDiff = computeAuditDiff(
        current as unknown as Record<string, unknown>,
        updated as unknown as Record<string, unknown>,
        settingsFields
      );

      if (settingsDiff.changed) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_SETTINGS_UPDATED',
          'LiveSession',
          'live-main-1',
          settingsDiff.oldDiff,
          settingsDiff.newDiff,
          req.ip,
          { ...actorMeta, liveId: 'live-main-1', outcome: 'SUCCESS' }
        );
      }

      return runPreAuditGuard(tx, { filterLiveOnly: true });
    });

    await broadcastLiveUpdate();
    const enriched = await getEnrichedLiveSession();
    return sendSuccess(res, enriched ? { ...enriched, preAudit: preAudit.report } : enriched);
  })
);

apiRouter.post(
  '/admin/live/highlight',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:operate'),
  asyncHandler(async (req, res) => {
    const {
      type,
      productId,
      achadinhoId,
      variantId,
      flashDiscountPercent,
      pinnedMessage,
      sceneId,
      announceInChat = false,
      chatMessageOverride,
    } = req.body || {};

    const resolvedKind =
      type === 'ACHADINHO' || (!productId && Boolean(achadinhoId))
        ? 'ACHADINHO'
        : 'LOCAL_PRODUCT';

    const actorMeta = extractAuditActorMeta(req);

    if (resolvedKind === 'ACHADINHO') {
      const cleanAchId = String(achadinhoId || '').trim();
      if (!cleanAchId) {
        return sendError(res, AppError.validation('Informe o achadinhoId para destacar.'));
      }

      const { switchedToManual } = await db.transaction(async (tx) => {
        const [current] = await tx
          .select()
          .from(schema.liveSessions)
          .where(eq(schema.liveSessions.id, 'live-main-1'))
          .limit(1);

        const [achadinho] = await tx
          .select()
          .from(schema.achadinhos)
          .where(and(eq(schema.achadinhos.id, cleanAchId), eq(schema.achadinhos.isActive, true)))
          .limit(1);
        if (!achadinho) {
          throw AppError.notFound('Achadinho', cleanAchId);
        }

        const switched =
          current?.playbackMode !== undefined && current.playbackMode !== 'LIVE_MANUAL';
        const nextPinned =
          pinnedMessage !== undefined
            ? String(pinnedMessage)
            : `ACHADINHO #${achadinho.code} NO AR · ${achadinho.title} (${achadinho.sourceLabel})`;

        const isNoOp =
          current?.activeHighlightType === 'ACHADINHO' &&
          current?.activeAchadinhoId === achadinho.id &&
          current?.playbackMode === 'LIVE_MANUAL' &&
          !announceInChat &&
          (pinnedMessage === undefined || nextPinned === current.pinnedMessage);

        await tx
          .update(schema.liveSessions)
          .set({
            playbackMode: 'LIVE_MANUAL',
            activeHighlightType: 'ACHADINHO',
            activeAchadinhoId: achadinho.id,
            activeProductId: null,
            activeVariantId: null,
            activeSceneId: null,
            pinnedMessage: nextPinned,
            highlightedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(schema.liveSessions.id, 'live-main-1'));

        if (announceInChat) {
          const couponPart = achadinho.couponCode ? ` | Cupom: ${achadinho.couponCode}` : '';
          const pricePart = achadinho.priceLabel ? ` (Ref. ${achadinho.priceLabel})` : '';
          const autoMsg =
            typeof chatMessageOverride === 'string' && chatMessageOverride.trim()
              ? chatMessageOverride.trim().slice(0, 320)
              : `Achadinho #${achadinho.code} no ar: ${achadinho.title}${pricePart} — vendido por ${achadinho.sourceLabel}${couponPart}. Toque no card ao lado ou busque #${achadinho.code} em /achadinhos.`;

          await tx.insert(schema.liveChatMessages).values({
            id: `msg-${crypto.randomUUID().slice(0, 8)}`,
            sessionId: 'live-main-1',
            userName: getAuditActorDisplayName(req, 'Apresentador Searchy'),
            message: autoMsg,
            isHost: true,
            createdAt: new Date(),
          });
        }

        if (!isNoOp) {
          await recordAuditEntry(
            tx,
            getAuditActorId(req),
            'LIVE_ACHADINHO_HIGHLIGHTED',
            'LiveSession',
            'live-main-1',
            {
              highlightType: current?.activeHighlightType || 'NONE',
              itemId: current?.activeAchadinhoId || current?.activeProductId || null,
            },
            {
              highlightType: 'ACHADINHO',
              itemId: achadinho.id,
              code: achadinho.code,
              title: achadinho.title,
              announceInChat: Boolean(announceInChat),
              switchedToManual: switched,
            },
            req.ip,
            {
              ...actorMeta,
              liveId: 'live-main-1',
              itemId: achadinho.id,
              outcome: 'SUCCESS',
            }
          );
        }

        return { switchedToManual: switched };
      });

      await broadcastLiveUpdate();
      const enriched = await getEnrichedLiveSession();
      return sendSuccess(res, enriched, 200, { switchedToManual });
    }

    if (!productId) {
      return sendError(res, AppError.validation('Informe o productId para destacar.'));
    }

    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);

      const [product] = await tx
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, productId))
        .limit(1);
      if (!product) {
        throw AppError.notFound('Produto', productId);
      }

      const discount =
        flashDiscountPercent !== undefined
          ? Math.min(90, Math.max(0, Number(flashDiscountPercent)))
          : current?.flashDiscountPercent ?? 20;

      const nextMode =
        current?.playbackMode === 'SERVER_PREMIERE_AUTO'
          ? 'LIVE_MANUAL'
          : current?.playbackMode || 'LIVE_MANUAL';

      const nextPinned =
        pinnedMessage !== undefined
          ? String(pinnedMessage)
          : `OFERTA NO AR: ${product.name} com ${discount}% OFF exclusivo na Live!`;

      const isNoOp =
        current?.activeHighlightType === 'PRODUCT' &&
        current?.activeProductId === productId &&
        (current?.activeVariantId || null) === (variantId || null) &&
        (current?.activeSceneId || null) === (sceneId || null) &&
        current?.flashDiscountPercent === discount &&
        current?.playbackMode === nextMode &&
        !announceInChat &&
        (pinnedMessage === undefined || nextPinned === current.pinnedMessage);

      await tx
        .update(schema.liveSessions)
        .set({
          playbackMode: nextMode,
          activeHighlightType: 'PRODUCT',
          activeAchadinhoId: null,
          activeSceneId: sceneId || null,
          activeProductId: productId,
          activeVariantId: variantId || null,
          flashDiscountPercent: discount,
          pinnedMessage: nextPinned,
          highlightedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'));

      if (announceInChat) {
        const autoMsg =
          typeof chatMessageOverride === 'string' && chatMessageOverride.trim()
            ? chatMessageOverride.trim().slice(0, 320)
            : `Oferta no ar: ${product.name} com ${discount}% OFF exclusivo na live! Selecione seu tamanho ao lado para garantir o seu.`;
        await tx.insert(schema.liveChatMessages).values({
          id: `msg-${crypto.randomUUID().slice(0, 8)}`,
          sessionId: 'live-main-1',
          userName: getAuditActorDisplayName(req, 'Apresentador Searchy'),
          message: autoMsg,
          isHost: true,
          createdAt: new Date(),
        });
      }

      if (!isNoOp) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_PRODUCT_HIGHLIGHTED',
          'LiveSession',
          'live-main-1',
          {
            highlightType: current?.activeHighlightType || 'NONE',
            itemId: current?.activeProductId || current?.activeAchadinhoId || null,
          },
          {
            highlightType: 'PRODUCT',
            itemId: productId,
            productName: product.name,
            flashDiscountPercent: discount,
            announceInChat: Boolean(announceInChat),
          },
          req.ip,
          {
            ...actorMeta,
            liveId: 'live-main-1',
            itemId: productId,
            outcome: 'SUCCESS',
          }
        );
      }
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

apiRouter.post(
  '/admin/live/clear-highlight',
  requireStaffOrScope(['OWNER', 'EDITOR', 'OPERATOR'], 'live:operate'),
  asyncHandler(async (req, res) => {
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.liveSessions)
        .where(eq(schema.liveSessions.id, 'live-main-1'))
        .limit(1);

      const alreadyCleared =
        !current ||
        (current.activeHighlightType === 'NONE' &&
          !current.activeProductId &&
          !current.activeAchadinhoId &&
          !current.activeSceneId);

      await tx
        .update(schema.liveSessions)
        .set({
          activeHighlightType: 'NONE',
          activeSceneId: null,
          activeProductId: null,
          activeAchadinhoId: null,
          activeVariantId: null,
          highlightedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.liveSessions.id, 'live-main-1'));

      if (!alreadyCleared) {
        await recordAuditEntry(
          tx,
          getAuditActorId(req),
          'LIVE_HIGHLIGHT_CLEARED',
          'LiveSession',
          'live-main-1',
          {
            highlightType: current.activeHighlightType || 'NONE',
            itemId: current.activeAchadinhoId || current.activeProductId || null,
          },
          {
            highlightType: 'NONE',
            itemId: null,
          },
          req.ip,
          {
            ...extractAuditActorMeta(req),
            liveId: 'live-main-1',
            outcome: 'SUCCESS',
          }
        );
      }
    });

    await broadcastLiveUpdate();
    return sendSuccess(res, await getEnrichedLiveSession());
  })
);

// ==========================================
// 17. SEARCHY STUDIO (EDITOR VISUAL MODULAR)
// ==========================================
const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;

const studioComponentSchema = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum([
    'hero_banner',
    'categories',
    'flash_offers',
    'releases',
    'lookbook',
    'live_commerce',
    'achadinhos_showcase',
    'catalog_grid',
    'editorial_story',
  ]),
  name: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(240),
  ctaLabel: z.string().trim().max(60),
  visible: z.boolean(),
  width: z.enum(['50%', '100%']),
  style: z.object({
    backgroundColor: z.string().regex(hexColorRegex, 'Cor de fundo inválida.'),
    textColor: z.string().regex(hexColorRegex, 'Cor de texto inválida.'),
    backgroundOpacity: z.number().int().min(0).max(100),
    borderRadius: z.number().int().min(0).max(24),
    paddingY: z.number().int().min(12).max(80),
  }),
});

const studioThemeSchema = z.object({
  presetName: z.string().trim().min(1).max(60),
  canvasColor: z.string().regex(hexColorRegex, 'Cor de tela inválida.'),
  surfaceColor: z.string().regex(hexColorRegex, 'Cor de superfície inválida.'),
  accentColor: z.string().regex(hexColorRegex, 'Cor de destaque inválida.'),
  headingFont: z.enum(['Cormorant Garamond', 'Playfair Display', 'Plus Jakarta Sans']),
  bodyFont: z.enum(['Plus Jakarta Sans', 'DM Sans']),
});

const studioLayoutStateSchema = z.object({
  theme: studioThemeSchema,
  components: z.array(studioComponentSchema).min(1).max(15),
});

function sanitizeStudioState(input: StudioLayoutState): StudioLayoutState {
  return {
    theme: {
      ...input.theme,
    },
    components: input.components.map((comp) => ({
      ...comp,
      name: comp.name.replace(/[<>]/g, ''),
      subtitle: comp.subtitle.replace(/[<>]/g, ''),
      ctaLabel: comp.ctaLabel.replace(/[<>]/g, ''),
      style: {
        ...comp.style,
        textColor: getReadableTextColor(
          comp.style.backgroundColor,
          comp.style.backgroundOpacity,
          input.theme.canvasColor
        ),
      },
    })),
  };
}

async function getOrInitHomeLayout() {
  const [existing] = await db
    .select()
    .from(schema.siteLayouts)
    .where(eq(schema.siteLayouts.pageSlug, 'home'))
    .limit(1);

  if (existing) return existing;

  const defaultLayout = createDefaultStudioLayout();
  const versionId = crypto.randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(schema.layoutVersions).values({
      id: versionId,
      pageSlug: 'home',
      versionNumber: 1,
      label: 'v1 • Editorial Marfim (Original)',
      summary: 'Layout boutique inicial Searchy, by Edson Grubert',
      state: defaultLayout,
      createdBy: 'SYSTEM',
      createdAt: now,
    });
    await tx.insert(schema.siteLayouts).values({
      id: 'layout-home',
      pageSlug: 'home',
      draftState: defaultLayout,
      publishedState: defaultLayout,
      publishedVersionId: versionId,
      updatedBy: 'SYSTEM',
      updatedAt: now,
    });
  });

  const [created] = await db
    .select()
    .from(schema.siteLayouts)
    .where(eq(schema.siteLayouts.pageSlug, 'home'))
    .limit(1);
  return created!;
}

apiRouter.get(
  '/storefront/layout',
  asyncHandler(async (_req, res) => {
    const layout = await getOrInitHomeLayout();
    return sendSuccess(res, {
      pageSlug: layout.pageSlug,
      publishedVersionId: layout.publishedVersionId,
      updatedAt: layout.updatedAt,
      layout: layout.publishedState,
    });
  })
);

apiRouter.get(
  '/admin/studio',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (_req, res) => {
    const layout = await getOrInitHomeLayout();
    const versions = await db
      .select()
      .from(schema.layoutVersions)
      .where(eq(schema.layoutVersions.pageSlug, 'home'))
      .orderBy(desc(schema.layoutVersions.versionNumber))
      .limit(20);

    const hasUnpublishedChanges =
      JSON.stringify(layout.draftState) !== JSON.stringify(layout.publishedState);

    return sendSuccess(res, {
      pageSlug: layout.pageSlug,
      draftState: layout.draftState,
      publishedState: layout.publishedState,
      publishedVersionId: layout.publishedVersionId,
      hasUnpublishedChanges,
      updatedAt: layout.updatedAt,
      versions,
    });
  })
);

apiRouter.put(
  '/admin/studio/draft',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const parsed = studioLayoutStateSchema.parse(req.body?.state ?? req.body);
    const sanitized = sanitizeStudioState(parsed);
    const current = await getOrInitHomeLayout();

    const [updated] = await db
      .update(schema.siteLayouts)
      .set({
        draftState: sanitized,
        updatedBy: req.authUser!.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.siteLayouts.pageSlug, 'home'))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'STUDIO_DRAFT_SAVED',
      'SiteLayout',
      'home',
      { preset: current.draftState.theme.presetName, count: current.draftState.components.length },
      { preset: sanitized.theme.presetName, count: sanitized.components.length },
      req.ip
    );

    const versions = await db
      .select()
      .from(schema.layoutVersions)
      .where(eq(schema.layoutVersions.pageSlug, 'home'))
      .orderBy(desc(schema.layoutVersions.versionNumber))
      .limit(20);

    return sendSuccess(res, {
      pageSlug: updated.pageSlug,
      draftState: updated.draftState,
      publishedState: updated.publishedState,
      publishedVersionId: updated.publishedVersionId,
      hasUnpublishedChanges:
        JSON.stringify(updated.draftState) !== JSON.stringify(updated.publishedState),
      updatedAt: updated.updatedAt,
      versions,
    });
  })
);

const publishStudioSchema = z.object({
  state: studioLayoutStateSchema.optional(),
  label: z.string().trim().max(80).optional(),
  summary: z.string().trim().max(180).optional(),
});

apiRouter.post(
  '/admin/studio/publish',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const parsed = publishStudioSchema.parse(req.body || {});
    const result = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.siteLayouts)
        .where(eq(schema.siteLayouts.pageSlug, 'home'))
        .limit(1);

      const baseState = parsed.state
        ? sanitizeStudioState(parsed.state)
        : current?.draftState || createDefaultStudioLayout();

      const [latestVersion] = await tx
        .select({ versionNumber: schema.layoutVersions.versionNumber })
        .from(schema.layoutVersions)
        .where(eq(schema.layoutVersions.pageSlug, 'home'))
        .orderBy(desc(schema.layoutVersions.versionNumber))
        .limit(1);

      const nextVersionNum = (latestVersion?.versionNumber || 0) + 1;
      const versionId = crypto.randomUUID();
      const now = new Date();
      const label =
        parsed.label?.trim() || `v${nextVersionNum} • ${baseState.theme.presetName}`;
      const summary =
        parsed.summary?.trim() ||
        `${baseState.components.filter((c) => c.visible).length} seções visíveis na loja`;

      await tx.insert(schema.layoutVersions).values({
        id: versionId,
        pageSlug: 'home',
        versionNumber: nextVersionNum,
        label,
        summary,
        state: baseState,
        createdBy: req.authUser!.name,
        createdAt: now,
      });

      const [updated] = await tx
        .update(schema.siteLayouts)
        .set({
          draftState: baseState,
          publishedState: baseState,
          publishedVersionId: versionId,
          updatedBy: req.authUser!.id,
          updatedAt: now,
        })
        .where(eq(schema.siteLayouts.pageSlug, 'home'))
        .returning();

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'STUDIO_LAYOUT_PUBLISHED',
        'SiteLayout',
        'home',
        { publishedVersionId: current?.publishedVersionId || null },
        { publishedVersionId: versionId, versionNumber: nextVersionNum, label },
        req.ip
      );

      const versions = await tx
        .select()
        .from(schema.layoutVersions)
        .where(eq(schema.layoutVersions.pageSlug, 'home'))
        .orderBy(desc(schema.layoutVersions.versionNumber))
        .limit(20);

      return { updated, versions };
    });

    return sendSuccess(res, {
      pageSlug: result.updated.pageSlug,
      draftState: result.updated.draftState,
      publishedState: result.updated.publishedState,
      publishedVersionId: result.updated.publishedVersionId,
      hasUnpublishedChanges: false,
      updatedAt: result.updated.updatedAt,
      versions: result.versions,
    });
  })
);

apiRouter.post(
  '/admin/studio/restore/:versionId',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const versionId = String(req.params.versionId);
    const publishNow = Boolean(req.body?.publishNow);

    const [versionRow] = await db
      .select()
      .from(schema.layoutVersions)
      .where(eq(schema.layoutVersions.id, versionId))
      .limit(1);

    if (!versionRow) {
      return sendError(res, AppError.notFound('LayoutVersion', versionId));
    }

    const restoredState = sanitizeStudioState(versionRow.state);
    const now = new Date();

    const [updated] = await db
      .update(schema.siteLayouts)
      .set({
        draftState: restoredState,
        ...(publishNow
          ? {
              publishedState: restoredState,
              publishedVersionId: versionRow.id,
            }
          : {}),
        updatedBy: req.authUser!.id,
        updatedAt: now,
      })
      .where(eq(schema.siteLayouts.pageSlug, 'home'))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      publishNow ? 'STUDIO_VERSION_RESTORED_AND_PUBLISHED' : 'STUDIO_VERSION_RESTORED_TO_DRAFT',
      'SiteLayout',
      'home',
      null,
      { versionId: versionRow.id, versionNumber: versionRow.versionNumber, label: versionRow.label },
      req.ip
    );

    const versions = await db
      .select()
      .from(schema.layoutVersions)
      .where(eq(schema.layoutVersions.pageSlug, 'home'))
      .orderBy(desc(schema.layoutVersions.versionNumber))
      .limit(20);

    return sendSuccess(res, {
      pageSlug: updated.pageSlug,
      draftState: updated.draftState,
      publishedState: updated.publishedState,
      publishedVersionId: updated.publishedVersionId,
      hasUnpublishedChanges:
        JSON.stringify(updated.draftState) !== JSON.stringify(updated.publishedState),
      updatedAt: updated.updatedAt,
      versions,
    });
  })
);

apiRouter.post(
  '/admin/studio/reset-default',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const defaultState = createDefaultStudioLayout();
    const [updated] = await db
      .update(schema.siteLayouts)
      .set({
        draftState: defaultState,
        updatedBy: req.authUser!.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.siteLayouts.pageSlug, 'home'))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'STUDIO_DRAFT_RESET_DEFAULT',
      'SiteLayout',
      'home',
      null,
      { preset: defaultState.theme.presetName },
      req.ip
    );

    const versions = await db
      .select()
      .from(schema.layoutVersions)
      .where(eq(schema.layoutVersions.pageSlug, 'home'))
      .orderBy(desc(schema.layoutVersions.versionNumber))
      .limit(20);

    return sendSuccess(res, {
      pageSlug: updated.pageSlug,
      draftState: updated.draftState,
      publishedState: updated.publishedState,
      publishedVersionId: updated.publishedVersionId,
      hasUnpublishedChanges:
        JSON.stringify(updated.draftState) !== JSON.stringify(updated.publishedState),
      updatedAt: updated.updatedAt,
      versions,
    });
  })
);

// ==========================================
// 18. BIBLIOTECA CENTRAL DE MÍDIAS
// ==========================================
async function collectMediaReferences(targetUrl: string): Promise<string[]> {
  const [prodImages, cats, lookbooks, [settingsRow]] = await Promise.all([
    db.select({ productId: schema.productImages.productId, url: schema.productImages.url }).from(schema.productImages),
    db.select({ name: schema.categories.name, imageUrl: schema.categories.imageUrl }).from(schema.categories),
    db.select({ title: schema.editorialPosts.title, coverImageUrl: schema.editorialPosts.coverImageUrl }).from(schema.editorialPosts),
    db.select().from(schema.storeSettings).where(eq(schema.storeSettings.id, 'settings-main')).limit(1),
  ]);

  const refs: string[] = [];
  const normalized = targetUrl.trim();

  if (prodImages.some((img) => img.url.trim() === normalized)) {
    const countRefs = prodImages.filter((img) => img.url.trim() === normalized).length;
    refs.push(`${countRefs} foto(s) de produto`);
  }
  const matchedCats = cats.filter((c) => c.imageUrl.trim() === normalized).map((c) => c.name);
  if (matchedCats.length > 0) {
    refs.push(`Categoria (${matchedCats.join(', ')})`);
  }
  const matchedLooks = lookbooks.filter((l) => l.coverImageUrl.trim() === normalized).map((l) => l.title);
  if (matchedLooks.length > 0) {
    refs.push(`Lookbook (${matchedLooks.join(', ')})`);
  }
  const banners = settingsRow?.config?.heroBanners || [];
  if (banners.some((b) => b.img.trim() === normalized)) {
    refs.push('Banner principal da Home');
  }

  return refs;
}

const mediaFolderEnum = z.enum(['Alfaiataria', 'Lookbook', 'Banners', 'Tecidos', 'Geral']);

apiRouter.get(
  '/admin/media',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const folderFilter = typeof req.query.folder === 'string' ? req.query.folder : 'all';
    const qFilter = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const [assets, prodImages, cats, lookbooks, [settingsRow]] = await Promise.all([
      db.select().from(schema.mediaAssets).orderBy(desc(schema.mediaAssets.createdAt)),
      db.select({ url: schema.productImages.url }).from(schema.productImages),
      db.select({ imageUrl: schema.categories.imageUrl }).from(schema.categories),
      db.select({ coverImageUrl: schema.editorialPosts.coverImageUrl }).from(schema.editorialPosts),
      db.select().from(schema.storeSettings).where(eq(schema.storeSettings.id, 'settings-main')).limit(1),
    ]);

    const bannerUrls = (settingsRow?.config?.heroBanners || []).map((b) => b.img.trim());

    const enriched = assets
      .filter((a) => folderFilter === 'all' || a.folder === folderFilter)
      .filter((a) => {
        if (!qFilter) return true;
        return (
          a.title.toLowerCase().includes(qFilter) ||
          a.altText.toLowerCase().includes(qFilter) ||
          (a.tags || []).some((t) => t.toLowerCase().includes(qFilter))
        );
      })
      .map((a) => {
        const u = a.url.trim();
        const usageCount =
          prodImages.filter((x) => x.url.trim() === u).length +
          cats.filter((x) => x.imageUrl.trim() === u).length +
          lookbooks.filter((x) => x.coverImageUrl.trim() === u).length +
          bannerUrls.filter((x) => x === u).length;
        return {
          ...a,
          usageCount,
        };
      });

    return sendSuccess(res, enriched);
  })
);

const registerMediaUrlSchema = z.object({
  title: z.string().trim().min(2, 'Informe um título para a mídia.').max(120),
  url: z.string().trim().min(5, 'Informe uma URL válida.'),
  folder: mediaFolderEnum.default('Geral'),
  altText: z.string().trim().max(240).optional().default(''),
  tags: z.array(z.string().trim().max(32)).max(12).optional().default([]),
  sourceCredits: z.string().trim().max(120).optional().default('Acervo Searchy'),
});

apiRouter.post(
  '/admin/media',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const parsed = registerMediaUrlSchema.parse(req.body);
    if (!isSafeImageUrl(parsed.url)) {
      return sendError(res, AppError.validation('URL de imagem inválida. Use HTTPS ou /uploads/.'));
    }

    const sha256Hash = crypto.createHash('sha256').update(parsed.url).digest('hex');
    const [existing] = await db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.sha256Hash, sha256Hash))
      .limit(1);

    if (existing) {
      return sendSuccess(res, { asset: existing, duplicate: true }, 200);
    }

    const [created] = await db
      .insert(schema.mediaAssets)
      .values({
        id: `med-${crypto.randomUUID().slice(0, 8)}`,
        title: parsed.title,
        url: parsed.url,
        mimeType: 'image/jpeg',
        sizeBytes: 0,
        sha256Hash,
        folder: parsed.folder,
        tags: parsed.tags,
        altText: parsed.altText || parsed.title,
        focalPoint: { x: 50, y: 35 },
        sourceCredits: parsed.sourceCredits,
        createdBy: req.authUser!.id,
        createdAt: new Date(),
      })
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'MEDIA_URL_REGISTERED',
      'MediaAsset',
      created.id,
      null,
      { title: created.title, url: created.url },
      req.ip
    );

    return sendSuccess(res, { asset: created, duplicate: false }, 201);
  })
);

const uploadMediaSchema = z.object({
  title: z.string().trim().min(2, 'Informe um título para a imagem.').max(120),
  dataBase64: z.string().min(16, 'Arquivo de imagem ausente.'),
  folder: mediaFolderEnum.default('Geral'),
  altText: z.string().trim().max(240).optional().default(''),
  tags: z.array(z.string().trim().max(32)).max(12).optional().default([]),
  sourceCredits: z.string().trim().max(120).optional().default('Acervo Searchy (Upload Local)'),
});

apiRouter.post(
  '/admin/media/upload',
  requireStaffOrScope(['OWNER', 'EDITOR'], ['catalog:write', 'achadinhos:write']),
  asyncHandler(async (req, res) => {
    const parsed = uploadMediaSchema.parse(req.body);
    const cleaned = parsed.dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(cleaned, 'base64');

    const MAX_BYTES = 5 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > MAX_BYTES) {
      return sendError(
        res,
        AppError.validation('O arquivo de imagem deve ter entre 1 byte e 5 MB.')
      );
    }

    const detected = detectImageMagicBytes(buffer);
    if (!detected) {
      return sendError(
        res,
        AppError.validation(
          'Formato de arquivo não suportado. Envie uma imagem válida em JPG, PNG, WebP ou GIF.'
        )
      );
    }

    const sha256Hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const [existing] = await db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.sha256Hash, sha256Hash))
      .limit(1);

    if (existing) {
      return sendSuccess(res, { asset: existing, duplicate: true }, 200);
    }

    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    const safeFileName = `searchy-${crypto.randomUUID()}.${detected.ext}`;
    const resolvedTarget = path.resolve(UPLOADS_DIR, safeFileName);
    if (!resolvedTarget.startsWith(UPLOADS_DIR + path.sep)) {
      throw AppError.validation('Caminho de destino inválido.');
    }

    fs.writeFileSync(resolvedTarget, buffer);
    const publicUrl = `/uploads/${safeFileName}`;

    const [created] = await db
      .insert(schema.mediaAssets)
      .values({
        id: `med-${crypto.randomUUID().slice(0, 8)}`,
        title: parsed.title,
        url: publicUrl,
        mimeType: detected.mimeType,
        sizeBytes: buffer.length,
        sha256Hash,
        folder: parsed.folder,
        tags: parsed.tags,
        altText: parsed.altText || parsed.title,
        focalPoint: { x: 50, y: 35 },
        sourceCredits: parsed.sourceCredits,
        createdBy: getAuditActorId(req),
        createdAt: new Date(),
      })
      .returning();

    await recordAuditEntry(
      db,
      getAuditActorId(req),
      'MEDIA_UPLOADED',
      'MediaAsset',
      created.id,
      null,
      { title: created.title, url: created.url, sizeBytes: created.sizeBytes },
      req.ip
    );

    return sendSuccess(res, { asset: created, duplicate: false }, 201);
  })
);

const updateMediaSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  folder: mediaFolderEnum.optional(),
  altText: z.string().trim().max(240).optional(),
  tags: z.array(z.string().trim().max(32)).max(12).optional(),
  sourceCredits: z.string().trim().max(120).optional(),
  focalPoint: z
    .object({
      x: z.number().min(0).max(100),
      y: z.number().min(0).max(100),
    })
    .optional(),
});

apiRouter.patch(
  '/admin/media/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const parsed = updateMediaSchema.parse(req.body);

    const [current] = await db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.id, id))
      .limit(1);

    if (!current) return sendError(res, AppError.notFound('MediaAsset', id));

    const [updated] = await db
      .update(schema.mediaAssets)
      .set({
        title: parsed.title ?? current.title,
        folder: parsed.folder ?? current.folder,
        altText: parsed.altText ?? current.altText,
        tags: parsed.tags ?? current.tags,
        sourceCredits: parsed.sourceCredits ?? current.sourceCredits,
        focalPoint: parsed.focalPoint ?? current.focalPoint,
      })
      .where(eq(schema.mediaAssets.id, id))
      .returning();

    return sendSuccess(res, updated);
  })
);

apiRouter.delete(
  '/admin/media/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [asset] = await db
      .select()
      .from(schema.mediaAssets)
      .where(eq(schema.mediaAssets.id, id))
      .limit(1);

    if (!asset) return sendError(res, AppError.notFound('MediaAsset', id));

    const refs = await collectMediaReferences(asset.url);
    if (refs.length > 0) {
      return sendError(
        res,
        AppError.conflict(
          `Esta imagem não pode ser excluída porque está em uso em: ${refs.join(', ')}.`
        )
      );
    }

    await db.delete(schema.mediaAssets).where(eq(schema.mediaAssets.id, id));

    if (asset.url.startsWith('/uploads/')) {
      const fileName = path.basename(asset.url);
      const resolvedFile = path.resolve(UPLOADS_DIR, fileName);
      if (resolvedFile.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolvedFile)) {
        fs.unlinkSync(resolvedFile);
      }
    }

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'MEDIA_DELETED',
      'MediaAsset',
      id,
      { title: asset.title, url: asset.url },
      null,
      req.ip
    );

    return sendSuccess(res, { id, deleted: true });
  })
);

// ==========================================
// 19. LOOKBOOK EDITORIAL INTERATIVO (CATÁLOGO REAL)
// ==========================================
async function enrichLookbookPosts(
  posts: (typeof schema.editorialPosts.$inferSelect)[],
  onlyActiveProducts: boolean
) {
  if (posts.length === 0) return [];

  const [allProducts, allVariants, allImages, allInventory] = await Promise.all([
    db.select().from(schema.products),
    db.select().from(schema.productVariants),
    db.select().from(schema.productImages).orderBy(schema.productImages.position),
    db.select().from(schema.inventory),
  ]);

  return posts.map((post) => {
    const enrichedHotspots = (post.hotspots || [])
      .map((hs) => {
        const prod = allProducts.find((p) => p.id === hs.productId);
        if (!prod || (onlyActiveProducts && !prod.isActive)) return null;

        const variants = allVariants.filter((v) => v.productId === prod.id && v.isActive);
        const images = allImages.filter((im) => im.productId === prod.id);
        const coverImage = images.find((im) => im.isCover)?.url || images[0]?.url || '';
        const prices = variants.map((v) => v.promoPriceCents || v.priceCents);
        const minPriceCents = prices.length > 0 ? Math.min(...prices) : 0;
        const originalPrices = variants.map((v) => v.priceCents);
        const basePriceCents = originalPrices.length > 0 ? Math.min(...originalPrices) : minPriceCents;
        const totalAvailable = variants.reduce((sum, v) => {
          const inv = allInventory.find((i) => i.variantId === v.id);
          return sum + Math.max(0, (inv?.totalQuantity ?? 0) - (inv?.reservedQuantity ?? 0));
        }, 0);

        return {
          ...hs,
          product: {
            id: prod.id,
            name: prod.name,
            slug: prod.slug,
            coverImage,
            minPriceCents,
            minPriceFormatted: formatBRL(minPriceCents),
            basePriceFormatted: formatBRL(basePriceCents),
            hasPromo: minPriceCents < basePriceCents,
            totalAvailable,
            inStock: totalAvailable > 0,
          },
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return {
      ...post,
      hotspots: enrichedHotspots,
    };
  });
}

apiRouter.get(
  '/lookbook',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const allPosts = await db
      .select()
      .from(schema.editorialPosts)
      .orderBy(desc(schema.editorialPosts.publishedAt), desc(schema.editorialPosts.createdAt));

    const visiblePosts = allPosts.filter(
      (p) =>
        p.status === 'PUBLISHED' ||
        (p.status === 'SCHEDULED' && p.scheduledFor && new Date(p.scheduledFor) <= now)
    );

    const enriched = await enrichLookbookPosts(visiblePosts, true);
    return sendSuccess(res, enriched);
  })
);

apiRouter.get(
  '/admin/lookbook',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const allPosts = await db
      .select()
      .from(schema.editorialPosts)
      .orderBy(desc(schema.editorialPosts.updatedAt));

    const enriched = await enrichLookbookPosts(allPosts, false);
    return sendSuccess(res, enriched);
  })
);

const hotspotSchema = z.object({
  id: z.string().trim().min(1).max(60),
  productId: z.string().trim().min(1),
  xPercent: z.number().min(2).max(98),
  yPercent: z.number().min(2).max(98),
  label: z.string().trim().max(80).optional(),
});

const upsertLookbookSchema = z.object({
  title: z.string().trim().min(3, 'Título do look deve ter ao menos 3 caracteres.').max(140),
  slug: z.string().trim().max(160).optional(),
  subtitle: z.string().trim().max(320).optional().default(''),
  collectionTag: z.string().trim().min(2).max(60).optional().default('Searchy Editorial'),
  coverImageUrl: z.string().trim().min(5, 'Selecione uma fotografia principal.'),
  videoUrl: z.string().trim().max(260).optional().default(''),
  status: z.enum(['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED']).default('PUBLISHED'),
  scheduledFor: z.string().datetime().nullable().optional(),
  hotspots: z.array(hotspotSchema).max(12).default([]),
});

apiRouter.post(
  '/admin/lookbook',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const parsed = upsertLookbookSchema.parse(req.body);
    if (!isSafeImageUrl(parsed.coverImageUrl)) {
      return sendError(res, AppError.validation('URL da imagem do Lookbook inválida.'));
    }

    const now = new Date();
    const id = `look-${crypto.randomUUID().slice(0, 8)}`;
    const slug = `${toSlug(parsed.slug || parsed.title)}-${id.slice(-4)}`;

    const [created] = await db
      .insert(schema.editorialPosts)
      .values({
        id,
        title: parsed.title,
        slug,
        subtitle: parsed.subtitle,
        collectionTag: parsed.collectionTag,
        coverImageUrl: parsed.coverImageUrl.trim(),
        videoUrl: parsed.videoUrl,
        status: parsed.status,
        scheduledFor: parsed.scheduledFor ? new Date(parsed.scheduledFor) : null,
        publishedAt: parsed.status === 'PUBLISHED' ? now : null,
        hotspots: parsed.hotspots,
        createdBy: req.authUser!.id,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'LOOKBOOK_CREATED',
      'EditorialPost',
      created.id,
      null,
      { title: created.title, status: created.status },
      req.ip
    );

    const [enriched] = await enrichLookbookPosts([created], false);
    return sendSuccess(res, enriched, 201);
  })
);

apiRouter.put(
  '/admin/lookbook/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const parsed = upsertLookbookSchema.parse(req.body);
    if (!isSafeImageUrl(parsed.coverImageUrl)) {
      return sendError(res, AppError.validation('URL da imagem do Lookbook inválida.'));
    }

    const [current] = await db
      .select()
      .from(schema.editorialPosts)
      .where(eq(schema.editorialPosts.id, id))
      .limit(1);

    if (!current) return sendError(res, AppError.notFound('Lookbook', id));

    const now = new Date();
    const [updated] = await db
      .update(schema.editorialPosts)
      .set({
        title: parsed.title,
        subtitle: parsed.subtitle,
        collectionTag: parsed.collectionTag,
        coverImageUrl: parsed.coverImageUrl.trim(),
        videoUrl: parsed.videoUrl,
        status: parsed.status,
        scheduledFor: parsed.scheduledFor ? new Date(parsed.scheduledFor) : null,
        publishedAt:
          parsed.status === 'PUBLISHED' && !current.publishedAt ? now : current.publishedAt,
        hotspots: parsed.hotspots,
        updatedAt: now,
      })
      .where(eq(schema.editorialPosts.id, id))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'LOOKBOOK_UPDATED',
      'EditorialPost',
      id,
      { title: current.title, status: current.status },
      { title: updated.title, status: updated.status },
      req.ip
    );

    const [enriched] = await enrichLookbookPosts([updated], false);
    return sendSuccess(res, enriched);
  })
);

apiRouter.patch(
  '/admin/lookbook/:id/status',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const statusSchema = z.object({
      status: z.enum(['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED']),
    });
    const parsed = statusSchema.parse(req.body);

    const [current] = await db
      .select()
      .from(schema.editorialPosts)
      .where(eq(schema.editorialPosts.id, id))
      .limit(1);

    if (!current) return sendError(res, AppError.notFound('Lookbook', id));

    const [updated] = await db
      .update(schema.editorialPosts)
      .set({
        status: parsed.status,
        publishedAt:
          parsed.status === 'PUBLISHED' && !current.publishedAt ? new Date() : current.publishedAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.editorialPosts.id, id))
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'LOOKBOOK_STATUS_CHANGED',
      'EditorialPost',
      id,
      { status: current.status },
      { status: updated.status },
      req.ip
    );

    const [enriched] = await enrichLookbookPosts([updated], false);
    return sendSuccess(res, enriched);
  })
);

apiRouter.delete(
  '/admin/lookbook/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [deleted] = await db
      .delete(schema.editorialPosts)
      .where(eq(schema.editorialPosts.id, id))
      .returning();

    if (!deleted) return sendError(res, AppError.notFound('Lookbook', id));

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'LOOKBOOK_DELETED',
      'EditorialPost',
      id,
      { title: deleted.title },
      null,
      req.ip
    );

    return sendSuccess(res, { id, deleted: true });
  })
);

// ==========================================
// 20. PERFIL, ENDEREÇOS, FAVORITOS, AVALIAÇÕES & TROCAS (PARTE 5)
// ==========================================
const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Nome deve ter pelo menos 2 caracteres.'),
  phone: z.string().trim().max(30).optional().default(''),
  cpf: z.string().trim().max(20).optional().default(''),
});

apiRouter.patch(
  '/customer/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = updateProfileSchema.parse(req.body);
    const [updated] = await db
      .update(schema.users)
      .set({
        name: parsed.name,
        phone: parsed.phone,
        cpf: parsed.cpf,
        updatedAt: new Date(),
      })
      .where(eq(schema.users.id, req.authUser!.id))
      .returning({
        id: schema.users.id,
        name: schema.users.name,
        email: schema.users.email,
        role: schema.users.role,
        phone: schema.users.phone,
        cpf: schema.users.cpf,
      });

    if (!updated) return sendError(res, AppError.notFound('Usuário', req.authUser!.id));
    return sendSuccess(res, { user: updated });
  })
);

apiRouter.get(
  '/customer/addresses',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = await db
      .select()
      .from(schema.addresses)
      .where(eq(schema.addresses.userId, req.authUser!.id))
      .orderBy(desc(schema.addresses.isDefault), desc(schema.addresses.createdAt));

    return sendSuccess(res, rows);
  })
);

const customerAddressSchema = z.object({
  label: z.string().trim().min(1).max(40).default('Principal'),
  recipientName: z.string().trim().min(2, 'Destinatário obrigatório.'),
  zipCode: z.string().trim().min(8, 'CEP inválido.').max(12),
  street: z.string().trim().min(2, 'Rua obrigatória.'),
  number: z.string().trim().min(1, 'Número obrigatório.'),
  complement: z.string().trim().max(80).optional().default(''),
  neighborhood: z.string().trim().min(1, 'Bairro obrigatório.'),
  city: z.string().trim().min(2, 'Cidade obrigatória.'),
  state: z.string().trim().min(2, 'UF obrigatório.').max(2),
  isDefault: z.boolean().optional().default(false),
});

apiRouter.post(
  '/customer/addresses',
  requireAuth,
  asyncHandler(async (req, res) => {
    const parsed = customerAddressSchema.parse(req.body);

    const created = await db.transaction(async (tx) => {
      const existing = await tx
        .select({ id: schema.addresses.id })
        .from(schema.addresses)
        .where(eq(schema.addresses.userId, req.authUser!.id));

      const shouldBeDefault = parsed.isDefault || existing.length === 0;
      if (shouldBeDefault) {
        await tx
          .update(schema.addresses)
          .set({ isDefault: false })
          .where(eq(schema.addresses.userId, req.authUser!.id));
      }

      const [inserted] = await tx
        .insert(schema.addresses)
        .values({
          id: `addr-${crypto.randomUUID().slice(0, 10)}`,
          userId: req.authUser!.id,
          label: parsed.label,
          recipientName: parsed.recipientName,
          zipCode: parsed.zipCode,
          street: parsed.street,
          number: parsed.number,
          complement: parsed.complement,
          neighborhood: parsed.neighborhood,
          city: parsed.city,
          state: parsed.state.toUpperCase(),
          isDefault: shouldBeDefault,
          createdAt: new Date(),
        })
        .returning();

      return inserted;
    });

    return sendSuccess(res, created, 201);
  })
);

apiRouter.put(
  '/customer/addresses/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const parsed = customerAddressSchema.partial().parse(req.body);

    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.addresses)
        .where(eq(schema.addresses.id, id))
        .limit(1);

      if (!current) throw AppError.notFound('Endereço', id);
      if (current.userId !== req.authUser!.id) {
        throw new AppError('FORBIDDEN', 'Você não tem permissão para alterar este endereço.', 403);
      }

      if (parsed.isDefault) {
        await tx
          .update(schema.addresses)
          .set({ isDefault: false })
          .where(eq(schema.addresses.userId, req.authUser!.id));
      }

      const [saved] = await tx
        .update(schema.addresses)
        .set({
          label: parsed.label ?? current.label,
          recipientName: parsed.recipientName ?? current.recipientName,
          zipCode: parsed.zipCode ?? current.zipCode,
          street: parsed.street ?? current.street,
          number: parsed.number ?? current.number,
          complement: parsed.complement !== undefined ? parsed.complement : current.complement,
          neighborhood: parsed.neighborhood ?? current.neighborhood,
          city: parsed.city ?? current.city,
          state: parsed.state ? parsed.state.toUpperCase() : current.state,
          isDefault: parsed.isDefault ?? current.isDefault,
        })
        .where(eq(schema.addresses.id, id))
        .returning();

      return saved;
    });

    return sendSuccess(res, updated);
  })
);

apiRouter.delete(
  '/customer/addresses/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [current] = await db
      .select()
      .from(schema.addresses)
      .where(eq(schema.addresses.id, id))
      .limit(1);

    if (!current) return sendError(res, AppError.notFound('Endereço', id));
    if (current.userId !== req.authUser!.id) {
      return sendError(
        res,
        new AppError('FORBIDDEN', 'Você não tem permissão para excluir este endereço.', 403)
      );
    }

    await db.delete(schema.addresses).where(eq(schema.addresses.id, id));
    return sendSuccess(res, { id, deleted: true });
  })
);

apiRouter.get(
  '/customer/wishlist',
  requireAuth,
  asyncHandler(async (req, res) => {
    const savedRows = await db
      .select()
      .from(schema.wishlistItems)
      .where(eq(schema.wishlistItems.userId, req.authUser!.id))
      .orderBy(desc(schema.wishlistItems.createdAt));

    if (savedRows.length === 0) {
      return sendSuccess(res, []);
    }

    const productIds = savedRows.map((w) => w.productId);
    const [prods, cats, variants, images] = await Promise.all([
      db.select().from(schema.products).where(inArray(schema.products.id, productIds)),
      db.select().from(schema.categories),
      db
        .select()
        .from(schema.productVariants)
        .where(
          and(
            inArray(schema.productVariants.productId, productIds),
            eq(schema.productVariants.isActive, true)
          )
        ),
      db
        .select()
        .from(schema.productImages)
        .where(inArray(schema.productImages.productId, productIds))
        .orderBy(schema.productImages.position),
    ]);

    const variantIds = variants.map((v) => v.id);
    const invRows =
      variantIds.length > 0
        ? await db.select().from(schema.inventory).where(inArray(schema.inventory.variantId, variantIds))
        : [];

    const enriched = savedRows
      .map((w) => {
        const prod = prods.find((p) => p.id === w.productId && p.isActive);
        if (!prod) return null;
        const cat = cats.find((c) => c.id === prod.categoryId);
        const prodVars = variants.filter((v) => v.productId === prod.id);
        const prodImgs = images.filter((i) => i.productId === prod.id);
        const minPrice = prodVars.length > 0 ? Math.min(...prodVars.map((v) => v.priceCents)) : 0;
        const promoCandidates = prodVars
          .map((v) => v.promoPriceCents)
          .filter((p): p is number => typeof p === 'number' && p > 0);
        const minPromo = promoCandidates.length > 0 ? Math.min(...promoCandidates) : null;
        const inStock = prodVars.some((v) => {
          const inv = invRows.find((i) => i.variantId === v.id);
          return inv ? inv.totalQuantity - inv.reservedQuantity > 0 : false;
        });

        return {
          id: w.id,
          productId: prod.id,
          slug: prod.slug,
          name: prod.name,
          categoryName: cat?.name || 'Atelier Searchy',
          coverImage: prodImgs.find((i) => i.isCover)?.url || prodImgs[0]?.url || '',
          minPriceCents: minPrice,
          minPriceFormatted: formatBRL(minPrice),
          promoPriceCents: minPromo,
          promoPriceFormatted: minPromo ? formatBRL(minPromo) : null,
          inStock,
          createdAt: w.createdAt,
        };
      })
      .filter(Boolean);

    return sendSuccess(res, enriched);
  })
);

apiRouter.post(
  '/customer/wishlist/:productId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = String(req.params.productId);
    const [prod] = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(and(eq(schema.products.id, productId), eq(schema.products.isActive, true)))
      .limit(1);

    if (!prod) return sendError(res, AppError.notFound('Produto', productId));

    const [existing] = await db
      .select()
      .from(schema.wishlistItems)
      .where(
        and(
          eq(schema.wishlistItems.userId, req.authUser!.id),
          eq(schema.wishlistItems.productId, productId)
        )
      )
      .limit(1);

    if (existing) {
      return sendSuccess(res, { productId, saved: true });
    }

    await db.insert(schema.wishlistItems).values({
      id: `wish-${crypto.randomUUID().slice(0, 10)}`,
      userId: req.authUser!.id,
      productId,
      createdAt: new Date(),
    });

    return sendSuccess(res, { productId, saved: true }, 201);
  })
);

apiRouter.delete(
  '/customer/wishlist/:productId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = String(req.params.productId);
    await db
      .delete(schema.wishlistItems)
      .where(
        and(
          eq(schema.wishlistItems.userId, req.authUser!.id),
          eq(schema.wishlistItems.productId, productId)
        )
      );

    return sendSuccess(res, { productId, saved: false });
  })
);

async function findEligibleOrderItemForReview(userId: string, productId: string) {
  const [variants, userOrders, existingReviews] = await Promise.all([
    db
      .select({ id: schema.productVariants.id, size: schema.productVariants.size })
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, productId)),
    db
      .select()
      .from(schema.orders)
      .where(eq(schema.orders.userId, userId))
      .orderBy(desc(schema.orders.createdAt)),
    db
      .select({ orderItemId: schema.reviews.orderItemId })
      .from(schema.reviews)
      .where(and(eq(schema.reviews.userId, userId), eq(schema.reviews.productId, productId))),
  ]);

  const variantIdSet = new Set(variants.map((v) => v.id));
  const reviewedOrderItemIds = new Set(existingReviews.map((r) => r.orderItemId));

  const validOrders = userOrders.filter((o) => o.orderStatus !== 'CANCELLED');
  if (validOrders.length === 0) {
    return { canReview: false, reason: 'NO_PURCHASE' as const, eligibleItem: null };
  }

  const orderItems = await db
    .select()
    .from(schema.orderItems)
    .where(
      inArray(
        schema.orderItems.orderId,
        validOrders.map((o) => o.id)
      )
    );

  const purchasedItemsForProduct = orderItems.filter((oi) => variantIdSet.has(oi.variantId));
  if (purchasedItemsForProduct.length === 0) {
    return { canReview: false, reason: 'NO_PURCHASE' as const, eligibleItem: null };
  }

  const unreviewed = purchasedItemsForProduct.find((oi) => !reviewedOrderItemIds.has(oi.id));
  if (!unreviewed) {
    return { canReview: false, reason: 'ALREADY_REVIEWED' as const, eligibleItem: null };
  }

  return {
    canReview: true,
    reason: 'ELIGIBLE' as const,
    eligibleItem: {
      orderItemId: unreviewed.id,
      purchasedSize: unreviewed.size,
    },
  };
}

apiRouter.get(
  '/products/:id/can-review',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = String(req.params.id);
    const result = await findEligibleOrderItemForReview(req.authUser!.id, productId);
    return sendSuccess(res, result);
  })
);

const createReviewSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  fitFeedback: z.enum(['SMALLER', 'TRUE_TO_SIZE', 'LARGER']),
  title: z.string().trim().min(3, 'Informe um título para sua avaliação.').max(120),
  comment: z.string().trim().min(10, 'Escreva pelo menos 10 caracteres no comentário.').max(800),
});

apiRouter.post(
  '/products/:id/reviews',
  requireAuth,
  asyncHandler(async (req, res) => {
    const productId = String(req.params.id);
    const parsed = createReviewSchema.parse(req.body);

    const [prod] = await db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(eq(schema.products.id, productId))
      .limit(1);

    if (!prod) return sendError(res, AppError.notFound('Produto', productId));

    const eligibility = await findEligibleOrderItemForReview(req.authUser!.id, productId);
    if (!eligibility.canReview || !eligibility.eligibleItem) {
      const message =
        eligibility.reason === 'ALREADY_REVIEWED'
          ? 'Você já avaliou a sua compra desta peça.'
          : 'Apenas clientes com compra confirmada desta peça podem enviar avaliação verificada.';
      return sendError(res, new AppError('FORBIDDEN', message, 403));
    }

    const [created] = await db
      .insert(schema.reviews)
      .values({
        id: `rev-${crypto.randomUUID().slice(0, 10)}`,
        productId,
        userId: req.authUser!.id,
        userName: req.authUser!.name,
        orderItemId: eligibility.eligibleItem.orderItemId,
        rating: parsed.rating,
        fitFeedback: parsed.fitFeedback,
        title: parsed.title,
        comment: parsed.comment,
        purchasedSize: eligibility.eligibleItem.purchasedSize,
        isVerifiedPurchase: true,
        createdAt: new Date(),
      })
      .returning();

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'REVIEW_CREATED',
      'Review',
      created.id,
      null,
      { productId, rating: created.rating, fitFeedback: created.fitFeedback },
      req.ip
    );

    return sendSuccess(res, created, 201);
  })
);

apiRouter.delete(
  '/admin/reviews/:id',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const [deleted] = await db
      .delete(schema.reviews)
      .where(eq(schema.reviews.id, id))
      .returning();

    if (!deleted) return sendError(res, AppError.notFound('Avaliação', id));

    await recordAuditEntry(
      db,
      req.authUser!.id,
      'REVIEW_DELETED',
      'Review',
      id,
      { productId: deleted.productId, title: deleted.title },
      null,
      req.ip
    );

    return sendSuccess(res, { id, deleted: true });
  })
);

apiRouter.get(
  '/admin/returns',
  requireRole('OWNER', 'OPERATOR'),
  asyncHandler(async (_req, res) => {
    const [allReturns, allOrders, allUsers] = await Promise.all([
      db.select().from(schema.returnRequests).orderBy(desc(schema.returnRequests.createdAt)),
      db.select().from(schema.orders),
      db
        .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
        .from(schema.users),
    ]);

    const enriched = allReturns.map((ret) => {
      const order = allOrders.find((o) => o.id === ret.orderId);
      const customer = allUsers.find((u) => u.id === (ret.userId || order?.userId));
      return {
        ...ret,
        displayId: order?.displayId || ret.orderId.slice(0, 8),
        customerName:
          order?.shippingAddress?.recipientName || customer?.name || 'Cliente Searchy',
        customerEmail:
          customer?.email || order?.guestEmail || order?.shippingAddress?.email || '',
        orderTotalFormatted: order ? formatBRL(order.totalCents) : '',
      };
    });

    return sendSuccess(res, enriched);
  })
);

const updateReturnStatusSchema = z.object({
  status: z.enum(['REQUESTED', 'APPROVED', 'RECEIVED', 'EXCHANGED', 'REFUNDED', 'REJECTED']),
});

apiRouter.patch(
  '/admin/returns/:id/status',
  requireRole('OWNER', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const id = String(req.params.id);
    const parsed = updateReturnStatusSchema.parse(req.body);

    const updated = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.returnRequests)
        .where(eq(schema.returnRequests.id, id))
        .limit(1);

      if (!current) throw AppError.notFound('Solicitação de Troca/Devolução', id);

      const [saved] = await tx
        .update(schema.returnRequests)
        .set({ status: parsed.status })
        .where(eq(schema.returnRequests.id, id))
        .returning();

      const syncedOrderReturnStatus: 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'REFUNDED' | 'REJECTED' =
        parsed.status === 'EXCHANGED' ? 'APPROVED' : parsed.status;

      await tx
        .update(schema.orders)
        .set({
          returnStatus: syncedOrderReturnStatus,
          updatedAt: new Date(),
        })
        .where(eq(schema.orders.id, current.orderId));

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'RETURN_STATUS_UPDATED',
        'ReturnRequest',
        id,
        { status: current.status },
        { status: saved.status },
        req.ip
      );

      return saved;
    });

    return sendSuccess(res, updated);
  })
);

// ==========================================
// 19. AUDITORIA DE PREÇOS, MARGEM & PROTEÇÃO DE CUSTO
// ==========================================
apiRouter.get(
  '/admin/pricing-audit',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const productId = typeof req.query.productId === 'string' ? req.query.productId : undefined;
    const couponId = typeof req.query.couponId === 'string' ? req.query.couponId : undefined;
    const report = await executePricingAudit({
      filterProductId: productId,
      filterCouponId: couponId,
    });
    return sendSuccess(res, report);
  })
);

apiRouter.post(
  '/admin/pricing-audit/run',
  requireRole('OWNER', 'EDITOR', 'OPERATOR'),
  asyncHandler(async (req, res) => {
    const report = await executePricingAudit();
    await recordAuditEntry(
      db,
      req.authUser!.id,
      'PRICING_AUDIT_EXECUTED',
      'PricingAudit',
      'catalog-full',
      null,
      report.summary,
      req.ip
    );
    return sendSuccess(res, report);
  })
);

apiRouter.put(
  '/admin/pricing-audit/config',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const schemaCfg = z.object({
      autoPreAuditOnSave: z.boolean().optional(),
      includeGatewayFeeInCost: z.boolean().optional(),
      gatewayFeePercent: z.coerce.number().min(0).max(40).optional(),
      fixedExpenseCents: z.coerce.number().int().min(0).max(500000).optional(),
      minMarginPercent: z.coerce.number().min(0).max(80).optional(),
      allowCouponOnPromoByDefault: z.boolean().optional(),
      blockNegativeMarginAtCheckout: z.boolean().optional(),
      blockSaveOnNegativeMargin: z.boolean().optional(),
    });
    const parsed = schemaCfg.parse(req.body) as Partial<PricingProtectionConfig>;
    const config = await updatePricingProtectionConfig(parsed, req.authUser!.id, req.ip);
    const report = await executePricingAudit();
    return sendSuccess(res, { config, report });
  })
);

apiRouter.post(
  '/admin/pricing-audit/fix',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const schemaFix = z.object({
      mode: z.enum(['SINGLE', 'BATCH_NEGATIVE', 'BATCH_ALL']).default('SINGLE'),
      findingId: z.string().optional(),
      disableGlobalStackingIfNeeded: z.boolean().optional().default(true),
    });
    const parsed = schemaFix.parse(req.body);
    const result = await applyPricingAuditAutoFix({
      mode: parsed.mode,
      findingId: parsed.findingId,
      disableGlobalStackingIfNeeded: parsed.disableGlobalStackingIfNeeded,
      actorId: req.authUser!.id,
      ipAddress: req.ip,
    });
    if (result.liveUpdated) {
      await broadcastLiveUpdate();
    }
    return sendSuccess(res, {
      appliedCount: result.appliedCount,
      report: result.reportAfter,
    });
  })
);

apiRouter.patch(
  '/admin/variants/:id/pricing',
  requireRole('OWNER', 'EDITOR'),
  asyncHandler(async (req, res) => {
    const variantId = String(req.params.id);
    const schemaVarPricing = z.object({
      priceCents: z.coerce.number().int().min(0).optional(),
      promoPriceCents: z.coerce.number().int().min(0).nullable().optional(),
      costPriceCents: z.coerce.number().int().min(0).nullable().optional(),
      minSalePriceCents: z.coerce.number().int().min(0).nullable().optional(),
    });
    const parsed = schemaVarPricing.parse(req.body);

    const saved = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(schema.productVariants)
        .where(eq(schema.productVariants.id, variantId))
        .limit(1);
      if (!current) throw AppError.notFound('ProductVariant', variantId);

      const [updated] = await tx
        .update(schema.productVariants)
        .set({
          priceCents: parsed.priceCents !== undefined ? parsed.priceCents : current.priceCents,
          promoPriceCents:
            parsed.promoPriceCents !== undefined
              ? parsed.promoPriceCents && parsed.promoPriceCents > 0
                ? parsed.promoPriceCents
                : null
              : current.promoPriceCents,
          costPriceCents:
            parsed.costPriceCents !== undefined ? parsed.costPriceCents : current.costPriceCents,
          minSalePriceCents:
            parsed.minSalePriceCents !== undefined
              ? parsed.minSalePriceCents
              : current.minSalePriceCents,
        })
        .where(eq(schema.productVariants.id, variantId))
        .returning();

      await recordAuditEntry(
        tx,
        req.authUser!.id,
        'VARIANT_PRICING_UPDATED',
        'ProductVariant',
        variantId,
        current,
        updated,
        req.ip
      );

      const preAudit = await runPreAuditGuard(tx, { filterProductId: current.productId });
      return { updated, preAudit: preAudit.report };
    });

    return sendSuccess(res, { ...saved.updated, preAudit: saved.preAudit });
  })
);

apiRouter.use(achadinhosRouter);
apiRouter.use(integrationsRouter);



