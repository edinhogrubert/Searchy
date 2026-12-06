import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db, AppTx } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { AppError } from '../../shared/domain/result.ts';
import {
  normalizePricingProtection,
  PricingAuditFinding,
  PricingAuditReport,
  PricingProtectionConfig,
} from '../../shared/domain/pricingAudit.ts';
import {
  DbLike,
  executePricingAuditBatched,
  getPricingProtectionConfig,
} from './pricingGuard.service.ts';

export { getPricingProtectionConfig };

export async function updatePricingProtectionConfig(
  updates: Partial<PricingProtectionConfig>,
  actorId?: string | null,
  ipAddress?: string | null
): Promise<PricingProtectionConfig> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(schema.storeSettings)
      .where(eq(schema.storeSettings.id, 'settings-main'))
      .limit(1);

    if (!row) {
      throw AppError.notFound('StoreSettings', 'settings-main');
    }

    const previous = normalizePricingProtection(row.config?.pricingProtection);
    const merged = normalizePricingProtection({
      ...previous,
      ...updates,
    });

    const nextConfig: schema.StoreSettingsConfig = {
      ...row.config,
      pricingProtection: merged,
    };

    await tx
      .update(schema.storeSettings)
      .set({ config: nextConfig, updatedAt: new Date() })
      .where(eq(schema.storeSettings.id, 'settings-main'));

    await tx.insert(schema.auditLogs).values({
      id: `audit-${crypto.randomUUID().slice(0, 12)}`,
      actorId: actorId || null,
      action: 'PRICING_PROTECTION_UPDATED',
      entityType: 'StoreSettings',
      entityId: 'settings-main',
      oldValue: previous,
      newValue: merged,
      ipAddress: ipAddress || null,
      createdAt: new Date(),
    });

    return merged;
  });
}

export async function executePricingAudit(
  options?: {
    filterProductId?: string;
    filterCouponId?: string;
    filterLiveOnly?: boolean;
    configOverride?: Partial<PricingProtectionConfig>;
  },
  conn: DbLike = db
): Promise<PricingAuditReport> {
  return executePricingAuditBatched(options, conn);
}

export async function runPreAuditGuard(
  conn: DbLike,
  options?: {
    filterProductId?: string;
    filterCouponId?: string;
    filterLiveOnly?: boolean;
  }
): Promise<{
  config: PricingProtectionConfig;
  report: PricingAuditReport | null;
}> {
  const config = await getPricingProtectionConfig(conn);
  if (!config.autoPreAuditOnSave) {
    return { config, report: null };
  }

  const report = await executePricingAudit(options, conn);
  if (config.blockSaveOnNegativeMargin && report.summary.negativeCount > 0) {
    const firstNeg = report.findings.find((f) => f.isNegativeProfit);
    throw AppError.validation(
      `Bloqueado pela Pré-Auditoria de Margem: ${report.summary.negativeCount} cenário(s) ficaram NEGATIVOS. ${firstNeg ? `${firstNeg.productName} (${firstNeg.sku}): ${firstNeg.explanation}` : ''}`
    );
  }

  return { config, report };
}

async function applySingleFindingFixInTx(
  tx: AppTx,
  finding: PricingAuditFinding
): Promise<boolean> {
  const fix = finding.recommendedFix;
  if (!fix || fix.type === 'NONE') return false;

  if (fix.type === 'DISABLE_COUPON_STACKING' && fix.targetId) {
    await tx
      .update(schema.coupons)
      .set({ allowWithPromo: false })
      .where(eq(schema.coupons.id, fix.targetId));
    return true;
  }

  if (fix.type === 'DISABLE_COUPON_LIVE_STACKING' && fix.targetId) {
    await tx
      .update(schema.coupons)
      .set({ allowInLive: false })
      .where(eq(schema.coupons.id, fix.targetId));
    return true;
  }

  if (fix.type === 'RAISE_PROMO_TO_SAFE_FLOOR' && fix.targetId) {
    const nextPromo =
      fix.suggestedCents && fix.suggestedCents > 0 ? Math.round(fix.suggestedCents) : null;
    await tx
      .update(schema.productVariants)
      .set({ promoPriceCents: nextPromo })
      .where(eq(schema.productVariants.id, fix.targetId));
    return true;
  }

  if (fix.type === 'RAISE_PRICE_TO_SAFE_FLOOR' && fix.targetId && fix.suggestedCents) {
    await tx
      .update(schema.productVariants)
      .set({ priceCents: Math.round(fix.suggestedCents) })
      .where(eq(schema.productVariants.id, fix.targetId));
    return true;
  }

  if (fix.type === 'ADJUST_LIVE_SCENE' && fix.targetId) {
    const [liveRow] = await tx
      .select()
      .from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, 'live-main-1'))
      .limit(1);
    if (!liveRow) return false;
    const storyboard = Array.isArray(liveRow.storyboard) ? liveRow.storyboard : [];
    const nextPct = Math.max(0, Math.min(90, fix.suggestedDiscountPercent ?? 10));
    const nextBoard = storyboard.map((scene) =>
      scene.id === fix.targetId
        ? { ...scene, discountPercent: nextPct, customLivePriceCents: null }
        : scene
    );
    await tx
      .update(schema.liveSessions)
      .set({ storyboard: nextBoard, updatedAt: new Date() })
      .where(eq(schema.liveSessions.id, 'live-main-1'));
    return true;
  }

  if (fix.type === 'ADJUST_LIVE_GLOBAL_DISCOUNT') {
    const nextPct = Math.max(0, Math.min(90, fix.suggestedDiscountPercent ?? 10));
    await tx
      .update(schema.liveSessions)
      .set({ flashDiscountPercent: nextPct, updatedAt: new Date() })
      .where(eq(schema.liveSessions.id, 'live-main-1'));
    return true;
  }

  return false;
}

export async function applyPricingAuditAutoFix(params: {
  mode: 'SINGLE' | 'BATCH_NEGATIVE' | 'BATCH_ALL';
  findingId?: string;
  disableGlobalStackingIfNeeded?: boolean;
  actorId?: string | null;
  ipAddress?: string | null;
}): Promise<{
  appliedCount: number;
  liveUpdated: boolean;
  reportAfter: PricingAuditReport;
}> {
  const result = await db.transaction(async (tx) => {
    const beforeReport = await executePricingAudit(undefined, tx);
    let appliedCount = 0;
    let liveUpdated = false;

    if (params.mode === 'SINGLE') {
      const target = beforeReport.findings.find((f) => f.id === params.findingId);
      if (!target) {
        throw AppError.notFound('PricingAuditFinding', params.findingId || 'unknown');
      }

      // Se o acúmulo global está ligado e o problema é Promo+Cupom, também permite desligar globalmente se solicitado
      if (
        params.disableGlobalStackingIfNeeded &&
        beforeReport.activeConfig.allowCouponOnPromoByDefault &&
        (target.scenario === 'PROMO_PLUS_COUPON' || target.scenario === 'LIVE_PLUS_COUPON')
      ) {
        const [settingsRow] = await tx
          .select()
          .from(schema.storeSettings)
          .where(eq(schema.storeSettings.id, 'settings-main'))
          .limit(1);
        if (settingsRow) {
          const nextPP = normalizePricingProtection({
            ...settingsRow.config.pricingProtection,
            allowCouponOnPromoByDefault: false,
          });
          await tx
            .update(schema.storeSettings)
            .set({
              config: { ...settingsRow.config, pricingProtection: nextPP },
              updatedAt: new Date(),
            })
            .where(eq(schema.storeSettings.id, 'settings-main'));
          appliedCount += 1;
        }
      }

      const applied = await applySingleFindingFixInTx(tx, target);
      if (applied) {
        appliedCount += 1;
        if (
          target.recommendedFix.type === 'ADJUST_LIVE_SCENE' ||
          target.recommendedFix.type === 'ADJUST_LIVE_GLOBAL_DISCOUNT'
        ) {
          liveUpdated = true;
        }
      }
    } else {
      const onlyNegative = params.mode === 'BATCH_NEGATIVE';
      const candidates = beforeReport.findings.filter((f) =>
        onlyNegative
          ? f.isNegativeProfit
          : f.severity === 'CRITICAL' || f.severity === 'WARNING'
      );

      // Passo 1: se o acúmulo global está ativo e há cenários negativos por empilhamento, desativa o acúmulo global se autorizado
      if (
        params.disableGlobalStackingIfNeeded &&
        beforeReport.activeConfig.allowCouponOnPromoByDefault &&
        candidates.some(
          (f) => f.scenario === 'PROMO_PLUS_COUPON' || f.scenario === 'LIVE_PLUS_COUPON'
        )
      ) {
        const [settingsRow] = await tx
          .select()
          .from(schema.storeSettings)
          .where(eq(schema.storeSettings.id, 'settings-main'))
          .limit(1);
        if (settingsRow) {
          const nextPP = normalizePricingProtection({
            ...settingsRow.config.pricingProtection,
            allowCouponOnPromoByDefault: false,
          });
          await tx
            .update(schema.storeSettings)
            .set({
              config: { ...settingsRow.config, pricingProtection: nextPP },
              updatedAt: new Date(),
            })
            .where(eq(schema.storeSettings.id, 'settings-main'));
          appliedCount += 1;
        }
      }

      // Passo 2: desativa empilhamentos individuais de cupons antes de subir preços
      const processedCoupons = new Set<string>();
      for (const f of candidates) {
        if (
          (f.recommendedFix.type === 'DISABLE_COUPON_STACKING' ||
            f.recommendedFix.type === 'DISABLE_COUPON_LIVE_STACKING') &&
          f.recommendedFix.targetId
        ) {
          const key = `${f.recommendedFix.type}:${f.recommendedFix.targetId}`;
          if (processedCoupons.has(key)) continue;
          processedCoupons.add(key);
          if (await applySingleFindingFixInTx(tx, f)) appliedCount += 1;
        }
      }

      // Passo 3: Re-audita após desativar empilhamento para só ajustar preços que realmente continuam com problema
      const midReport = await executePricingAudit(undefined, tx);
      const remaining = midReport.findings.filter((f) =>
        onlyNegative
          ? f.isNegativeProfit
          : f.severity === 'CRITICAL' || f.severity === 'WARNING'
      );

      // Para cada variante, escolhe o maior piso seguro sugerido entre os problemas restantes
      const bestPromoByVariant = new Map<string, PricingAuditFinding>();
      const bestPriceByVariant = new Map<string, PricingAuditFinding>();
      const otherFixes: PricingAuditFinding[] = [];

      for (const f of remaining) {
        if (f.recommendedFix.type === 'RAISE_PROMO_TO_SAFE_FLOOR') {
          const prev = bestPromoByVariant.get(f.variantId);
          const sug = f.recommendedFix.suggestedCents ?? 0;
          const prevSug = prev?.recommendedFix.suggestedCents ?? 0;
          if (!prev || sug === 0 || (prevSug > 0 && sug > prevSug)) {
            bestPromoByVariant.set(f.variantId, f);
          }
        } else if (f.recommendedFix.type === 'RAISE_PRICE_TO_SAFE_FLOOR') {
          const prev = bestPriceByVariant.get(f.variantId);
          if (
            !prev ||
            (f.recommendedFix.suggestedCents ?? 0) > (prev.recommendedFix.suggestedCents ?? 0)
          ) {
            bestPriceByVariant.set(f.variantId, f);
          }
        } else if (f.recommendedFix.type !== 'NONE') {
          otherFixes.push(f);
        }
      }

      for (const f of bestPriceByVariant.values()) {
        if (await applySingleFindingFixInTx(tx, f)) appliedCount += 1;
      }
      for (const f of bestPromoByVariant.values()) {
        if (await applySingleFindingFixInTx(tx, f)) appliedCount += 1;
      }
      const seenLiveTargets = new Set<string>();
      for (const f of otherFixes) {
        const key = `${f.recommendedFix.type}:${f.recommendedFix.targetId || ''}`;
        if (seenLiveTargets.has(key)) continue;
        seenLiveTargets.add(key);
        if (await applySingleFindingFixInTx(tx, f)) {
          appliedCount += 1;
          if (
            f.recommendedFix.type === 'ADJUST_LIVE_SCENE' ||
            f.recommendedFix.type === 'ADJUST_LIVE_GLOBAL_DISCOUNT'
          ) {
            liveUpdated = true;
          }
        }
      }
    }

    const reportAfter = await executePricingAudit(undefined, tx);

    await tx.insert(schema.auditLogs).values({
      id: `audit-${crypto.randomUUID().slice(0, 12)}`,
      actorId: params.actorId || null,
      action: 'PRICING_AUDIT_FIX_APPLIED',
      entityType: 'PricingAudit',
      entityId: params.findingId || params.mode,
      oldValue: {
        negativeBefore: beforeReport.summary.negativeCount,
        warningBefore: beforeReport.summary.warningCount,
      },
      newValue: {
        appliedCount,
        negativeAfter: reportAfter.summary.negativeCount,
        warningAfter: reportAfter.summary.warningCount,
      },
      ipAddress: params.ipAddress || null,
      createdAt: new Date(),
    });

    return { appliedCount, liveUpdated, reportAfter };
  });

  return result;
}
