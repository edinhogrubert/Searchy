import type { EmbeddingConfig } from '../shared/domain/embeddingConfig.ts';
import type {
  LivePlaybackMode,
  LiveQuickReply,
  LiveStoryboardEnrichedScene,
  LiveStoryboardScene,
} from '../shared/domain/liveStoryboard.ts';
import type {
  PricingAuditFinding,
  PricingAuditReport,
  PricingProtectionConfig,
} from '../shared/domain/pricingAudit.ts';
import type { LiveVoicePublicState } from '../shared/domain/liveVoice.ts';
import type {
  AchadinhoDestinationType,
  AchadinhoRecord,
  LiveHighlight,
  LiveHighlightKind,
} from '../shared/domain/liveHighlight.ts';

export type {
  AchadinhoDestinationType,
  AchadinhoRecord,
  LiveHighlight,
  LiveHighlightKind,
  LivePlaybackMode,
  LiveQuickReply,
  LiveStoryboardEnrichedScene,
  LiveStoryboardScene,
  LiveVoicePublicState,
  PricingAuditFinding,
  PricingAuditReport,
  PricingProtectionConfig,
};

export interface ProductVariant {
  id: string;
  productId: string;
  sku: string;
  colorName: string;
  colorHex: string;
  size: string;
  priceCents: number;
  promoPriceCents: number | null;
  costPriceCents?: number | null;
  minSalePriceCents?: number | null;
  priceFormatted: string;
  promoPriceFormatted: string | null;
  availableStock: number;
  isAvailable: boolean;
}

export interface ProductDetail {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  fabricDetails: string;
  careInstructions: string;
  category: { id: string; name: string; slug: string } | null;
  sizeChart: {
    title: string;
    instructions: string;
    columns: string[];
    rows: { size: string; [key: string]: string }[];
  } | null;
  images: { id: string; url: string; altText: string; isCover: boolean; isModelPhoto: boolean }[];
  variants: ProductVariant[];
  reviews: {
    items: {
      id: string;
      userName: string;
      rating: number;
      fitFeedback: 'SMALLER' | 'TRUE_TO_SIZE' | 'LARGER';
      title: string;
      comment: string;
      purchasedSize: string;
      createdAt: string;
    }[];
    total: number;
    averageRating: number;
    fitDistribution: { SMALLER: number; TRUE_TO_SIZE: number; LARGER: number };
    fitPercentages?: { smaller: number; trueToSize: number; larger: number };
  };
}

export interface CustomerAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  zipCode: string;
  street: string;
  number: string;
  complement?: string | null;
  neighborhood: string;
  city: string;
  state: string;
  isDefault: boolean;
  createdAt?: string;
}

export interface WishlistProduct {
  id: string;
  productId: string;
  slug: string;
  name: string;
  categoryName: string;
  coverImage: string;
  minPriceCents: number;
  minPriceFormatted: string;
  promoPriceCents: number | null;
  promoPriceFormatted: string | null;
  inStock: boolean;
  createdAt: string;
}

export interface PublicCoupon {
  id: string;
  code: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  minOrderCents: number;
  minOrderFormatted: string;
  allowWithPromo?: boolean;
  allowInLive?: boolean;
  expiresAt: string | null;
}

export interface ReturnRequestRecord {
  id: string;
  orderId: string;
  displayId?: string;
  customerName?: string;
  customerEmail?: string;
  type: 'SIZE_EXCHANGE' | 'COLOR_EXCHANGE' | 'FULL_RETURN';
  status: 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'EXCHANGED' | 'REFUNDED' | 'REJECTED';
  reason: string;
  requestedItems: { variantId?: string; currentSize: string; desiredSize?: string; quantity: number }[];
  trackingCode: string;
  createdAt: string;
}

export interface HeroBanner {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  img: string;
  linkCategory?: string;
  isActive: boolean;
}

export interface StoreSettings {
  storeName: string;
  storeSubtitle: string;
  storeTagline: string;
  announcementBar: {
    enabled: boolean;
    badgeText: string;
    messageText: string;
    secondaryText: string;
  };
  contact: {
    whatsapp: string;
    email: string;
    instagram: string;
    address: string;
    cnpj: string;
  };
  freeShippingThresholdCents: number;
  heroBanners: HeroBanner[];
  embeddingFeatures?: {
    enabled: boolean;
    semanticSearchEnabled: boolean;
    visualSearchEnabled: boolean;
    recommendationsEnabled: boolean;
  };
  pricingProtection?: PricingProtectionConfig;
}

export interface CategoryItem {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  position: number;
  isActive: boolean;
  productCount?: number;
}

export interface CartItem {
  variantId: string;
  productName: string;
  variantSku: string;
  colorName: string;
  colorHex: string;
  size: string;
  imageUrl: string;
  unitPriceCents: number;
  quantity: number;
  maxStock: number;
  fromLive?: boolean;
  liveSceneId?: string | null;
}

export interface LiveChatMessage {
  id: string;
  userName: string;
  message: string;
  isHost?: boolean;
  createdAt: string;
}

export interface LiveActiveProductVariant {
  id: string;
  sku: string;
  size: string;
  colorName: string;
  colorHex: string;
  availableStock: number;
  isAvailable: boolean;
}

export interface LiveActiveProduct {
  id: string;
  name: string;
  slug: string;
  categoryName: string;
  categorySlug: string;
  description: string;
  composition?: string;
  fabric?: string;
  originalPriceCents: number;
  originalPriceFormatted: string;
  livePriceCents: number;
  livePriceFormatted: string;
  discountPercent: number;
  savingsCents: number;
  savingsFormatted: string;
  primaryImage: string;
  images: string[];
  variants: LiveActiveProductVariant[];
}

export interface LiveSaleRecord {
  orderId: string;
  displayId: string;
  customerName: string;
  customerPhone?: string;
  customerEmail?: string;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod: string;
  totalCents: number;
  totalFormatted: string;
  createdAt: string;
  items: {
    productName: string;
    size: string;
    colorName: string;
    quantity: number;
    totalFormatted: string;
  }[];
}

export interface LiveSessionData {
  id: string;
  title: string;
  description: string;
  youtubeVideoId: string;
  youtubeUrl: string;
  status: 'LIVE' | 'UPCOMING' | 'ENDED';
  playbackMode: LivePlaybackMode;
  activeHighlightType?: LiveHighlightKind;
  activeProductId: string | null;
  activeAchadinhoId?: string | null;
  activeVariantId?: string | null;
  activeSceneId?: string | null;
  flashDiscountPercent: number;
  pinnedMessage: string;
  storyboard: LiveStoryboardScene[];
  enrichedStoryboard?: LiveStoryboardEnrichedScene[];
  quickReplies: LiveQuickReply[];
  timelineStartedAt?: string | null;
  serverElapsedSeconds?: number;
  viewerCount: number;
  likeCount: number;
  highlightedAt: string | null;
  startedAt: string | null;
  updatedAt: string;
  activeProduct?: LiveActiveProduct | null;
  activeHighlight?: LiveHighlight | null;
  voiceNarration?: LiveVoicePublicState;
  chatMessages: LiveChatMessage[];
}

export interface EmbeddingCoverageStats {
  totalActiveProducts: number;
  readyCount: number;
  pendingCount: number;
  errorCount: number;
  lastUpdatedAt: string | null;
  hasApiKeyConfigured: boolean;
  model: string;
  storedDimension: number | null;
  dailyCallsToday: number;
  queryCacheSize: number;
  config: EmbeddingConfig;
}

export interface ProductRecommendationsPayload {
  completeLook: any[];
  similar: any[];
  poweredByEmbeddings: boolean;
  disabled?: boolean;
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


