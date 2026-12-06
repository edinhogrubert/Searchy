import { eq } from 'drizzle-orm';
import { db, AppDb, AppTx } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { AppError } from '../../shared/domain/result.ts';
import {
  AppliedDiscountKind,
  AuditCouponInput,
  AuditLiveSessionInput,
  AuditSeverity,
  AuditVariantInput,
  CheckoutCouponAllocationItem,
  CheckoutCouponAllocationResult,
  computeCouponCheckoutAllocation,
  computeNetMargin,
  evaluateUnitPricingScenario,
  normalizePricingProtection,
  PricingAuditFinding,
  PricingAuditReport,
  PricingProtectionConfig,
  runPricingAudit,
} from '../../shared/domain/pricingAudit.ts';
import { LiveStoryboardScene } from '../../shared/domain/liveStoryboard.ts';

export type DbLike = AppDb | AppTx;

const AUDIT_BATCH_SIZE = 200;

export async function getPricingProtectionConfig(
  conn: DbLike = db
): Promise<PricingProtectionConfig> {
  const [row] = await conn
    .select()
    .from(schema.storeSettings)
    .where(eq(schema.storeSettings.id, 'settings-main'))
    .limit(1);

  return normalizePricingProtection(row?.config?.pricingProtection);
}

export interface AuthoritativeUnitPriceResolution {
  appliedUnitPriceCents: number;
  isLiveOffer: boolean;
  livePriceCents: number | null;
  liveDiscountPercent: number;
  hasPromo: boolean;
  appliedDiscounts: ('PROMO_PRICE' | 'LIVE_DISCOUNT')[];
}

/**
 * Resolve o preço unitário autoritativo no servidor (nunca confia no preço enviado pelo cliente).
 * Precedência: Preço base -> Preço promocional OU Desconto da Live (não acumulam entre si).
 */
export function resolveAuthoritativeUnitPrice(params: {
  variant: {
    id: string;
    productId: string;
    priceCents: number;
    promoPriceCents: number | null;
  };
  fromLive?: boolean;
  liveSceneId?: string | null;
  liveSession?: {
    status: string;
    activeProductId: string | null;
    activeSceneId: string | null;
    flashDiscountPercent: number;
    storyboard: LiveStoryboardScene[];
  } | null;
}): AuthoritativeUnitPriceResolution {
  const { variant, fromLive, liveSceneId, liveSession } = params;
  const hasPromo =
    variant.promoPriceCents !== null &&
    variant.promoPriceCents > 0 &&
    variant.promoPriceCents < variant.priceCents;

  if (fromLive && liveSession && liveSession.status === 'LIVE') {
    const storyboard = Array.isArray(liveSession.storyboard) ? liveSession.storyboard : [];
    const matchedScene =
      (liveSceneId
        ? storyboard.find(
            (s) =>
              s.id === liveSceneId &&
              s.productId === variant.productId &&
              (!s.variantId || s.variantId === variant.id)
          )
        : undefined) ||
      (liveSession.activeSceneId
        ? storyboard.find(
            (s) =>
              s.id === liveSession.activeSceneId &&
              s.productId === variant.productId &&
              (!s.variantId || s.variantId === variant.id)
          )
        : undefined) ||
      storyboard.find(
        (s) =>
          s.productId === variant.productId && (!s.variantId || s.variantId === variant.id)
      );

    const isProductInLive =
      Boolean(matchedScene) || liveSession.activeProductId === variant.productId;

    if (isProductInLive) {
      const pct = Math.max(
        0,
        Math.min(
          90,
          matchedScene?.discountPercent ?? liveSession.flashDiscountPercent ?? 0
        )
      );
      let livePriceCents = variant.priceCents;
      if (matchedScene?.customLivePriceCents && matchedScene.customLivePriceCents > 0) {
        livePriceCents = matchedScene.customLivePriceCents;
      } else if (pct > 0) {
        livePriceCents = Math.round(variant.priceCents * (1 - pct / 100));
      } else if (hasPromo) {
        livePriceCents = variant.promoPriceCents!;
      }

      const appliedDiscount: ('PROMO_PRICE' | 'LIVE_DISCOUNT')[] =
        livePriceCents < variant.priceCents ? ['LIVE_DISCOUNT'] : [];

      return {
        appliedUnitPriceCents: livePriceCents,
        isLiveOffer: true,
        livePriceCents,
        liveDiscountPercent:
          variant.priceCents > 0 && livePriceCents < variant.priceCents
            ? Math.round(((variant.priceCents - livePriceCents) / variant.priceCents) * 100)
            : 0,
        hasPromo: false,
        appliedDiscounts: appliedDiscount,
      };
    }
  }

  return {
    appliedUnitPriceCents: hasPromo ? variant.promoPriceCents! : variant.priceCents,
    isLiveOffer: false,
    livePriceCents: null,
    liveDiscountPercent: 0,
    hasPromo,
    appliedDiscounts: hasPromo ? ['PROMO_PRICE'] : [],
  };
}

export async function validateCartCouponInGuard(params: {
  conn?: DbLike;
  coupon: Pick<
    AuditCouponInput,
    | 'code'
    | 'discountType'
    | 'discountValue'
    | 'minOrderCents'
    | 'maxDiscountCents'
    | 'allowWithPromo'
    | 'allowInLive'
  >;
  items?: {
    variant: {
      id: string;
      productId: string;
      priceCents: number;
      promoPriceCents: number | null;
      costPriceCents: number | null;
      minSalePriceCents: number | null;
    };
    quantity: number;
    fromLive?: boolean;
    liveSceneId?: string | null;
  }[];
  fallbackSubtotalCents?: number;
}): Promise<CheckoutCouponAllocationResult> {
  const conn = params.conn || db;
  const [config, liveRows] = await Promise.all([
    getPricingProtectionConfig(conn),
    conn
      .select()
      .from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, 'live-main-1'))
      .limit(1),
  ]);
  const liveSession = liveRows[0] || null;

  const allocationItems: CheckoutCouponAllocationItem[] | undefined = params.items?.map((entry) => {
    const resolved = resolveAuthoritativeUnitPrice({
      variant: entry.variant,
      fromLive: entry.fromLive,
      liveSceneId: entry.liveSceneId,
      liveSession,
    });
    return {
      variantId: entry.variant.id,
      priceCents: entry.variant.priceCents,
      promoPriceCents: entry.variant.promoPriceCents,
      liveUnitPriceCents: resolved.livePriceCents,
      isLiveOffer: resolved.isLiveOffer,
      costPriceCents: entry.variant.costPriceCents,
      minSalePriceCents: entry.variant.minSalePriceCents,
      quantity: entry.quantity,
    };
  });

  return computeCouponCheckoutAllocation({
    items: allocationItems,
    fallbackSubtotalCents: params.fallbackSubtotalCents,
    coupon: params.coupon,
    config,
  });
}

export interface CheckoutEvaluatedItemInput {
  variant: typeof schema.productVariants.$inferSelect;
  productName: string;
  quantity: number;
  fromLive?: boolean;
  liveSceneId?: string | null;
}

export interface CheckoutPricingGuardResult {
  subtotalCents: number;
  discountCents: number;
  appliedCouponId: string | null;
  appliedCouponCode: string | null;
  cappedByCostGuard: boolean;
  resolvedItems: {
    variantId: string;
    productName: string;
    variantSku: string;
    colorName: string;
    size: string;
    unitPriceCents: number;
    quantity: number;
    totalCents: number;
  }[];
  buildOrderSnapshot: (shippingCents: number) => schema.OrderPricingSnapshot;
}

export async function evaluateCheckoutPricingGuardTx(params: {
  tx: AppTx;
  items: CheckoutEvaluatedItemInput[];
  coupon: typeof schema.coupons.$inferSelect | null;
  config: PricingProtectionConfig;
}): Promise<CheckoutPricingGuardResult> {
  const { tx, items, coupon, config } = params;

  const [liveRow] = await tx
    .select()
    .from(schema.liveSessions)
    .where(eq(schema.liveSessions.id, 'live-main-1'))
    .limit(1);

  const liveSession = liveRow || null;
  let subtotalCents = 0;

  const resolvedItems: CheckoutPricingGuardResult['resolvedItems'] = [];
  const allocationItems: CheckoutCouponAllocationItem[] = [];
  const snapshotBaseItems: {
    item: CheckoutEvaluatedItemInput;
    resolved: AuthoritativeUnitPriceResolution;
    preCouponEval: ReturnType<typeof evaluateUnitPricingScenario>;
  }[] = [];

  for (const entry of items) {
    const resolved = resolveAuthoritativeUnitPrice({
      variant: entry.variant,
      fromLive: entry.fromLive,
      liveSceneId: entry.liveSceneId,
      liveSession,
    });

    const preCouponEval = evaluateUnitPricingScenario({
      salePriceCents: resolved.appliedUnitPriceCents,
      costPriceCents: entry.variant.costPriceCents,
      minSalePriceCents: entry.variant.minSalePriceCents,
      config,
      appliedDiscounts: resolved.appliedDiscounts,
    });

    if (config.blockNegativeMarginAtCheckout && preCouponEval.status === 'CRITICAL') {
      throw AppError.validation(
        `Item "${entry.productName}" (${entry.variant.sku}) está temporariamente bloqueado pela trava de margem abaixo do custo. Ajuste o preço no painel administrativo.`
      );
    }

    const lineTotal = resolved.appliedUnitPriceCents * entry.quantity;
    subtotalCents += lineTotal;

    resolvedItems.push({
      variantId: entry.variant.id,
      productName: entry.productName,
      variantSku: entry.variant.sku,
      colorName: entry.variant.colorName,
      size: entry.variant.size,
      unitPriceCents: resolved.appliedUnitPriceCents,
      quantity: entry.quantity,
      totalCents: lineTotal,
    });

    allocationItems.push({
      variantId: entry.variant.id,
      priceCents: entry.variant.priceCents,
      promoPriceCents: entry.variant.promoPriceCents,
      liveUnitPriceCents: resolved.livePriceCents,
      isLiveOffer: resolved.isLiveOffer,
      costPriceCents: entry.variant.costPriceCents,
      minSalePriceCents: entry.variant.minSalePriceCents,
      quantity: entry.quantity,
    });

    snapshotBaseItems.push({ item: entry, resolved, preCouponEval });
  }

  let discountCents = 0;
  let appliedCouponId: string | null = null;
  let appliedCouponCode: string | null = null;
  let cappedByCostGuard = false;

  if (coupon) {
    const allocation = computeCouponCheckoutAllocation({
      items: allocationItems,
      coupon: {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minOrderCents: coupon.minOrderCents,
        maxDiscountCents: coupon.maxDiscountCents,
        allowWithPromo: Boolean(coupon.allowWithPromo),
        allowInLive: Boolean(coupon.allowInLive),
      },
      config,
    });

    if (allocation.valid && allocation.discountCents > 0) {
      appliedCouponId = coupon.id;
      appliedCouponCode = coupon.code;
      discountCents = allocation.discountCents;
      cappedByCostGuard = allocation.cappedByCostGuard;
    }
  }

  const buildOrderSnapshot = (shippingCents: number): schema.OrderPricingSnapshot => {
    const totalGoodsPaidCents = Math.max(0, subtotalCents - discountCents);
    const totalCents = totalGoodsPaidCents + shippingCents;
    const feeRate = config.includeGatewayFeeInCost
      ? Math.max(0, Math.min(0.4, config.gatewayFeePercent / 100))
      : 0;
    const estimatedGatewayFeeCents = Math.round(totalGoodsPaidCents * feeRate);
    const totalUnits = snapshotBaseItems.reduce((acc, s) => acc + s.item.quantity, 0);
    const totalFixedExpenseCents = Math.max(0, Math.round(config.fixedExpenseCents || 0)) * totalUnits;

    let totalReferenceCostCents = 0;
    let hasAllCosts = true;
    const snapshotItems: schema.OrderPricingSnapshotItem[] = snapshotBaseItems.map(
      ({ item, resolved, preCouponEval }) => {
        if (item.variant.costPriceCents && item.variant.costPriceCents > 0) {
          totalReferenceCostCents += item.variant.costPriceCents * item.quantity;
        } else {
          hasAllCosts = false;
        }
        const appliedDiscounts: AppliedDiscountKind[] = [...resolved.appliedDiscounts];
        if (appliedCouponId) appliedDiscounts.push('COUPON');

        return {
          variantId: item.variant.id,
          sku: item.variant.sku,
          quantity: item.quantity,
          listPriceCents: item.variant.priceCents,
          promoPriceCents: item.variant.promoPriceCents,
          livePriceCents: resolved.livePriceCents,
          appliedUnitPriceCents: resolved.appliedUnitPriceCents,
          referenceCostCents: item.variant.costPriceCents,
          absoluteFloorCents: preCouponEval.absoluteFloorCents,
          recommendedFloorCents: preCouponEval.recommendedFloorCents,
          appliedDiscounts,
          unitStatus: preCouponEval.status,
        };
      }
    );

    const netMerchandiseCents =
      totalGoodsPaidCents - estimatedGatewayFeeCents - totalFixedExpenseCents;
    const estimatedMarginCents = hasAllCosts
      ? netMerchandiseCents - totalReferenceCostCents
      : 0;
    const estimatedMarginPercent =
      hasAllCosts && totalGoodsPaidCents > 0
        ? Math.round(((estimatedMarginCents / totalGoodsPaidCents) * 100) * 10) / 10
        : 0;

    return {
      evaluatedAt: new Date().toISOString(),
      subtotalCents,
      couponCode: appliedCouponCode,
      couponDiscountCents: discountCents,
      shippingCents,
      totalCents,
      gatewayFeePercent: config.includeGatewayFeeInCost ? config.gatewayFeePercent : 0,
      estimatedGatewayFeeCents,
      fixedExpenseCents: totalFixedExpenseCents,
      totalReferenceCostCents,
      estimatedMarginCents,
      estimatedMarginPercent,
      pricingRuleUsed: {
        allowCouponOnPromoByDefault: config.allowCouponOnPromoByDefault,
        blockNegativeMarginAtCheckout: config.blockNegativeMarginAtCheckout,
        includeGatewayFeeInCost: config.includeGatewayFeeInCost,
        minMarginPercent: config.minMarginPercent,
        cappedByCostGuard,
      },
      items: snapshotItems,
    };
  };

  return {
    subtotalCents,
    discountCents,
    appliedCouponId,
    appliedCouponCode,
    cappedByCostGuard,
    resolvedItems,
    buildOrderSnapshot,
  };
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function loadAuditInputs(
  conn: DbLike,
  configOverride?: Partial<PricingProtectionConfig>
): Promise<{
  auditVariants: AuditVariantInput[];
  auditCoupons: AuditCouponInput[];
  liveSession: AuditLiveSessionInput | null;
  effectiveConfig: PricingProtectionConfig;
}> {
  const [productsRows, variantsRows, couponsRows, liveRows, baseConfig] = await Promise.all([
    conn.select().from(schema.products),
    conn.select().from(schema.productVariants),
    conn.select().from(schema.coupons),
    conn
      .select()
      .from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, 'live-main-1'))
      .limit(1),
    getPricingProtectionConfig(conn),
  ]);

  const productMap = new Map(productsRows.map((p) => [p.id, p]));
  const liveSessionRow = liveRows[0] || null;

  const auditVariants: AuditVariantInput[] = variantsRows.map((v) => {
    const prod = productMap.get(v.productId);
    return {
      id: v.id,
      productId: v.productId,
      productName: prod?.name || 'Produto',
      productSlug: prod?.slug,
      sku: v.sku,
      colorName: v.colorName,
      size: v.size,
      priceCents: v.priceCents,
      promoPriceCents: v.promoPriceCents,
      costPriceCents: v.costPriceCents,
      minSalePriceCents: v.minSalePriceCents,
      isActive: Boolean(v.isActive && (prod ? prod.isActive : true)),
    };
  });

  const auditCoupons: AuditCouponInput[] = couponsRows.map((c) => ({
    id: c.id,
    code: c.code,
    discountType: c.discountType,
    discountValue: c.discountValue,
    minOrderCents: c.minOrderCents,
    maxDiscountCents: c.maxDiscountCents,
    allowWithPromo: Boolean(c.allowWithPromo),
    allowInLive: Boolean(c.allowInLive),
    isActive: Boolean(c.isActive),
  }));

  const effectiveConfig = configOverride
    ? normalizePricingProtection({ ...baseConfig, ...configOverride })
    : baseConfig;

  const liveSession: AuditLiveSessionInput | null = liveSessionRow
    ? {
        id: liveSessionRow.id,
        title: liveSessionRow.title,
        status: liveSessionRow.status,
        activeProductId: liveSessionRow.activeProductId,
        flashDiscountPercent: liveSessionRow.flashDiscountPercent,
        storyboard: Array.isArray(liveSessionRow.storyboard) ? liveSessionRow.storyboard : [],
      }
    : null;

  return { auditVariants, auditCoupons, liveSession, effectiveConfig };
}

/**
 * Executa auditoria completa em lotes assíncronos (200 SKUs por lote com setImmediate)
 * para não bloquear o event loop durante varreduras de segurança sob demanda.
 */
export async function executePricingAuditBatched(
  options?: {
    filterProductId?: string;
    filterCouponId?: string;
    filterLiveOnly?: boolean;
    configOverride?: Partial<PricingProtectionConfig>;
  },
  conn: DbLike = db
): Promise<PricingAuditReport> {
  const { auditVariants, auditCoupons, liveSession, effectiveConfig } = await loadAuditInputs(
    conn,
    options?.configOverride
  );

  // Pré-auditorias direcionadas ou catálogos pequenos rodam direto em memória
  if (
    options?.filterProductId ||
    options?.filterCouponId ||
    options?.filterLiveOnly ||
    auditVariants.length <= AUDIT_BATCH_SIZE
  ) {
    return runPricingAudit({
      variants: auditVariants,
      coupons: auditCoupons,
      liveSession,
      config: effectiveConfig,
      filterProductId: options?.filterProductId,
      filterCouponId: options?.filterCouponId,
      filterLiveOnly: options?.filterLiveOnly,
    });
  }

  const allFindings: PricingAuditFinding[] = [];
  let totalHealthy = 0;
  let totalProtectedByNoStack = 0;
  const couponImpactMap = new Map<string, number>();

  for (let i = 0; i < auditVariants.length; i += AUDIT_BATCH_SIZE) {
    const chunk = auditVariants.slice(i, i + AUDIT_BATCH_SIZE);
    const chunkReport = runPricingAudit({
      variants: chunk,
      coupons: auditCoupons,
      liveSession,
      config: effectiveConfig,
    });
    allFindings.push(...chunkReport.findings);
    totalHealthy += chunkReport.summary.healthyCount;
    totalProtectedByNoStack += chunkReport.summary.protectedByNoStackCount;

    for (const f of chunkReport.findings) {
      if (f.couponCode) {
        couponImpactMap.set(f.couponCode, (couponImpactMap.get(f.couponCode) || 0) + 1);
      }
    }

    if (i + AUDIT_BATCH_SIZE < auditVariants.length) {
      await yieldToEventLoop();
    }
  }

  const severityOrder: Record<AuditSeverity, number> = {
    CRITICAL: 0,
    WARNING: 1,
    MISSING_COST: 2,
  };
  allFindings.sort((a, b) => {
    if (a.isNegativeProfit !== b.isNegativeProfit) return a.isNegativeProfit ? -1 : 1;
    if (severityOrder[a.severity] !== severityOrder[b.severity]) {
      return severityOrder[a.severity] - severityOrder[b.severity];
    }
    return a.profitCents - b.profitCents;
  });

  let mostDangerousCoupon: { code: string; affectedCount: number } | null = null;
  for (const [code, affectedCount] of couponImpactMap.entries()) {
    if (!mostDangerousCoupon || affectedCount > mostDangerousCoupon.affectedCount) {
      mostDangerousCoupon = { code, affectedCount };
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    activeConfig: effectiveConfig,
    summary: {
      totalVariantsAudited: auditVariants.length,
      healthyCount: totalHealthy,
      criticalCount: allFindings.filter((f) => f.severity === 'CRITICAL').length,
      negativeCount: allFindings.filter((f) => f.isNegativeProfit).length,
      warningCount: allFindings.filter((f) => f.severity === 'WARNING').length,
      missingCostCount: allFindings.filter((f) => f.severity === 'MISSING_COST').length,
      protectedByNoStackCount: totalProtectedByNoStack,
      mostDangerousCoupon,
    },
    findings: allFindings,
  };
}
