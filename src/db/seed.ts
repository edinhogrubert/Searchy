import crypto from 'crypto';
import { count, eq, inArray } from 'drizzle-orm';
import { db, ensureDatabaseReady } from './index.ts';
import {
  users,
  categories,
  products,
  productVariants,
  productImages,
  inventory,
  inventoryMovements,
  mediaAssets,
  editorialPosts,
  coupons,
  orders,
  orderItems,
  payments,
  reviews,
  auditLogs,
  storeSettings,
  liveSessions,
  liveChatMessages,
  siteLayouts,
  layoutVersions,
  productEmbeddings,
  StoreSettingsConfig,
} from './schema.ts';
import { createDefaultStudioLayout } from '../shared/domain/studio.ts';
import {
  DEFAULT_LIVE_QUICK_REPLIES,
  type LiveStoryboardScene,
} from '../shared/domain/liveStoryboard.ts';
import { DEFAULT_PRICING_PROTECTION } from '../shared/domain/pricingAudit.ts';

const DEFAULT_LIVE_STORYBOARD: LiveStoryboardScene[] = [
  {
    id: 'scene-1',
    title: 'Abertura • Linho Areia Natural',
    productId: 'prod-1',
    variantId: 'var-prod-1-1',
    discountPercent: 20,
    startSeconds: 0,
    pinnedMessage: 'ABERTURA: Vestido Midi Linho Puro com 20% OFF exclusivo na Live!',
    hostNote: 'Mostrar detalhe da fenda lateral e caimento do linho europeu.',
  },
  {
    id: 'scene-2',
    title: 'Bloco 2 • Alfaiataria Preta Wide Leg',
    productId: 'prod-3',
    discountPercent: 25,
    startSeconds: 45,
    pinnedMessage: 'OFERTA RELÂMPAGO (00:45): Calça Alfaiataria Preta com 25% OFF!',
    hostNote: 'Demonstrar cintura alta e pregas frontais sem marcar.',
  },
  {
    id: 'scene-3',
    title: 'Bloco 3 • Seda Verde Esmeralda',
    productId: 'prod-13',
    discountPercent: 18,
    startSeconds: 90,
    pinnedMessage: 'NO AR (01:30): Vestido Longo Esmeralda — Poucas unidades!',
    hostNote: 'Destacar movimento da seda fluida em eventos noturnos.',
  },
  {
    id: 'scene-4',
    title: 'Fechamento • Bolsa Tote Caramelo',
    productId: 'prod-17',
    discountPercent: 22,
    startSeconds: 135,
    pinnedMessage: 'FECHAMENTO ESPECIAL: Bolsa Tote Couro Caramelo com 22% OFF!',
    hostNote: 'Mostrar ferragens douradas e espaço interno.',
  },
];

const IMG_HERO_COLLECTION = '/src/assets/images/searchy_hero_collection_1796440651830.jpg';
const IMG_VESTIDO_LINHO = '/src/assets/images/product_vestido_linho_1796440652245.jpg';
const IMG_BLAZER_ALFAIATARIA = '/src/assets/images/product_alfaiataria_blazer_1796440652241.jpg';
const IMG_CAMISA_SEDA = '/src/assets/images/product_camisa_seda_1796440652111.jpg';
const IMG_VESTIDO_BORDO = '/src/assets/images/product_vestido_bordo_1796440654301.jpg';
const IMG_TRENCH_LOOK = '/src/assets/images/product_trench_lookbook_1796440655312.jpg';
const IMG_VESTIDO_LONGO_ESMERALDA = '/src/assets/images/vestido_longo_esmeralda_1796501635044.jpg';
const IMG_VESTIDO_CURTO_COBALTO = '/src/assets/images/vestido_curto_cobalto_1796501631355.jpg';
const IMG_CALCA_ALFAIATARIA_PRETA = '/src/assets/images/calca_alfaiataria_preta_1796501631994.jpg';
const IMG_CALCA_JEANS_INDIGO = '/src/assets/images/calca_jeans_indigo_1796501632821.jpg';
const IMG_BLUSA_CETIM_TERRACOTA = '/src/assets/images/blusa_cetim_terracota_1796501632892.jpg';
const IMG_BOLSA_TOTE_CARAMELO = '/src/assets/images/bolsa_tote_caramelo_1796501633187.jpg';

const CATEGORY_LOCAL_IMAGES: Record<string, string> = {
  'cat-1': IMG_VESTIDO_LONGO_ESMERALDA,
  'cat-2': IMG_BLUSA_CETIM_TERRACOTA,
  'cat-3': IMG_CALCA_JEANS_INDIGO,
  'cat-4': IMG_BLAZER_ALFAIATARIA,
  'cat-5': IMG_CAMISA_SEDA,
  'cat-6': IMG_BOLSA_TOTE_CARAMELO,
};

const SEED_GALLERY_IMAGES = [
  { id: 'img-prod-1-1', productId: 'prod-1', variantId: null, url: IMG_VESTIDO_LINHO, altText: 'Vestido Midi Linho Puro Areia Natural em modelo', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-2-1', productId: 'prod-2', variantId: null, url: IMG_TRENCH_LOOK, altText: 'Base essencial em algodão nobre sob sobreposição', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-3-1', productId: 'prod-3', variantId: null, url: IMG_CALCA_ALFAIATARIA_PRETA, altText: 'Calça Alfaiataria Wide Leg Pregas Preta em modelo', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-4-1', productId: 'prod-4', variantId: null, url: IMG_BLAZER_ALFAIATARIA, altText: 'Blazer Estruturado em Linho Misto Bege Camel em modelo', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-5-1', productId: 'prod-5', variantId: null, url: IMG_TRENCH_LOOK, altText: 'Trench Coat Clássico Sarjado Cáqui com Cinto', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-6-1', productId: 'prod-6', variantId: null, url: IMG_CAMISA_SEDA, altText: 'Camisa Manga Longa Seda Pura Champagne Searchy', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-7-1', productId: 'prod-7', variantId: null, url: IMG_CAMISA_SEDA, altText: 'Saia Midi Evasê Linho Puro combinada com camisa de seda', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-8-1', productId: 'prod-8', variantId: null, url: IMG_VESTIDO_BORDO, altText: 'Modelagem escultural Searchy em crepe fluido', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-9-1', productId: 'prod-9', variantId: null, url: IMG_VESTIDO_LINHO, altText: 'Alfaiataria em linho areia para dias solares', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-10-1', productId: 'prod-10', variantId: null, url: IMG_TRENCH_LOOK, altText: 'Regata Canelada Tricot Algodão Pima Off-White', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-11-1', productId: 'prod-11', variantId: null, url: IMG_VESTIDO_BORDO, altText: 'Vestido Midi Seda Crepe Assimétrico Bordô Searchy', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-12-1', productId: 'prod-12', variantId: null, url: IMG_HERO_COLLECTION, altText: 'Conjunto Alfaiataria Marfim Seda & Linho completo', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-13-1', productId: 'prod-13', variantId: null, url: IMG_VESTIDO_LONGO_ESMERALDA, altText: 'Vestido Longo Fluido Seda Verde Esmeralda com alças finas', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-14-1', productId: 'prod-14', variantId: null, url: IMG_VESTIDO_CURTO_COBALTO, altText: 'Vestido Curto Estruturado Crepe Azul Cobalto decote quadrado', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-15-1', productId: 'prod-15', variantId: null, url: IMG_CALCA_JEANS_INDIGO, altText: 'Calça Jeans Wide Leg Índigo Escuro cintura alta', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-16-1', productId: 'prod-16', variantId: null, url: IMG_BLUSA_CETIM_TERRACOTA, altText: 'Blusa Acetinada Gola Laço Terracota manga fluida', position: 1, isCover: true, isModelPhoto: true },
  { id: 'img-prod-17-1', productId: 'prod-17', variantId: null, url: IMG_BOLSA_TOTE_CARAMELO, altText: 'Bolsa Tote Couro Estruturado Caramelo com ferragens douradas', position: 1, isCover: true, isModelPhoto: false },
];

const PRICE_ENRICHMENT_BY_PRODUCT: Record<string, { priceCents: number; promoPriceCents: number | null }> = {
  'prod-1': { priceCents: 45900, promoPriceCents: 38900 },
  'prod-2': { priceCents: 19900, promoPriceCents: 16900 },
  'prod-3': { priceCents: 41900, promoPriceCents: 34900 },
  'prod-4': { priceCents: 68900, promoPriceCents: 58900 },
  'prod-5': { priceCents: 82900, promoPriceCents: 72900 },
  'prod-6': { priceCents: 54900, promoPriceCents: null },
  'prod-7': { priceCents: 38900, promoPriceCents: 32900 },
  'prod-8': { priceCents: 55900, promoPriceCents: 47900 },
  'prod-9': { priceCents: 28900, promoPriceCents: 24900 },
  'prod-10': { priceCents: 15900, promoPriceCents: null },
  'prod-11': { priceCents: 64900, promoPriceCents: 56900 },
  'prod-12': { priceCents: 89900, promoPriceCents: 78900 },
  'prod-13': { priceCents: 74900, promoPriceCents: 65900 },
  'prod-14': { priceCents: 48900, promoPriceCents: 41900 },
  'prod-15': { priceCents: 39900, promoPriceCents: 34900 },
  'prod-16': { priceCents: 36900, promoPriceCents: 31900 },
  'prod-17': { priceCents: 79900, promoPriceCents: 69900 },
};

declare global {
  var __searchySeedPromise: Promise<void> | undefined;
}

export async function seedDatabaseIfEmpty(): Promise<void> {
  if (!globalThis.__searchySeedPromise) {
    globalThis.__searchySeedPromise = runSeed().catch((err) => {
      globalThis.__searchySeedPromise = undefined;
      throw err;
    });
  }
  await globalThis.__searchySeedPromise;
}

function replaceBrandText(input: string): string {
  return input
    .replace(/SEARCHY BY GRAZIELA FORTES/g, 'SEARCHY BY EDSON GRUBERT')
    .replace(/BY GRAZIELA FORTES/g, 'BY EDSON GRUBERT')
    .replace(/Audácia/g, 'Searchy')
    .replace(/Audacia/g, 'Searchy')
    .replace(/audácia/gi, 'Searchy')
    .replace(/por Graziela Fortes/gi, 'by Edson Grubert')
    .replace(/com Graziela Fortes/gi, 'by Edson Grubert')
    .replace(/by Graziela Fortes/gi, 'by Edson Grubert')
    .replace(/Graziela Fortes/g, 'Edson Grubert')
    .replace(/contato@searchyfortes\.com\.br/gi, 'contato@searchygrubert.com.br')
    .replace(/@searchy\.grazielafortes/gi, '@searchy.edsongrubert');
}

async function ensureBrandAndStudioSynced(): Promise<void> {
  const existingLayouts = await db.select({ total: count() }).from(siteLayouts);
  if ((existingLayouts[0]?.total || 0) === 0) {
    const now = new Date();
    const defaultLayout = createDefaultStudioLayout();
    const versionId = 'ver-seed-1';
    await db.transaction(async (tx) => {
      await tx
        .insert(layoutVersions)
        .values({
          id: versionId,
          pageSlug: 'home',
          versionNumber: 1,
          label: 'v1 • Editorial Marfim (Original)',
          summary: 'Layout boutique inicial Searchy, by Edson Grubert',
          state: defaultLayout,
          createdBy: 'SYSTEM_SEED',
          createdAt: now,
        })
        .onConflictDoNothing();

      await tx
        .insert(siteLayouts)
        .values({
          id: 'layout-home',
          pageSlug: 'home',
          draftState: defaultLayout,
          publishedState: defaultLayout,
          publishedVersionId: versionId,
          updatedBy: 'SYSTEM_SEED',
          updatedAt: now,
        })
        .onConflictDoNothing();
    });
  } else {
    const [existingHome] = await db
      .select()
      .from(siteLayouts)
      .where(eq(siteLayouts.pageSlug, 'home'))
      .limit(1);

    if (existingHome) {
      const flashDefault = createDefaultStudioLayout().components.find(
        (c) => c.type === 'flash_offers'
      );
      const injectFlashIfMissing = (state: any) => {
        if (!state || !Array.isArray(state.components) || !flashDefault) {
          return { state, changed: false };
        }
        const alreadyHas = state.components.some((c: any) => c.type === 'flash_offers');
        if (alreadyHas) return { state, changed: false };

        const nextComps = [...state.components];
        const catIdx = nextComps.findIndex((c: any) => c.type === 'categories');
        const heroIdx = nextComps.findIndex((c: any) => c.type === 'hero_banner');
        const insertAt = catIdx >= 0 ? catIdx + 1 : heroIdx >= 0 ? heroIdx + 1 : 0;
        nextComps.splice(insertAt, 0, flashDefault);
        return { state: { ...state, components: nextComps }, changed: true };
      };

      const draftRes = injectFlashIfMissing(existingHome.draftState);
      const pubRes = injectFlashIfMissing(existingHome.publishedState);
      if (draftRes.changed || pubRes.changed) {
        await db
          .update(siteLayouts)
          .set({
            draftState: draftRes.state,
            publishedState: pubRes.state,
            updatedAt: new Date(),
          })
          .where(eq(siteLayouts.id, existingHome.id));
      }
    }
  }

  // Sincronização idempotente de referências de marca já gravadas no PGlite em disco
  const [settingsRow] = await db
    .select()
    .from(storeSettings)
    .where(eq(storeSettings.id, 'settings-main'))
    .limit(1);

  if (settingsRow) {
    const serialized = JSON.stringify(settingsRow.config);
    let nextConfig = settingsRow.config;
    let changed = false;

    if (/graziela|fortes|aud[aá]cia/i.test(serialized)) {
      nextConfig = JSON.parse(replaceBrandText(serialized)) as StoreSettingsConfig;
      changed = true;
    }

    const banners = Array.isArray(nextConfig.heroBanners) ? nextConfig.heroBanners : [];
    const hasLegacyUnsplashBanner = banners.some((b) => String(b.img || '').includes('unsplash.com'));
    if (hasLegacyUnsplashBanner || banners.length === 0) {
      nextConfig = {
        ...nextConfig,
        heroBanners: [
          {
            id: 'banner-1',
            title: 'Searchy • Nova Coleção',
            subtitle: 'Design autoral by Edson Grubert em Linho, Alfaiataria & Seda',
            tag: 'BY EDSON GRUBERT',
            img: IMG_HERO_COLLECTION,
            linkCategory: 'vestidos-macacoes',
            isActive: true,
          },
          {
            id: 'banner-2',
            title: 'Alta Alfaiataria Brasileira',
            subtitle: 'Modelagem sofisticada e tecidos nobres com caimento impecável',
            tag: 'CUPOM PRIMEIRACOMPRA',
            img: IMG_BLAZER_ALFAIATARIA,
            linkCategory: 'calcas-alfaiataria',
            isActive: true,
          },
          {
            id: 'banner-3',
            title: 'Noite & Seda Crepe Bordô',
            subtitle: 'Cortes assimétricos e peças únicas com assinatura do Atelier',
            tag: 'EDIÇÃO LIMITADA',
            img: IMG_VESTIDO_BORDO,
            linkCategory: 'vestidos-macacoes',
            isActive: true,
          },
        ],
      };
      changed = true;
    }

    if (!nextConfig.pricingProtection) {
      nextConfig = {
        ...nextConfig,
        pricingProtection: { ...DEFAULT_PRICING_PROTECTION },
      };
      changed = true;
    }

    if (changed) {
      await db
        .update(storeSettings)
        .set({ config: nextConfig, updatedAt: new Date() })
        .where(eq(storeSettings.id, 'settings-main'));
    }
  }

  // Backfill idempotente de custo de compra em SKUs antigos que ainda estiverem NULL
  const allVarsCostCheck = await db.select().from(productVariants);
  for (const v of allVarsCostCheck) {
    if (v.costPriceCents === null || v.costPriceCents === undefined) {
      const ratio = v.productId === 'prod-2' ? 0.65 : 0.48;
      const estimatedCost = Math.round((v.priceCents * ratio) / 100) * 100;
      await db
        .update(productVariants)
        .set({ costPriceCents: estimatedCost })
        .where(eq(productVariants.id, v.id));
    }
  }

  const allCategories = await db.select().from(categories);
  for (const cat of allCategories) {
    if (String(cat.imageUrl || '').includes('unsplash.com') && CATEGORY_LOCAL_IMAGES[cat.id]) {
      await db
        .update(categories)
        .set({ imageUrl: CATEGORY_LOCAL_IMAGES[cat.id] })
        .where(eq(categories.id, cat.id));
    }
  }

  const [liveRow] = await db
    .select()
    .from(liveSessions)
    .where(eq(liveSessions.id, 'live-main-1'))
    .limit(1);
  if (liveRow && /graziela|aud[aá]cia/i.test(`${liveRow.title} ${liveRow.description}`)) {
    await db
      .update(liveSessions)
      .set({
        title: replaceBrandText(liveRow.title),
        description: replaceBrandText(liveRow.description),
        updatedAt: new Date(),
      })
      .where(eq(liveSessions.id, 'live-main-1'));
  }

  const chatRows = await db.select().from(liveChatMessages);
  for (const row of chatRows) {
    if (/graziela|aud[aá]cia/i.test(`${row.userName} ${row.message}`)) {
      await db
        .update(liveChatMessages)
        .set({
          userName: replaceBrandText(row.userName),
          message: replaceBrandText(row.message),
        })
        .where(eq(liveChatMessages.id, row.id));
    }
  }

  const payRows = await db.select().from(payments);
  for (const row of payRows) {
    const code = row.pixCode || '';
    const qr = row.pixQrCode || '';
    if (/graziela/i.test(`${code} ${qr}`)) {
      await db
        .update(payments)
        .set({
          pixCode: code ? replaceBrandText(code) : row.pixCode,
          pixQrCode: qr ? replaceBrandText(qr) : row.pixQrCode,
        })
        .where(eq(payments.id, row.id));
    }
  }

  const seedMediaList = [
    {
      id: 'med-banner-1',
      title: 'Editorial Nova Coleção Marfim',
      url: IMG_HERO_COLLECTION,
      folder: 'Banners' as const,
      tags: ['hero', 'editorial', 'linho'],
      altText: 'Coleção autoral Searchy em linho e alfaiataria',
      sourceCredits: 'Editorial Searchy Atelier',
    },
    {
      id: 'med-look-1',
      title: 'Lookbook Seda Crepe Bordô Atelier',
      url: IMG_VESTIDO_BORDO,
      folder: 'Lookbook' as const,
      tags: ['lookbook', 'vestido', 'bordo'],
      altText: 'Vestido midi assimétrico em seda crepe bordô Searchy',
      sourceCredits: 'Editorial Searchy · by Edson Grubert',
    },
    {
      id: 'med-look-2',
      title: 'Minimalismo Urbano Trench Sarjado',
      url: IMG_TRENCH_LOOK,
      folder: 'Lookbook' as const,
      tags: ['trench', 'lookbook', 'inverno'],
      altText: 'Trench coat sarjado em composição urbana',
      sourceCredits: 'Editorial Searchy · by Edson Grubert',
    },
    {
      id: 'med-look-3',
      title: 'Seda Pura Champagne & Saia Linho',
      url: IMG_CAMISA_SEDA,
      folder: 'Lookbook' as const,
      tags: ['seda', 'camisa', 'essenciais'],
      altText: 'Camisa de seda pura combinada com saia midi em linho',
      sourceCredits: 'Editorial Searchy · by Edson Grubert',
    },
    {
      id: 'med-alf-1',
      title: 'Blazer Estruturado Linho Misto',
      url: IMG_BLAZER_ALFAIATARIA,
      folder: 'Alfaiataria' as const,
      tags: ['blazer', 'alfaiataria', 'camel'],
      altText: 'Blazer estruturado em linho misto bege camel',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-alf-2',
      title: 'Calça Wide Leg Pregas Duplas Marfim',
      url: IMG_BLAZER_ALFAIATARIA,
      folder: 'Alfaiataria' as const,
      tags: ['calca', 'wide-leg', 'alfaiataria'],
      altText: 'Calça wide leg de alfaiataria marfim em estúdio',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-tec-1',
      title: 'Vestido Midi Linho Europeu Areia',
      url: IMG_VESTIDO_LINHO,
      folder: 'Tecidos' as const,
      tags: ['vestido', 'linho-puro', 'verao'],
      altText: 'Vestido midi em linho puro com textura natural',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-tec-2',
      title: 'Saia Midi Evasê Linho Cru',
      url: IMG_CAMISA_SEDA,
      folder: 'Tecidos' as const,
      tags: ['saia', 'linho', 'botoes'],
      altText: 'Saia midi evasê com botões tartaruga',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-vest-esmeralda',
      title: 'Vestido Longo Fluido Verde Esmeralda',
      url: IMG_VESTIDO_LONGO_ESMERALDA,
      folder: 'Lookbook' as const,
      tags: ['vestido-longo', 'seda', 'esmeralda'],
      altText: 'Vestido longo fluido em seda verde esmeralda',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-vest-cobalto',
      title: 'Vestido Curto Estruturado Azul Cobalto',
      url: IMG_VESTIDO_CURTO_COBALTO,
      folder: 'Lookbook' as const,
      tags: ['vestido-curto', 'crepe', 'cobalto'],
      altText: 'Vestido curto estruturado em crepe azul cobalto',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-calca-preta',
      title: 'Calça Alfaiataria Wide Leg Preta',
      url: IMG_CALCA_ALFAIATARIA_PRETA,
      folder: 'Alfaiataria' as const,
      tags: ['calca', 'preta', 'alfaiataria'],
      altText: 'Calça de alfaiataria preta com pregas frontais',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-calca-jeans',
      title: 'Calça Jeans Wide Leg Índigo Escuro',
      url: IMG_CALCA_JEANS_INDIGO,
      folder: 'Geral' as const,
      tags: ['calca', 'jeans', 'indigo'],
      altText: 'Calça jeans wide leg em denim índigo escuro',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-blusa-terracota',
      title: 'Blusa Acetinada Gola Laço Terracota',
      url: IMG_BLUSA_CETIM_TERRACOTA,
      folder: 'Tecidos' as const,
      tags: ['blusa', 'cetim', 'terracota'],
      altText: 'Blusa em cetim fluido com gola laço terracota',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
    {
      id: 'med-bolsa-caramelo',
      title: 'Bolsa Tote Couro Estruturada Caramelo',
      url: IMG_BOLSA_TOTE_CARAMELO,
      folder: 'Geral' as const,
      tags: ['bolsa', 'couro', 'caramelo'],
      altText: 'Bolsa tote estruturada em couro legítimo caramelo',
      sourceCredits: 'Acervo Catálogo Searchy',
    },
  ];

  const existingMediaRows = await db.select().from(mediaAssets);
  const nowMedia = new Date();
  await db
    .insert(mediaAssets)
    .values(
      seedMediaList.map((m) => ({
        id: m.id,
        title: m.title,
        url: m.url,
        mimeType: 'image/jpeg',
        sizeBytes: 245000,
        sha256Hash: crypto.createHash('sha256').update(m.url).digest('hex'),
        folder: m.folder,
        tags: m.tags,
        altText: m.altText,
        focalPoint: { x: 50, y: 35 },
        sourceCredits: m.sourceCredits,
        createdBy: 'SYSTEM_SEED',
        createdAt: nowMedia,
      }))
    )
    .onConflictDoNothing();

  if (existingMediaRows.length > 0) {
    const mediaById = new Map(seedMediaList.map((m) => [m.id, m]));
    for (const row of existingMediaRows) {
      if (String(row.url || '').includes('unsplash.com') || row.id === 'med-alf-2') {
        const replacement = mediaById.get(row.id);
        if (replacement) {
          await db
            .update(mediaAssets)
            .set({ url: replacement.url, title: replacement.title, altText: replacement.altText })
            .where(eq(mediaAssets.id, row.id));
        }
      }
    }
  }

  const nowSync = new Date();
  const daysAgoSync = (d: number) => new Date(nowSync.getTime() - d * 86400000);
  const seedLookbookPosts = [
    {
      id: 'look-1',
      title: 'Composição Alfaiataria & Linho Puro',
      slug: 'composicao-alfaiataria-linho-puro',
      subtitle: 'O equilíbrio definitivo entre estrutura e fluidez para compor produções atemporais.',
      collectionTag: 'Tendência 2026',
      coverImageUrl: IMG_BLAZER_ALFAIATARIA,
      videoUrl: '',
      status: 'PUBLISHED' as const,
      scheduledFor: null,
      publishedAt: daysAgoSync(5),
      hotspots: [
        { id: 'hs-1', productId: 'prod-4', xPercent: 52, yPercent: 34, label: 'Blazer Linho Misto' },
        { id: 'hs-2', productId: 'prod-3', xPercent: 48, yPercent: 68, label: 'Calça Alfaiataria Preta' },
      ],
      createdBy: 'SYSTEM_SEED',
      createdAt: daysAgoSync(5),
      updatedAt: daysAgoSync(5),
    },
    {
      id: 'look-2',
      title: 'Minimalismo Urbano com Trench Sarjado',
      slug: 'minimalismo-urbano-trench-sarjado',
      subtitle: 'Tons neutros em areia e marfim com caimento alongado e acabamento impecável.',
      collectionTag: 'Searchy by Edson Grubert',
      coverImageUrl: IMG_TRENCH_LOOK,
      videoUrl: '',
      status: 'PUBLISHED' as const,
      scheduledFor: null,
      publishedAt: daysAgoSync(3),
      hotspots: [
        { id: 'hs-3', productId: 'prod-5', xPercent: 54, yPercent: 38, label: 'Trench Coat Sarjado' },
        { id: 'hs-4b', productId: 'prod-3', xPercent: 48, yPercent: 74, label: 'Calça Alfaiataria Preta' },
      ],
      createdBy: 'SYSTEM_SEED',
      createdAt: daysAgoSync(3),
      updatedAt: daysAgoSync(3),
    },
    {
      id: 'look-3',
      title: 'Camisa Seda Pura & Linho Natural',
      slug: 'camisa-seda-pura-linho-natural',
      subtitle: 'Texturas nobres para transitar com naturalidade do dia para encontros noturnos.',
      collectionTag: 'Essenciais',
      coverImageUrl: IMG_CAMISA_SEDA,
      videoUrl: '',
      status: 'PUBLISHED' as const,
      scheduledFor: null,
      publishedAt: daysAgoSync(2),
      hotspots: [
        { id: 'hs-5', productId: 'prod-6', xPercent: 50, yPercent: 32, label: 'Camisa Seda Pura' },
        { id: 'hs-6', productId: 'prod-7', xPercent: 52, yPercent: 68, label: 'Saia Midi Evasê' },
      ],
      createdBy: 'SYSTEM_SEED',
      createdAt: daysAgoSync(2),
      updatedAt: daysAgoSync(2),
    },
    {
      id: 'look-4',
      title: 'Noite & Seda Crepe Bordô Atelier',
      slug: 'noite-seda-crepe-bordo-atelier',
      subtitle: 'Decote assimétrico e drapeado escultural assinados by Edson Grubert.',
      collectionTag: 'Edição Limitada',
      coverImageUrl: IMG_VESTIDO_BORDO,
      videoUrl: '',
      status: 'PUBLISHED' as const,
      scheduledFor: null,
      publishedAt: daysAgoSync(1),
      hotspots: [
        { id: 'hs-7', productId: 'prod-11', xPercent: 50, yPercent: 45, label: 'Vestido Seda Bordô' },
      ],
      createdBy: 'SYSTEM_SEED',
      createdAt: daysAgoSync(1),
      updatedAt: daysAgoSync(1),
    },
    {
      id: 'look-5',
      title: 'Cores Vibrantes, Seda & Couro Caramelo',
      slug: 'cores-vibrantes-seda-couro-caramelo',
      subtitle: 'Do verde esmeralda longo ao azul cobalto estruturado, finalizados com couro legítimo.',
      collectionTag: 'Cápsula Cor',
      coverImageUrl: IMG_VESTIDO_LONGO_ESMERALDA,
      videoUrl: '',
      status: 'PUBLISHED' as const,
      scheduledFor: null,
      publishedAt: daysAgoSync(0),
      hotspots: [
        { id: 'hs-8', productId: 'prod-13', xPercent: 50, yPercent: 48, label: 'Vestido Longo Esmeralda' },
        { id: 'hs-9', productId: 'prod-17', xPercent: 25, yPercent: 72, label: 'Bolsa Tote Caramelo' },
      ],
      createdBy: 'SYSTEM_SEED',
      createdAt: daysAgoSync(0),
      updatedAt: daysAgoSync(0),
    },
  ];

  const existingLookbookRows = await db.select().from(editorialPosts);
  if (existingLookbookRows.length === 0) {
    await db.insert(editorialPosts).values(seedLookbookPosts).onConflictDoNothing();
  } else {
    const lookMap = new Map(seedLookbookPosts.map((l) => [l.id, l]));
    for (const row of existingLookbookRows) {
      if (String(row.coverImageUrl || '').includes('unsplash.com') || row.id === 'look-2') {
        const replacement = lookMap.get(row.id);
        if (replacement) {
          await db
            .update(editorialPosts)
            .set({ coverImageUrl: replacement.coverImageUrl, hotspots: replacement.hotspots })
            .where(eq(editorialPosts.id, row.id));
        }
      }
    }
    await db.insert(editorialPosts).values(seedLookbookPosts).onConflictDoNothing();
  }

  // Migração idempotente do vídeo padrão de teste e Storyboard inicial da Live
  const [liveMainRow] = await db
    .select()
    .from(liveSessions)
    .where(eq(liveSessions.id, 'live-main-1'))
    .limit(1);
  if (liveMainRow) {
    const livePatch: Partial<typeof liveSessions.$inferInsert> = {};
    if (liveMainRow.youtubeVideoId === 'dQw4w9WgXcQ') {
      livePatch.youtubeVideoId = '5D0i7mtlqLs';
      livePatch.youtubeUrl = 'https://www.youtube.com/watch?v=5D0i7mtlqLs';
    }
    if (!Array.isArray(liveMainRow.storyboard) || liveMainRow.storyboard.length === 0) {
      livePatch.storyboard = DEFAULT_LIVE_STORYBOARD;
      livePatch.activeSceneId = liveMainRow.activeSceneId || 'scene-1';
    }
    if (!Array.isArray(liveMainRow.quickReplies) || liveMainRow.quickReplies.length === 0) {
      livePatch.quickReplies = DEFAULT_LIVE_QUICK_REPLIES;
    }
    if (Object.keys(livePatch).length > 0) {
      livePatch.updatedAt = new Date();
      await db
        .update(liveSessions)
        .set(livePatch)
        .where(eq(liveSessions.id, 'live-main-1'));
    }
  }

  // Enriquecimento idempotente do catálogo: novas peças distintas (prod-13..prod-17), categoria Bolsas (cat-6) e fotos exclusivas
  const [prod11Exists, prod17Exists, imgProd3Row] = await Promise.all([
    db.select({ id: products.id }).from(products).where(eq(products.id, 'prod-11')).limit(1),
    db.select({ id: products.id }).from(products).where(eq(products.id, 'prod-17')).limit(1),
    db.select().from(productImages).where(eq(productImages.id, 'img-prod-3-1')).limit(1),
  ]);
  const currentImages = await db.select().from(productImages);
  const hasUnsplashProductImages = currentImages.some((img) => String(img.url || '').includes('unsplash.com'));
  const needsCatalogDiversification =
    prod11Exists.length === 0 ||
    prod17Exists.length === 0 ||
    hasUnsplashProductImages ||
    (imgProd3Row[0] && imgProd3Row[0].url !== IMG_CALCA_ALFAIATARIA_PRETA);

  if (needsCatalogDiversification) {
    await db.transaction(async (tx) => {
      // 0. Garantir categoria Bolsas & Acessórios (cat-6)
      await tx
        .insert(categories)
        .values([
          {
            id: 'cat-6',
            parentId: null,
            name: 'Bolsas & Acessórios',
            slug: 'bolsas-acessorios',
            description: 'Bolsas estruturadas em couro legítimo, totes diárias e clutches autorais.',
            imageUrl: IMG_BOLSA_TOTE_CARAMELO,
            position: 6,
            isActive: true,
            createdAt: nowSync,
            sizeChartTemplate: {
              title: 'Dimensões — Bolsas & Acessórios',
              instructions: 'Medidas externas aproximadas em centímetros (cm).',
              columns: ['Modelo', 'Largura (cm)', 'Altura (cm)', 'Profundidade (cm)', 'Alça (cm)'],
              rows: [
                { size: 'Único', 'Largura (cm)': '34', 'Altura (cm)': '27', 'Profundidade (cm)': '14', 'Alça (cm)': '24' },
              ],
            },
          },
        ])
        .onConflictDoNothing();

      // Atualizar capas das categorias para refletir variedade visual
      for (const [catId, imgUrl] of Object.entries(CATEGORY_LOCAL_IMAGES)) {
        await tx.update(categories).set({ imageUrl: imgUrl }).where(eq(categories.id, catId));
      }

      // 1. Inserir novas peças autorais caso ainda não existam
      await tx
        .insert(products)
        .values([
          {
            id: 'prod-11',
            categoryId: 'cat-1',
            name: 'Vestido Midi Seda Crepe Assimétrico Bordô',
            slug: 'vestido-midi-seda-crepe-assimetrico-bordo',
            description:
              'Modelagem escultural com um ombro só e drapeado diagonal na cintura que valoriza a silhueta com fluidez impecável. Peça-desejo para eventos noturnos e ocasiões especiais.',
            fabricDetails: '100% Crepe de Seda Italiana com forro em Georgette de Seda.',
            careInstructions: 'Lavagem profissional a seco. Não torcer. Guardar em cabide acolchoado.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
          {
            id: 'prod-12',
            categoryId: 'cat-4',
            name: 'Conjunto Alfaiataria Marfim Seda & Linho',
            slug: 'conjunto-alfaiataria-marfim-seda-linho',
            description:
              'Produção completa composta por blazer de abotoamento duplo e calça reta em mescla nobre de linho europeu com seda pura. Assinatura atemporal do atelier by Edson Grubert.',
            fabricDetails: '65% Linho Europeu, 35% Seda Pura. Forro acetinado respirável.',
            careInstructions: 'Lavagem a seco especializada. Passar com vaporizador vertical.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
          {
            id: 'prod-13',
            categoryId: 'cat-1',
            name: 'Vestido Longo Fluido Seda Verde Esmeralda',
            slug: 'vestido-longo-fluido-seda-verde-esmeralda',
            description:
              'Vestido longo até os pés com alças finas delicadas, busto drapeado e saia ampla com movimento fluido espetacular em tom verde esmeralda profundo.',
            fabricDetails: '100% Seda Pura Acetinada Leve com forro em Viscose de Bambu.',
            careInstructions: 'Lavagem profissional a seco ou à mão em água fria. Secar à sombra.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
          {
            id: 'prod-14',
            categoryId: 'cat-1',
            name: 'Vestido Curto Estruturado Crepe Azul Cobalto',
            slug: 'vestido-curto-estruturado-crepe-azul-cobalto',
            description:
              'Vestido mini acima do joelho com corte evasê arquitetônico, decote quadrado geométrico e mangas 3/4 com punho virado em azul cobalto vibrante.',
            fabricDetails: 'Crepe Estruturado de Alta Gramatura (92% Viscose Nobre, 8% Elastano).',
            careInstructions: 'Lavagem suave a 30°C. Passar pelo avesso em temperatura baixa.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
          {
            id: 'prod-15',
            categoryId: 'cat-3',
            name: 'Calça Jeans Wide Leg Índigo Escuro',
            slug: 'calca-jeans-wide-leg-indigo-escuro',
            description:
              'Jeans de cintura alta com pernas amplas retas, lavagem raw índigo escuro uniforme e pesponto contrastante clássico. Denim macio com caimento alongado.',
            fabricDetails: '100% Algodão Denim Italiano 12 oz pré-lavado.',
            careInstructions: 'Lavar do avesso em água fria. Não usar secadora para preservar o índigo.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
          {
            id: 'prod-16',
            categoryId: 'cat-2',
            name: 'Blusa Acetinada Gola Laço Terracota',
            slug: 'blusa-acetinada-gola-laco-terracota',
            description:
              'Blusa feminina elegante com gola laço drapeada, mangas bispo com punhos abotoados e brilho acetinado sofisticado em tom terracota queimado.',
            fabricDetails: '100% Seda Georgette Acetinada de Toque Líquido.',
            careInstructions: 'Lavar à mão com sabão neutro para seda. Passar com vapor leve.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
          {
            id: 'prod-17',
            categoryId: 'cat-6',
            name: 'Bolsa Tote Couro Estruturado Caramelo',
            slug: 'bolsa-tote-couro-estruturado-caramelo',
            description:
              'Bolsa tote espaçosa em couro bovino texturizado caramelo cognac, alças duplas reforçadas, ferragens douradas escovadas e divisória interna para notebook 14".',
            fabricDetails: '100% Couro Legítimo Pebble Caramelo. Forro interno em sarja bege.',
            careInstructions: 'Limpar com pano seco macio. Hidratar o couro semestralmente.',
            isActive: true,
            createdAt: nowSync,
            updatedAt: nowSync,
          },
        ])
        .onConflictDoNothing();

      // Atualizar título/descrição de prod-3 para acompanhar a nova foto exclusiva de calça preta
      await tx
        .update(products)
        .set({
          name: 'Calça Alfaiataria Wide Leg Pregas Preta',
          description:
            'Corte sofisticado de alfaiataria em preto profundo com pregas frontais bem marcadas, vinco vertical alongador, cós anatômico e bolsos faca. Tecido encorpado que não amassa com facilidade.',
          updatedAt: nowSync,
        })
        .where(eq(products.id, 'prod-3'));

      // Desativar clones visuais antigos (mantendo registros para integridade de pedidos/avaliações)
      await tx
        .update(products)
        .set({ isActive: false, updatedAt: nowSync })
        .where(inArray(products.id, ['prod-2', 'prod-8', 'prod-9', 'prod-10']));

      // Remover vetores antigos de clones desativados e marcar prod-3 para reindexação
      await tx
        .delete(productEmbeddings)
        .where(inArray(productEmbeddings.productId, ['prod-2', 'prod-8', 'prod-9', 'prod-10']));
      await tx
        .update(productEmbeddings)
        .set({ status: 'PENDING', updatedAt: nowSync })
        .where(eq(productEmbeddings.productId, 'prod-3'));

      // Variantes e estoque para prod-11..prod-17
      const extraSpecs = [
        {
          productId: 'prod-11',
          slug: 'vestido-midi-seda-crepe-assimetrico-bordo',
          colors: [
            { name: 'Bordô Atelier', hex: '#652D3C' },
            { name: 'Ônix Clássico', hex: '#171717' },
          ],
          sizes: ['36', '38', '40', '42'],
          priceCents: 64900,
          promoPriceCents: 56900,
        },
        {
          productId: 'prod-12',
          slug: 'conjunto-alfaiataria-marfim-seda-linho',
          colors: [
            { name: 'Marfim Luminoso', hex: '#F8F6F1' },
            { name: 'Areia Dourada', hex: '#D8CBBB' },
          ],
          sizes: ['36', '38', '40', '42'],
          priceCents: 89900,
          promoPriceCents: 78900,
        },
        {
          productId: 'prod-13',
          slug: 'vestido-longo-fluido-seda-verde-esmeralda',
          colors: [
            { name: 'Verde Esmeralda', hex: '#0F6B4E' },
            { name: 'Verde Floresta', hex: '#184A3B' },
          ],
          sizes: ['36', '38', '40', '42'],
          priceCents: 74900,
          promoPriceCents: 65900,
        },
        {
          productId: 'prod-14',
          slug: 'vestido-curto-estruturado-crepe-azul-cobalto',
          colors: [
            { name: 'Azul Cobalto', hex: '#1254C9' },
            { name: 'Preto Noir', hex: '#171717' },
          ],
          sizes: ['36', '38', '40', '42'],
          priceCents: 48900,
          promoPriceCents: 41900,
        },
        {
          productId: 'prod-15',
          slug: 'calca-jeans-wide-leg-indigo-escuro',
          colors: [
            { name: 'Índigo Escuro', hex: '#1B2D4E' },
            { name: 'Azul Médio Vintage', hex: '#3D5F8A' },
          ],
          sizes: ['36', '38', '40', '42', '44'],
          priceCents: 39900,
          promoPriceCents: 34900,
        },
        {
          productId: 'prod-16',
          slug: 'blusa-acetinada-gola-laco-terracota',
          colors: [
            { name: 'Terracota Queimado', hex: '#B44A26' },
            { name: 'Champagne Claro', hex: '#EFE0CE' },
          ],
          sizes: ['PP', 'P', 'M', 'G'],
          priceCents: 36900,
          promoPriceCents: 31900,
        },
        {
          productId: 'prod-17',
          slug: 'bolsa-tote-couro-estruturado-caramelo',
          colors: [
            { name: 'Caramelo Cognac', hex: '#9D5B30' },
            { name: 'Preto Clássico', hex: '#1A1A1A' },
          ],
          sizes: ['Único'],
          priceCents: 79900,
          promoPriceCents: 69900,
        },
      ];

      let extraIdx = 500;
      const newVariants: any[] = [];
      const newInventory: any[] = [];
      for (const spec of extraSpecs) {
        for (const color of spec.colors) {
          for (const size of spec.sizes) {
            const idx = extraIdx++;
            const variantId = `var-${spec.productId}-${idx}`;
            const sku = `${spec.slug.slice(0, 3).toUpperCase()}-${color.name.slice(0, 3).toUpperCase()}-${size === 'Único' ? 'UN' : size}-${idx}`;
            newVariants.push({
              id: variantId,
              productId: spec.productId,
              sku,
              colorName: color.name,
              colorHex: color.hex,
              size,
              priceCents: spec.priceCents,
              promoPriceCents: spec.promoPriceCents,
              barcode: `78900011${idx}9`,
              weightGrams: spec.productId === 'prod-17' ? 680 : 420,
              heightCm: spec.productId === 'prod-17' ? 27 : 5,
              widthCm: spec.productId === 'prod-17' ? 34 : 28,
              depthCm: spec.productId === 'prod-17' ? 14 : 34,
              isActive: true,
              createdAt: nowSync,
            });
            newInventory.push({
              id: `inv-${variantId}`,
              variantId,
              totalQuantity: size === '36' ? 4 : 9,
              reservedQuantity: 0,
              updatedAt: nowSync,
            });
          }
        }
      }
      await tx.insert(productVariants).values(newVariants).onConflictDoNothing();
      await tx.insert(inventory).values(newInventory).onConflictDoNothing();

      // 2. Atualizar URLs de imagens existentes (incluindo troca da capa de prod-3 para calça preta) e remover clones de galeria
      const seedImgById = new Map(SEED_GALLERY_IMAGES.map((img) => [img.id, img]));
      for (const imgRow of currentImages) {
        const matched = seedImgById.get(imgRow.id);
        if (matched && imgRow.url !== matched.url) {
          await tx
            .update(productImages)
            .set({
              url: matched.url,
              altText: matched.altText,
            })
            .where(eq(productImages.id, imgRow.id));
        } else if (!matched && imgRow.id.startsWith('img-prod-')) {
          await tx.delete(productImages).where(eq(productImages.id, imgRow.id));
        }
      }
      await tx.insert(productImages).values(SEED_GALLERY_IMAGES).onConflictDoNothing();

      // 3. Aplicar faixas de preço e promoções consistentes em todos os tamanhos do acervo
      const existingVariants = await tx.select().from(productVariants);
      for (const v of existingVariants) {
        const targetPricing = PRICE_ENRICHMENT_BY_PRODUCT[v.productId];
        if (targetPricing) {
          await tx
            .update(productVariants)
            .set({
              priceCents: targetPricing.priceCents,
              promoPriceCents: targetPricing.promoPriceCents,
            })
            .where(eq(productVariants.id, v.id));
        }
      }

      // 4. Avaliações iniciais para as novas peças
      await tx
        .insert(reviews)
        .values([
          {
            id: 'rev-7',
            productId: 'prod-11',
            userId: 'u-customer-1',
            userName: 'Helena V.',
            orderItemId: 'item-seed-1',
            rating: 5,
            fitFeedback: 'TRUE_TO_SIZE',
            title: 'Caimento luxuoso e cor bordô profunda',
            comment: 'O drapeado assimétrico alonga a silhueta sem marcar. Seda leve com movimento lindo.',
            purchasedSize: '38 (Bordô Atelier)',
            isVerifiedPurchase: true,
            createdAt: daysAgoSync(2),
          },
          {
            id: 'rev-8',
            productId: 'prod-12',
            userId: 'u-customer-1',
            userName: 'Clarice R.',
            orderItemId: 'item-seed-3',
            rating: 5,
            fitFeedback: 'TRUE_TO_SIZE',
            title: 'Conjunto impecável em marfim',
            comment: 'Usei o blazer e a calça juntos e separados. Tecido fresco e acabamento digno de alta costura.',
            purchasedSize: '38 (Marfim Luminoso)',
            isVerifiedPurchase: true,
            createdAt: daysAgoSync(1),
          },
          {
            id: 'rev-9',
            productId: 'prod-13',
            userId: 'u-customer-1',
            userName: 'Sofia A.',
            orderItemId: 'item-seed-1',
            rating: 5,
            fitFeedback: 'TRUE_TO_SIZE',
            title: 'Verde esmeralda deslumbrante e fluido',
            comment: 'O tecido tem movimento incrível ao caminhar. Usei em um casamento ao ar livre e foi perfeito.',
            purchasedSize: '38 (Verde Esmeralda)',
            isVerifiedPurchase: true,
            createdAt: daysAgoSync(1),
          },
          {
            id: 'rev-10',
            productId: 'prod-15',
            userId: 'u-customer-1',
            userName: 'Larissa P.',
            orderItemId: 'item-seed-3',
            rating: 5,
            fitFeedback: 'TRUE_TO_SIZE',
            title: 'Jeans encorpado com cintura alta exata',
            comment: 'O corte wide leg alonga muito as pernas e o índigo escuro deixa o look elegante.',
            purchasedSize: '38 (Índigo Escuro)',
            isVerifiedPurchase: true,
            createdAt: daysAgoSync(1),
          },
          {
            id: 'rev-11',
            productId: 'prod-17',
            userId: 'u-customer-1',
            userName: 'Renata M.',
            orderItemId: 'item-seed-1',
            rating: 5,
            fitFeedback: 'TRUE_TO_SIZE',
            title: 'Couro estruturado que fica em pé sozinho',
            comment: 'Cabe meu notebook e agenda com folga. A cor caramelo combina com tudo.',
            purchasedSize: 'Único (Caramelo Cognac)',
            isVerifiedPurchase: true,
            createdAt: daysAgoSync(0),
          },
        ])
        .onConflictDoNothing();
    });
  }

  const existingMovements = await db.select({ total: count() }).from(inventoryMovements);
  if ((existingMovements[0]?.total || 0) === 0) {
    const sampleVariants = await db.select().from(productVariants).limit(5);
    const sampleInv = await db.select().from(inventory);
    const now = new Date();
    const movementsToInsert = sampleVariants.map((variant, idx) => {
      const invRow = sampleInv.find((i) => i.variantId === variant.id);
      const qty = invRow?.totalQuantity ?? 10;
      return {
        id: `mov-seed-${idx + 1}`,
        variantId: variant.id,
        productId: variant.productId,
        type: 'ENTRY' as const,
        quantityDelta: qty,
        previousTotal: 0,
        newTotal: qty,
        reason: 'Carga inicial de estoque do catálogo Searchy',
        actorId: 'SYSTEM_SEED',
        createdAt: new Date(now.getTime() - (5 - idx) * 3600000),
      };
    });
    if (movementsToInsert.length > 0) {
      await db.insert(inventoryMovements).values(movementsToInsert).onConflictDoNothing();
    }
  }
}

async function runSeed(): Promise<void> {
  await ensureDatabaseReady();

  const existingCats = await db.select({ total: count() }).from(categories);
  if ((existingCats[0]?.total || 0) > 0) {
    await ensureBrandAndStudioSynced();
    return;
  }

  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86400000);
  const daysAhead = (d: number) => new Date(now.getTime() + d * 86400000);
  const minsAgo = (m: number) => new Date(now.getTime() - m * 60000);

  const initialStoreConfig: StoreSettingsConfig = {
    storeName: 'SEARCHY',
    storeSubtitle: 'by Edson Grubert',
    storeTagline: 'Design autoral by Edson Grubert em Linho, Alfaiataria & Seda',
    announcementBar: {
      enabled: true,
      badgeText: '1ª COMPRA:',
      messageText: 'Cupom PRIMEIRACOMPRA (R$ 40 OFF)',
      secondaryText: 'Frete Grátis acima de R$ 299',
    },
    contact: {
      whatsapp: '+55 (11) 98765-4321',
      email: 'contato@searchygrubert.com.br',
      instagram: '@searchy.edsongrubert',
      address: 'Jardins, São Paulo - SP',
      cnpj: '48.912.345/0001-88',
    },
    freeShippingThresholdCents: 29900,
    heroBanners: [
      {
        id: 'banner-1',
        title: 'Searchy • Nova Coleção',
        subtitle: 'Design autoral by Edson Grubert em Linho, Alfaiataria & Seda',
        tag: 'BY EDSON GRUBERT',
        img: IMG_HERO_COLLECTION,
        linkCategory: 'vestidos-macacoes',
        isActive: true,
      },
      {
        id: 'banner-2',
        title: 'Alta Alfaiataria Brasileira',
        subtitle: 'Modelagem sofisticada e tecidos nobres com caimento impecável',
        tag: 'CUPOM PRIMEIRACOMPRA',
        img: IMG_BLAZER_ALFAIATARIA,
        linkCategory: 'calcas-alfaiataria',
        isActive: true,
      },
      {
        id: 'banner-3',
        title: 'Noite & Seda Crepe Bordô',
        subtitle: 'Cortes assimétricos e peças únicas com assinatura do Atelier',
        tag: 'EDIÇÃO LIMITADA',
        img: IMG_VESTIDO_BORDO,
        linkCategory: 'vestidos-macacoes',
        isActive: true,
      },
    ],
    pricingProtection: { ...DEFAULT_PRICING_PROTECTION },
  };

  await db.transaction(async (tx) => {
    await tx
      .insert(storeSettings)
      .values({
        id: 'settings-main',
        config: initialStoreConfig,
        updatedAt: now,
      })
      .onConflictDoNothing();

    await tx
      .insert(liveSessions)
      .values({
        id: 'live-main-1',
        title: 'Live Especial • Coleção Searchy em Linho & Alfaiataria',
        description:
          'Apresentação exclusiva by Edson Grubert. Descontos relâmpago ao vivo com frete grátis!',
        youtubeVideoId: '5D0i7mtlqLs',
        youtubeUrl: 'https://www.youtube.com/watch?v=5D0i7mtlqLs',
        status: 'LIVE',
        playbackMode: 'LIVE_MANUAL',
        activeProductId: 'prod-1',
        activeVariantId: 'var-prod-1-1',
        activeSceneId: 'scene-1',
        flashDiscountPercent: 20,
        pinnedMessage: 'OFERTA NO AR: Use o cupom LIVE20 para 20% OFF extra + Frete Grátis!',
        storyboard: DEFAULT_LIVE_STORYBOARD,
        quickReplies: DEFAULT_LIVE_QUICK_REPLIES,
        timelineStartedAt: now,
        viewerCount: 148,
        likeCount: 842,
        highlightedAt: now,
        startedAt: minsAgo(25),
        updatedAt: now,
      })
      .onConflictDoNothing();

    await tx
      .insert(liveChatMessages)
      .values([
        {
          id: 'msg-1',
          sessionId: 'live-main-1',
          userName: 'Edson Grubert',
          message:
            'Bem-vindas à nossa Live Commerce exclusiva! Esse vestido em linho veste do 36 ao 44 com caimento perfeito!',
          isHost: true,
          createdAt: minsAgo(10),
        },
        {
          id: 'msg-2',
          sessionId: 'live-main-1',
          userName: 'Mariana Silva',
          message:
            'O caimento desse linho cru é maravilhoso! Qual tamanho você recomenda pra quem usa 38?',
          isHost: false,
          createdAt: minsAgo(8),
        },
        {
          id: 'msg-3',
          sessionId: 'live-main-1',
          userName: 'Edson Grubert',
          message:
            'Mari, o tamanho M fica impecável! O tecido é 100% linho europeu pré-encolhido.',
          isHost: true,
          createdAt: minsAgo(6),
        },
        {
          id: 'msg-4',
          sessionId: 'live-main-1',
          userName: 'Juliana Costa',
          message: 'Acabei de garantir o meu com o cupom da live!',
          isHost: false,
          createdAt: minsAgo(2),
        },
      ])
      .onConflictDoNothing();

    // Contas iniciais sem senhas hardcoded — Proprietário assume acesso via Primeiro Acesso (claim-owner)
    await tx
      .insert(users)
      .values([
        {
          id: 'u-customer-1',
          name: 'Camila Ferreira',
          email: 'camila@exemplo.com.br',
          passwordHash: '',
          cpf: '123.456.789-00',
          phone: '(11) 99123-4567',
          role: 'CUSTOMER',
          ownerClaimed: false,
          isActive: true,
          createdAt: daysAgo(20),
          updatedAt: daysAgo(20),
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(categories)
      .values([
        {
          id: 'cat-1',
          parentId: null,
          name: 'Vestidos & Macacões',
          slug: 'vestidos-macacoes',
          description: 'Peças únicas fluidas e de alfaiataria em linho e seda.',
          imageUrl: IMG_VESTIDO_LONGO_ESMERALDA,
          position: 1,
          isActive: true,
          createdAt: now,
          sizeChartTemplate: {
            title: 'Guia de Medidas — Vestidos e Peças Únicas',
            instructions:
              'Meça com fita métrica rente ao corpo sem apertar. Todas as medidas estão em centímetros (cm).',
            columns: ['Tamanho', 'Busto (cm)', 'Cintura (cm)', 'Quadril (cm)', 'Comprimento (cm)'],
            rows: [
              { size: 'PP (36)', 'Busto (cm)': '82 - 86', 'Cintura (cm)': '62 - 66', 'Quadril (cm)': '90 - 94', 'Comprimento (cm)': '118' },
              { size: 'P (38)', 'Busto (cm)': '86 - 90', 'Cintura (cm)': '66 - 70', 'Quadril (cm)': '94 - 98', 'Comprimento (cm)': '120' },
              { size: 'M (40)', 'Busto (cm)': '90 - 96', 'Cintura (cm)': '70 - 76', 'Quadril (cm)': '98 - 104', 'Comprimento (cm)': '122' },
              { size: 'G (42)', 'Busto (cm)': '96 - 102', 'Cintura (cm)': '76 - 82', 'Quadril (cm)': '104 - 110', 'Comprimento (cm)': '124' },
              { size: 'GG (44)', 'Busto (cm)': '102 - 108', 'Cintura (cm)': '82 - 88', 'Quadril (cm)': '110 - 116', 'Comprimento (cm)': '125' },
            ],
          },
        },
        {
          id: 'cat-2',
          parentId: null,
          name: 'Blusas, Camisas & Tops',
          slug: 'blusas-camisas',
          description: 'Seda fluida, cetim com laço, algodão egípcio e camisas de botão.',
          imageUrl: IMG_BLUSA_CETIM_TERRACOTA,
          position: 2,
          isActive: true,
          createdAt: now,
          sizeChartTemplate: {
            title: 'Guia de Medidas — Blusas e Camisas',
            instructions: 'Medidas corporais recomendadas em centímetros (cm).',
            columns: ['Tamanho', 'Busto (cm)', 'Cintura (cm)', 'Ombro a Ombro (cm)', 'Comprimento Manga (cm)'],
            rows: [
              { size: 'PP', 'Busto (cm)': '80 - 84', 'Cintura (cm)': '60 - 64', 'Ombro a Ombro (cm)': '37', 'Comprimento Manga (cm)': '59' },
              { size: 'P', 'Busto (cm)': '84 - 88', 'Cintura (cm)': '64 - 68', 'Ombro a Ombro (cm)': '38.5', 'Comprimento Manga (cm)': '60' },
              { size: 'M', 'Busto (cm)': '88 - 94', 'Cintura (cm)': '68 - 74', 'Ombro a Ombro (cm)': '40', 'Comprimento Manga (cm)': '61' },
              { size: 'G', 'Busto (cm)': '94 - 100', 'Cintura (cm)': '74 - 80', 'Ombro a Ombro (cm)': '41.5', 'Comprimento Manga (cm)': '62' },
              { size: 'GG', 'Busto (cm)': '100 - 108', 'Cintura (cm)': '80 - 88', 'Ombro a Ombro (cm)': '43', 'Comprimento Manga (cm)': '63' },
            ],
          },
        },
        {
          id: 'cat-3',
          parentId: null,
          name: 'Calças & Alfaiataria',
          slug: 'calcas-alfaiataria',
          description: 'Wide leg estruturada, jeans índigo escuro e cortes retos com caimento impecável.',
          imageUrl: IMG_CALCA_JEANS_INDIGO,
          position: 3,
          isActive: true,
          createdAt: now,
          sizeChartTemplate: {
            title: 'Guia de Medidas — Calças e Alfaiataria',
            instructions: 'Meça a cintura na altura do umbigo e o quadril na parte mais larga.',
            columns: ['Tamanho', 'Cintura (cm)', 'Quadril (cm)', 'Gancho (cm)', 'Comprimento Perna (cm)'],
            rows: [
              { size: '36', 'Cintura (cm)': '64 - 68', 'Quadril (cm)': '92 - 96', 'Gancho (cm)': '29', 'Comprimento Perna (cm)': '106' },
              { size: '38', 'Cintura (cm)': '68 - 72', 'Quadril (cm)': '96 - 100', 'Gancho (cm)': '30', 'Comprimento Perna (cm)': '107' },
              { size: '40', 'Cintura (cm)': '72 - 76', 'Quadril (cm)': '100 - 104', 'Gancho (cm)': '31', 'Comprimento Perna (cm)': '108' },
              { size: '42', 'Cintura (cm)': '76 - 80', 'Quadril (cm)': '104 - 108', 'Gancho (cm)': '32', 'Comprimento Perna (cm)': '109' },
              { size: '44', 'Cintura (cm)': '80 - 86', 'Quadril (cm)': '108 - 114', 'Gancho (cm)': '33', 'Comprimento Perna (cm)': '110' },
            ],
          },
        },
        {
          id: 'cat-4',
          parentId: null,
          name: 'Casacos & Blazers',
          slug: 'casacos-blazers',
          description: 'Blazers de corte impecável, trench coats e alfaiataria invernal.',
          imageUrl: IMG_BLAZER_ALFAIATARIA,
          position: 4,
          isActive: true,
          createdAt: now,
          sizeChartTemplate: {
            title: 'Guia de Medidas — Casacos e Blazers',
            instructions: 'Meça sobre uma camisa leve para garantir conforto e caimento nos ombros.',
            columns: ['Tamanho', 'Ombro (cm)', 'Busto (cm)', 'Cintura (cm)', 'Manga (cm)', 'Comprimento (cm)'],
            rows: [
              { size: '36', 'Ombro (cm)': '39', 'Busto (cm)': '88 - 92', 'Cintura (cm)': '70 - 74', 'Manga (cm)': '60', 'Comprimento (cm)': '72' },
              { size: '38', 'Ombro (cm)': '40.5', 'Busto (cm)': '92 - 96', 'Cintura (cm)': '74 - 78', 'Manga (cm)': '61', 'Comprimento (cm)': '73' },
              { size: '40', 'Ombro (cm)': '42', 'Busto (cm)': '96 - 102', 'Cintura (cm)': '78 - 84', 'Manga (cm)': '62', 'Comprimento (cm)': '74' },
              { size: '42', 'Ombro (cm)': '43.5', 'Busto (cm)': '102 - 108', 'Cintura (cm)': '84 - 90', 'Manga (cm)': '63', 'Comprimento (cm)': '75' },
            ],
          },
        },
        {
          id: 'cat-5',
          parentId: null,
          name: 'Saias & Shorts',
          slug: 'saias-shorts',
          description: 'Saias midi plissadas, evasê e shorts com cinto faixa em tecidos naturais.',
          imageUrl: IMG_CAMISA_SEDA,
          position: 5,
          isActive: true,
          createdAt: now,
          sizeChartTemplate: {
            title: 'Guia de Medidas — Saias e Shorts',
            instructions: 'Medidas corporais recomendadas em centímetros.',
            columns: ['Tamanho', 'Cintura (cm)', 'Quadril (cm)', 'Comprimento Saia (cm)'],
            rows: [
              { size: '36', 'Cintura (cm)': '64 - 68', 'Quadril (cm)': '92 - 96', 'Comprimento Saia (cm)': '82' },
              { size: '38', 'Cintura (cm)': '68 - 72', 'Quadril (cm)': '96 - 100', 'Comprimento Saia (cm)': '83' },
              { size: '40', 'Cintura (cm)': '72 - 76', 'Quadril (cm)': '100 - 104', 'Comprimento Saia (cm)': '84' },
              { size: '42', 'Cintura (cm)': '76 - 82', 'Quadril (cm)': '104 - 110', 'Comprimento Saia (cm)': '85' },
            ],
          },
        },
        {
          id: 'cat-6',
          parentId: null,
          name: 'Bolsas & Acessórios',
          slug: 'bolsas-acessorios',
          description: 'Bolsas estruturadas em couro legítimo, totes diárias e clutches autorais.',
          imageUrl: IMG_BOLSA_TOTE_CARAMELO,
          position: 6,
          isActive: true,
          createdAt: now,
          sizeChartTemplate: {
            title: 'Dimensões — Bolsas & Acessórios',
            instructions: 'Medidas externas aproximadas em centímetros (cm).',
            columns: ['Modelo', 'Largura (cm)', 'Altura (cm)', 'Profundidade (cm)', 'Alça (cm)'],
            rows: [
              { size: 'Único', 'Largura (cm)': '34', 'Altura (cm)': '27', 'Profundidade (cm)': '14', 'Alça (cm)': '24' },
            ],
          },
        },
      ])
      .onConflictDoNothing();

    const productRows = [
      {
        id: 'prod-1',
        categoryId: 'cat-1',
        name: 'Vestido Midi Linho Puro com Fenda Lateral',
        slug: 'vestido-midi-linho-puro-fenda-lateral',
        description:
          'Confeccionado em 100% linho premium com toque macio e caimento fluido. Possui decote sutil em V, fenda lateral elegante e forro em algodão suave. Ideal para dias solares com elegância despojada.',
        fabricDetails: '100% Linho Puro Certificado Europeu. Forro: 100% Algodão Cambraia.',
        careInstructions:
          'Lavar à mão ou ciclo delicado com água fria. Não centrifugar. Secar à sombra no cabide. Passar a ferro morno com vapor.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-2',
        categoryId: 'cat-2',
        name: 'Camiseta Oversized Algodão Egípcio Penteado',
        slug: 'camiseta-oversized-algodao-egipcio',
        description:
          'A peça essencial definitiva. Malha encorpada de 240g/m² em algodão egípcio de fibra longa. Gola canelada de 2.5cm que não laceia após as lavagens.',
        fabricDetails: '100% Algodão Egípcio Penteado Gramatura 240g.',
        careInstructions: 'Lavar em água fria. Não usar alvejante. Não secar em secadora.',
        isActive: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-3',
        categoryId: 'cat-3',
        name: 'Calça Alfaiataria Wide Leg Pregas Preta',
        slug: 'calca-alfaiataria-wide-leg-pregas',
        description:
          'Corte sofisticado de alfaiataria em preto profundo com pregas frontais bem marcadas, vinco vertical alongador, cós anatômico e bolsos faca. Tecido encorpado que não amassa com facilidade.',
        fabricDetails: 'Crepe de Alfaiataria Premium (95% Poliéster de Alta Densidade, 5% Elastano).',
        careInstructions:
          'Lavagem suave a 30°C. Passar a ferro em temperatura média com tecido de proteção.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-4',
        categoryId: 'cat-4',
        name: 'Blazer Estruturado em Linho Misto Abotoamento Duplo',
        slug: 'blazer-estruturado-linho-misto-abotoamento-duplo',
        description:
          'Blazer de alfaiataria clássica com forro interno acetinado, ombreiras sutis para postura impecável e botões rajados em madrepérola natural.',
        fabricDetails: '60% Linho Nobre, 40% Viscose Especial. Forro: 100% Acetato Respirável.',
        careInstructions: 'Lavagem especializada a seco. Passar com vaporizador vertical.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-5',
        categoryId: 'cat-4',
        name: 'Trench Coat Clássico Sarjado com Cinto Fivela',
        slug: 'trench-coat-classico-sarjado-cinto-fivela',
        description:
          'Modelagem alongada com acabamento repelente a garoas leves, gola pontuda de alfaiataria e cinto removível com fivela forrada no mesmo tecido.',
        fabricDetails: '100% Algodão Sarjado Fio Penteado com Acabamento Water-Repellent.',
        careInstructions: 'Lavagem suave à mão. Não alvejar. Secagem na horizontal.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-6',
        categoryId: 'cat-2',
        name: 'Camisa Manga Longa Seda Pura Carcela Oculta',
        slug: 'camisa-manga-longa-seda-pura-carcela-oculta',
        description:
          'Camisa refinada com carcela francesa que esconde os botões frontais, punhos chanfrados e caimento líquido sobre o corpo. Elegância minimalista pura.',
        fabricDetails: '100% Seda Pura Mulberry 19 Momme.',
        careInstructions: 'Lavar à mão com sabão neutro para seda ou lavagem a seco profissional.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-7',
        categoryId: 'cat-5',
        name: 'Saia Midi Evasê Linho Puro com Botões Tartaruga',
        slug: 'saia-midi-evase-linho-puro-botoes-tartaruga',
        description:
          'Corte evasê com bolsos laterais invisíveis e abotoamento frontal com botões estilo tartaruga. Peça fresca e versátil para usar do dia à noite.',
        fabricDetails: '100% Linho Puro Amaciado em Lavanderia Ecológica.',
        careInstructions: 'Lavar em água fria. Secar à sombra.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-8',
        categoryId: 'cat-1',
        name: 'Macacão Pantalona Decote V Costas Abertas',
        slug: 'macacao-pantalona-decote-v-costas-abertas',
        description:
          'Peça de impacto com costas abertas geométricas, faixa para amarração na cintura e pernas amplas pantalona com caimento escultural.',
        fabricDetails: '70% Modal Tencel, 30% Linho Europeu.',
        careInstructions: 'Ciclo delicado. Não usar secadora. Passar pelo avesso.',
        isActive: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-9',
        categoryId: 'cat-5',
        name: 'Shorts Alfaiataria Pregas com Faixa Linho',
        slug: 'shorts-alfaiataria-pregas-faixa-linho',
        description:
          'Comprimento bermudinha elegante com pregas duplas, bolsos faca e passantes largos acompanhados de cinto de amarrar.',
        fabricDetails: '55% Linho, 45% Algodão Orgânico.',
        careInstructions: 'Lavar à máquina em modo suave até 30°C.',
        isActive: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-10',
        categoryId: 'cat-2',
        name: 'Regata Canelada Tricot Fio Nobre Pima',
        slug: 'regata-canelada-tricot-fio-nobre-pima',
        description:
          'Gola redonda anatômica com cavas que cobrem a alça do sutiã. Tecido encorpado canelado que modela sem marcar.',
        fabricDetails: '90% Algodão Pima Peruano, 10% Elastano Nobre.',
        careInstructions: 'Lavar à mão ou em saquinho protetor. Secar na horizontal.',
        isActive: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-11',
        categoryId: 'cat-1',
        name: 'Vestido Midi Seda Crepe Assimétrico Bordô',
        slug: 'vestido-midi-seda-crepe-assimetrico-bordo',
        description:
          'Modelagem escultural com um ombro só e drapeado diagonal na cintura que valoriza a silhueta com fluidez impecável. Peça-desejo para eventos noturnos e ocasiões especiais.',
        fabricDetails: '100% Crepe de Seda Italiana com forro em Georgette de Seda.',
        careInstructions: 'Lavagem profissional a seco. Não torcer. Guardar em cabide acolchoado.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-12',
        categoryId: 'cat-4',
        name: 'Conjunto Alfaiataria Marfim Seda & Linho',
        slug: 'conjunto-alfaiataria-marfim-seda-linho',
        description:
          'Produção completa composta por blazer de abotoamento duplo e calça reta em mescla nobre de linho europeu com seda pura. Assinatura atemporal do atelier by Edson Grubert.',
        fabricDetails: '65% Linho Europeu, 35% Seda Pura. Forro acetinado respirável.',
        careInstructions: 'Lavagem a seco especializada. Passar com vaporizador vertical.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-13',
        categoryId: 'cat-1',
        name: 'Vestido Longo Fluido Seda Verde Esmeralda',
        slug: 'vestido-longo-fluido-seda-verde-esmeralda',
        description:
          'Vestido longo até os pés com alças finas delicadas, busto drapeado e saia ampla com movimento fluido espetacular em tom verde esmeralda profundo.',
        fabricDetails: '100% Seda Pura Acetinada Leve com forro em Viscose de Bambu.',
        careInstructions: 'Lavagem profissional a seco ou à mão em água fria. Secar à sombra.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-14',
        categoryId: 'cat-1',
        name: 'Vestido Curto Estruturado Crepe Azul Cobalto',
        slug: 'vestido-curto-estruturado-crepe-azul-cobalto',
        description:
          'Vestido mini acima do joelho com corte evasê arquitetônico, decote quadrado geométrico e mangas 3/4 com punho virado em azul cobalto vibrante.',
        fabricDetails: 'Crepe Estruturado de Alta Gramatura (92% Viscose Nobre, 8% Elastano).',
        careInstructions: 'Lavagem suave a 30°C. Passar pelo avesso em temperatura baixa.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-15',
        categoryId: 'cat-3',
        name: 'Calça Jeans Wide Leg Índigo Escuro',
        slug: 'calca-jeans-wide-leg-indigo-escuro',
        description:
          'Jeans de cintura alta com pernas amplas retas, lavagem raw índigo escuro uniforme e pesponto contrastante clássico. Denim macio com caimento alongado.',
        fabricDetails: '100% Algodão Denim Italiano 12 oz pré-lavado.',
        careInstructions: 'Lavar do avesso em água fria. Não usar secadora para preservar o índigo.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-16',
        categoryId: 'cat-2',
        name: 'Blusa Acetinada Gola Laço Terracota',
        slug: 'blusa-acetinada-gola-laco-terracota',
        description:
          'Blusa feminina elegante com gola laço drapeada, mangas bispo com punhos abotoados e brilho acetinado sofisticado em tom terracota queimado.',
        fabricDetails: '100% Seda Georgette Acetinada de Toque Líquido.',
        careInstructions: 'Lavar à mão com sabão neutro para seda. Passar com vapor leve.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prod-17',
        categoryId: 'cat-6',
        name: 'Bolsa Tote Couro Estruturado Caramelo',
        slug: 'bolsa-tote-couro-estruturado-caramelo',
        description:
          'Bolsa tote espaçosa em couro bovino texturizado caramelo cognac, alças duplas reforçadas, ferragens douradas escovadas e divisória interna para notebook 14".',
        fabricDetails: '100% Couro Legítimo Pebble Caramelo. Forro interno em sarja bege.',
        careInstructions: 'Limpar com pano seco macio. Hidratar o couro semestralmente.',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      },
    ];

    await tx.insert(products).values(productRows).onConflictDoNothing();

    const variantRows: any[] = [];
    const inventoryRows: any[] = [];
    let vCounter = 1;

    const addVariants = (
      prodId: string,
      slug: string,
      colors: { name: string; hex: string }[],
      sizes: string[],
      basePriceCents: number,
      promoPriceCents: number | null,
      stockFn: (size: string) => number
    ) => {
      for (const color of colors) {
        for (const size of sizes) {
          const idx = vCounter++;
          const variantId = `var-${prodId}-${idx}`;
          const sku = `${slug.slice(0, 3).toUpperCase()}-${color.name.slice(0, 3).toUpperCase()}-${size}-${idx}`;
          const totalQty = stockFn(size);

          const estimatedCostCents =
            Math.round((basePriceCents * (prodId === 'prod-2' ? 0.65 : 0.48)) / 100) * 100;

          variantRows.push({
            id: variantId,
            productId: prodId,
            sku,
            colorName: color.name,
            colorHex: color.hex,
            size,
            priceCents: basePriceCents,
            promoPriceCents,
            costPriceCents: estimatedCostCents,
            minSalePriceCents: null,
            barcode: `78900011${idx}9`,
            weightGrams: 350,
            heightCm: 4,
            widthCm: 25,
            depthCm: 32,
            isActive: true,
            createdAt: now,
          });

          inventoryRows.push({
            id: `inv-${variantId}`,
            variantId,
            totalQuantity: totalQty,
            reservedQuantity: 0,
            updatedAt: now,
          });
        }
      }
    };

    addVariants('prod-1', 'vestido-midi-linho-puro-fenda-lateral', [
      { name: 'Areia Natural', hex: '#E6D7C3' },
      { name: 'Preto Noir', hex: '#111111' },
      { name: 'Terracota Solar', hex: '#C2593F' },
    ], ['36', '38', '40', '42'], 45900, 38900, (s) => (s === '36' ? 2 : 10));

    addVariants('prod-2', 'camiseta-oversized-algodao-egipcio', [
      { name: 'Branco Giz', hex: '#FAF9F6' },
      { name: 'Preto Profundo', hex: '#0A0A0A' },
      { name: 'Verde Sálvia', hex: '#879F84' },
    ], ['P', 'M', 'G', 'GG'], 19900, 16900, () => 20);

    addVariants('prod-3', 'calca-alfaiataria-wide-leg-pregas', [
      { name: 'Preto Clássico', hex: '#0D0D0D' },
      { name: 'Cru Alfaiataria', hex: '#ECE7DE' },
    ], ['36', '38', '40', '42', '44'], 41900, 34900, (s) => (s === '42' ? 1 : 8));

    addVariants('prod-4', 'blazer-estruturado-linho-misto-abotoamento-duplo', [
      { name: 'Bege Camel', hex: '#C19A6B' },
      { name: 'Off-White Puro', hex: '#FDFBF7' },
      { name: 'Azul Marinho Real', hex: '#1D2A44' },
    ], ['36', '38', '40', '42'], 68900, 58900, () => 7);

    addVariants('prod-5', 'trench-coat-classico-sarjado-cinto-fivela', [
      { name: 'Cáqui Clássico', hex: '#C3B091' },
      { name: 'Preto Grafite', hex: '#1C1C1C' },
    ], ['36', '38', '40', '42'], 82900, 72900, () => 6);

    addVariants('prod-6', 'camisa-manga-longa-seda-pura-carcela-oculta', [
      { name: 'Pérola Natural', hex: '#EAE6DF' },
      { name: 'Champagne Dourado', hex: '#F7E7CE' },
    ], ['PP', 'P', 'M', 'G'], 54900, null, () => 9);

    addVariants('prod-7', 'saia-midi-evase-linho-puro-botoes-tartaruga', [
      { name: 'Linho Cru', hex: '#E8DCC4' },
      { name: 'Verde Oliva', hex: '#556B2F' },
    ], ['36', '38', '40', '42'], 38900, 32900, () => 12);

    addVariants('prod-8', 'macacao-pantalona-decote-v-costas-abertas', [
      { name: 'Preto Escultural', hex: '#111111' },
      { name: 'Terracota Argila', hex: '#A75D47' },
    ], ['36', '38', '40', '42'], 55900, 47900, () => 8);

    addVariants('prod-9', 'shorts-alfaiataria-pregas-faixa-linho', [
      { name: 'Linho Areia', hex: '#DECBB5' },
      { name: 'Azul Petróleo', hex: '#1F3438' },
    ], ['36', '38', '40', '42'], 28900, 24900, () => 14);

    addVariants('prod-10', 'regata-canelada-tricot-fio-nobre-pima', [
      { name: 'Off-White', hex: '#FDFCF7' },
      { name: 'Preto Básico', hex: '#000000' },
      { name: 'Marrom Canela', hex: '#8B4513' },
    ], ['PP', 'P', 'M', 'G'], 15900, null, () => 25);

    addVariants('prod-11', 'vestido-midi-seda-crepe-assimetrico-bordo', [
      { name: 'Bordô Atelier', hex: '#652D3C' },
      { name: 'Ônix Clássico', hex: '#171717' },
    ], ['36', '38', '40', '42'], 64900, 56900, (s) => (s === '36' ? 4 : 9));

    addVariants('prod-12', 'conjunto-alfaiataria-marfim-seda-linho', [
      { name: 'Marfim Luminoso', hex: '#F8F6F1' },
      { name: 'Areia Dourada', hex: '#D8CBBB' },
    ], ['36', '38', '40', '42'], 89900, 78900, (s) => (s === '36' ? 4 : 8));

    addVariants('prod-13', 'vestido-longo-fluido-seda-verde-esmeralda', [
      { name: 'Verde Esmeralda', hex: '#0F6B4E' },
      { name: 'Verde Floresta', hex: '#184A3B' },
    ], ['36', '38', '40', '42'], 74900, 65900, (s) => (s === '36' ? 4 : 9));

    addVariants('prod-14', 'vestido-curto-estruturado-crepe-azul-cobalto', [
      { name: 'Azul Cobalto', hex: '#1254C9' },
      { name: 'Preto Noir', hex: '#171717' },
    ], ['36', '38', '40', '42'], 48900, 41900, (s) => (s === '36' ? 4 : 10));

    addVariants('prod-15', 'calca-jeans-wide-leg-indigo-escuro', [
      { name: 'Índigo Escuro', hex: '#1B2D4E' },
      { name: 'Azul Médio Vintage', hex: '#3D5F8A' },
    ], ['36', '38', '40', '42', '44'], 39900, 34900, () => 12);

    addVariants('prod-16', 'blusa-acetinada-gola-laco-terracota', [
      { name: 'Terracota Queimado', hex: '#B44A26' },
      { name: 'Champagne Claro', hex: '#EFE0CE' },
    ], ['PP', 'P', 'M', 'G'], 36900, 31900, () => 11);

    addVariants('prod-17', 'bolsa-tote-couro-estruturado-caramelo', [
      { name: 'Caramelo Cognac', hex: '#9D5B30' },
      { name: 'Preto Clássico', hex: '#1A1A1A' },
    ], ['Único'], 79900, 69900, () => 8);

    await tx.insert(productVariants).values(variantRows).onConflictDoNothing();
    await tx.insert(inventory).values(inventoryRows).onConflictDoNothing();

    await tx.insert(productImages).values(SEED_GALLERY_IMAGES).onConflictDoNothing();

    await tx
      .insert(coupons)
      .values([
        {
          id: 'coup-1',
          code: 'BEMVINDO10',
          discountType: 'PERCENT',
          discountValue: 10,
          minOrderCents: 15000,
          maxDiscountCents: 10000,
          totalUsageLimit: 1000,
          usageCount: 42,
          perUserLimit: 1,
          startsAt: daysAgo(30),
          expiresAt: daysAhead(90),
          isActive: true,
          createdAt: now,
        },
        {
          id: 'coup-2',
          code: 'PRIMEIRACOMPRA',
          discountType: 'FIXED',
          discountValue: 4000,
          minOrderCents: 25000,
          maxDiscountCents: null,
          totalUsageLimit: 500,
          usageCount: 23,
          perUserLimit: 1,
          startsAt: daysAgo(10),
          expiresAt: daysAhead(120),
          isActive: true,
          createdAt: now,
        },
        {
          id: 'coup-3',
          code: 'LINHO15',
          discountType: 'PERCENT',
          discountValue: 15,
          minOrderCents: 35000,
          maxDiscountCents: 15000,
          totalUsageLimit: 300,
          usageCount: 8,
          perUserLimit: 1,
          startsAt: daysAgo(5),
          expiresAt: daysAhead(60),
          isActive: true,
          createdAt: now,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(reviews)
      .values([
        {
          id: 'rev-1',
          productId: 'prod-1',
          userId: 'u-customer-1',
          userName: 'Camila F.',
          orderItemId: 'item-seed-1',
          rating: 5,
          fitFeedback: 'TRUE_TO_SIZE',
          title: 'Caimento impecável e linho de altíssimo padrão',
          comment:
            'Comprei o tamanho 38 guiando-me exatamente pela tabela de medidas da cintura e busto. Ficou perfeito no corpo, sem sobras na fenda.',
          purchasedSize: '38 (Areia Natural)',
          isVerifiedPurchase: true,
          createdAt: daysAgo(5),
        },
        {
          id: 'rev-2',
          productId: 'prod-2',
          userId: 'u-customer-1',
          userName: 'Juliana M.',
          orderItemId: 'item-seed-2',
          rating: 5,
          fitFeedback: 'TRUE_TO_SIZE',
          title: 'Gola perfeita e tecido encorpado',
          comment:
            'A melhor camiseta oversized nacional. A gola de 2,5cm sustenta a peça estruturada.',
          purchasedSize: 'M (Branco Giz)',
          isVerifiedPurchase: true,
          createdAt: daysAgo(2),
        },
        {
          id: 'rev-3',
          productId: 'prod-3',
          userId: 'u-customer-1',
          userName: 'Beatriz L.',
          orderItemId: 'item-seed-3',
          rating: 5,
          fitFeedback: 'TRUE_TO_SIZE',
          title: 'Corte de alfaiataria impecável',
          comment: 'Tenho 1,70m e o comprimento ficou exato. O tecido não amarrota na mala.',
          purchasedSize: '38 (Cru Alfaiataria)',
          isVerifiedPurchase: true,
          createdAt: daysAgo(8),
        },
        {
          id: 'rev-4',
          productId: 'prod-4',
          userId: 'u-customer-1',
          userName: 'Mariana S.',
          orderItemId: 'item-seed-4',
          rating: 5,
          fitFeedback: 'TRUE_TO_SIZE',
          title: 'Ombreira na medida certa, muito chique',
          comment: 'O linho misto com viscose dá um toque macio sem ficar pinicando.',
          purchasedSize: '38 (Bege Camel)',
          isVerifiedPurchase: true,
          createdAt: daysAgo(12),
        },
        {
          id: 'rev-5',
          productId: 'prod-5',
          userId: 'u-customer-1',
          userName: 'Renata C.',
          orderItemId: 'item-seed-5',
          rating: 5,
          fitFeedback: 'LARGER',
          title: 'Modelagem bem ampla e elegante',
          comment: 'Como é oversized, o 36 vestiu com folga elegante para sobrepor tricot.',
          purchasedSize: '36 (Cáqui Clássico)',
          isVerifiedPurchase: true,
          createdAt: daysAgo(15),
        },
        {
          id: 'rev-6',
          productId: 'prod-1',
          userId: 'u-customer-1',
          userName: 'Fernanda K.',
          orderItemId: 'item-seed-6',
          rating: 4,
          fitFeedback: 'SMALLER',
          title: 'Linho lindo, fenda elegante',
          comment: 'Recomendo conferir a medida da cintura no guia se tiver quadril mais largo.',
          purchasedSize: '36 (Preto Noir)',
          isVerifiedPurchase: true,
          createdAt: daysAgo(20),
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(orders)
      .values([
        {
          id: 'ord-seed-1',
          displayId: 'SRC-918234',
          userId: 'u-customer-1',
          guestEmail: 'camila@exemplo.com.br',
          orderStatus: 'COMPLETED',
          paymentStatus: 'PAID',
          fulfillmentStatus: 'DELIVERED',
          returnStatus: 'NONE',
          subtotalCents: 45900,
          discountCents: 4000,
          shippingCents: 0,
          totalCents: 41900,
          couponId: 'coup-2',
          shippingService: 'standard',
          shippingAddress: {
            recipientName: 'Camila Ferreira',
            zipCode: '01310-100',
            street: 'Avenida Paulista',
            number: '1000',
            complement: 'Apto 82',
            neighborhood: 'Bela Vista',
            city: 'São Paulo',
            state: 'SP',
          },
          createdAt: daysAgo(14),
          updatedAt: daysAgo(10),
        },
        {
          id: 'ord-seed-2',
          displayId: 'SRC-837190',
          userId: 'u-customer-1',
          guestEmail: 'camila@exemplo.com.br',
          orderStatus: 'CONFIRMED',
          paymentStatus: 'PAID',
          fulfillmentStatus: 'SHIPPED',
          returnStatus: 'NONE',
          subtotalCents: 57800,
          discountCents: 0,
          shippingCents: 0,
          totalCents: 57800,
          couponId: null,
          shippingService: 'express',
          shippingAddress: {
            recipientName: 'Camila Ferreira',
            zipCode: '01310-100',
            street: 'Avenida Paulista',
            number: '1000',
            complement: 'Apto 82',
            neighborhood: 'Bela Vista',
            city: 'São Paulo',
            state: 'SP',
          },
          createdAt: daysAgo(3),
          updatedAt: daysAgo(1),
        },
        {
          id: 'ord-seed-3',
          displayId: 'SRC-542109',
          userId: 'u-customer-1',
          guestEmail: 'camila@exemplo.com.br',
          orderStatus: 'PENDING_PAYMENT',
          paymentStatus: 'PENDING',
          fulfillmentStatus: 'PENDING',
          returnStatus: 'NONE',
          subtotalCents: 68900,
          discountCents: 6890,
          shippingCents: 0,
          totalCents: 62010,
          couponId: 'coup-1',
          shippingService: 'standard',
          shippingAddress: {
            recipientName: 'Camila Ferreira',
            zipCode: '01310-100',
            street: 'Avenida Paulista',
            number: '1000',
            neighborhood: 'Bela Vista',
            city: 'São Paulo',
            state: 'SP',
          },
          createdAt: minsAgo(120),
          updatedAt: now,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(orderItems)
      .values([
        {
          id: 'item-seed-1',
          orderId: 'ord-seed-1',
          variantId: 'var-prod-1-2',
          productName: 'Vestido Midi Linho Puro com Fenda Lateral',
          variantSku: 'VES-ARE-38',
          colorName: 'Areia Natural',
          size: '38',
          unitPriceCents: 45900,
          quantity: 1,
          totalCents: 45900,
        },
        {
          id: 'item-seed-2',
          orderId: 'ord-seed-2',
          variantId: 'var-prod-2-14',
          productName: 'Camiseta Oversized Algodão Egípcio Penteado',
          variantSku: 'CAM-BRA-M',
          colorName: 'Branco Giz',
          size: 'M',
          unitPriceCents: 18900,
          quantity: 1,
          totalCents: 18900,
        },
        {
          id: 'item-seed-3',
          orderId: 'ord-seed-2',
          variantId: 'var-prod-3-26',
          productName: 'Calça Alfaiataria Wide Leg Pregas Duplas',
          variantSku: 'CAL-PRE-38',
          colorName: 'Preto Clássico',
          size: '38',
          unitPriceCents: 38900,
          quantity: 1,
          totalCents: 38900,
        },
      ])
      .onConflictDoNothing();

    await tx
      .insert(payments)
      .values([
        {
          id: 'pay-seed-1',
          orderId: 'ord-seed-1',
          paymentMethod: 'PIX',
          status: 'PAID',
          amountCents: 41900,
          installments: 1,
          gatewayName: 'MercadoPago Adapter',
          gatewayTransactionId: 'mp-tx-99881122',
          paidAt: daysAgo(14),
          createdAt: daysAgo(14),
        },
        {
          id: 'pay-seed-2',
          orderId: 'ord-seed-2',
          paymentMethod: 'CREDIT_CARD',
          status: 'PAID',
          amountCents: 57800,
          installments: 3,
          gatewayName: 'MercadoPago Adapter',
          gatewayTransactionId: 'mp-tx-33445566',
          paidAt: daysAgo(3),
          createdAt: daysAgo(3),
        },
        {
          id: 'pay-seed-3',
          orderId: 'ord-seed-3',
          paymentMethod: 'PIX',
          status: 'PENDING',
          amountCents: 62010,
          installments: 1,
          gatewayName: 'MercadoPago Adapter',
          gatewayTransactionId: 'mp-tx-77889900',
          pixCode:
            '00020126580014br.gov.bcb.pix0136searchy-pix-seed-preview520400005303986540620.105802BR5926SEARCHY BY EDSON GRUBERT6009SAO PAULO62070503***6304D11B',
          pixQrCode:
            'https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=00020126580014br.gov.bcb.pix0136searchy-pix-seed-preview520400005303986540620.105802BR5926SEARCHY BY EDSON GRUBERT6009SAO PAULO62070503***6304D11B',
          createdAt: minsAgo(120),
        },
      ])
      .onConflictDoNothing();

    const defaultLayout = createDefaultStudioLayout();
    const versionId = 'ver-seed-1';
    await tx
      .insert(layoutVersions)
      .values({
        id: versionId,
        pageSlug: 'home',
        versionNumber: 1,
        label: 'v1 • Editorial Marfim (Original)',
        summary: 'Layout boutique inicial Searchy, by Edson Grubert',
        state: defaultLayout,
        createdBy: 'SYSTEM_SEED',
        createdAt: now,
      })
      .onConflictDoNothing();

    await tx
      .insert(siteLayouts)
      .values({
        id: 'layout-home',
        pageSlug: 'home',
        draftState: defaultLayout,
        publishedState: defaultLayout,
        publishedVersionId: versionId,
        updatedBy: 'SYSTEM_SEED',
        updatedAt: now,
      })
      .onConflictDoNothing();

    await tx
      .insert(auditLogs)
      .values([
        {
          id: 'aud-seed-1',
          actorId: 'SYSTEM_SEED',
          action: 'CATALOG_PUBLISHED',
          entityType: 'Catalog',
          entityId: 'cat-all',
          oldValue: null,
          newValue: { itemsCount: 10 },
          createdAt: daysAgo(1),
        },
        {
          id: 'aud-seed-2',
          actorId: 'SYSTEM_SEED',
          action: 'COUPON_CREATED',
          entityType: 'Coupon',
          entityId: 'coup-1',
          oldValue: null,
          newValue: { code: 'BEMVINDO10', discount: '10%' },
          createdAt: daysAgo(1),
        },
      ])
      .onConflictDoNothing();
  });

  await ensureBrandAndStudioSynced();
}
