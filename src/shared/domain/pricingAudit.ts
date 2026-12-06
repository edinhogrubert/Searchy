export interface PricingProtectionConfig {
  autoPreAuditOnSave: boolean;
  includeGatewayFeeInCost: boolean;
  gatewayFeePercent: number;
  fixedExpenseCents: number;
  minMarginPercent: number;
  allowCouponOnPromoByDefault: boolean;
  blockNegativeMarginAtCheckout: boolean;
  blockSaveOnNegativeMargin: boolean;
}

export const DEFAULT_PRICING_PROTECTION: PricingProtectionConfig = {
  autoPreAuditOnSave: true,
  includeGatewayFeeInCost: true,
  gatewayFeePercent: 4.5,
  fixedExpenseCents: 0,
  minMarginPercent: 15,
  allowCouponOnPromoByDefault: false,
  blockNegativeMarginAtCheckout: true,
  blockSaveOnNegativeMargin: false,
};

export function normalizePricingProtection(
  raw?: Partial<PricingProtectionConfig> | null
): PricingProtectionConfig {
  const gatewayFeePercent = Number.isFinite(Number(raw?.gatewayFeePercent))
    ? Math.max(0, Math.min(40, Number(raw?.gatewayFeePercent)))
    : DEFAULT_PRICING_PROTECTION.gatewayFeePercent;
  const fixedExpenseCents = Number.isFinite(Number(raw?.fixedExpenseCents))
    ? Math.max(0, Math.min(500000, Math.round(Number(raw?.fixedExpenseCents))))
    : DEFAULT_PRICING_PROTECTION.fixedExpenseCents;
  const minMarginPercent = Number.isFinite(Number(raw?.minMarginPercent))
    ? Math.max(0, Math.min(80, Number(raw?.minMarginPercent)))
    : DEFAULT_PRICING_PROTECTION.minMarginPercent;

  return {
    autoPreAuditOnSave:
      raw?.autoPreAuditOnSave !== undefined
        ? Boolean(raw.autoPreAuditOnSave)
        : DEFAULT_PRICING_PROTECTION.autoPreAuditOnSave,
    includeGatewayFeeInCost:
      raw?.includeGatewayFeeInCost !== undefined
        ? Boolean(raw.includeGatewayFeeInCost)
        : DEFAULT_PRICING_PROTECTION.includeGatewayFeeInCost,
    gatewayFeePercent,
    fixedExpenseCents,
    minMarginPercent,
    allowCouponOnPromoByDefault:
      raw?.allowCouponOnPromoByDefault !== undefined
        ? Boolean(raw.allowCouponOnPromoByDefault)
        : DEFAULT_PRICING_PROTECTION.allowCouponOnPromoByDefault,
    blockNegativeMarginAtCheckout:
      raw?.blockNegativeMarginAtCheckout !== undefined
        ? Boolean(raw.blockNegativeMarginAtCheckout)
        : DEFAULT_PRICING_PROTECTION.blockNegativeMarginAtCheckout,
    blockSaveOnNegativeMargin:
      raw?.blockSaveOnNegativeMargin !== undefined
        ? Boolean(raw.blockSaveOnNegativeMargin)
        : DEFAULT_PRICING_PROTECTION.blockSaveOnNegativeMargin,
  };
}

export interface NetMarginCalculation {
  salePriceCents: number;
  costPriceCents: number;
  fixedExpenseCents: number;
  gatewayFeeCents: number;
  netRevenueCents: number;
  profitCents: number;
  marginPercent: number;
  breakEvenPriceCents: number;
  targetFloorPriceCents: number;
}

export function computeNetMargin(
  salePriceCents: number,
  costPriceCents: number,
  config: PricingProtectionConfig,
  customMinSalePriceCents?: number | null
): NetMarginCalculation {
  const feeRate = config.includeGatewayFeeInCost
    ? Math.max(0, Math.min(0.4, config.gatewayFeePercent / 100))
    : 0;
  const minMarginRate = Math.max(0, Math.min(0.8, config.minMarginPercent / 100));
  const fixedExpenseCents = Math.max(0, Math.round(config.fixedExpenseCents || 0));

  const gatewayFeeCents = Math.round(salePriceCents * feeRate);
  const netRevenueCents = salePriceCents - gatewayFeeCents - fixedExpenseCents;
  const profitCents = netRevenueCents - costPriceCents;
  const marginPercent =
    salePriceCents > 0 ? Math.round(((profitCents / salePriceCents) * 100) * 10) / 10 : -100;

  // Piso absoluto: (custo + despesas fixas) / (1 - taxa_percentual)
  const totalBaseCostCents = costPriceCents + fixedExpenseCents;
  const breakEvenDenominator = Math.max(0.1, 1 - feeRate);
  const breakEvenRaw = Math.ceil(totalBaseCostCents / breakEvenDenominator);
  const breakEvenPriceCents =
    customMinSalePriceCents && customMinSalePriceCents > 0
      ? Math.max(breakEvenRaw, customMinSalePriceCents)
      : breakEvenRaw;

  // Piso recomendado: (custo + despesas fixas) / (1 - taxa_percentual - margem_percentual)
  const targetDenominator = Math.max(0.08, 1 - feeRate - minMarginRate);
  const targetRaw = Math.ceil(totalBaseCostCents / targetDenominator);
  const targetFloorPriceCents =
    customMinSalePriceCents && customMinSalePriceCents > 0
      ? Math.max(targetRaw, customMinSalePriceCents)
      : targetRaw;

  return {
    salePriceCents,
    costPriceCents,
    fixedExpenseCents,
    gatewayFeeCents,
    netRevenueCents,
    profitCents,
    marginPercent,
    breakEvenPriceCents,
    targetFloorPriceCents,
  };
}

export type AppliedDiscountKind = 'PROMO_PRICE' | 'LIVE_DISCOUNT' | 'COUPON';

export type UnitPricingReason =
  | 'BELOW_COST'
  | 'BELOW_ABSOLUTE_FLOOR'
  | 'BELOW_CUSTOM_FLOOR'
  | 'BELOW_MIN_MARGIN'
  | 'MISSING_COST'
  | 'INVALID_PROMO';

export interface UnitPricingEvaluationInput {
  salePriceCents: number;
  costPriceCents: number | null;
  minSalePriceCents?: number | null;
  config: PricingProtectionConfig;
  appliedDiscounts?: AppliedDiscountKind[];
  hasInvalidPromo?: boolean;
}

export interface UnitPricingEvaluationResult {
  finalPriceCents: number;
  netRevenueCents: number;
  costCents: number | null;
  fixedExpenseCents: number;
  gatewayFeeCents: number;
  marginCents: number;
  marginPercent: number;
  absoluteFloorCents: number;
  recommendedFloorCents: number;
  status: 'OK' | 'WARNING' | 'CRITICAL' | 'MISSING_COST';
  reasons: UnitPricingReason[];
  appliedDiscounts: AppliedDiscountKind[];
}

export function evaluateUnitPricingScenario(
  input: UnitPricingEvaluationInput
): UnitPricingEvaluationResult {
  const appliedDiscounts = input.appliedDiscounts || [];
  if (input.costPriceCents === null || input.costPriceCents === undefined || input.costPriceCents <= 0) {
    return {
      finalPriceCents: input.salePriceCents,
      netRevenueCents: input.salePriceCents,
      costCents: null,
      fixedExpenseCents: Math.max(0, Math.round(input.config.fixedExpenseCents || 0)),
      gatewayFeeCents: 0,
      marginCents: 0,
      marginPercent: 0,
      absoluteFloorCents: input.minSalePriceCents && input.minSalePriceCents > 0 ? input.minSalePriceCents : input.salePriceCents,
      recommendedFloorCents: input.minSalePriceCents && input.minSalePriceCents > 0 ? input.minSalePriceCents : input.salePriceCents,
      status: 'MISSING_COST',
      reasons: input.hasInvalidPromo ? ['MISSING_COST', 'INVALID_PROMO'] : ['MISSING_COST'],
      appliedDiscounts,
    };
  }

  const calc = computeNetMargin(
    input.salePriceCents,
    input.costPriceCents,
    input.config,
    input.minSalePriceCents
  );

  const reasons: UnitPricingReason[] = [];
  if (input.hasInvalidPromo) reasons.push('INVALID_PROMO');

  const isBelowRawCost = calc.netRevenueCents < input.costPriceCents;
  const isBelowAbsoluteFloor = input.salePriceCents < calc.breakEvenPriceCents;
  const isBelowCustomFloor = Boolean(
    input.minSalePriceCents && input.minSalePriceCents > 0 && input.salePriceCents < input.minSalePriceCents
  );
  const isBelowMinMargin = calc.marginPercent < input.config.minMarginPercent;

  if (isBelowRawCost) reasons.push('BELOW_COST');
  if (isBelowAbsoluteFloor && !isBelowRawCost) reasons.push('BELOW_ABSOLUTE_FLOOR');
  if (isBelowCustomFloor) reasons.push('BELOW_CUSTOM_FLOOR');
  if (isBelowMinMargin) reasons.push('BELOW_MIN_MARGIN');

  const status: UnitPricingEvaluationResult['status'] = isBelowRawCost
    ? 'CRITICAL'
    : isBelowMinMargin || isBelowCustomFloor || isBelowAbsoluteFloor || input.hasInvalidPromo
      ? 'WARNING'
      : 'OK';

  return {
    finalPriceCents: calc.salePriceCents,
    netRevenueCents: calc.netRevenueCents,
    costCents: calc.costPriceCents,
    fixedExpenseCents: calc.fixedExpenseCents,
    gatewayFeeCents: calc.gatewayFeeCents,
    marginCents: calc.profitCents,
    marginPercent: calc.marginPercent,
    absoluteFloorCents: calc.breakEvenPriceCents,
    recommendedFloorCents: calc.targetFloorPriceCents,
    status,
    reasons,
    appliedDiscounts,
  };
}

export interface AuditVariantInput {
  id: string;
  productId: string;
  productName: string;
  productSlug?: string;
  sku: string;
  colorName: string;
  size: string;
  priceCents: number;
  promoPriceCents: number | null;
  costPriceCents: number | null;
  minSalePriceCents?: number | null;
  isActive: boolean;
}

export interface AuditCouponInput {
  id: string;
  code: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  minOrderCents: number;
  maxDiscountCents: number | null;
  allowWithPromo: boolean;
  allowInLive: boolean;
  isActive: boolean;
}

export interface AuditLiveSceneInput {
  id: string;
  title: string;
  productId: string;
  variantId?: string | null;
  discountPercent?: number;
  customLivePriceCents?: number | null;
}

export interface AuditLiveSessionInput {
  id: string;
  title: string;
  status: 'LIVE' | 'UPCOMING' | 'ENDED';
  activeProductId: string | null;
  flashDiscountPercent: number;
  storyboard: AuditLiveSceneInput[];
}

export type AuditSeverity = 'CRITICAL' | 'WARNING' | 'MISSING_COST';

export type AuditScenarioKind =
  | 'INVALID_PROMO'
  | 'BASE_PRICE'
  | 'PROMO_ONLY'
  | 'FULL_PLUS_COUPON'
  | 'PROMO_PLUS_COUPON'
  | 'LIVE_PRICE'
  | 'LIVE_PLUS_COUPON'
  | 'MISSING_COST';

export type AuditRecommendedFixType =
  | 'DISABLE_COUPON_STACKING'
  | 'DISABLE_COUPON_LIVE_STACKING'
  | 'RAISE_PROMO_TO_SAFE_FLOOR'
  | 'RAISE_PRICE_TO_SAFE_FLOOR'
  | 'ADJUST_LIVE_SCENE'
  | 'ADJUST_LIVE_GLOBAL_DISCOUNT'
  | 'NONE';

export interface PricingAuditFinding {
  id: string;
  severity: AuditSeverity;
  isNegativeProfit: boolean;
  protectedAtCheckout: boolean;
  scenario: AuditScenarioKind;
  scenarioLabel: string;
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  variantLabel: string;
  couponId?: string | null;
  couponCode?: string | null;
  liveSceneId?: string | null;
  liveSceneTitle?: string | null;
  costPriceCents: number | null;
  listPriceCents: number;
  promoPriceCents: number | null;
  discountAmountCents: number;
  finalPriceCents: number;
  gatewayFeeCents: number;
  netRevenueCents: number;
  profitCents: number;
  marginPercent: number;
  absoluteFloorPriceCents?: number;
  safeFloorPriceCents: number;
  reasons?: UnitPricingReason[];
  appliedDiscounts?: AppliedDiscountKind[];
  explanation: string;
  recommendedFix: {
    type: AuditRecommendedFixType;
    label: string;
    targetId?: string;
    suggestedCents?: number;
    suggestedDiscountPercent?: number;
  };
}

export interface PricingAuditReport {
  generatedAt: string;
  activeConfig: PricingProtectionConfig;
  summary: {
    totalVariantsAudited: number;
    healthyCount: number;
    criticalCount: number;
    negativeCount: number;
    warningCount: number;
    missingCostCount: number;
    protectedByNoStackCount: number;
    mostDangerousCoupon: { code: string; affectedCount: number } | null;
  };
  findings: PricingAuditFinding[];
}

function computeUnitCouponDiscount(baseCents: number, coupon: AuditCouponInput): number {
  if (baseCents <= 0) return 0;
  if (coupon.discountType === 'PERCENT') {
    const raw = Math.round((baseCents * coupon.discountValue) / 100);
    return coupon.maxDiscountCents ? Math.min(raw, coupon.maxDiscountCents) : raw;
  }
  // Cupom valor fixo (R$): se 1 peça já atinge o pedido mínimo, sofre o desconto cheio;
  // caso exija pedido mínimo maior, simula o rateio proporcional num carrinho mínimo.
  if (coupon.minOrderCents <= baseCents) {
    return Math.min(baseCents, coupon.discountValue);
  }
  const share = Math.round((baseCents / coupon.minOrderCents) * coupon.discountValue);
  return Math.min(baseCents, share);
}

function formatReaisSimple(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function runPricingAudit(params: {
  variants: AuditVariantInput[];
  coupons: AuditCouponInput[];
  liveSession?: AuditLiveSessionInput | null;
  config?: Partial<PricingProtectionConfig> | null;
  filterProductId?: string;
  filterCouponId?: string;
  filterLiveOnly?: boolean;
}): PricingAuditReport {
  const config = normalizePricingProtection(params.config);
  const activeCoupons = params.coupons.filter((c) => c.isActive);
  const findings: PricingAuditFinding[] = [];
  const unhealthyVariantIds = new Set<string>();
  const dangerousCouponCounts = new Map<string, number>();
  let protectedByNoStackCount = 0;

  const isCouponScoped = Boolean(params.filterCouponId);
  const isLiveScoped = Boolean(params.filterLiveOnly);

  let targetVariants = params.filterProductId
    ? params.variants.filter((v) => v.productId === params.filterProductId)
    : params.variants;

  if (isLiveScoped && params.liveSession) {
    const liveProductIds = new Set<string>();
    if (params.liveSession.activeProductId) {
      liveProductIds.add(params.liveSession.activeProductId);
    }
    for (const s of params.liveSession.storyboard || []) {
      liveProductIds.add(s.productId);
    }
    targetVariants = targetVariants.filter((v) => liveProductIds.has(v.productId));
  }

  for (const variant of targetVariants) {
    const variantLabel = `${variant.size} • ${variant.colorName}`;
    const hasPromo =
      variant.promoPriceCents !== null &&
      variant.promoPriceCents > 0 &&
      variant.promoPriceCents < variant.priceCents;

    // 1. Promo inválida (maior ou igual ao preço cheio) - só em auditoria de catálogo/produto
    if (
      !isCouponScoped &&
      !isLiveScoped &&
      variant.promoPriceCents !== null &&
      variant.promoPriceCents > 0 &&
      variant.promoPriceCents >= variant.priceCents
    ) {
      unhealthyVariantIds.add(variant.id);
      findings.push({
        id: `invalid-promo:${variant.id}`,
        severity: 'WARNING',
        isNegativeProfit: false,
        protectedAtCheckout: false,
        scenario: 'INVALID_PROMO',
        scenarioLabel: 'Preço Promo >= Preço Cheio',
        productId: variant.productId,
        productName: variant.productName,
        variantId: variant.id,
        sku: variant.sku,
        variantLabel,
        costPriceCents: variant.costPriceCents,
        listPriceCents: variant.priceCents,
        promoPriceCents: variant.promoPriceCents,
        discountAmountCents: 0,
        finalPriceCents: variant.promoPriceCents,
        gatewayFeeCents: 0,
        netRevenueCents: variant.promoPriceCents,
        profitCents: 0,
        marginPercent: 0,
        absoluteFloorPriceCents: variant.priceCents,
        safeFloorPriceCents: variant.priceCents,
        reasons: ['INVALID_PROMO'],
        appliedDiscounts: [],
        explanation: `O preço promocional (${formatReaisSimple(variant.promoPriceCents)}) está igual ou maior que o preço cheio (${formatReaisSimple(variant.priceCents)}).`,
        recommendedFix: {
          type: 'RAISE_PROMO_TO_SAFE_FLOOR',
          label: 'Remover promo inválida',
          targetId: variant.id,
          suggestedCents: 0,
        },
      });
    }

    // 2. Falta de custo cadastrado
    if (variant.costPriceCents === null || variant.costPriceCents === undefined || variant.costPriceCents <= 0) {
      if (!isCouponScoped) {
        unhealthyVariantIds.add(variant.id);
        findings.push({
          id: `missing-cost:${variant.id}`,
          severity: 'MISSING_COST',
          isNegativeProfit: false,
          protectedAtCheckout: false,
          scenario: 'MISSING_COST',
          scenarioLabel: 'Sem Custo de Compra',
          productId: variant.productId,
          productName: variant.productName,
          variantId: variant.id,
          sku: variant.sku,
          variantLabel,
          costPriceCents: null,
          listPriceCents: variant.priceCents,
          promoPriceCents: variant.promoPriceCents,
          discountAmountCents: 0,
          finalPriceCents: hasPromo ? variant.promoPriceCents! : variant.priceCents,
          gatewayFeeCents: 0,
          netRevenueCents: hasPromo ? variant.promoPriceCents! : variant.priceCents,
          profitCents: 0,
          marginPercent: 0,
          absoluteFloorPriceCents: hasPromo ? variant.promoPriceCents! : variant.priceCents,
          safeFloorPriceCents: hasPromo ? variant.promoPriceCents! : variant.priceCents,
          reasons: ['MISSING_COST'],
          appliedDiscounts: hasPromo ? ['PROMO_PRICE'] : [],
          explanation: 'SKU ainda sem Preço de Compra (Custo). Cadastre o custo para auditar margem e evitar prejuízo oculto.',
          recommendedFix: {
            type: 'NONE',
            label: 'Cadastrar custo no produto',
          },
        });
      }
      continue;
    }

    const cost = variant.costPriceCents;
    const storeBasePrice = hasPromo ? variant.promoPriceCents! : variant.priceCents;

    // 3. Margem do preço atual da loja (Cheio ou Promo)
    const baseEval = evaluateUnitPricingScenario({
      salePriceCents: storeBasePrice,
      costPriceCents: cost,
      minSalePriceCents: variant.minSalePriceCents,
      config,
      appliedDiscounts: hasPromo ? ['PROMO_PRICE'] : [],
    });

    if (!isCouponScoped && !isLiveScoped && baseEval.status !== 'OK') {
      const isNegative = baseEval.marginCents < 0;
      unhealthyVariantIds.add(variant.id);
      findings.push({
        id: `base:${variant.id}`,
        severity: isNegative ? 'CRITICAL' : 'WARNING',
        isNegativeProfit: isNegative,
        protectedAtCheckout: false,
        scenario: hasPromo ? 'PROMO_ONLY' : 'BASE_PRICE',
        scenarioLabel: hasPromo ? 'Preço Promocional Direto' : 'Preço Cheio de Catálogo',
        productId: variant.productId,
        productName: variant.productName,
        variantId: variant.id,
        sku: variant.sku,
        variantLabel,
        costPriceCents: cost,
        listPriceCents: variant.priceCents,
        promoPriceCents: variant.promoPriceCents,
        discountAmountCents: hasPromo ? variant.priceCents - variant.promoPriceCents! : 0,
        finalPriceCents: storeBasePrice,
        gatewayFeeCents: baseEval.gatewayFeeCents,
        netRevenueCents: baseEval.netRevenueCents,
        profitCents: baseEval.marginCents,
        marginPercent: baseEval.marginPercent,
        absoluteFloorPriceCents: baseEval.absoluteFloorCents,
        safeFloorPriceCents: baseEval.recommendedFloorCents,
        reasons: baseEval.reasons,
        appliedDiscounts: baseEval.appliedDiscounts,
        explanation: isNegative
          ? `CRÍTICO — venda abaixo do custo: ${hasPromo ? 'promo' : 'preço base'} de ${formatReaisSimple(storeBasePrice)} gera prejuízo de ${formatReaisSimple(Math.abs(baseEval.marginCents))} sobre o custo de ${formatReaisSimple(cost)}${config.includeGatewayFeeInCost ? ` (c/ taxa ${config.gatewayFeePercent}%)` : ''}.`
          : `Margem líquida de ${baseEval.marginPercent.toFixed(1)}% ficou abaixo do mínimo configurado (${config.minMarginPercent}%). Piso recomendado: ${formatReaisSimple(baseEval.recommendedFloorCents)}.`,
        recommendedFix: hasPromo
          ? {
              type: 'RAISE_PROMO_TO_SAFE_FLOOR',
              label:
                baseEval.recommendedFloorCents >= variant.priceCents
                  ? 'Remover promoção (usar preço cheio)'
                  : `Ajustar promo p/ ${formatReaisSimple(baseEval.recommendedFloorCents)}`,
              targetId: variant.id,
              suggestedCents:
                baseEval.recommendedFloorCents >= variant.priceCents
                  ? 0
                  : baseEval.recommendedFloorCents,
            }
          : {
              type: 'RAISE_PRICE_TO_SAFE_FLOOR',
              label: `Subir preço p/ ${formatReaisSimple(baseEval.recommendedFloorCents)}`,
              targetId: variant.id,
              suggestedCents: baseEval.recommendedFloorCents,
            },
      });
    }

    // 4. Cruzamento com todos os Cupons Ativos (pula se escopo for apenas Live sem cupom)
    const couponsToTest = params.filterCouponId
      ? activeCoupons.filter((c) => c.id === params.filterCouponId)
      : activeCoupons;

    if (!isLiveScoped) {
      for (const coupon of couponsToTest) {
      const unitDiscount = computeUnitCouponDiscount(storeBasePrice, coupon);
      const afterCouponCents = Math.max(0, storeBasePrice - unitDiscount);
      const stackEval = evaluateUnitPricingScenario({
        salePriceCents: afterCouponCents,
        costPriceCents: cost,
        minSalePriceCents: variant.minSalePriceCents,
        config,
        appliedDiscounts: hasPromo ? ['PROMO_PRICE', 'COUPON'] : ['COUPON'],
      });
      if (stackEval.status === 'OK') continue;

      const isNegative = stackEval.marginCents < 0;
      const stackingAllowedNow =
        !hasPromo || config.allowCouponOnPromoByDefault || coupon.allowWithPromo;

      if (!stackingAllowedNow) {
        if (isNegative) protectedByNoStackCount += 1;
        continue;
      }

      unhealthyVariantIds.add(variant.id);
      dangerousCouponCounts.set(coupon.code, (dangerousCouponCounts.get(coupon.code) || 0) + 1);

      const couponRate =
        coupon.discountType === 'PERCENT' ? Math.min(0.85, coupon.discountValue / 100) : 0;
      const safeBeforeCouponCents =
        coupon.discountType === 'PERCENT'
          ? Math.ceil(baseEval.recommendedFloorCents / Math.max(0.15, 1 - couponRate))
          : baseEval.recommendedFloorCents + unitDiscount;

      const isPromoPlusCoupon = hasPromo;
      const canDisableStackOnCoupon = isPromoPlusCoupon && coupon.allowWithPromo;

      findings.push({
        id: `coupon:${variant.id}:${coupon.id}`,
        severity: isNegative ? 'CRITICAL' : 'WARNING',
        isNegativeProfit: isNegative,
        protectedAtCheckout: config.blockNegativeMarginAtCheckout && isNegative,
        scenario: isPromoPlusCoupon ? 'PROMO_PLUS_COUPON' : 'FULL_PLUS_COUPON',
        scenarioLabel: isPromoPlusCoupon
          ? `Promo + Cupom ${coupon.code}`
          : `Preço Cheio + Cupom ${coupon.code}`,
        productId: variant.productId,
        productName: variant.productName,
        variantId: variant.id,
        sku: variant.sku,
        variantLabel,
        couponId: coupon.id,
        couponCode: coupon.code,
        costPriceCents: cost,
        listPriceCents: variant.priceCents,
        promoPriceCents: variant.promoPriceCents,
        discountAmountCents:
          (hasPromo ? variant.priceCents - variant.promoPriceCents! : 0) + unitDiscount,
        finalPriceCents: afterCouponCents,
        gatewayFeeCents: stackEval.gatewayFeeCents,
        netRevenueCents: stackEval.netRevenueCents,
        profitCents: stackEval.marginCents,
        marginPercent: stackEval.marginPercent,
        absoluteFloorPriceCents: stackEval.absoluteFloorCents,
        safeFloorPriceCents: safeBeforeCouponCents,
        reasons: stackEval.reasons,
        appliedDiscounts: stackEval.appliedDiscounts,
        explanation: isNegative
          ? `CRÍTICO — venda abaixo do custo: ${hasPromo ? `Promo ${formatReaisSimple(storeBasePrice)}` : `Preço ${formatReaisSimple(storeBasePrice)}`} + cupom ${coupon.code} (-${formatReaisSimple(unitDiscount)}) cai para ${formatReaisSimple(afterCouponCents)}, gerando PREJUÍZO de ${formatReaisSimple(Math.abs(stackEval.marginCents))} sobre custo ${formatReaisSimple(cost)}${config.blockNegativeMarginAtCheckout ? ' (Checkout limita o desconto na trava, mas o cenário fica negativo na simulação).' : '.'}`
          : `${hasPromo ? `Promo ${formatReaisSimple(storeBasePrice)}` : `Preço ${formatReaisSimple(storeBasePrice)}`} + cupom ${coupon.code} cai para ${formatReaisSimple(afterCouponCents)} (margem ${stackEval.marginPercent.toFixed(1)}% < mínimo ${config.minMarginPercent}%).`,
        recommendedFix: canDisableStackOnCoupon
          ? {
              type: 'DISABLE_COUPON_STACKING',
              label: `Bloquear acúmulo no cupom ${coupon.code}`,
              targetId: coupon.id,
            }
          : hasPromo
            ? {
                type: 'RAISE_PROMO_TO_SAFE_FLOOR',
                label:
                  safeBeforeCouponCents >= variant.priceCents
                    ? 'Remover promoção'
                    : `Subir promo p/ ${formatReaisSimple(safeBeforeCouponCents)}`,
                targetId: variant.id,
                suggestedCents:
                  safeBeforeCouponCents >= variant.priceCents ? 0 : safeBeforeCouponCents,
              }
            : {
                type: 'RAISE_PRICE_TO_SAFE_FLOOR',
                label: `Subir preço p/ ${formatReaisSimple(safeBeforeCouponCents)}`,
                targetId: variant.id,
                suggestedCents: safeBeforeCouponCents,
              },
      });
      }
    }

    // 5. Auditoria da Live Commerce (Destaque atual + Cenas do Storyboard)
    if (params.liveSession) {
      const liveChecks: {
        kind: 'GLOBAL' | 'SCENE';
        sceneId?: string;
        sceneTitle?: string;
        livePriceCents: number;
        discountPercent: number;
      }[] = [];

      if (params.liveSession.activeProductId === variant.productId) {
        const pct = Math.max(0, Math.min(90, params.liveSession.flashDiscountPercent || 0));
        const livePrice = Math.round(variant.priceCents * (1 - pct / 100));
        liveChecks.push({
          kind: 'GLOBAL',
          sceneTitle: 'Destaque Ativo da Live',
          livePriceCents: livePrice,
          discountPercent: pct,
        });
      }

      for (const scene of params.liveSession.storyboard || []) {
        if (scene.productId !== variant.productId) continue;
        if (scene.variantId && scene.variantId !== variant.id) continue;
        const pct =
          scene.discountPercent !== undefined
            ? Math.max(0, Math.min(90, scene.discountPercent))
            : params.liveSession.flashDiscountPercent || 0;
        const livePrice =
          scene.customLivePriceCents && scene.customLivePriceCents > 0
            ? scene.customLivePriceCents
            : Math.round(variant.priceCents * (1 - pct / 100));
        liveChecks.push({
          kind: 'SCENE',
          sceneId: scene.id,
          sceneTitle: scene.title,
          livePriceCents: livePrice,
          discountPercent: pct,
        });
      }

      for (const lc of liveChecks) {
        const liveEval = evaluateUnitPricingScenario({
          salePriceCents: lc.livePriceCents,
          costPriceCents: cost,
          minSalePriceCents: variant.minSalePriceCents,
          config,
          appliedDiscounts: ['LIVE_DISCOUNT'],
        });
        const safeMaxDiscountPct = Math.max(
          0,
          Math.floor(((variant.priceCents - liveEval.recommendedFloorCents) / variant.priceCents) * 100)
        );
        if (!isCouponScoped && liveEval.status !== 'OK') {
          const isNegative = liveEval.marginCents < 0;
          unhealthyVariantIds.add(variant.id);
          findings.push({
            id: `live:${lc.sceneId || 'active'}:${variant.id}`,
            severity: isNegative ? 'CRITICAL' : 'WARNING',
            isNegativeProfit: isNegative,
            protectedAtCheckout: false,
            scenario: 'LIVE_PRICE',
            scenarioLabel: lc.sceneId ? `Live Cena: ${lc.sceneTitle}` : 'Oferta Ao Vivo da Live',
            productId: variant.productId,
            productName: variant.productName,
            variantId: variant.id,
            sku: variant.sku,
            variantLabel,
            liveSceneId: lc.sceneId || null,
            liveSceneTitle: lc.sceneTitle || null,
            costPriceCents: cost,
            listPriceCents: variant.priceCents,
            promoPriceCents: variant.promoPriceCents,
            discountAmountCents: Math.max(0, variant.priceCents - lc.livePriceCents),
            finalPriceCents: lc.livePriceCents,
            gatewayFeeCents: liveEval.gatewayFeeCents,
            netRevenueCents: liveEval.netRevenueCents,
            profitCents: liveEval.marginCents,
            marginPercent: liveEval.marginPercent,
            absoluteFloorPriceCents: liveEval.absoluteFloorCents,
            safeFloorPriceCents: liveEval.recommendedFloorCents,
            reasons: liveEval.reasons,
            appliedDiscounts: liveEval.appliedDiscounts,
            explanation: isNegative
              ? `Na Live (${lc.sceneTitle || 'Atual'}), o desconto derruba o preço para ${formatReaisSimple(lc.livePriceCents)} e dá prejuízo de ${formatReaisSimple(Math.abs(liveEval.marginCents))} sobre o custo (${formatReaisSimple(cost)}).`
              : `Na Live (${lc.sceneTitle || 'Atual'}), o preço ${formatReaisSimple(lc.livePriceCents)} deixa margem de ${liveEval.marginPercent.toFixed(1)}% (< ${config.minMarginPercent}%).`,
            recommendedFix:
              lc.kind === 'SCENE' && lc.sceneId
                ? {
                    type: 'ADJUST_LIVE_SCENE',
                    label: `Ajustar cena p/ máx ${safeMaxDiscountPct}% OFF`,
                    targetId: lc.sceneId,
                    suggestedDiscountPercent: safeMaxDiscountPct,
                    suggestedCents: liveEval.recommendedFloorCents,
                  }
                : {
                    type: 'ADJUST_LIVE_GLOBAL_DISCOUNT',
                    label: `Reduzir desconto da Live p/ ${safeMaxDiscountPct}%`,
                    targetId: params.liveSession.id,
                    suggestedDiscountPercent: safeMaxDiscountPct,
                  },
          });
        }

        // Também testa Cupom com allowInLive ou global stack em cima do preço da Live
        for (const coupon of couponsToTest) {
          const allowLiveCoupon = coupon.allowInLive || config.allowCouponOnPromoByDefault;
          const unitDiscount = computeUnitCouponDiscount(lc.livePriceCents, coupon);
          const afterLiveCouponCents = Math.max(0, lc.livePriceCents - unitDiscount);
          const stackEval = evaluateUnitPricingScenario({
            salePriceCents: afterLiveCouponCents,
            costPriceCents: cost,
            minSalePriceCents: variant.minSalePriceCents,
            config,
            appliedDiscounts: ['LIVE_DISCOUNT', 'COUPON'],
          });
          if (!allowLiveCoupon) {
            if (stackEval.marginCents < 0) protectedByNoStackCount += 1;
            continue;
          }
          if (stackEval.status !== 'OK') {
            const isNegative = stackEval.marginCents < 0;
            unhealthyVariantIds.add(variant.id);
            dangerousCouponCounts.set(coupon.code, (dangerousCouponCounts.get(coupon.code) || 0) + 1);
            findings.push({
              id: `live-coupon:${lc.sceneId || 'active'}:${variant.id}:${coupon.id}`,
              severity: isNegative ? 'CRITICAL' : 'WARNING',
              isNegativeProfit: isNegative,
              protectedAtCheckout: config.blockNegativeMarginAtCheckout && isNegative,
              scenario: 'LIVE_PLUS_COUPON',
              scenarioLabel: `Live + Cupom ${coupon.code}`,
              productId: variant.productId,
              productName: variant.productName,
              variantId: variant.id,
              sku: variant.sku,
              variantLabel,
              couponId: coupon.id,
              couponCode: coupon.code,
              liveSceneId: lc.sceneId || null,
              liveSceneTitle: lc.sceneTitle || null,
              costPriceCents: cost,
              listPriceCents: variant.priceCents,
              promoPriceCents: variant.promoPriceCents,
              discountAmountCents: Math.max(0, variant.priceCents - afterLiveCouponCents),
              finalPriceCents: afterLiveCouponCents,
              gatewayFeeCents: stackEval.gatewayFeeCents,
              netRevenueCents: stackEval.netRevenueCents,
              profitCents: stackEval.marginCents,
              marginPercent: stackEval.marginPercent,
              absoluteFloorPriceCents: stackEval.absoluteFloorCents,
              safeFloorPriceCents: stackEval.recommendedFloorCents,
              reasons: stackEval.reasons,
              appliedDiscounts: stackEval.appliedDiscounts,
              explanation: `${lc.sceneTitle || 'Live'} (${formatReaisSimple(lc.livePriceCents)}) + Cupom ${coupon.code} cai para ${formatReaisSimple(afterLiveCouponCents)}, gerando ${isNegative ? `PREJUÍZO de ${formatReaisSimple(Math.abs(stackEval.marginCents))}` : `margem baixa de ${stackEval.marginPercent.toFixed(1)}%`}.`,
              recommendedFix: coupon.allowInLive
                ? {
                    type: 'DISABLE_COUPON_LIVE_STACKING',
                    label: `Bloquear ${coupon.code} na Live`,
                    targetId: coupon.id,
                  }
                : {
                    type: 'ADJUST_LIVE_SCENE',
                    label: `Ajustar desconto da Live p/ ${safeMaxDiscountPct}%`,
                    targetId: lc.sceneId || params.liveSession.id,
                    suggestedDiscountPercent: safeMaxDiscountPct,
                  },
            });
          }
        }
      }
    }
  }

  // Ordena críticos negativos primeiro, depois críticos, avisos, e sem custo por último
  const severityOrder: Record<AuditSeverity, number> = {
    CRITICAL: 0,
    WARNING: 1,
    MISSING_COST: 2,
  };
  findings.sort((a, b) => {
    if (a.isNegativeProfit !== b.isNegativeProfit) return a.isNegativeProfit ? -1 : 1;
    if (severityOrder[a.severity] !== severityOrder[b.severity]) {
      return severityOrder[a.severity] - severityOrder[b.severity];
    }
    return a.profitCents - b.profitCents;
  });

  const criticalCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  const negativeCount = findings.filter((f) => f.isNegativeProfit).length;
  const warningCount = findings.filter((f) => f.severity === 'WARNING').length;
  const missingCostCount = findings.filter((f) => f.severity === 'MISSING_COST').length;

  let mostDangerousCoupon: { code: string; affectedCount: number } | null = null;
  for (const [code, affectedCount] of dangerousCouponCounts.entries()) {
    if (!mostDangerousCoupon || affectedCount > mostDangerousCoupon.affectedCount) {
      mostDangerousCoupon = { code, affectedCount };
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    activeConfig: config,
    summary: {
      totalVariantsAudited: targetVariants.length,
      healthyCount: Math.max(0, targetVariants.length - unhealthyVariantIds.size),
      criticalCount,
      negativeCount,
      warningCount,
      missingCostCount,
      protectedByNoStackCount,
      mostDangerousCoupon,
    },
    findings,
  };
}

export interface CheckoutCouponAllocationItem {
  variantId: string;
  priceCents: number;
  promoPriceCents: number | null;
  liveUnitPriceCents?: number | null;
  isLiveOffer?: boolean;
  costPriceCents: number | null;
  minSalePriceCents?: number | null;
  quantity: number;
}

export interface CheckoutCouponAllocationResult {
  valid: boolean;
  discountCents: number;
  eligibleSubtotalCents: number;
  totalSubtotalCents: number;
  cappedByCostGuard: boolean;
  excludedPromoItemsCount: number;
  excludedLiveItemsCount: number;
  warningMessage?: string;
  rejectedReason?: string;
}

export function computeCouponCheckoutAllocation(params: {
  items?: CheckoutCouponAllocationItem[];
  fallbackSubtotalCents?: number;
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
  config?: Partial<PricingProtectionConfig> | null;
}): CheckoutCouponAllocationResult {
  const config = normalizePricingProtection(params.config);
  const coupon = params.coupon;

  if (!params.items || params.items.length === 0) {
    const subtotal = Math.max(0, params.fallbackSubtotalCents || 0);
    if (subtotal < coupon.minOrderCents) {
      return {
        valid: false,
        discountCents: 0,
        eligibleSubtotalCents: subtotal,
        totalSubtotalCents: subtotal,
        cappedByCostGuard: false,
        excludedPromoItemsCount: 0,
        excludedLiveItemsCount: 0,
        rejectedReason: `Este cupom exige pedido mínimo de ${formatReaisSimple(coupon.minOrderCents)}.`,
      };
    }
    let discountCents =
      coupon.discountType === 'PERCENT'
        ? Math.round((subtotal * coupon.discountValue) / 100)
        : Math.min(subtotal, coupon.discountValue);
    if (coupon.discountType === 'PERCENT' && coupon.maxDiscountCents) {
      discountCents = Math.min(discountCents, coupon.maxDiscountCents);
    }
    return {
      valid: true,
      discountCents,
      eligibleSubtotalCents: subtotal,
      totalSubtotalCents: subtotal,
      cappedByCostGuard: false,
      excludedPromoItemsCount: 0,
      excludedLiveItemsCount: 0,
    };
  }

  let totalSubtotalCents = 0;
  let eligibleSubtotalCents = 0;
  let minSafeEligibleSubtotalCents = 0;
  let excludedPromoItemsCount = 0;
  let excludedLiveItemsCount = 0;

  const allowOnPromo = config.allowCouponOnPromoByDefault || coupon.allowWithPromo;
  const allowOnLive = Boolean(coupon.allowInLive) || config.allowCouponOnPromoByDefault;

  for (const item of params.items) {
    const qty = Math.max(1, item.quantity);
    const hasLiveDiscount =
      Boolean(item.isLiveOffer) &&
      item.liveUnitPriceCents !== null &&
      item.liveUnitPriceCents !== undefined &&
      item.liveUnitPriceCents > 0 &&
      item.liveUnitPriceCents < item.priceCents;

    // Regra de precedência: Preço base -> Preço Live OU Preço Promocional (não acumulam entre si)
    const hasPromo =
      !hasLiveDiscount &&
      item.promoPriceCents !== null &&
      item.promoPriceCents > 0 &&
      item.promoPriceCents < item.priceCents;

    const unitPrice = hasLiveDiscount
      ? item.liveUnitPriceCents!
      : hasPromo
        ? item.promoPriceCents!
        : item.priceCents;
    const lineTotal = unitPrice * qty;
    totalSubtotalCents += lineTotal;

    if (hasLiveDiscount && !allowOnLive) {
      excludedLiveItemsCount += qty;
      continue;
    }

    if (hasPromo && !allowOnPromo) {
      excludedPromoItemsCount += qty;
      continue;
    }

    eligibleSubtotalCents += lineTotal;
    if (item.costPriceCents && item.costPriceCents > 0) {
      const calc = computeNetMargin(
        unitPrice,
        item.costPriceCents,
        config,
        item.minSalePriceCents
      );
      minSafeEligibleSubtotalCents += Math.min(unitPrice, calc.breakEvenPriceCents) * qty;
    } else if (item.minSalePriceCents && item.minSalePriceCents > 0) {
      minSafeEligibleSubtotalCents += Math.min(unitPrice, item.minSalePriceCents) * qty;
    }
  }

  if (totalSubtotalCents < coupon.minOrderCents) {
    return {
      valid: false,
      discountCents: 0,
      eligibleSubtotalCents,
      totalSubtotalCents,
      cappedByCostGuard: false,
      excludedPromoItemsCount,
      excludedLiveItemsCount,
      rejectedReason: `Este cupom exige pedido mínimo de ${formatReaisSimple(coupon.minOrderCents)}.`,
    };
  }

  if (eligibleSubtotalCents <= 0) {
    const reason =
      excludedLiveItemsCount > 0 && excludedPromoItemsCount === 0
        ? `O cupom ${coupon.code} não acumula com ofertas da Live Commerce.`
        : `O cupom ${coupon.code} não acumula com produtos que já estão em promoção ou na Live.`;
    return {
      valid: false,
      discountCents: 0,
      eligibleSubtotalCents: 0,
      totalSubtotalCents,
      cappedByCostGuard: false,
      excludedPromoItemsCount,
      excludedLiveItemsCount,
      rejectedReason: reason,
    };
  }

  let discountCents =
    coupon.discountType === 'PERCENT'
      ? Math.round((eligibleSubtotalCents * coupon.discountValue) / 100)
      : Math.min(eligibleSubtotalCents, coupon.discountValue);

  if (coupon.discountType === 'PERCENT' && coupon.maxDiscountCents) {
    discountCents = Math.min(discountCents, coupon.maxDiscountCents);
  }

  let cappedByCostGuard = false;
  if (config.blockNegativeMarginAtCheckout && minSafeEligibleSubtotalCents > 0) {
    const maxAllowedDiscount = Math.max(0, eligibleSubtotalCents - minSafeEligibleSubtotalCents);
    if (discountCents > maxAllowedDiscount) {
      discountCents = maxAllowedDiscount;
      cappedByCostGuard = true;
    }
  }

  if (discountCents <= 0 && cappedByCostGuard) {
    return {
      valid: false,
      discountCents: 0,
      eligibleSubtotalCents,
      totalSubtotalCents,
      cappedByCostGuard: true,
      excludedPromoItemsCount,
      excludedLiveItemsCount,
      rejectedReason: `Desconto bloqueado pela trava de segurança: os itens já estão no limite do custo.`,
    };
  }

  let warningMessage: string | undefined;
  if ((excludedPromoItemsCount > 0 || excludedLiveItemsCount > 0) && cappedByCostGuard) {
    warningMessage = `Cupom aplicado apenas nos itens elegíveis e limitado ao piso absoluto de custo (${formatReaisSimple(discountCents)} OFF).`;
  } else if (excludedLiveItemsCount > 0) {
    warningMessage = `Cupom aplicado somente nos itens fora da oferta da Live (${formatReaisSimple(discountCents)} OFF).`;
  } else if (excludedPromoItemsCount > 0) {
    warningMessage = `Cupom aplicado somente nos itens fora da promoção (${formatReaisSimple(discountCents)} OFF).`;
  } else if (cappedByCostGuard) {
    warningMessage = `Desconto ajustado pela trava de piso absoluto (${formatReaisSimple(discountCents)} OFF).`;
  }

  return {
    valid: true,
    discountCents,
    eligibleSubtotalCents,
    totalSubtotalCents,
    cappedByCostGuard,
    excludedPromoItemsCount,
    excludedLiveItemsCount,
    warningMessage,
  };
}
