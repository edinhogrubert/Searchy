import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';
import type { StudioLayoutState } from '../shared/domain/studio.ts';
import type { EmbeddingConfig } from '../shared/domain/embeddingConfig.ts';
import type {
  LivePlaybackMode,
  LiveQuickReply,
  LiveStoryboardScene,
} from '../shared/domain/liveStoryboard.ts';
import type { PricingProtectionConfig } from '../shared/domain/pricingAudit.ts';
import type {
  AchadinhoDestinationType,
  LiveHighlightKind,
} from '../shared/domain/liveHighlight.ts';
import type { AiVisionRuntimeSettings, IntegrationScope } from '../shared/domain/integrations.ts';

export type UserRole = 'OWNER' | 'MANAGER' | 'EDITOR' | 'OPERATOR' | 'CUSTOMER';

export interface StoreSettingsConfig {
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
  heroBanners: {
    id: string;
    title: string;
    subtitle: string;
    tag: string;
    img: string;
    linkCategory?: string;
    isActive: boolean;
  }[];
  embeddingSettings?: EmbeddingConfig;
  pricingProtection?: PricingProtectionConfig;
  aiVisionSettings?: AiVisionRuntimeSettings;
}

export interface SizeChartTemplate {
  title: string;
  instructions: string;
  columns: string[];
  rows: { size: string; [measure: string]: string }[];
}

export interface ShippingAddressJson {
  recipientName: string;
  email?: string;
  zipCode: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
}

export interface ReturnRequestedItem {
  variantId?: string;
  currentSize: string;
  desiredSize?: string;
  quantity: number;
}

export interface OrderPricingSnapshotItem {
  variantId: string;
  sku: string;
  quantity: number;
  listPriceCents: number;
  promoPriceCents: number | null;
  livePriceCents: number | null;
  appliedUnitPriceCents: number;
  referenceCostCents: number | null;
  absoluteFloorCents: number;
  recommendedFloorCents: number;
  appliedDiscounts: ('PROMO_PRICE' | 'LIVE_DISCOUNT' | 'COUPON')[];
  unitStatus: 'OK' | 'WARNING' | 'CRITICAL' | 'MISSING_COST';
}

export interface OrderPricingSnapshot {
  evaluatedAt: string;
  subtotalCents: number;
  couponCode: string | null;
  couponDiscountCents: number;
  shippingCents: number;
  totalCents: number;
  gatewayFeePercent: number;
  estimatedGatewayFeeCents: number;
  fixedExpenseCents: number;
  totalReferenceCostCents: number;
  estimatedMarginCents: number;
  estimatedMarginPercent: number;
  pricingRuleUsed: {
    allowCouponOnPromoByDefault: boolean;
    blockNegativeMarginAtCheckout: boolean;
    includeGatewayFeeInCost: boolean;
    minMarginPercent: number;
    cappedByCostGuard: boolean;
  };
  items: OrderPricingSnapshotItem[];
}

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  cpf: text('cpf').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').$type<UserRole>().notNull().default('CUSTOMER'),
  ownerClaimed: boolean('owner_claimed').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const addresses = pgTable('addresses', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  label: text('label').notNull().default('Principal'),
  recipientName: text('recipient_name').notNull(),
  zipCode: text('zip_code').notNull(),
  street: text('street').notNull(),
  number: text('number').notNull(),
  complement: text('complement').default(''),
  neighborhood: text('neighborhood').notNull(),
  city: text('city').notNull(),
  state: text('state').notNull(),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: text('id').primaryKey(),
  parentId: text('parent_id'),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  sizeChartTemplate: jsonb('size_chart_template').$type<SizeChartTemplate>().notNull(),
  position: integer('position').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const products = pgTable('products', {
  id: text('id').primaryKey(),
  categoryId: text('category_id')
    .notNull()
    .references(() => categories.id, { onDelete: 'restrict' }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description').notNull().default(''),
  fabricDetails: text('fabric_details').notNull().default(''),
  careInstructions: text('care_instructions').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const productVariants = pgTable('product_variants', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  sku: text('sku').notNull().unique(),
  colorName: text('color_name').notNull(),
  colorHex: text('color_hex').notNull().default('#171717'),
  size: text('size').notNull(),
  priceCents: integer('price_cents').notNull(),
  promoPriceCents: integer('promo_price_cents'),
  costPriceCents: integer('cost_price_cents'),
  minSalePriceCents: integer('min_sale_price_cents'),
  barcode: text('barcode').notNull().default(''),
  weightGrams: integer('weight_grams').notNull().default(350),
  heightCm: integer('height_cm').notNull().default(5),
  widthCm: integer('width_cm').notNull().default(25),
  depthCm: integer('depth_cm').notNull().default(32),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const productImages = pgTable('product_images', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  variantId: text('variant_id'),
  url: text('url').notNull(),
  altText: text('alt_text').notNull().default(''),
  position: integer('position').notNull().default(0),
  isCover: boolean('is_cover').notNull().default(false),
  isModelPhoto: boolean('is_model_photo').notNull().default(true),
});

export const inventory = pgTable('inventory', {
  id: text('id').primaryKey(),
  variantId: text('variant_id')
    .notNull()
    .unique()
    .references(() => productVariants.id, { onDelete: 'cascade' }),
  totalQuantity: integer('total_quantity').notNull().default(0),
  reservedQuantity: integer('reserved_quantity').notNull().default(0),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const inventoryReservations = pgTable('inventory_reservations', {
  id: text('id').primaryKey(),
  variantId: text('variant_id')
    .notNull()
    .references(() => productVariants.id, { onDelete: 'cascade' }),
  orderId: text('order_id'),
  quantity: integer('quantity').notNull(),
  status: text('status').$type<'ACTIVE' | 'CONVERTED' | 'EXPIRED'>().notNull().default('ACTIVE'),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const coupons = pgTable('coupons', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  discountType: text('discount_type').$type<'PERCENT' | 'FIXED'>().notNull(),
  discountValue: integer('discount_value').notNull(),
  minOrderCents: integer('min_order_cents').notNull().default(0),
  maxDiscountCents: integer('max_discount_cents'),
  totalUsageLimit: integer('total_usage_limit'),
  usageCount: integer('usage_count').notNull().default(0),
  perUserLimit: integer('per_user_limit').notNull().default(1),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  allowWithPromo: boolean('allow_with_promo').notNull().default(false),
  allowInLive: boolean('allow_in_live').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: text('id').primaryKey(),
  displayId: text('display_id').notNull().unique(),
  userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
  guestEmail: text('guest_email'),
  orderStatus: text('order_status')
    .$type<'PENDING_PAYMENT' | 'CONFIRMED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED'>()
    .notNull()
    .default('PENDING_PAYMENT'),
  paymentStatus: text('payment_status')
    .$type<'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED'>()
    .notNull()
    .default('PENDING'),
  fulfillmentStatus: text('fulfillment_status')
    .$type<'PENDING' | 'PACKING' | 'SHIPPED' | 'DELIVERED'>()
    .notNull()
    .default('PENDING'),
  returnStatus: text('return_status')
    .$type<'NONE' | 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'REFUNDED' | 'REJECTED'>()
    .notNull()
    .default('NONE'),
  subtotalCents: integer('subtotal_cents').notNull(),
  discountCents: integer('discount_cents').notNull().default(0),
  shippingCents: integer('shipping_cents').notNull().default(0),
  totalCents: integer('total_cents').notNull(),
  couponId: text('coupon_id'),
  shippingService: text('shipping_service').notNull().default('standard'),
  shippingAddress: jsonb('shipping_address').$type<ShippingAddressJson>().notNull(),
  pricingSnapshot: jsonb('pricing_snapshot').$type<OrderPricingSnapshot | null>(),
  idempotencyKey: text('idempotency_key').unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: text('id').primaryKey(),
  orderId: text('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  variantId: text('variant_id').notNull(),
  productName: text('product_name').notNull(),
  variantSku: text('variant_sku').notNull(),
  colorName: text('color_name').notNull(),
  size: text('size').notNull(),
  unitPriceCents: integer('unit_price_cents').notNull(),
  quantity: integer('quantity').notNull(),
  totalCents: integer('total_cents').notNull(),
});

export const payments = pgTable('payments', {
  id: text('id').primaryKey(),
  orderId: text('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  paymentMethod: text('payment_method').$type<'PIX' | 'CREDIT_CARD'>().notNull(),
  status: text('status')
    .$type<'PENDING' | 'AUTHORIZED' | 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED'>()
    .notNull()
    .default('PENDING'),
  amountCents: integer('amount_cents').notNull(),
  installments: integer('installments').notNull().default(1),
  gatewayName: text('gateway_name').notNull(),
  gatewayTransactionId: text('gateway_transaction_id').notNull(),
  pixQrCode: text('pix_qr_code'),
  pixCode: text('pix_code'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const reviews = pgTable('reviews', {
  id: text('id').primaryKey(),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  orderItemId: text('order_item_id').notNull(),
  rating: integer('rating').notNull(),
  fitFeedback: text('fit_feedback').$type<'SMALLER' | 'TRUE_TO_SIZE' | 'LARGER'>().notNull(),
  title: text('title').notNull(),
  comment: text('comment').notNull(),
  purchasedSize: text('purchased_size').notNull(),
  isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const returnRequests = pgTable('return_requests', {
  id: text('id').primaryKey(),
  orderId: text('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  userId: text('user_id'),
  type: text('type').$type<'SIZE_EXCHANGE' | 'COLOR_EXCHANGE' | 'FULL_RETURN'>().notNull(),
  status: text('status')
    .$type<'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'EXCHANGED' | 'REFUNDED' | 'REJECTED'>()
    .notNull()
    .default('REQUESTED'),
  reason: text('reason').notNull(),
  requestedItems: jsonb('requested_items').$type<ReturnRequestedItem[]>().notNull(),
  trackingCode: text('tracking_code').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorId: text('actor_id'),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  oldValue: jsonb('old_value'),
  newValue: jsonb('new_value'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const storeSettings = pgTable('store_settings', {
  id: text('id').primaryKey(),
  config: jsonb('config').$type<StoreSettingsConfig>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const liveSessions = pgTable('live_sessions', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  youtubeVideoId: text('youtube_video_id').notNull(),
  youtubeUrl: text('youtube_url').notNull(),
  status: text('status').$type<'LIVE' | 'UPCOMING' | 'ENDED'>().notNull().default('LIVE'),
  playbackMode: text('playback_mode').$type<LivePlaybackMode>().notNull().default('LIVE_MANUAL'),
  activeHighlightType: text('active_highlight_type')
    .$type<LiveHighlightKind>()
    .notNull()
    .default('PRODUCT'),
  activeProductId: text('active_product_id'),
  activeAchadinhoId: text('active_achadinho_id'),
  activeVariantId: text('active_variant_id'),
  activeSceneId: text('active_scene_id'),
  flashDiscountPercent: integer('flash_discount_percent').notNull().default(20),
  pinnedMessage: text('pinned_message').notNull().default(''),
  storyboard: jsonb('storyboard').$type<LiveStoryboardScene[]>().notNull().default([]),
  quickReplies: jsonb('quick_replies').$type<LiveQuickReply[]>().notNull().default([]),
  timelineStartedAt: timestamp('timeline_started_at', { withTimezone: true }),
  viewerCount: integer('viewer_count').notNull().default(0),
  likeCount: integer('like_count').notNull().default(0),
  highlightedAt: timestamp('highlighted_at', { withTimezone: true }),
  startedAt: timestamp('started_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const achadinhos = pgTable('achadinhos', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  categoryTag: text('category_tag').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  priceLabel: text('price_label').notNull().default(''),
  sourceLabel: text('source_label').notNull().default('Loja parceira'),
  couponCode: text('coupon_code').notNull().default(''),
  destinationType: text('destination_type')
    .$type<AchadinhoDestinationType>()
    .notNull()
    .default('EXTERNAL'),
  destinationUrl: text('destination_url').notNull(),
  clickCount: integer('click_count').notNull().default(0),
  liveClickCount: integer('live_click_count').notNull().default(0),
  pageClickCount: integer('page_click_count').notNull().default(0),
  isPublished: boolean('is_published').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const liveChatMessages = pgTable('live_chat_messages', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull().default('live-main-1'),
  userName: text('user_name').notNull(),
  message: text('message').notNull(),
  isHost: boolean('is_host').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const siteLayouts = pgTable('site_layouts', {
  id: text('id').primaryKey(),
  pageSlug: text('page_slug').notNull().unique(),
  draftState: jsonb('draft_state').$type<StudioLayoutState>().notNull(),
  publishedState: jsonb('published_state').$type<StudioLayoutState>().notNull(),
  publishedVersionId: text('published_version_id'),
  updatedBy: text('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const layoutVersions = pgTable('layout_versions', {
  id: text('id').primaryKey(),
  pageSlug: text('page_slug').notNull(),
  versionNumber: integer('version_number').notNull(),
  label: text('label').notNull(),
  summary: text('summary').notNull().default(''),
  state: jsonb('state').$type<StudioLayoutState>().notNull(),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type MediaFolder = 'Alfaiataria' | 'Lookbook' | 'Banners' | 'Tecidos' | 'Geral';

export interface MediaFocalPoint {
  x: number;
  y: number;
}

export const mediaAssets = pgTable('media_assets', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  mimeType: text('mime_type').notNull().default('image/jpeg'),
  sizeBytes: integer('size_bytes').notNull().default(0),
  sha256Hash: text('sha256_hash').notNull(),
  folder: text('folder').$type<MediaFolder>().notNull().default('Geral'),
  tags: jsonb('tags').$type<string[]>().notNull().default([]),
  altText: text('alt_text').notNull().default(''),
  focalPoint: jsonb('focal_point').$type<MediaFocalPoint>().notNull(),
  sourceCredits: text('source_credits').notNull().default('Acervo Searchy'),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type InventoryMovementType =
  | 'ENTRY'
  | 'EXIT'
  | 'ADJUSTMENT'
  | 'RESERVATION'
  | 'RELEASE';

export const inventoryMovements = pgTable('inventory_movements', {
  id: text('id').primaryKey(),
  variantId: text('variant_id')
    .notNull()
    .references(() => productVariants.id, { onDelete: 'cascade' }),
  productId: text('product_id').notNull(),
  type: text('type').$type<InventoryMovementType>().notNull(),
  quantityDelta: integer('quantity_delta').notNull(),
  previousTotal: integer('previous_total').notNull(),
  newTotal: integer('new_total').notNull(),
  reason: text('reason').notNull().default(''),
  actorId: text('actor_id'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export interface EditorialHotspot {
  id: string;
  productId: string;
  xPercent: number;
  yPercent: number;
  label?: string;
}

export type EditorialPostStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';

export const editorialPosts = pgTable('editorial_posts', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  slug: text('slug').notNull().unique(),
  subtitle: text('subtitle').notNull().default(''),
  collectionTag: text('collection_tag').notNull().default('Searchy Editorial'),
  coverImageUrl: text('cover_image_url').notNull(),
  videoUrl: text('video_url').notNull().default(''),
  status: text('status').$type<EditorialPostStatus>().notNull().default('DRAFT'),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  hotspots: jsonb('hotspots').$type<EditorialHotspot[]>().notNull().default([]),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const wishlistItems = pgTable('wishlist_items', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  productId: text('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export type EmbeddingStatus = 'READY' | 'PENDING' | 'ERROR';

export const productEmbeddings = pgTable('product_embeddings', {
  productId: text('product_id')
    .primaryKey()
    .references(() => products.id, { onDelete: 'cascade' }),
  model: text('model').notNull().default('gemini-embedding-2'),
  dimensions: integer('dimensions').notNull().default(0),
  vector: jsonb('vector').$type<number[]>().notNull().default([]),
  contentHash: text('content_hash').notNull(),
  status: text('status').$type<EmbeddingStatus>().notNull().default('PENDING'),
  errorMessage: text('error_message'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const integrationTokens = pgTable('integration_tokens', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tokenPrefix: text('token_prefix').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  scopes: jsonb('scopes').$type<IntegrationScope[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  isPaused: boolean('is_paused').notNull().default(false),
  rateLimitPerMinute: integer('rate_limit_per_minute').notNull().default(60),
  usageCount: integer('usage_count').notNull().default(0),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  lastUsedIp: text('last_used_ip'),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});


