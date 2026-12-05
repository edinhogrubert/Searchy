export type EmbeddingDimensionality = 256 | 768 | 1536 | 3072;
export type EmbeddingTaskTypeMode = 'auto' | 'semantic_similarity' | 'none';
export type EmbeddingFallbackBehavior = 'keyword_and_vectors' | 'keyword_only';

export interface EmbeddingConfig {
  enabled: boolean;
  semanticSearchEnabled: boolean;
  visualSearchEnabled: boolean;
  recommendationsEnabled: boolean;
  useSavedVectorsInRecommendations: boolean;
  autoIndexOnSave: boolean;
  includeProductImageInIndex: boolean;
  outputDimensionality: EmbeddingDimensionality;
  taskTypeMode: EmbeddingTaskTypeMode;
  minSimilarityThreshold: number;
  lexicalBoostWeight: number;
  maxSemanticResults: number;
  maxVisualResults: number;
  recommendationsLimit: number;
  reindexDelayMs: number;
  dailyRequestSoftLimit: number;
  queryCacheTtlMinutes: number;
  fallbackBehavior: EmbeddingFallbackBehavior;
}

export const FREE_TIER_DEFAULT_EMBEDDING_CONFIG: EmbeddingConfig = {
  enabled: true,
  semanticSearchEnabled: true,
  visualSearchEnabled: true,
  recommendationsEnabled: true,
  useSavedVectorsInRecommendations: true,
  autoIndexOnSave: true,
  includeProductImageInIndex: true,
  outputDimensionality: 768,
  taskTypeMode: 'auto',
  minSimilarityThreshold: 0.25,
  lexicalBoostWeight: 0.16,
  maxSemanticResults: 12,
  maxVisualResults: 8,
  recommendationsLimit: 4,
  reindexDelayMs: 250,
  dailyRequestSoftLimit: 450,
  queryCacheTtlMinutes: 60,
  fallbackBehavior: 'keyword_and_vectors',
};

const VALID_DIMENSIONS = new Set<number>([256, 768, 1536, 3072]);

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeEmbeddingConfig(
  input?: Partial<EmbeddingConfig> | null,
  base: EmbeddingConfig = FREE_TIER_DEFAULT_EMBEDDING_CONFIG
): EmbeddingConfig {
  const src = input || {};
  const dim = Number(src.outputDimensionality);
  const outputDimensionality: EmbeddingDimensionality = VALID_DIMENSIONS.has(dim)
    ? (dim as EmbeddingDimensionality)
    : base.outputDimensionality;

  const taskTypeMode: EmbeddingTaskTypeMode =
    src.taskTypeMode === 'auto' ||
    src.taskTypeMode === 'semantic_similarity' ||
    src.taskTypeMode === 'none'
      ? src.taskTypeMode
      : base.taskTypeMode;

  const fallbackBehavior: EmbeddingFallbackBehavior =
    src.fallbackBehavior === 'keyword_and_vectors' || src.fallbackBehavior === 'keyword_only'
      ? src.fallbackBehavior
      : base.fallbackBehavior;

  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : base.enabled,
    semanticSearchEnabled:
      src.semanticSearchEnabled !== undefined
        ? Boolean(src.semanticSearchEnabled)
        : base.semanticSearchEnabled,
    visualSearchEnabled:
      src.visualSearchEnabled !== undefined
        ? Boolean(src.visualSearchEnabled)
        : base.visualSearchEnabled,
    recommendationsEnabled:
      src.recommendationsEnabled !== undefined
        ? Boolean(src.recommendationsEnabled)
        : base.recommendationsEnabled,
    useSavedVectorsInRecommendations:
      src.useSavedVectorsInRecommendations !== undefined
        ? Boolean(src.useSavedVectorsInRecommendations)
        : base.useSavedVectorsInRecommendations,
    autoIndexOnSave:
      src.autoIndexOnSave !== undefined ? Boolean(src.autoIndexOnSave) : base.autoIndexOnSave,
    includeProductImageInIndex:
      src.includeProductImageInIndex !== undefined
        ? Boolean(src.includeProductImageInIndex)
        : base.includeProductImageInIndex,
    outputDimensionality,
    taskTypeMode,
    minSimilarityThreshold: Number(
      clampNumber(src.minSimilarityThreshold, 0.15, 0.75, base.minSimilarityThreshold).toFixed(2)
    ),
    lexicalBoostWeight: Number(
      clampNumber(src.lexicalBoostWeight, 0, 0.3, base.lexicalBoostWeight).toFixed(2)
    ),
    maxSemanticResults: Math.round(
      clampNumber(src.maxSemanticResults, 4, 24, base.maxSemanticResults)
    ),
    maxVisualResults: Math.round(
      clampNumber(src.maxVisualResults, 2, 16, base.maxVisualResults)
    ),
    recommendationsLimit: Math.round(
      clampNumber(src.recommendationsLimit, 2, 6, base.recommendationsLimit)
    ),
    reindexDelayMs: Math.round(
      clampNumber(src.reindexDelayMs, 150, 2000, base.reindexDelayMs)
    ),
    dailyRequestSoftLimit: Math.round(
      clampNumber(src.dailyRequestSoftLimit, 20, 1500, base.dailyRequestSoftLimit)
    ),
    queryCacheTtlMinutes: Math.round(
      clampNumber(src.queryCacheTtlMinutes, 5, 1440, base.queryCacheTtlMinutes)
    ),
    fallbackBehavior,
  };
}
