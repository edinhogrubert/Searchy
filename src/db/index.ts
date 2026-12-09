import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import * as schema from './schema.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data', 'searchy-pg');

declare global {
  var __searchyPglite: PGlite | undefined;
  var __searchyDbInitPromise: Promise<void> | undefined;
}

function getOrCreateClient(): PGlite {
  if (!globalThis.__searchyPglite) {
    fs.mkdirSync(path.dirname(DATA_DIR), { recursive: true });
    globalThis.__searchyPglite = new PGlite(DATA_DIR);
  }
  return globalThis.__searchyPglite;
}

export const pglite = getOrCreateClient();
export const db = drizzle(pglite, { schema });

export type AppDb = typeof db;
export type AppTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  cpf TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (role IN ('OWNER', 'MANAGER', 'EDITOR', 'OPERATOR', 'CUSTOMER')),
  owner_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS addresses (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Principal',
  recipient_name TEXT NOT NULL,
  zip_code TEXT NOT NULL,
  street TEXT NOT NULL,
  number TEXT NOT NULL,
  complement TEXT DEFAULT '',
  neighborhood TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  parent_id TEXT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  size_chart_template JSONB NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  fabric_details TEXT NOT NULL DEFAULT '',
  care_instructions TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL UNIQUE,
  color_name TEXT NOT NULL,
  color_hex TEXT NOT NULL DEFAULT '#171717',
  size TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  promo_price_cents INTEGER,
  cost_price_cents INTEGER,
  min_sale_price_cents INTEGER,
  barcode TEXT NOT NULL DEFAULT '',
  weight_grams INTEGER NOT NULL DEFAULT 350,
  height_cm INTEGER NOT NULL DEFAULT 5,
  width_cm INTEGER NOT NULL DEFAULT 25,
  depth_cm INTEGER NOT NULL DEFAULT 32,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS cost_price_cents INTEGER;
ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS min_sale_price_cents INTEGER;

CREATE TABLE IF NOT EXISTS product_images (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  variant_id TEXT,
  url TEXT NOT NULL,
  alt_text TEXT NOT NULL DEFAULT '',
  position INTEGER NOT NULL DEFAULT 0,
  is_cover BOOLEAN NOT NULL DEFAULT FALSE,
  is_model_photo BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS inventory (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL UNIQUE REFERENCES product_variants(id) ON DELETE CASCADE,
  total_quantity INTEGER NOT NULL DEFAULT 0 CHECK (total_quantity >= 0),
  reserved_quantity INTEGER NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_inventory_reserved_le_total CHECK (reserved_quantity <= total_quantity)
);

CREATE TABLE IF NOT EXISTS inventory_reservations (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  order_id TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CONVERTED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('PERCENT', 'FIXED')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  min_order_cents INTEGER NOT NULL DEFAULT 0,
  max_discount_cents INTEGER,
  total_usage_limit INTEGER,
  usage_count INTEGER NOT NULL DEFAULT 0,
  per_user_limit INTEGER NOT NULL DEFAULT 1,
  starts_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  allow_with_promo BOOLEAN NOT NULL DEFAULT FALSE,
  allow_in_live BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE coupons ADD COLUMN IF NOT EXISTS allow_with_promo BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS allow_in_live BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  display_id TEXT NOT NULL UNIQUE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  guest_email TEXT,
  order_status TEXT NOT NULL DEFAULT 'PENDING_PAYMENT',
  payment_status TEXT NOT NULL DEFAULT 'PENDING',
  fulfillment_status TEXT NOT NULL DEFAULT 'PENDING',
  return_status TEXT NOT NULL DEFAULT 'NONE',
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents INTEGER NOT NULL DEFAULT 0,
  shipping_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL CHECK (total_cents >= 0),
  coupon_id TEXT,
  shipping_service TEXT NOT NULL DEFAULT 'standard',
  shipping_address JSONB NOT NULL,
  pricing_snapshot JSONB,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS pricing_snapshot JSONB;

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  variant_sku TEXT NOT NULL,
  color_name TEXT NOT NULL,
  size TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  total_cents INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('PIX', 'CREDIT_CARD')),
  status TEXT NOT NULL DEFAULT 'PENDING',
  amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
  installments INTEGER NOT NULL DEFAULT 1,
  gateway_name TEXT NOT NULL,
  gateway_transaction_id TEXT NOT NULL,
  pix_qr_code TEXT,
  pix_code TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  order_item_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  fit_feedback TEXT NOT NULL CHECK (fit_feedback IN ('SMALLER', 'TRUE_TO_SIZE', 'LARGER')),
  title TEXT NOT NULL,
  comment TEXT NOT NULL,
  purchased_size TEXT NOT NULL,
  is_verified_purchase BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS return_requests (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id TEXT,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'REQUESTED',
  reason TEXT NOT NULL,
  requested_items JSONB NOT NULL,
  tracking_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS store_settings (
  id TEXT PRIMARY KEY,
  config JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS live_sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  youtube_video_id TEXT NOT NULL,
  youtube_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'LIVE',
  playback_mode TEXT NOT NULL DEFAULT 'LIVE_MANUAL',
  active_product_id TEXT,
  active_variant_id TEXT,
  active_scene_id TEXT,
  flash_discount_percent INTEGER NOT NULL DEFAULT 20,
  pinned_message TEXT NOT NULL DEFAULT '',
  storyboard JSONB NOT NULL DEFAULT '[]'::jsonb,
  quick_replies JSONB NOT NULL DEFAULT '[]'::jsonb,
  timeline_started_at TIMESTAMPTZ,
  viewer_count INTEGER NOT NULL DEFAULT 0,
  like_count INTEGER NOT NULL DEFAULT 0,
  highlighted_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS playback_mode TEXT NOT NULL DEFAULT 'LIVE_MANUAL';
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS active_highlight_type TEXT NOT NULL DEFAULT 'PRODUCT';
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS active_achadinho_id TEXT;
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS active_scene_id TEXT;
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS storyboard JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS quick_replies JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE live_sessions ADD COLUMN IF NOT EXISTS timeline_started_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS achadinhos (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_tag TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  price_label TEXT NOT NULL DEFAULT '',
  source_label TEXT NOT NULL DEFAULT 'Loja parceira',
  coupon_code TEXT NOT NULL DEFAULT '',
  destination_type TEXT NOT NULL DEFAULT 'EXTERNAL' CHECK (destination_type IN ('EXTERNAL', 'INTERNAL_PRODUCT')),
  destination_url TEXT NOT NULL,
  click_count INTEGER NOT NULL DEFAULT 0 CHECK (click_count >= 0),
  live_click_count INTEGER NOT NULL DEFAULT 0 CHECK (live_click_count >= 0),
  page_click_count INTEGER NOT NULL DEFAULT 0 CHECK (page_click_count >= 0),
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS live_chat_messages (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL DEFAULT 'live-main-1',
  user_name TEXT NOT NULL,
  message TEXT NOT NULL,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS site_layouts (
  id TEXT PRIMARY KEY,
  page_slug TEXT NOT NULL UNIQUE,
  draft_state JSONB NOT NULL,
  published_state JSONB NOT NULL,
  published_version_id TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS layout_versions (
  id TEXT PRIMARY KEY,
  page_slug TEXT NOT NULL,
  version_number INTEGER NOT NULL,
  label TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  state JSONB NOT NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256_hash TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT 'Geral' CHECK (folder IN ('Alfaiataria', 'Lookbook', 'Banners', 'Tecidos', 'Geral')),
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  alt_text TEXT NOT NULL DEFAULT '',
  focal_point JSONB NOT NULL DEFAULT '{"x":50,"y":50}'::jsonb,
  source_credits TEXT NOT NULL DEFAULT 'Acervo Searchy',
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('ENTRY', 'EXIT', 'ADJUSTMENT', 'RESERVATION', 'RELEASE')),
  quantity_delta INTEGER NOT NULL,
  previous_total INTEGER NOT NULL,
  new_total INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS editorial_posts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  subtitle TEXT NOT NULL DEFAULT '',
  collection_tag TEXT NOT NULL DEFAULT 'Searchy Editorial',
  cover_image_url TEXT NOT NULL,
  video_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED')),
  scheduled_for TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  hotspots JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wishlist_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS product_embeddings (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  model TEXT NOT NULL DEFAULT 'gemini-embedding-2',
  dimensions INTEGER NOT NULL DEFAULT 0,
  vector JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('READY', 'PENDING', 'ERROR')),
  error_message TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS integration_tokens (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_paused BOOLEAN NOT NULL DEFAULT FALSE,
  rate_limit_per_minute INTEGER NOT NULL DEFAULT 60 CHECK (rate_limit_per_minute >= 5 AND rate_limit_per_minute <= 240),
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  last_used_at TIMESTAMPTZ,
  last_used_ip TEXT,
  expires_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_products_category_active ON products(category_id, is_active);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reservations_status_exp ON inventory_reservations(status, expires_at);
CREATE INDEX IF NOT EXISTS idx_layout_versions_page ON layout_versions(page_slug, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_media_hash ON media_assets(sha256_hash);
CREATE INDEX IF NOT EXISTS idx_media_folder ON media_assets(folder, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inv_movements_created ON inventory_movements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_editorial_status ON editorial_posts(status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_wishlist_user_product ON wishlist_items(user_id, product_id);
CREATE INDEX IF NOT EXISTS idx_product_embeddings_status ON product_embeddings(status);
CREATE INDEX IF NOT EXISTS idx_achadinhos_published ON achadinhos(is_published, is_active, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_achadinhos_clicks ON achadinhos(click_count DESC);
CREATE INDEX IF NOT EXISTS idx_integration_tokens_hash ON integration_tokens(token_hash);
CREATE INDEX IF NOT EXISTS idx_integration_tokens_active ON integration_tokens(is_active, is_paused);

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'users'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%role%'
  LOOP
    EXECUTE format('ALTER TABLE users DROP CONSTRAINT IF EXISTS %I', c_name);
  END LOOP;
  ALTER TABLE users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('OWNER', 'MANAGER', 'EDITOR', 'OPERATOR', 'CUSTOMER'));
END $$;
`;

export async function ensureDatabaseReady(): Promise<void> {
  if (!globalThis.__searchyDbInitPromise) {
    globalThis.__searchyDbInitPromise = (async () => {
      await pglite.waitReady;
      await pglite.exec(INIT_SQL);
    })().catch((err) => {
      globalThis.__searchyDbInitPromise = undefined;
      throw err;
    });
  }
  await globalThis.__searchyDbInitPromise;
}
