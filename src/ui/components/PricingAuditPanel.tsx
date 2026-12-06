import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Wrench,
  AlertTriangle,
  Search,
  Edit3,
  Check,
  X,
  Ticket,
  Radio,
  DollarSign,
  Sliders,
} from 'lucide-react';
import { formatBRL } from '../../shared/domain/money.ts';
import {
  PricingAuditFinding,
  PricingAuditReport,
  PricingProtectionConfig,
} from '../types.ts';
import { DEFAULT_PRICING_PROTECTION } from '../../shared/domain/pricingAudit.ts';

interface PricingAuditPanelProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  canEditCatalog: boolean;
  showNotification: (text: string, type?: 'success' | 'error') => void;
  onReportChange?: (report: PricingAuditReport) => void;
  onCatalogMutated?: () => void;
  onEditProductById?: (productId: string) => void;
}

type AuditFilter = 'ALL' | 'NEGATIVE' | 'WARNING' | 'MISSING_COST' | 'LIVE' | 'COUPON';

export const PricingAuditPanel: React.FC<PricingAuditPanelProps> = ({
  authFetch,
  canEditCatalog,
  showNotification,
  onReportChange,
  onCatalogMutated,
  onEditProductById,
}) => {
  const [report, setReport] = useState<PricingAuditReport | null>(null);
  const [config, setConfig] = useState<PricingProtectionConfig>(DEFAULT_PRICING_PROTECTION);
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [fixingKey, setFixingKey] = useState<string | null>(null);

  const [filter, setFilter] = useState<AuditFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Edição rápida inline de custo/preço da variante direto no relatório
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [inlineCostReais, setInlineCostReais] = useState<string>('');
  const [inlinePriceReais, setInlinePriceReais] = useState<string>('');
  const [inlinePromoReais, setInlinePromoReais] = useState<string>('');
  const [savingInlineVariant, setSavingInlineVariant] = useState(false);

  const loadAuditReport = useCallback(
    async (explicitTrigger = false) => {
      setLoading(true);
      try {
        const res = await authFetch(
          explicitTrigger ? '/api/v1/admin/pricing-audit/run' : '/api/v1/admin/pricing-audit',
          { method: explicitTrigger ? 'POST' : 'GET' }
        );
        const data = await res.json();
        if (data.success && data.data) {
          setReport(data.data);
          setConfig(data.data.activeConfig);
          onReportChange?.(data.data);
          if (explicitTrigger) {
            const neg = data.data.summary.negativeCount;
            showNotification(
              neg > 0
                ? `Auditoria concluída: ${neg} cenário(s) NEGATIVO(S) encontrado(s)!`
                : 'Auditoria concluída: nenhum produto em prejuízo negativo.',
              neg > 0 ? 'error' : 'success'
            );
          }
        } else {
          showNotification(data.error?.message || 'Erro ao executar auditoria.', 'error');
        }
      } catch {
        showNotification('Falha de conexão ao executar auditoria.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [authFetch, onReportChange, showNotification]
  );

  useEffect(() => {
    void loadAuditReport(false);
  }, [loadAuditReport]);

  const handleToggleConfigFlag = async (patch: Partial<PricingProtectionConfig>) => {
    if (!canEditCatalog) return;
    const optimistic = { ...config, ...patch };
    setConfig(optimistic);
    setSavingConfig(true);
    try {
      const res = await authFetch('/api/v1/admin/pricing-audit/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(optimistic),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setConfig(data.data.config);
        setReport(data.data.report);
        onReportChange?.(data.data.report);
        showNotification('Regra de auditoria atualizada e relatório recalculado.');
      } else {
        showNotification(data.error?.message || 'Erro ao salvar regra.', 'error');
      }
    } catch {
      showNotification('Erro ao salvar regra de auditoria.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApplyFix = async (
    mode: 'SINGLE' | 'BATCH_NEGATIVE' | 'BATCH_ALL',
    findingId?: string
  ) => {
    if (!canEditCatalog) return;
    const key = findingId || mode;
    setFixingKey(key);
    try {
      const res = await authFetch('/api/v1/admin/pricing-audit/fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          findingId,
          disableGlobalStackingIfNeeded: true,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setReport(data.data.report);
        setConfig(data.data.report.activeConfig);
        onReportChange?.(data.data.report);
        onCatalogMutated?.();
        showNotification(
          `${data.data.appliedCount} ajuste(s) aplicado(s)! Negativos restantes: ${data.data.report.summary.negativeCount}.`
        );
      } else {
        showNotification(data.error?.message || 'Não foi possível aplicar correção.', 'error');
      }
    } catch {
      showNotification('Erro ao aplicar correção automática.', 'error');
    } finally {
      setFixingKey(null);
    }
  };

  const startInlineVariantEdit = (f: PricingAuditFinding) => {
    setEditingVariantId(f.variantId);
    setInlineCostReais(f.costPriceCents ? (f.costPriceCents / 100).toFixed(2) : '');
    setInlinePriceReais((f.listPriceCents / 100).toFixed(2));
    setInlinePromoReais(f.promoPriceCents ? (f.promoPriceCents / 100).toFixed(2) : '');
  };

  const saveInlineVariantPricing = async (variantId: string) => {
    setSavingInlineVariant(true);
    try {
      const costCents = inlineCostReais.trim()
        ? Math.round(Number(inlineCostReais.replace(',', '.')) * 100)
        : null;
      const priceCents = Math.round(Number(inlinePriceReais.replace(',', '.')) * 100);
      const promoCents = inlinePromoReais.trim()
        ? Math.round(Number(inlinePromoReais.replace(',', '.')) * 100)
        : null;

      const res = await authFetch(`/api/v1/admin/variants/${variantId}/pricing`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          costPriceCents: costCents,
          priceCents: Number.isFinite(priceCents) ? priceCents : undefined,
          promoPriceCents: promoCents,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setEditingVariantId(null);
        await loadAuditReport(false);
        onCatalogMutated?.();
        showNotification('Custo e preços do SKU atualizados!');
      } else {
        showNotification(data.error?.message || 'Erro ao atualizar SKU.', 'error');
      }
    } catch {
      showNotification('Erro ao atualizar preço do SKU.', 'error');
    } finally {
      setSavingInlineVariant(false);
    }
  };

  const findings = report?.findings || [];
  const filteredFindings = findings.filter((f) => {
    if (filter === 'NEGATIVE' && !f.isNegativeProfit) return false;
    if (filter === 'WARNING' && f.severity !== 'WARNING') return false;
    if (filter === 'MISSING_COST' && f.severity !== 'MISSING_COST') return false;
    if (
      filter === 'LIVE' &&
      f.scenario !== 'LIVE_PRICE' &&
      f.scenario !== 'LIVE_PLUS_COUPON'
    )
      return false;
    if (
      filter === 'COUPON' &&
      f.scenario !== 'PROMO_PLUS_COUPON' &&
      f.scenario !== 'FULL_PLUS_COUPON' &&
      f.scenario !== 'LIVE_PLUS_COUPON'
    )
      return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const hay = `${f.productName} ${f.sku} ${f.variantLabel} ${f.couponCode || ''} ${f.scenarioLabel}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const summary = report?.summary;

  return (
    <div className="space-y-5">
      {/* Cabeçalho & Botão de Auditoria de Segurança */}
      <div className="bg-white p-5 border border-zinc-200 rounded-xs shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-red-600" />
            <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">
              Auditoria de Preços, Custo &amp; Prejuízo
            </h3>
            {report && (
              <span className="text-[10px] font-mono bg-zinc-100 text-zinc-600 px-2 py-0.5 rounded-xs">
                Atualizado {new Date(report.generatedAt).toLocaleTimeString('pt-BR')}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-600 max-w-2xl">
            Cruza automaticamente <strong>Preço de Compra × Promoção × Todos os Cupons Ativos × Preços da Live</strong>.
            Mesmo com travas ativadas nos checkboxes abaixo, o relatório sempre alerta qualquer combinação negativa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadAuditReport(true)}
            className="px-4 py-2.5 bg-zinc-950 hover:bg-black text-white text-xs font-bold uppercase tracking-wider rounded-xs flex items-center gap-2 cursor-pointer shadow-xs disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Executar Auditoria de Segurança</span>
          </button>

          {canEditCatalog && summary && summary.negativeCount > 0 && (
            <button
              type="button"
              disabled={fixingKey !== null}
              onClick={() => handleApplyFix('BATCH_NEGATIVE')}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wider rounded-xs flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
            >
              <Wrench className="w-4 h-4" />
              <span>
                {fixingKey === 'BATCH_NEGATIVE'
                  ? 'Corrigindo...'
                  : `Arrumar Negativos (${summary.negativeCount})`}
              </span>
            </button>
          )}

          {canEditCatalog &&
            summary &&
            summary.negativeCount === 0 &&
            summary.warningCount > 0 && (
              <button
                type="button"
                disabled={fixingKey !== null}
                onClick={() => handleApplyFix('BATCH_ALL')}
                className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider rounded-xs flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
              >
                <Wrench className="w-4 h-4" />
                <span>Otimizar Margem Baixa ({summary.warningCount})</span>
              </button>
            )}
        </div>
      </div>

      {/* Placar Resumo */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setFilter('NEGATIVE')}
            className={`text-left p-4 border rounded-xs shadow-xs cursor-pointer transition-all ${
              summary.negativeCount > 0
                ? 'bg-red-50 border-red-300 hover:border-red-500'
                : 'bg-white border-zinc-200 hover:border-zinc-400'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                Negativos (Prejuízo)
              </span>
              <ShieldAlert className="w-4 h-4 text-red-600" />
            </div>
            <p className="text-2xl font-black font-mono text-red-700 mt-1">
              {summary.negativeCount}
            </p>
            <p className="text-[11px] text-red-800/80 mt-0.5">
              Venda final menor que o custo
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('WARNING')}
            className="text-left p-4 bg-amber-50/70 border border-amber-200 hover:border-amber-400 rounded-xs shadow-xs cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                Margem Abaixo de {config.minMarginPercent}%
              </span>
              <AlertTriangle className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-black font-mono text-amber-800 mt-1">
              {summary.warningCount}
            </p>
            <p className="text-[11px] text-amber-900/80 mt-0.5">
              Lucro baixo ou abaixo do piso
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('MISSING_COST')}
            className="text-left p-4 bg-white border border-zinc-200 hover:border-zinc-400 rounded-xs shadow-xs cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                SKUs Sem Custo
              </span>
              <DollarSign className="w-4 h-4 text-zinc-500" />
            </div>
            <p className="text-2xl font-black font-mono text-zinc-900 mt-1">
              {summary.missingCostCount}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Sem preço de compra informado
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className="text-left p-4 bg-emerald-50/60 border border-emerald-200 hover:border-emerald-400 rounded-xs shadow-xs cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                SKUs Saudáveis
              </span>
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-black font-mono text-emerald-800 mt-1">
              {summary.healthyCount}
              <span className="text-xs font-normal text-emerald-700 ml-1">
                / {summary.totalVariantsAudited}
              </span>
            </p>
            <p className="text-[11px] text-emerald-900/80 mt-0.5">
              {summary.protectedByNoStackCount > 0
                ? `${summary.protectedByNoStackCount} bloqueado(s) pela trava não-acúmulo`
                : 'Todos os cenários positivos'}
            </p>
          </button>
        </div>
      )}

      {/* Painel de Checkboxes & Regras de Negócio */}
      <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-zinc-800" />
            <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
              Regras de Negócio &amp; Proteções (Checkboxes)
            </h4>
          </div>
          {savingConfig && (
            <span className="text-[11px] text-amber-700 font-bold">Salvando regra...</span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <label className="flex items-start gap-2.5 p-3 border border-zinc-200 rounded-xs hover:bg-zinc-50 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEditCatalog || savingConfig}
              checked={config.autoPreAuditOnSave}
              onChange={(e) => handleToggleConfigFlag({ autoPreAuditOnSave: e.target.checked })}
              className="mt-0.5 rounded-xs"
            />
            <div>
              <span className="block text-xs font-bold text-zinc-900">
                Pré-Auditoria automática a cada modificação
              </span>
              <span className="block text-[11px] text-zinc-500">
                Analisa margem e possíveis prejuízos instantaneamente ao salvar produto, cupom ou Live.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 border border-zinc-200 rounded-xs hover:bg-zinc-50 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEditCatalog || savingConfig}
              checked={config.blockNegativeMarginAtCheckout}
              onChange={(e) =>
                handleToggleConfigFlag({ blockNegativeMarginAtCheckout: e.target.checked })
              }
              className="mt-0.5 rounded-xs"
            />
            <div>
              <span className="block text-xs font-bold text-zinc-900">
                Trava de Segurança no Checkout (não vender abaixo do custo)
              </span>
              <span className="block text-[11px] text-zinc-500">
                Se marcado, o checkout limita o cupom ao piso de custo. Mesmo marcado, o relatório abaixo continua alertando os negativos.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 border border-zinc-200 rounded-xs hover:bg-zinc-50 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEditCatalog || savingConfig}
              checked={config.allowCouponOnPromoByDefault}
              onChange={(e) =>
                handleToggleConfigFlag({ allowCouponOnPromoByDefault: e.target.checked })
              }
              className="mt-0.5 rounded-xs"
            />
            <div>
              <span className="block text-xs font-bold text-zinc-900">
                Permitir acúmulo global de cupom sobre produtos em promoção
              </span>
              <span className="block text-[11px] text-zinc-500">
                Desmarcado = cupom só acumula se ativado individualmente. Marcado = libera empilhamento geral e alerta os negativos aqui.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 border border-zinc-200 rounded-xs hover:bg-zinc-50 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEditCatalog || savingConfig}
              checked={config.blockSaveOnNegativeMargin}
              onChange={(e) =>
                handleToggleConfigFlag({ blockSaveOnNegativeMargin: e.target.checked })
              }
              className="mt-0.5 rounded-xs"
            />
            <div>
              <span className="block text-xs font-bold text-zinc-900">
                Bloquear salvamento se a Pré-Auditoria detectar prejuízo
              </span>
              <span className="block text-[11px] text-zinc-500">
                Marcado = impede salvar preço/cupom negativo. Desmarcado = permite salvar com alerta imediato para corrigir no relatório.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-2.5 p-3 border border-zinc-200 rounded-xs hover:bg-zinc-50 cursor-pointer">
            <input
              type="checkbox"
              disabled={!canEditCatalog || savingConfig}
              checked={config.includeGatewayFeeInCost}
              onChange={(e) =>
                handleToggleConfigFlag({ includeGatewayFeeInCost: e.target.checked })
              }
              className="mt-0.5 rounded-xs"
            />
            <div className="flex-1">
              <span className="block text-xs font-bold text-zinc-900">
                Descontar taxa média de cartão/gateway no lucro líquido
              </span>
              <span className="block text-[11px] text-zinc-500">
                Considera a taxa sobre a venda final antes de comparar com o preço de compra.
              </span>
            </div>
          </label>

          <div className="p-3 border border-zinc-200 rounded-xs grid grid-cols-3 gap-2.5 bg-zinc-50/50">
            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Margem Mín. (%)
              </label>
              <input
                type="number"
                min={0}
                max={80}
                step={0.5}
                disabled={!canEditCatalog || savingConfig}
                value={config.minMarginPercent}
                onChange={(e) => setConfig({ ...config, minMarginPercent: Number(e.target.value) })}
                onBlur={() =>
                  handleToggleConfigFlag({ minMarginPercent: config.minMarginPercent })
                }
                className="w-full p-1.5 border border-zinc-300 rounded-xs text-xs font-mono font-bold bg-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Taxa Gateway (%)
              </label>
              <input
                type="number"
                min={0}
                max={40}
                step={0.1}
                disabled={!canEditCatalog || savingConfig || !config.includeGatewayFeeInCost}
                value={config.gatewayFeePercent}
                onChange={(e) =>
                  setConfig({ ...config, gatewayFeePercent: Number(e.target.value) })
                }
                onBlur={() =>
                  handleToggleConfigFlag({ gatewayFeePercent: config.gatewayFeePercent })
                }
                className="w-full p-1.5 border border-zinc-300 rounded-xs text-xs font-mono font-bold bg-white disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-zinc-700 mb-1">
                Despesa Fixa (R$)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                disabled={!canEditCatalog || savingConfig}
                value={((config.fixedExpenseCents || 0) / 100).toString()}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    fixedExpenseCents: Math.max(0, Math.round(Number(e.target.value || 0) * 100)),
                  })
                }
                onBlur={() =>
                  handleToggleConfigFlag({ fixedExpenseCents: config.fixedExpenseCents || 0 })
                }
                className="w-full p-1.5 border border-zinc-300 rounded-xs text-xs font-mono font-bold bg-white"
              />
            </div>
          </div>
        </div>

        {summary?.mostDangerousCoupon && (
          <div className="bg-red-50 border border-red-200 px-3.5 py-2 rounded-xs flex items-center justify-between text-xs text-red-900">
            <div className="flex items-center gap-2">
              <Ticket className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                Cupom com maior impacto negativo no momento:{' '}
                <strong className="font-mono">{summary.mostDangerousCoupon.code}</strong>{' '}
                ({summary.mostDangerousCoupon.affectedCount} alerta(s) encontrado(s)).
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setFilter('COUPON');
                setSearchQuery(summary.mostDangerousCoupon!.code);
              }}
              className="text-[11px] font-bold underline cursor-pointer shrink-0"
            >
              Ver afetados
            </button>
          </div>
        )}
      </div>

      {/* Filtros & Busca do Relatório */}
      <div className="bg-white p-3.5 border border-zinc-200 rounded-xs shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'ALL', label: `Todos (${findings.length})` },
            { id: 'NEGATIVE', label: `Negativos (${summary?.negativeCount || 0})` },
            { id: 'WARNING', label: `Margem Baixa (${summary?.warningCount || 0})` },
            { id: 'COUPON', label: 'Com Cupom' },
            { id: 'LIVE', label: 'Live Commerce' },
            { id: 'MISSING_COST', label: `Sem Custo (${summary?.missingCostCount || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id as AuditFilter)}
              className={`px-3 py-1.5 text-xs font-bold rounded-xs cursor-pointer transition-colors ${
                filter === tab.id
                  ? 'bg-zinc-950 text-white'
                  : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar SKU, produto ou cupom..."
            className="w-full pl-8 pr-3 py-1.5 border border-zinc-300 rounded-xs text-xs"
          />
        </div>
      </div>

      {/* Lista de Alertas do Relatório */}
      <div className="space-y-2.5">
        {filteredFindings.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-xs p-10 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto" />
            <p className="text-sm font-bold text-zinc-900">
              Nenhum alerta encontrado para este filtro.
            </p>
            <p className="text-xs text-zinc-500">
              Todas as variantes auditadas neste recorte estão dentro da margem de segurança.
            </p>
          </div>
        ) : (
          filteredFindings.map((f) => {
            const isEditingHere = editingVariantId === f.variantId;
            return (
              <div
                key={f.id}
                className={`bg-white border rounded-xs p-4 shadow-xs transition-all ${
                  f.isNegativeProfit
                    ? 'border-red-300 bg-red-50/20'
                    : f.severity === 'WARNING'
                      ? 'border-amber-200'
                      : 'border-zinc-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {f.isNegativeProfit ? (
                        <span className="px-2 py-0.5 bg-red-600 text-white text-[10px] font-black uppercase rounded-xs">
                          NEGATIVO (PREJUÍZO)
                        </span>
                      ) : f.severity === 'WARNING' ? (
                        <span className="px-2 py-0.5 bg-amber-500 text-white text-[10px] font-black uppercase rounded-xs">
                          MARGEM BAIXA
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-zinc-200 text-zinc-700 text-[10px] font-black uppercase rounded-xs">
                          SEM CUSTO
                        </span>
                      )}

                      <span className="px-2 py-0.5 bg-zinc-100 text-zinc-800 text-[10px] font-bold rounded-xs flex items-center gap-1">
                        {f.scenario.startsWith('LIVE') ? (
                          <Radio className="w-3 h-3 text-rose-600" />
                        ) : f.couponCode ? (
                          <Ticket className="w-3 h-3 text-amber-700" />
                        ) : null}
                        {f.scenarioLabel}
                      </span>

                      {f.protectedAtCheckout && (
                        <span
                          className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-xs"
                          title="A trava do checkout impede fechar pedido abaixo do custo, mas o preço continua negativo na simulação."
                        >
                          Travado no Checkout
                        </span>
                      )}

                      <span className="text-[11px] font-mono text-zinc-500">{f.sku}</span>
                    </div>

                    <div>
                      <h5 className="text-sm font-bold text-zinc-950">
                        {f.productName}{' '}
                        <span className="text-xs font-medium text-zinc-500">
                          ({f.variantLabel})
                        </span>
                      </h5>
                      <p className="text-xs text-zinc-700 mt-0.5">{f.explanation}</p>
                    </div>

                    {f.costPriceCents !== null && (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono bg-zinc-50 border border-zinc-200 px-3 py-2 rounded-xs">
                        <span>
                          Compra: <strong>{formatBRL(f.costPriceCents)}</strong>
                        </span>
                        <span>
                          Cheio: <strong>{formatBRL(f.listPriceCents)}</strong>
                        </span>
                        {f.promoPriceCents && (
                          <span>
                            Promo: <strong>{formatBRL(f.promoPriceCents)}</strong>
                          </span>
                        )}
                        {f.discountAmountCents > 0 && (
                          <span className="text-red-700">
                            Desc. Total: <strong>-{formatBRL(f.discountAmountCents)}</strong>
                          </span>
                        )}
                        <span>
                          Venda Final: <strong>{formatBRL(f.finalPriceCents)}</strong>
                        </span>
                        {f.gatewayFeeCents > 0 && (
                          <span className="text-zinc-500">
                            Taxa: -{formatBRL(f.gatewayFeeCents)}
                          </span>
                        )}
                        {typeof f.absoluteFloorPriceCents === 'number' && (
                          <span className="text-zinc-600">
                            Piso Abs.: <strong>{formatBRL(f.absoluteFloorPriceCents)}</strong>
                          </span>
                        )}
                        <span className="text-zinc-600">
                          Piso Rec.: <strong>{formatBRL(f.safeFloorPriceCents)}</strong>
                        </span>
                        <span
                          className={`font-black ${
                            f.profitCents < 0 ? 'text-red-700' : 'text-amber-800'
                          }`}
                        >
                          Resultado: {f.profitCents < 0 ? '-' : '+'}
                          {formatBRL(Math.abs(f.profitCents))} ({f.marginPercent.toFixed(1)}%)
                        </span>
                      </div>
                    )}

                    {isEditingHere && (
                      <div className="mt-2 p-3 bg-zinc-100 border border-zinc-300 rounded-xs flex flex-wrap items-end gap-3">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-700 mb-0.5">
                            Custo Compra (R$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={inlineCostReais}
                            onChange={(e) => setInlineCostReais(e.target.value)}
                            className="w-28 p-1.5 border border-zinc-300 bg-white rounded-xs text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-700 mb-0.5">
                            Preço Cheio (R$)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={inlinePriceReais}
                            onChange={(e) => setInlinePriceReais(e.target.value)}
                            className="w-28 p-1.5 border border-zinc-300 bg-white rounded-xs text-xs font-mono font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-700 mb-0.5">
                            Promo (R$ opcional)
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            value={inlinePromoReais}
                            onChange={(e) => setInlinePromoReais(e.target.value)}
                            placeholder="Vazio = sem promo"
                            className="w-32 p-1.5 border border-zinc-300 bg-white rounded-xs text-xs font-mono"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={savingInlineVariant}
                          onClick={() => saveInlineVariantPricing(f.variantId)}
                          className="px-3 py-1.5 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Salvar SKU</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingVariantId(null)}
                          className="p-1.5 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {canEditCatalog && (
                    <div className="flex flex-wrap lg:flex-col items-stretch gap-1.5 shrink-0">
                      {f.recommendedFix.type !== 'NONE' && (
                        <button
                          type="button"
                          disabled={fixingKey !== null}
                          onClick={() => handleApplyFix('SINGLE', f.id)}
                          className={`px-3 py-2 text-xs font-bold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-50 ${
                            f.isNegativeProfit
                              ? 'bg-red-600 hover:bg-red-700 text-white'
                              : 'bg-zinc-950 hover:bg-black text-white'
                          }`}
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          <span>
                            {fixingKey === f.id ? 'Arrumando...' : f.recommendedFix.label}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => startInlineVariantEdit(f)}
                        className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar Custo / Preço</span>
                      </button>

                      {onEditProductById && (
                        <button
                          type="button"
                          onClick={() => onEditProductById(f.productId)}
                          className="px-3 py-1 bg-white border border-zinc-200 hover:border-zinc-400 text-zinc-600 text-[11px] font-bold rounded-xs cursor-pointer"
                        >
                          Abrir Ficha Completa
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
