import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { formatBRL } from '../../shared/domain/money.ts';
import {
  EmbeddingConfig,
  FREE_TIER_DEFAULT_EMBEDDING_CONFIG,
  sanitizeEmbeddingConfig,
} from '../../shared/domain/embeddingConfig.ts';

const EMBEDDING_MODEL = 'gemini-embedding-2';
const MAX_VISUAL_IMAGE_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const QUERY_CACHE_MAX_ITEMS = 120;

interface CachedQueryVector {
  vector: number[];
  dimensions: number;
  expiresAt: number;
}

const queryVectorCache = new Map<string, CachedQueryVector>();

let dailyMeterDate = new Date().toISOString().slice(0, 10);
let dailyMeterCount = 0;

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function getDailyCallCount(): number {
  const today = getTodayUtcDate();
  if (dailyMeterDate !== today) {
    dailyMeterDate = today;
    dailyMeterCount = 0;
  }
  return dailyMeterCount;
}

function incrementDailyCallCount(): number {
  const today = getTodayUtcDate();
  if (dailyMeterDate !== today) {
    dailyMeterDate = today;
    dailyMeterCount = 0;
  }
  dailyMeterCount += 1;
  return dailyMeterCount;
}

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function getEmbeddingConfig(): Promise<EmbeddingConfig> {
  try {
    const [row] = await db
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 'settings-main'))
      .limit(1);
    return sanitizeEmbeddingConfig(row?.config?.embeddingSettings, FREE_TIER_DEFAULT_EMBEDDING_CONFIG);
  } catch {
    return { ...FREE_TIER_DEFAULT_EMBEDDING_CONFIG };
  }
}

export async function updateEmbeddingConfig(
  updates: Partial<EmbeddingConfig>
): Promise<{ previous: EmbeddingConfig; current: EmbeddingConfig }> {
  const [row] = await db
    .select()
    .from(schema.storeSettings)
    .where(eq(schema.storeSettings.id, 'settings-main'))
    .limit(1);

  if (!row?.config) {
    const nextOnly = sanitizeEmbeddingConfig(updates, FREE_TIER_DEFAULT_EMBEDDING_CONFIG);
    return {
      previous: { ...FREE_TIER_DEFAULT_EMBEDDING_CONFIG },
      current: nextOnly,
    };
  }

  const previous = sanitizeEmbeddingConfig(
    row.config.embeddingSettings,
    FREE_TIER_DEFAULT_EMBEDDING_CONFIG
  );
  const current = sanitizeEmbeddingConfig(updates, previous);

  const nextStoreConfig: schema.StoreSettingsConfig = {
    ...row.config,
    embeddingSettings: current,
  };

  await db
    .update(schema.storeSettings)
    .set({ config: nextStoreConfig, updatedAt: new Date() })
    .where(eq(schema.storeSettings.id, 'settings-main'));

  // Limpa cache de consultas se dimensão ou taskType mudou
  if (
    previous.outputDimensionality !== current.outputDimensionality ||
    previous.taskTypeMode !== current.taskTypeMode
  ) {
    queryVectorCache.clear();
  }

  return { previous, current };
}

export function clearQueryVectorCache(): { clearedCount: number } {
  const clearedCount = queryVectorCache.size;
  queryVectorCache.clear();
  return { clearedCount };
}

export async function clearAllProductVectors(): Promise<{ deletedCount: number }> {
  const rows = await db
    .select({ productId: schema.productEmbeddings.productId })
    .from(schema.productEmbeddings);
  await db.delete(schema.productEmbeddings);
  queryVectorCache.clear();
  return { deletedCount: rows.length };
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = Number((err as any)?.status || (err as any)?.code || 0);
  return (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  );
}

function normalizeVector(values: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < values.length; i++) {
    sumSq += values[i] * values[i];
  }
  const norm = Math.sqrt(sumSq);
  if (!norm || !Number.isFinite(norm)) return values;
  return values.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

function extractEmbeddingVector(result: any): number[] {
  const raw: unknown =
    result?.embeddings?.[0]?.values ??
    result?.embedding?.values ??
    null;
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new Error('Resposta de embedding vazia recebida do modelo.');
  }
  const nums = raw.map((n) => Number(n)).filter((n) => Number.isFinite(n));
  if (nums.length === 0) {
    throw new Error('Vetor numérico inválido recebido do modelo.');
  }
  return normalizeVector(nums);
}

function resolveTaskType(
  mode: EmbeddingConfig['taskTypeMode'],
  purpose: 'document' | 'query'
): string | undefined {
  if (mode === 'none') return undefined;
  if (mode === 'semantic_similarity') return 'SEMANTIC_SIMILARITY';
  return purpose === 'document' ? 'RETRIEVAL_DOCUMENT' : 'RETRIEVAL_QUERY';
}

function resolveLocalImageInlinePart(imageUrl: string): { data: string; mimeType: string } | null {
  if (!imageUrl || typeof imageUrl !== 'string') return null;
  const trimmed = imageUrl.trim();

  let targetPath: string | null = null;
  let allowedRoot: string | null = null;

  if (trimmed.startsWith('/src/assets/images/')) {
    allowedRoot = path.resolve(process.cwd(), 'src', 'assets', 'images');
    const rel = trimmed.slice('/src/assets/images/'.length);
    if (!rel || rel.includes('..') || rel.includes('/') || rel.includes('\\')) return null;
    targetPath = path.resolve(allowedRoot, rel);
  } else if (trimmed.startsWith('/uploads/')) {
    allowedRoot = path.resolve(process.env.STORAGE_PATH || path.resolve(process.cwd(), 'uploads'));
    const rel = trimmed.slice('/uploads/'.length);
    if (!rel || rel.includes('..') || rel.includes('/') || rel.includes('\\')) return null;
    targetPath = path.resolve(allowedRoot, rel);
  } else {
    return null;
  }

  if (!targetPath || !allowedRoot || !targetPath.startsWith(allowedRoot + path.sep)) {
    return null;
  }

  if (!fs.existsSync(targetPath)) return null;
  const stat = fs.statSync(targetPath);
  if (!stat.isFile() || stat.size === 0 || stat.size > MAX_VISUAL_IMAGE_BYTES) return null;

  const ext = path.extname(targetPath).toLowerCase();
  const mimeType =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';

  const bytes = fs.readFileSync(targetPath);
  return {
    data: bytes.toString('base64'),
    mimeType,
  };
}

function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export async function buildEnrichedCatalogSummaries(categorySlug?: string | null) {
  const [allCategories, allProducts] = await Promise.all([
    db.select().from(schema.categories),
    db.select().from(schema.products).where(eq(schema.products.isActive, true)),
  ]);

  let filteredProducts = allProducts;
  if (categorySlug && categorySlug !== 'all' && categorySlug !== 'envio-nacional') {
    const matchedCat = allCategories.find(
      (c) => c.slug === categorySlug || c.id === categorySlug
    );
    if (matchedCat) {
      filteredProducts = allProducts.filter((p) => p.categoryId === matchedCat.id);
    } else {
      return [];
    }
  }

  if (filteredProducts.length === 0) return [];

  const prodIds = filteredProducts.map((p) => p.id);
  const [variants, images] = await Promise.all([
    db
      .select()
      .from(schema.productVariants)
      .where(inArray(schema.productVariants.productId, prodIds)),
    db
      .select()
      .from(schema.productImages)
      .where(inArray(schema.productImages.productId, prodIds))
      .orderBy(schema.productImages.position),
  ]);

  const categoryMap = new Map(allCategories.map((c) => [c.id, c]));

  return filteredProducts.map((product) => {
    const activeVariants = variants.filter((v) => v.productId === product.id && v.isActive);
    const prodImages = images.filter((img) => img.productId === product.id);
    const coverImage = prodImages.find((img) => img.isCover)?.url || prodImages[0]?.url || '';
    const minPrice =
      activeVariants.length > 0
        ? Math.min(...activeVariants.map((v) => v.promoPriceCents || v.priceCents))
        : 0;
    const maxPrice =
      activeVariants.length > 0
        ? Math.max(...activeVariants.map((v) => v.priceCents))
        : 0;
    const pixPriceCents = Math.round(minPrice * 0.95);
    const promoPercent =
      maxPrice > minPrice && maxPrice > 0
        ? Math.round(((maxPrice - minPrice) / maxPrice) * 100)
        : 0;

    const colors = Array.from(
      new Set(activeVariants.map((v) => JSON.stringify({ name: v.colorName, hex: v.colorHex })))
    ).map((str) => JSON.parse(str));
    const sizes = Array.from(new Set(activeVariants.map((v) => v.size)));
    const cat = categoryMap.get(product.categoryId);

    return {
      id: product.id,
      categoryId: product.categoryId,
      categoryName: cat?.name || 'Coleção Searchy',
      categorySlug: cat?.slug || '',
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
      variantCount: activeVariants.length,
    };
  });
}

export async function indexProductEmbedding(
  productId: string,
  options: { force?: boolean; configOverride?: EmbeddingConfig } = {}
): Promise<{
  productId: string;
  status: 'INDEXED' | 'SKIPPED' | 'ERROR' | 'DISABLED';
  quotaExceeded?: boolean;
  message?: string;
}> {
  const config = options.configOverride || (await getEmbeddingConfig());
  if (!config.enabled) {
    return {
      productId,
      status: 'DISABLED',
      message: 'Embeddings estão desativados no painel administrativo.',
    };
  }

  const [product] = await db
    .select()
    .from(schema.products)
    .where(eq(schema.products.id, productId))
    .limit(1);

  if (!product) {
    return { productId, status: 'ERROR', message: 'Produto não encontrado.' };
  }

  const [catRows, variantRows, imageRows, existingRows] = await Promise.all([
    db.select().from(schema.categories).where(eq(schema.categories.id, product.categoryId)).limit(1),
    db
      .select()
      .from(schema.productVariants)
      .where(eq(schema.productVariants.productId, productId)),
    db
      .select()
      .from(schema.productImages)
      .where(eq(schema.productImages.productId, productId))
      .orderBy(schema.productImages.position),
    db
      .select()
      .from(schema.productEmbeddings)
      .where(eq(schema.productEmbeddings.productId, productId))
      .limit(1),
  ]);

  const categoryName = catRows[0]?.name || 'Coleção Searchy';
  const colorNames = Array.from(new Set(variantRows.map((v) => v.colorName))).sort();
  const coverImg = imageRows.find((i) => i.isCover)?.url || imageRows[0]?.url || '';

  const descriptorPayload = JSON.stringify({
    name: product.name,
    categoryName,
    description: product.description,
    fabricDetails: product.fabricDetails,
    colors: colorNames,
    coverImg: config.includeProductImageInIndex ? coverImg : '',
    dimensions: config.outputDimensionality,
    includeImage: config.includeProductImageInIndex,
  });
  const contentHash = crypto.createHash('sha256').update(descriptorPayload).digest('hex');

  const existing = existingRows[0];
  if (
    !options.force &&
    existing &&
    existing.status === 'READY' &&
    existing.contentHash === contentHash &&
    Array.isArray(existing.vector) &&
    existing.vector.length === config.outputDimensionality
  ) {
    return { productId, status: 'SKIPPED', message: 'Vetor já atualizado.' };
  }

  if (getDailyCallCount() >= config.dailyRequestSoftLimit) {
    return {
      productId,
      status: 'ERROR',
      quotaExceeded: true,
      message: `Limite diário configurado (${config.dailyRequestSoftLimit} req/dia) atingido.`,
    };
  }

  const ai = getGeminiClient();
  const now = new Date();
  if (!ai) {
    await db
      .insert(schema.productEmbeddings)
      .values({
        productId,
        model: EMBEDDING_MODEL,
        dimensions: 0,
        vector: [],
        contentHash,
        status: 'PENDING',
        errorMessage: 'GEMINI_API_KEY não configurada no servidor.',
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: schema.productEmbeddings.productId,
        set: {
          contentHash,
          status: 'PENDING',
          errorMessage: 'GEMINI_API_KEY não configurada no servidor.',
          updatedAt: now,
        },
      });
    return {
      productId,
      status: 'ERROR',
      message: 'GEMINI_API_KEY não configurada no servidor.',
    };
  }

  const textPrompt = [
    `Peça de moda feminina autoral Searchy by Edson Grubert: ${product.name}.`,
    `Categoria: ${categoryName}.`,
    product.fabricDetails ? `Tecido e composição: ${product.fabricDetails}.` : '',
    colorNames.length > 0 ? `Cores disponíveis: ${colorNames.join(', ')}.` : '',
    product.description ? `Descrição de estilo e caimento: ${product.description}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const contents: any[] = [{ text: textPrompt }];
  if (config.includeProductImageInIndex) {
    const localImage = resolveLocalImageInlinePart(coverImg);
    if (localImage) {
      contents.push({ inlineData: localImage });
    }
  }

  const taskType = resolveTaskType(config.taskTypeMode, 'document');

  try {
    incrementDailyCallCount();
    const result = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents,
      config: {
        outputDimensionality: config.outputDimensionality,
        ...(taskType ? { taskType, title: product.name } : {}),
      },
    });
    const vector = extractEmbeddingVector(result);

    await db
      .insert(schema.productEmbeddings)
      .values({
        productId,
        model: EMBEDDING_MODEL,
        dimensions: vector.length,
        vector,
        contentHash,
        status: 'READY',
        errorMessage: null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.productEmbeddings.productId,
        set: {
          model: EMBEDDING_MODEL,
          dimensions: vector.length,
          vector,
          contentHash,
          status: 'READY',
          errorMessage: null,
          updatedAt: new Date(),
        },
      });

    return { productId, status: 'INDEXED' };
  } catch (err: any) {
    const quotaHit = isQuotaOrRateLimitError(err);
    const errMessage = quotaHit
      ? 'Cota gratuita temporariamente atingida (429).'
      : String(err?.message || 'Falha ao gerar vetor.').slice(0, 220);

    await db
      .insert(schema.productEmbeddings)
      .values({
        productId,
        model: EMBEDDING_MODEL,
        dimensions: existing?.dimensions || 0,
        vector: existing?.vector || [],
        contentHash,
        status: 'ERROR',
        errorMessage: errMessage,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.productEmbeddings.productId,
        set: {
          status: existing?.vector?.length ? existing.status : 'ERROR',
          errorMessage: errMessage,
          updatedAt: new Date(),
        },
      });

    return {
      productId,
      status: 'ERROR',
      quotaExceeded: quotaHit,
      message: errMessage,
    };
  }
}

export async function reindexAllProducts(options: { force?: boolean } = {}) {
  const config = await getEmbeddingConfig();
  const activeProducts = await db
    .select({ id: schema.products.id })
    .from(schema.products)
    .where(eq(schema.products.isActive, true));

  if (!config.enabled) {
    return {
      totalProducts: activeProducts.length,
      indexedCount: 0,
      skippedCount: activeProducts.length,
      failedCount: 0,
      quotaExceeded: false,
      disabled: true,
      lastError: 'Embeddings desativados no painel administrativo.',
    };
  }

  let indexedCount = 0;
  let skippedCount = 0;
  let failedCount = 0;
  let quotaExceeded = false;
  let lastError: string | null = null;

  for (let i = 0; i < activeProducts.length; i++) {
    const res = await indexProductEmbedding(activeProducts[i].id, {
      force: options.force,
      configOverride: config,
    });
    if (res.status === 'INDEXED') {
      indexedCount++;
      if (i < activeProducts.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, config.reindexDelayMs));
      }
    } else if (res.status === 'SKIPPED') {
      skippedCount++;
    } else {
      failedCount++;
      lastError = res.message || null;
      if (res.quotaExceeded) {
        quotaExceeded = true;
        break;
      }
    }
  }

  return {
    totalProducts: activeProducts.length,
    indexedCount,
    skippedCount,
    failedCount,
    quotaExceeded,
    disabled: false,
    lastError,
  };
}

export async function getEmbeddingCoverageStats() {
  const [activeProducts, embeddingRows, config] = await Promise.all([
    db
      .select({ id: schema.products.id })
      .from(schema.products)
      .where(eq(schema.products.isActive, true)),
    db.select().from(schema.productEmbeddings),
    getEmbeddingConfig(),
  ]);

  const activeSet = new Set(activeProducts.map((p) => p.id));
  const relevantRows = embeddingRows.filter((e) => activeSet.has(e.productId));
  const readyRows = relevantRows.filter((e) => e.status === 'READY' && e.vector.length > 0);
  const errorRows = relevantRows.filter((e) => e.status === 'ERROR');
  const pendingCount = Math.max(0, activeProducts.length - readyRows.length - errorRows.length);

  const latestUpdate = readyRows.reduce<Date | null>((acc, r) => {
    if (!acc || r.updatedAt > acc) return r.updatedAt;
    return acc;
  }, null);

  const storedDimension = readyRows[0]?.dimensions || null;

  return {
    totalActiveProducts: activeProducts.length,
    readyCount: readyRows.length,
    pendingCount,
    errorCount: errorRows.length,
    lastUpdatedAt: latestUpdate ? latestUpdate.toISOString() : null,
    hasApiKeyConfigured: hasGeminiApiKey(),
    model: EMBEDDING_MODEL,
    storedDimension,
    dailyCallsToday: getDailyCallCount(),
    queryCacheSize: queryVectorCache.size,
    config,
    byProductStatus: Object.fromEntries(
      relevantRows.map((r) => [r.productId, { status: r.status, errorMessage: r.errorMessage }])
    ),
  };
}

function getCachedQueryVector(cacheKey: string, expectedDimensions: number): number[] | null {
  const entry = queryVectorCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt || entry.dimensions !== expectedDimensions) {
    queryVectorCache.delete(cacheKey);
    return null;
  }
  return entry.vector;
}

function setCachedQueryVector(
  cacheKey: string,
  vector: number[],
  ttlMinutes: number
) {
  if (queryVectorCache.size >= QUERY_CACHE_MAX_ITEMS) {
    const oldestKey = queryVectorCache.keys().next().value;
    if (oldestKey) queryVectorCache.delete(oldestKey);
  }
  queryVectorCache.set(cacheKey, {
    vector,
    dimensions: vector.length,
    expiresAt: Date.now() + ttlMinutes * 60 * 1000,
  });
}

function runKeywordFallback(catalog: any[], query: string) {
  const normalizedQuery = stripAccents(query.trim());
  const tokens = normalizedQuery
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) return catalog;

  const scored = catalog
    .map((item) => {
      const haystack = stripAccents(
        `${item.name} ${item.categoryName} ${item.fabricDetails} ${item.description} ${(item.colors || [])
          .map((c: any) => c.name)
          .join(' ')}`
      );
      let hits = 0;
      if (haystack.includes(normalizedQuery)) hits += 4;
      for (const tk of tokens) {
        if (stripAccents(item.name).includes(tk)) hits += 3;
        else if (stripAccents(item.fabricDetails || '').includes(tk)) hits += 2;
        else if (haystack.includes(tk)) hits += 1;
      }
      return { item, hits };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  return scored.map((entry) => entry.item);
}

export async function semanticSearchProducts(params: {
  query: string;
  categorySlug?: string | null;
}) {
  const query = String(params.query || '').trim();
  const [catalog, config] = await Promise.all([
    buildEnrichedCatalogSummaries(params.categorySlug),
    getEmbeddingConfig(),
  ]);

  if (!query) {
    return {
      mode: 'catalog' as const,
      fallbackReason: null,
      items: catalog,
    };
  }

  if (catalog.length === 0) {
    return {
      mode: 'catalog' as const,
      fallbackReason: null,
      items: [],
    };
  }

  if (!config.enabled) {
    return {
      mode: 'keyword_fallback' as const,
      fallbackReason: 'EMBEDDING_DISABLED',
      items: runKeywordFallback(catalog, query),
    };
  }

  if (!config.semanticSearchEnabled) {
    return {
      mode: 'keyword_fallback' as const,
      fallbackReason: 'SEMANTIC_DISABLED',
      items: runKeywordFallback(catalog, query),
    };
  }

  const embeddingRows = await db.select().from(schema.productEmbeddings);
  const readyRows = embeddingRows.filter(
    (e) => e.status === 'READY' && Array.isArray(e.vector) && e.vector.length > 0
  );

  if (readyRows.length === 0) {
    return {
      mode: 'keyword_fallback' as const,
      fallbackReason: 'INDEX_EMPTY',
      items: runKeywordFallback(catalog, query),
    };
  }

  const targetDims = readyRows[0]?.vector.length || config.outputDimensionality;
  const vectorByProductId = new Map(
    readyRows
      .filter((e) => e.vector.length === targetDims)
      .map((e) => [e.productId, e.vector])
  );

  const cacheKey = `${targetDims}:${config.taskTypeMode}:${stripAccents(query)}`;
  let queryVector = getCachedQueryVector(cacheKey, targetDims);
  let fallbackReason: string | null = null;

  if (!queryVector) {
    if (getDailyCallCount() >= config.dailyRequestSoftLimit) {
      fallbackReason = 'QUOTA_EXCEEDED';
    } else {
      const ai = getGeminiClient();
      if (!ai) {
        fallbackReason = 'NO_API_KEY';
      } else {
        const taskType = resolveTaskType(config.taskTypeMode, 'query');
        try {
          incrementDailyCallCount();
          const res = await ai.models.embedContent({
            model: EMBEDDING_MODEL,
            contents: [query],
            config: {
              outputDimensionality: targetDims,
              ...(taskType ? { taskType } : {}),
            },
          });
          queryVector = extractEmbeddingVector(res);
          setCachedQueryVector(cacheKey, queryVector, config.queryCacheTtlMinutes);
        } catch (err) {
          fallbackReason = isQuotaOrRateLimitError(err) ? 'QUOTA_EXCEEDED' : 'EMBEDDING_ERROR';
        }
      }
    }
  }

  if (!queryVector) {
    return {
      mode: 'keyword_fallback' as const,
      fallbackReason,
      items: runKeywordFallback(catalog, query),
    };
  }

  const normTokens = stripAccents(query)
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  const ranked = catalog
    .map((item) => {
      const vec = vectorByProductId.get(item.id);
      const sim = vec ? cosineSimilarity(queryVector!, vec) : 0;

      const haystack = stripAccents(
        `${item.name} ${item.categoryName} ${item.fabricDetails} ${item.description}`
      );
      let lexicalBonus = 0;
      if (config.lexicalBoostWeight > 0) {
        for (const tk of normTokens) {
          if (haystack.includes(tk)) lexicalBonus += 0.04;
        }
        lexicalBonus = Math.min(config.lexicalBoostWeight, lexicalBonus);
      }

      const combined = sim + lexicalBonus;
      const affinityPercent = Math.max(45, Math.min(99, Math.round(combined * 100)));
      return { item, sim, combined, affinityPercent };
    })
    .filter((entry) => entry.sim >= config.minSimilarityThreshold || entry.combined >= config.minSimilarityThreshold + 0.03)
    .sort((a, b) => b.combined - a.combined)
    .slice(0, config.maxSemanticResults);

  const finalItems = ranked.map((r) => ({
    ...r.item,
    affinityPercent: r.affinityPercent,
  }));

  if (finalItems.length === 0) {
    return {
      mode: 'keyword_fallback' as const,
      fallbackReason: 'LOW_SIMILARITY',
      items: runKeywordFallback(catalog, query),
    };
  }

  return {
    mode: 'semantic' as const,
    fallbackReason: null,
    items: finalItems,
  };
}

export async function visualSearchProducts(params: {
  imageBase64: string;
  mimeType: string;
  refinementText?: string;
  categorySlug?: string | null;
}) {
  const mimeType = String(params.mimeType || '').trim().toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new Error('Formato de imagem inválido. Envie JPG, PNG ou WEBP.');
  }

  const cleanBase64 = String(params.imageBase64 || '')
    .replace(/^data:[^;]+;base64,/, '')
    .trim();

  if (!cleanBase64) {
    throw new Error('Imagem vazia.');
  }

  const decodedBytes = Buffer.from(cleanBase64, 'base64');
  if (decodedBytes.length === 0 || decodedBytes.length > MAX_VISUAL_IMAGE_BYTES) {
    throw new Error('A imagem deve ter no máximo 4 MB.');
  }

  const [catalog, config] = await Promise.all([
    buildEnrichedCatalogSummaries(params.categorySlug),
    getEmbeddingConfig(),
  ]);

  if (!config.enabled || !config.visualSearchEnabled) {
    return {
      mode: 'fallback' as const,
      fallbackReason: !config.enabled ? 'EMBEDDING_DISABLED' : 'VISUAL_DISABLED',
      items: params.refinementText
        ? runKeywordFallback(catalog, params.refinementText)
        : catalog.slice(0, config.maxVisualResults),
    };
  }

  const embeddingRows = await db.select().from(schema.productEmbeddings);
  const readyRows = embeddingRows.filter(
    (e) => e.status === 'READY' && Array.isArray(e.vector) && e.vector.length > 0
  );

  if (readyRows.length === 0) {
    return {
      mode: 'fallback' as const,
      fallbackReason: 'INDEX_EMPTY',
      items: params.refinementText
        ? runKeywordFallback(catalog, params.refinementText)
        : catalog.slice(0, config.maxVisualResults),
    };
  }

  if (getDailyCallCount() >= config.dailyRequestSoftLimit) {
    return {
      mode: 'fallback' as const,
      fallbackReason: 'QUOTA_EXCEEDED',
      items: params.refinementText
        ? runKeywordFallback(catalog, params.refinementText)
        : catalog.slice(0, config.maxVisualResults),
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      mode: 'fallback' as const,
      fallbackReason: 'NO_API_KEY',
      items: params.refinementText
        ? runKeywordFallback(catalog, params.refinementText)
        : catalog.slice(0, config.maxVisualResults),
    };
  }

  const targetDims = readyRows[0]?.vector.length || config.outputDimensionality;
  const vectorByProductId = new Map(
    readyRows
      .filter((e) => e.vector.length === targetDims)
      .map((e) => [e.productId, e.vector])
  );

  const contents: any[] = [];
  if (params.refinementText && params.refinementText.trim()) {
    contents.push({
      text: `Buscar peça de moda feminina com estilo, tecido ou ocasião semelhante a: ${params.refinementText.trim()}`,
    });
  } else {
    contents.push({
      text: 'Encontre peças de moda feminina semelhantes em corte, tecido, paleta e estilo visual.',
    });
  }
  contents.push({
    inlineData: {
      data: cleanBase64,
      mimeType,
    },
  });

  const taskType = resolveTaskType(config.taskTypeMode, 'query');

  try {
    incrementDailyCallCount();
    const res = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents,
      config: {
        outputDimensionality: targetDims,
        ...(taskType ? { taskType } : {}),
      },
    });
    const queryVector = extractEmbeddingVector(res);

    const ranked = catalog
      .filter((item) => vectorByProductId.has(item.id))
      .map((item) => {
        const sim = cosineSimilarity(queryVector, vectorByProductId.get(item.id)!);
        const affinityPercent = Math.max(40, Math.min(99, Math.round(sim * 100)));
        return { item, sim, affinityPercent };
      })
      .sort((a, b) => b.sim - a.sim)
      .slice(0, config.maxVisualResults)
      .map((r) => ({
        ...r.item,
        affinityPercent: r.affinityPercent,
      }));

    return {
      mode: 'visual' as const,
      fallbackReason: null,
      items: ranked,
    };
  } catch (err) {
    const reason = isQuotaOrRateLimitError(err) ? 'QUOTA_EXCEEDED' : 'EMBEDDING_ERROR';
    return {
      mode: 'fallback' as const,
      fallbackReason: reason,
      items: params.refinementText
        ? runKeywordFallback(catalog, params.refinementText)
        : catalog.slice(0, config.maxVisualResults),
    };
  }
}

const COMPLEMENTARY_CATEGORY_MAP: Record<string, string[]> = {
  'cat-1': ['cat-6', 'cat-4', 'cat-2'],
  'cat-2': ['cat-3', 'cat-5', 'cat-6', 'cat-4'],
  'cat-3': ['cat-2', 'cat-4', 'cat-6'],
  'cat-4': ['cat-3', 'cat-1', 'cat-2', 'cat-6', 'cat-5'],
  'cat-5': ['cat-2', 'cat-6', 'cat-4'],
  'cat-6': ['cat-1', 'cat-2', 'cat-4', 'cat-3'],
};

export async function getProductRecommendations(slug: string) {
  const [catalog, config] = await Promise.all([
    buildEnrichedCatalogSummaries(null),
    getEmbeddingConfig(),
  ]);

  if (!config.recommendationsEnabled) {
    return {
      completeLook: [],
      similar: [],
      poweredByEmbeddings: false,
      disabled: true,
    };
  }

  const current = catalog.find((p) => p.slug === slug);
  if (!current) {
    return { completeLook: [], similar: [], poweredByEmbeddings: false, disabled: false };
  }

  const useVectors =
    config.useSavedVectorsInRecommendations &&
    (config.enabled || config.fallbackBehavior === 'keyword_and_vectors');

  let vectorByProductId = new Map<string, number[]>();
  if (useVectors) {
    const embeddingRows = await db.select().from(schema.productEmbeddings);
    vectorByProductId = new Map(
      embeddingRows
        .filter((e) => e.status === 'READY' && Array.isArray(e.vector) && e.vector.length > 0)
        .map((e) => [e.productId, e.vector])
    );
  }

  const currentVec = vectorByProductId.get(current.id) || null;
  const candidates = catalog.filter((p) => p.id !== current.id);
  const pairedCatOrder = COMPLEMENTARY_CATEGORY_MAP[current.categoryId] || [];
  const limit = config.recommendationsLimit;

  const complementaryCandidates = candidates
    .filter((p) => pairedCatOrder.includes(p.categoryId))
    .map((p) => {
      const catPriority = pairedCatOrder.indexOf(p.categoryId);
      const vec = vectorByProductId.get(p.id);
      const sim = currentVec && vec ? cosineSimilarity(currentVec, vec) : 0.5;
      const score = sim + (pairedCatOrder.length - catPriority) * 0.08;
      return { item: p, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);

  const usedInLook = new Set(complementaryCandidates.map((c) => c.id));

  const similarCandidates = candidates
    .map((p) => {
      const vec = vectorByProductId.get(p.id);
      const sim = currentVec && vec ? cosineSimilarity(currentVec, vec) : 0.4;
      const sameCategoryBoost = p.categoryId === current.categoryId ? 0.25 : 0;
      const duplicatePenalty = usedInLook.has(p.id) ? -0.35 : 0;
      return { item: p, score: sim + sameCategoryBoost + duplicatePenalty };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);

  return {
    completeLook: complementaryCandidates,
    similar: similarCandidates,
    poweredByEmbeddings: Boolean(currentVec),
    disabled: false,
  };
}

export async function probeSingleGeminiEmbeddingCall(): Promise<{
  executed: boolean;
  reason: string;
  latencyMs: number | null;
  dimensions: number | null;
  dailyCallsToday: number;
  dailyRequestSoftLimit: number;
}> {
  const config = await getEmbeddingConfig();
  const limit = config.dailyRequestSoftLimit;

  if (!config.enabled) {
    return {
      executed: false,
      reason: 'EMBEDDING_DISABLED',
      latencyMs: null,
      dimensions: null,
      dailyCallsToday: getDailyCallCount(),
      dailyRequestSoftLimit: limit,
    };
  }

  if (getDailyCallCount() >= limit) {
    return {
      executed: false,
      reason: 'QUOTA_EXCEEDED',
      latencyMs: null,
      dimensions: null,
      dailyCallsToday: getDailyCallCount(),
      dailyRequestSoftLimit: limit,
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      executed: false,
      reason: 'NO_API_KEY',
      latencyMs: null,
      dimensions: null,
      dailyCallsToday: getDailyCallCount(),
      dailyRequestSoftLimit: limit,
    };
  }

  const startedAt = performance.now();
  const taskType = resolveTaskType(config.taskTypeMode, 'query');

  try {
    incrementDailyCallCount();
    const res = await ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: ['vestido midi alfaiataria linho elegante'],
      config: {
        outputDimensionality: config.outputDimensionality,
        ...(taskType ? { taskType } : {}),
      },
    });
    const vector = extractEmbeddingVector(res);
    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    return {
      executed: true,
      reason: 'OK',
      latencyMs,
      dimensions: vector.length,
      dailyCallsToday: getDailyCallCount(),
      dailyRequestSoftLimit: limit,
    };
  } catch (err) {
    const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
    return {
      executed: false,
      reason: isQuotaOrRateLimitError(err) ? 'QUOTA_EXCEEDED' : 'EMBEDDING_ERROR',
      latencyMs,
      dimensions: null,
      dailyCallsToday: getDailyCallCount(),
      dailyRequestSoftLimit: limit,
    };
  }
}

