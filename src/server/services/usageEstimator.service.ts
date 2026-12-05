import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import {
  buildEnrichedCatalogSummaries,
  cosineSimilarity,
  getEmbeddingCoverageStats,
  probeSingleGeminiEmbeddingCall,
} from './embedding.service.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data', 'searchy-pg');
const UPLOADS_DIR = path.resolve(process.env.STORAGE_PATH || path.resolve(process.cwd(), 'uploads'));
const SRC_IMAGES_DIR = path.resolve(process.cwd(), 'src', 'assets', 'images');
const PUBLIC_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets');

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|avif)$/i;
const IMAGE_EMBEDDING_TOKENS_PER_IMAGE = 258;
const APP_SHELL_ESTIMATED_BYTES = 320 * 1024; // JS + CSS bundle aproximado comprimido por sessão

interface DirMeasurement {
  totalBytes: number;
  fileCount: number;
  imageCount: number;
  imageBytes: number;
}

function measureDirectorySafe(rootDir: string): DirMeasurement {
  const acc: DirMeasurement = {
    totalBytes: 0,
    fileCount: 0,
    imageCount: 0,
    imageBytes: 0,
  };

  if (!fs.existsSync(rootDir)) {
    return acc;
  }

  const stack: string[] = [rootDir];
  const resolvedRoot = path.resolve(rootDir);

  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const fullPath = path.resolve(current, entry.name);
      if (fullPath !== resolvedRoot && !fullPath.startsWith(resolvedRoot + path.sep)) {
        continue;
      }

      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(fullPath);
          acc.totalBytes += stat.size;
          acc.fileCount += 1;
          if (IMAGE_EXT_REGEX.test(entry.name)) {
            acc.imageCount += 1;
            acc.imageBytes += stat.size;
          }
        } catch {
          // Ignora arquivo inacessível momentaneamente
        }
      }
    }
  }

  return acc;
}

export interface UsageFootprintSnapshot {
  measuredAt: string;
  storage: {
    databaseBytes: number;
    databaseFiles: number;
    catalogAssetsBytes: number;
    catalogImageCount: number;
    uploadsBytes: number;
    uploadsFiles: number;
    vectorsJsonBytes: number;
    totalAppBytes: number;
    avgImageBytes: number;
  };
  catalog: {
    activeProducts: number;
    totalProducts: number;
    productImagesCount: number;
    mediaAssetsCount: number;
    ordersCount: number;
    catalogApiPayloadBytes: number;
    estimatedVisitPayloadBytes: number;
  };
  embeddings: {
    enabled: boolean;
    hasApiKeyConfigured: boolean;
    readyVectors: number;
    storedDimension: number | null;
    configuredDimension: number;
    includeProductImageInIndex: boolean;
    dailyCallsToday: number;
    dailyRequestSoftLimit: number;
    queryCacheSize: number;
    avgTextTokensPerProduct: number;
    avgTotalTokensPerProduct: number;
    estimatedFullCatalogIndexTokens: number;
  };
}

export async function measureAppFootprint(): Promise<UsageFootprintSnapshot> {
  const [
    dbMeasure,
    uploadsMeasure,
    srcImagesMeasure,
    publicAssetsMeasure,
    allProducts,
    allProductImages,
    allMediaAssets,
    allOrders,
    embeddingRows,
    catalogSummaries,
    embeddingStats,
  ] = await Promise.all([
    Promise.resolve(measureDirectorySafe(DATA_DIR)),
    Promise.resolve(measureDirectorySafe(UPLOADS_DIR)),
    Promise.resolve(measureDirectorySafe(SRC_IMAGES_DIR)),
    Promise.resolve(measureDirectorySafe(PUBLIC_ASSETS_DIR)),
    db.select().from(schema.products),
    db.select({ id: schema.productImages.id }).from(schema.productImages),
    db.select({ id: schema.mediaAssets.id }).from(schema.mediaAssets),
    db.select({ id: schema.orders.id }).from(schema.orders),
    db.select().from(schema.productEmbeddings),
    buildEnrichedCatalogSummaries(null),
    getEmbeddingCoverageStats(),
  ]);

  const catalogAssetsBytes = srcImagesMeasure.totalBytes + publicAssetsMeasure.totalBytes;
  const catalogImageCount =
    srcImagesMeasure.imageCount + publicAssetsMeasure.imageCount + uploadsMeasure.imageCount;
  const totalImageBytes =
    srcImagesMeasure.imageBytes + publicAssetsMeasure.imageBytes + uploadsMeasure.imageBytes;
  const avgImageBytes =
    catalogImageCount > 0 ? Math.round(totalImageBytes / catalogImageCount) : 140 * 1024;

  let vectorsJsonBytes = 0;
  for (const row of embeddingRows) {
    vectorsJsonBytes += Buffer.byteLength(JSON.stringify(row.vector || []), 'utf8');
  }

  const catalogApiPayloadBytes = Buffer.byteLength(
    JSON.stringify({ success: true, data: catalogSummaries }),
    'utf8'
  );

  // Sessão típica carrega app shell + JSON do catálogo + ~8 fotos visíveis na grade/vitrine
  const estimatedVisitPayloadBytes =
    APP_SHELL_ESTIMATED_BYTES + catalogApiPayloadBytes + avgImageBytes * 8;

  const activeProductsList = allProducts.filter((p) => p.isActive);
  let totalPromptChars = 0;
  for (const item of catalogSummaries) {
    const promptApprox = `${item.name} ${item.categoryName} ${item.fabricDetails} ${item.description}`;
    totalPromptChars += promptApprox.length + 75;
  }
  const avgPromptChars =
    catalogSummaries.length > 0 ? Math.round(totalPromptChars / catalogSummaries.length) : 220;
  const avgTextTokensPerProduct = Math.max(20, Math.ceil(avgPromptChars / 4));
  const includeImage = embeddingStats.config.includeProductImageInIndex;
  const avgTotalTokensPerProduct =
    avgTextTokensPerProduct + (includeImage ? IMAGE_EMBEDDING_TOKENS_PER_IMAGE : 0);
  const estimatedFullCatalogIndexTokens =
    avgTotalTokensPerProduct * Math.max(1, activeProductsList.length);

  const totalAppBytes = dbMeasure.totalBytes + catalogAssetsBytes + uploadsMeasure.totalBytes;

  return {
    measuredAt: new Date().toISOString(),
    storage: {
      databaseBytes: dbMeasure.totalBytes,
      databaseFiles: dbMeasure.fileCount,
      catalogAssetsBytes,
      catalogImageCount,
      uploadsBytes: uploadsMeasure.totalBytes,
      uploadsFiles: uploadsMeasure.fileCount,
      vectorsJsonBytes,
      totalAppBytes,
      avgImageBytes,
    },
    catalog: {
      activeProducts: activeProductsList.length,
      totalProducts: allProducts.length,
      productImagesCount: allProductImages.length,
      mediaAssetsCount: allMediaAssets.length,
      ordersCount: allOrders.length,
      catalogApiPayloadBytes,
      estimatedVisitPayloadBytes,
    },
    embeddings: {
      enabled: embeddingStats.config.enabled,
      hasApiKeyConfigured: embeddingStats.hasApiKeyConfigured,
      readyVectors: embeddingStats.readyCount,
      storedDimension: embeddingStats.storedDimension,
      configuredDimension: embeddingStats.config.outputDimensionality,
      includeProductImageInIndex: includeImage,
      dailyCallsToday: embeddingStats.dailyCallsToday,
      dailyRequestSoftLimit: embeddingStats.config.dailyRequestSoftLimit,
      queryCacheSize: embeddingStats.queryCacheSize,
      avgTextTokensPerProduct,
      avgTotalTokensPerProduct,
      estimatedFullCatalogIndexTokens,
    },
  };
}

export interface UsageBenchmarkResult {
  ranAt: string;
  mode: 'local_simulation' | 'local_plus_live_probe';
  simulatedSearches: number;
  externalApiCallsUsedInBatch: number;
  catalogReadMs: number;
  vectorScanTotalMs: number;
  avgVectorSearchMs: number;
  keywordScanTotalMs: number;
  avgKeywordSearchMs: number;
  estimatedOpsPerSecond: number;
  avgSearchResponseBytes: number;
  vectorDimensionsUsed: number;
  indexedVectorsScanned: number;
  estimatedTokensPerTextSearch: number;
  estimatedTokensPerVisualSearch: number;
  liveProbe: {
    requested: boolean;
    executed: boolean;
    reason: string;
    latencyMs: number | null;
    dimensions: number | null;
    dailyCallsToday: number;
    dailyRequestSoftLimit: number;
  };
}

function buildNormalizedProbeVector(dims: number, seed: number): number[] {
  const vec = new Array<number>(dims);
  let sumSq = 0;
  for (let i = 0; i < dims; i++) {
    const v = Math.sin((i + 1) * (seed + 1.37)) * 0.5 + Math.cos((i + 3) * (seed + 0.73)) * 0.5;
    vec[i] = v;
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq) || 1;
  for (let i = 0; i < dims; i++) {
    vec[i] /= norm;
  }
  return vec;
}

export async function runConsumptionBenchmark(params: {
  simulatedSearches?: number;
  includeLiveApiProbe?: boolean;
}): Promise<UsageBenchmarkResult> {
  const iterations = Math.min(500, Math.max(10, Math.round(params.simulatedSearches || 100)));
  const includeLive = Boolean(params.includeLiveApiProbe);

  const readStart = performance.now();
  const [catalog, embeddingRows, stats] = await Promise.all([
    buildEnrichedCatalogSummaries(null),
    db
      .select()
      .from(schema.productEmbeddings)
      .where(eq(schema.productEmbeddings.status, 'READY')),
    getEmbeddingCoverageStats(),
  ]);
  const catalogReadMs = Math.round((performance.now() - readStart) * 100) / 100;

  const readyVectors = embeddingRows.filter((r) => Array.isArray(r.vector) && r.vector.length > 0);
  const vectorDims = readyVectors[0]?.vector.length || stats.config.outputDimensionality;

  // Caso não haja vetores ainda indexados, gera vetores sintéticos em RAM apenas para medir custo real de CPU
  const benchmarkVectors =
    readyVectors.length > 0
      ? readyVectors.map((r) => ({ id: r.productId, vector: r.vector }))
      : catalog.map((c, idx) => ({
          id: c.id,
          vector: buildNormalizedProbeVector(vectorDims, idx + 1),
        }));

  const probeQueries = Array.from({ length: 12 }, (_, idx) =>
    buildNormalizedProbeVector(vectorDims, idx + 17)
  );

  // 1. Mede velocidade real de similaridade de cosseno em RAM (custo zero de API)
  const vecStart = performance.now();
  let lastSampleResultCount = 0;
  for (let i = 0; i < iterations; i++) {
    const qVec = probeQueries[i % probeQueries.length];
    const scored = benchmarkVectors
      .map((entry) => ({
        id: entry.id,
        score: cosineSimilarity(qVec, entry.vector),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, stats.config.maxSemanticResults);
    lastSampleResultCount = scored.length;
  }
  const vectorScanTotalMs = Math.max(0.01, Math.round((performance.now() - vecStart) * 100) / 100);
  const avgVectorSearchMs = Math.round((vectorScanTotalMs / iterations) * 1000) / 1000;

  // 2. Mede velocidade real de busca tradicional por texto + tamanho do JSON devolvido
  const sampleQueries = ['vestido linho', 'blazer alfaiataria', 'calca pantalona', 'camisa seda'];
  const kwStart = performance.now();
  let lastPayloadBytes = 0;
  for (let i = 0; i < iterations; i++) {
    const term = sampleQueries[i % sampleQueries.length].split(' ')[0];
    const matched = catalog.filter((item) =>
      `${item.name} ${item.categoryName} ${item.fabricDetails} ${item.description}`
        .toLowerCase()
        .includes(term)
    );
    if (i === 0) {
      const samplePayload = matched.length > 0 ? matched : catalog.slice(0, 6);
      lastPayloadBytes = Buffer.byteLength(
        JSON.stringify({ success: true, data: { mode: 'semantic', items: samplePayload } }),
        'utf8'
      );
    }
  }
  const keywordScanTotalMs = Math.max(0.01, Math.round((performance.now() - kwStart) * 100) / 100);
  const avgKeywordSearchMs = Math.round((keywordScanTotalMs / iterations) * 1000) / 1000;

  if (lastPayloadBytes === 0) {
    lastPayloadBytes = Buffer.byteLength(
      JSON.stringify({
        success: true,
        data: { mode: 'semantic', items: catalog.slice(0, Math.min(lastSampleResultCount || 6, catalog.length)) },
      }),
      'utf8'
    );
  }

  let liveProbe: UsageBenchmarkResult['liveProbe'] = {
    requested: includeLive,
    executed: false,
    reason: includeLive ? 'NOT_STARTED' : 'SKIPPED_BY_USER',
    latencyMs: null,
    dimensions: null,
    dailyCallsToday: stats.dailyCallsToday,
    dailyRequestSoftLimit: stats.config.dailyRequestSoftLimit,
  };

  if (includeLive) {
    const res = await probeSingleGeminiEmbeddingCall();
    liveProbe = {
      requested: true,
      executed: res.executed,
      reason: res.reason,
      latencyMs: res.latencyMs,
      dimensions: res.dimensions,
      dailyCallsToday: res.dailyCallsToday,
      dailyRequestSoftLimit: res.dailyRequestSoftLimit,
    };
  }

  return {
    ranAt: new Date().toISOString(),
    mode: includeLive ? 'local_plus_live_probe' : 'local_simulation',
    simulatedSearches: iterations,
    externalApiCallsUsedInBatch: liveProbe.executed ? 1 : 0,
    catalogReadMs,
    vectorScanTotalMs,
    avgVectorSearchMs,
    keywordScanTotalMs,
    avgKeywordSearchMs,
    estimatedOpsPerSecond: Math.round(iterations / (vectorScanTotalMs / 1000)),
    avgSearchResponseBytes: lastPayloadBytes,
    vectorDimensionsUsed: vectorDims,
    indexedVectorsScanned: benchmarkVectors.length,
    estimatedTokensPerTextSearch: 14,
    estimatedTokensPerVisualSearch: 278,
    liveProbe,
  };
}
