import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Power,
  RefreshCw,
  Check,
  RotateCcw,
  Trash2,
  Database,
  Gauge,
  Sliders,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import type { EmbeddingCoverageStats } from '../types.ts';
import {
  EmbeddingConfig,
  FREE_TIER_DEFAULT_EMBEDDING_CONFIG,
} from '../../shared/domain/embeddingConfig.ts';

interface EmbeddingAdminPanelProps {
  stats: EmbeddingCoverageStats | null;
  canEditCatalog: boolean;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onRefreshData: () => Promise<void> | void;
  onStoreUpdated?: () => void;
  showNotification: (text: string, type?: 'success' | 'error') => void;
  reindexing: boolean;
  onReindex: (force?: boolean) => Promise<void>;
}

export const EmbeddingAdminPanel: React.FC<EmbeddingAdminPanelProps> = ({
  stats,
  canEditCatalog,
  authFetch,
  onRefreshData,
  onStoreUpdated,
  showNotification,
  reindexing,
  onReindex,
}) => {
  const [draft, setDraft] = useState<EmbeddingConfig>(
    stats?.config || FREE_TIER_DEFAULT_EMBEDDING_CONFIG
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [clearingVectors, setClearingVectors] = useState(false);
  const [confirmClearVectors, setConfirmClearVectors] = useState(false);

  useEffect(() => {
    if (stats?.config) {
      setDraft(stats.config);
    }
  }, [stats?.config]);

  const handleToggleMaster = async () => {
    if (!canEditCatalog || toggling) return;
    setToggling(true);
    try {
      const targetEnabled = !draft.enabled;
      const res = await authFetch('/api/v1/admin/embeddings/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: targetEnabled }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDraft(json.data.config);
        showNotification(
          targetEnabled
            ? 'Gemini Embedding reativado na loja e no catálogo.'
            : 'Gemini Embedding desativado. A loja opera agora apenas com busca tradicional.'
        );
        await onRefreshData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(json.error?.message || 'Erro ao alternar status dos embeddings.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação ao alterar embeddings.', 'error');
    } finally {
      setToggling(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditCatalog || savingConfig) return;
    setSavingConfig(true);
    try {
      const res = await authFetch('/api/v1/admin/embeddings/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDraft(json.data.config);
        showNotification('Parâmetros Free-Tier de Embedding salvos com sucesso!');
        await onRefreshData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(json.error?.message || 'Não foi possível salvar configurações.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação ao salvar configurações IA.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleApplyZeroCostPreset = async () => {
    if (!canEditCatalog || savingConfig) return;
    setSavingConfig(true);
    try {
      const safePreset: Partial<EmbeddingConfig> = {
        ...draft,
        outputDimensionality: 768,
        dailyRequestSoftLimit: 250,
        queryCacheTtlMinutes: 120,
        reindexDelayMs: 400,
        fallbackBehavior: 'keyword_and_vectors',
      };
      const res = await authFetch('/api/v1/admin/embeddings/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(safePreset),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDraft(json.data.config);
        showNotification(
          'Modo ONG (Custo Zero Seguro) aplicado: teto de 250 req/dia, cache de 2h e fallback local ativo.'
        );
        await onRefreshData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(json.error?.message || 'Erro ao aplicar perfil seguro.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao aplicar perfil seguro.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!canEditCatalog || savingConfig) return;
    setSavingConfig(true);
    try {
      const res = await authFetch('/api/v1/admin/embeddings/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resetToDefaults: true }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDraft(json.data.config);
        showNotification('Configurações restauradas para o padrão recomendado da Camada Gratuita.');
        await onRefreshData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(json.error?.message || 'Erro ao restaurar padrões.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao restaurar padrões.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleClearCache = async () => {
    if (!canEditCatalog || clearingCache) return;
    setClearingCache(true);
    try {
      const res = await authFetch('/api/v1/admin/embeddings/clear-cache', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        showNotification(`Cache limpo (${json.data?.clearedCount ?? 0} consultas removidas).`);
        await onRefreshData();
      } else {
        showNotification(json.error?.message || 'Erro ao limpar cache.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação ao limpar cache.', 'error');
    } finally {
      setClearingCache(false);
    }
  };

  const handleClearVectors = async () => {
    if (!canEditCatalog || clearingVectors) return;
    setClearingVectors(true);
    setConfirmClearVectors(false);
    try {
      const res = await authFetch('/api/v1/admin/embeddings/vectors', { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showNotification(
          `Vetores salvos removidos (${json.data?.deletedCount ?? 0} registros limpos).`
        );
        await onRefreshData();
      } else {
        showNotification(json.error?.message || 'Erro ao limpar vetores.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação ao limpar vetores.', 'error');
    } finally {
      setClearingVectors(false);
    }
  };

  const dimMismatch =
    Boolean(stats?.storedDimension) &&
    stats?.storedDimension !== draft.outputDimensionality;

  return (
    <div className="space-y-6">
      {/* Master Kill Switch Banner */}
      <div
        className={`p-5 border rounded-xs shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          draft.enabled
            ? 'bg-[#FFFDF9] border-[var(--searchy-border-strong)]'
            : 'bg-zinc-100 border-zinc-300'
        }`}
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Sparkles
              className={`w-5 h-5 ${draft.enabled ? 'text-[#652D3C]' : 'text-zinc-500'}`}
            />
            <h2 className="text-sm sm:text-base font-bold text-[#171717] uppercase tracking-wider">
              Central Gemini Embedding 2 · Free Tier
            </h2>
            <span
              className={`px-2 py-0.5 rounded-xs text-[10px] font-bold uppercase tracking-wider ${
                draft.enabled
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-zinc-300 text-zinc-800'
              }`}
            >
              {draft.enabled ? 'ATIVO · CAMADA GRATUITA' : 'DESATIVADO · MODO TRADICIONAL'}
            </span>
          </div>
          <p className="text-xs text-[#5C574F] max-w-2xl">
            {draft.enabled
              ? 'Todas as chamadas respeitam os limites diários da camada gratuita, cache local e armazenamento vetorial em PostgreSQL (PGlite) sem cobrança externa.'
              : 'Embeddings estão desativados globalmente. Nenhuma chamada será feita à API Gemini; buscas e vitrines funcionam 100% localmente.'}
          </p>
          <p className="text-[11px] text-[#5C574F]">
            Credencial do servidor:{' '}
            <strong className={stats?.hasApiKeyConfigured ? 'text-emerald-700' : 'text-amber-700'}>
              {stats?.hasApiKeyConfigured
                ? 'GEMINI_API_KEY ativa no ambiente seguro'
                : 'GEMINI_API_KEY não detectada no ambiente (usando fallback local)'}
            </strong>
          </p>
        </div>

        {canEditCatalog && (
          <button
            type="button"
            disabled={toggling}
            onClick={handleToggleMaster}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xs flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
              draft.enabled
                ? 'bg-[#652D3C] hover:bg-[#4e212e] text-[#F8F6F1]'
                : 'bg-emerald-700 hover:bg-emerald-800 text-white'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>
              {toggling
                ? 'Aplicando...'
                : draft.enabled
                  ? 'Desativar Embeddings'
                  : 'Reativar Embeddings'}
            </span>
          </button>
        )}
      </div>

      {/* Guarda de Custo Zero (Free Tier · Modo ONG) */}
      <div className="bg-emerald-50/70 border border-emerald-200 p-4 rounded-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1 text-xs text-emerald-950">
          <p className="font-semibold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Proteção de Custo R$ 0,00 (Free Tier da Gemini API)</span>
          </p>
          <p className="text-emerald-900/90 leading-relaxed max-w-3xl">
            A assinatura <strong>Gemini Pro</strong> (app/chat) é separada da <strong>Gemini API</strong>. Para garantir custo zero, mantenha sua chave no Free Tier <strong>sem ativar faturamento (cartão)</strong> no Google AI Studio. Quando o teto diário local (
            <strong className="font-mono tabular-nums">{draft.dailyRequestSoftLimit} req/dia</strong>
            ) ou a cota gratuita for atingida, a loja alterna automaticamente para a busca local por palavras-chave sem gerar cobrança.
          </p>
        </div>

        {canEditCatalog && (
          <button
            type="button"
            disabled={savingConfig}
            onClick={handleApplyZeroCostPreset}
            className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            Aplicar Modo ONG (250/dia)
          </button>
        )}
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
            Acervo Indexado
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {stats?.readyCount ?? 0} / {stats?.totalActiveProducts ?? 0}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1 tabular-nums">
            {stats?.pendingCount ?? 0} pendente(s) · {stats?.errorCount ?? 0} erro(s)
          </p>
        </div>

        <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold flex items-center gap-1">
            <Gauge className="w-3.5 h-3.5 text-[#652D3C]" />
            <span>Consumo Hoje (Soft Cap)</span>
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {stats?.dailyCallsToday ?? 0} / {draft.dailyRequestSoftLimit}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1">
            Requisições API no ciclo UTC atual
          </p>
        </div>

        <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
            Dimensão & Modelo
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {stats?.storedDimension || draft.outputDimensionality}d
          </p>
          <p className="text-[11px] text-zinc-500 mt-1 truncate">
            {stats?.model || 'gemini-embedding-2'}
          </p>
        </div>

        <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
          <p className="text-[11px] uppercase tracking-wider text-zinc-500 font-semibold">
            Cache de Consultas
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {stats?.queryCacheSize ?? 0}
          </p>
          <p className="text-[11px] text-zinc-500 mt-1 tabular-nums">
            TTL {draft.queryCacheTtlMinutes} min (economiza cota)
          </p>
        </div>
      </div>

      {dimMismatch && (
        <div className="p-3.5 bg-amber-50 border border-amber-300 rounded-xs flex items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Os vetores salvos estão em <strong>{stats?.storedDimension}d</strong> e a configuração
              atual está em <strong>{draft.outputDimensionality}d</strong>. Force a reindexação após
              salvar para uniformizar todos os vetores.
            </span>
          </div>
        </div>
      )}

      {/* Main Editable Form */}
      <form onSubmit={handleSaveConfig} className="space-y-6">
        {/* Feature Toggles */}
        <div className="bg-white p-5 border border-zinc-200 rounded-xs shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2 flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#652D3C]" />
            <span>Recursos Habilitados na Loja e no Painel</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <label className="flex items-start gap-3 p-3 border border-zinc-200 rounded-xs bg-zinc-50/70 cursor-pointer hover:border-zinc-400">
              <input
                type="checkbox"
                disabled={!canEditCatalog}
                checked={draft.semanticSearchEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, semanticSearchEnabled: e.target.checked })
                }
                className="mt-0.5 rounded-xs"
              />
              <div>
                <span className="font-bold text-zinc-900 block">
                  Busca Semântica por Estilo e Ocasião
                </span>
                <span className="text-[11px] text-zinc-500">
                  Interpreta intenções na barra de busca (ex: "vestido leve para jantar"). Se desativada, usa busca por palavras-chave.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 border border-zinc-200 rounded-xs bg-zinc-50/70 cursor-pointer hover:border-zinc-400">
              <input
                type="checkbox"
                disabled={!canEditCatalog}
                checked={draft.visualSearchEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, visualSearchEnabled: e.target.checked })
                }
                className="mt-0.5 rounded-xs"
              />
              <div>
                <span className="font-bold text-zinc-900 block">
                  Busca Visual por Foto Enviada pela Cliente
                </span>
                <span className="text-[11px] text-zinc-500">
                  Exibe o botão de câmera no cabeçalho da loja para buscar peças semelhantes por imagem.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 border border-zinc-200 rounded-xs bg-zinc-50/70 cursor-pointer hover:border-zinc-400">
              <input
                type="checkbox"
                disabled={!canEditCatalog}
                checked={draft.recommendationsEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, recommendationsEnabled: e.target.checked })
                }
                className="mt-0.5 rounded-xs"
              />
              <div>
                <span className="font-bold text-zinc-900 block">
                  Vitrines Complete o Look & Peças Similares
                </span>
                <span className="text-[11px] text-zinc-500">
                  Exibe os dois blocos de curadoria na página do produto (0 chamadas à API por visita).
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 border border-zinc-200 rounded-xs bg-zinc-50/70 cursor-pointer hover:border-zinc-400">
              <input
                type="checkbox"
                disabled={!canEditCatalog}
                checked={draft.useSavedVectorsInRecommendations}
                onChange={(e) =>
                  setDraft({ ...draft, useSavedVectorsInRecommendations: e.target.checked })
                }
                className="mt-0.5 rounded-xs"
              />
              <div>
                <span className="font-bold text-zinc-900 block">
                  Ranqueamento por Vetores Salvos nas Recomendações
                </span>
                <span className="text-[11px] text-zinc-500">
                  Usa similaridade de cosseno nos vetores locais. Desmarque para usar apenas pareamento por categoria.
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 border border-zinc-200 rounded-xs bg-zinc-50/70 cursor-pointer hover:border-zinc-400">
              <input
                type="checkbox"
                disabled={!canEditCatalog}
                checked={draft.autoIndexOnSave}
                onChange={(e) => setDraft({ ...draft, autoIndexOnSave: e.target.checked })}
                className="mt-0.5 rounded-xs"
              />
              <div>
                <span className="font-bold text-zinc-900 block">
                  Indexação Automática ao Salvar/Editar Produto
                </span>
                <span className="text-[11px] text-zinc-500">
                  Gera vetor automaticamente apenas quando o texto ou foto de capa mudar (deduplicação SHA-256).
                </span>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 border border-zinc-200 rounded-xs bg-zinc-50/70 cursor-pointer hover:border-zinc-400">
              <input
                type="checkbox"
                disabled={!canEditCatalog}
                checked={draft.includeProductImageInIndex}
                onChange={(e) =>
                  setDraft({ ...draft, includeProductImageInIndex: e.target.checked })
                }
                className="mt-0.5 rounded-xs"
              />
              <div>
                <span className="font-bold text-zinc-900 block">
                  Indexação Multimodal (Texto + Foto de Capa)
                </span>
                <span className="text-[11px] text-zinc-500">
                  Essencial para Busca Visual por foto. Desmarque para indexar somente texto e reduzir payload.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Free-Tier Quota, Dimensionality & Precision Controls */}
        <div className="bg-white p-5 border border-zinc-200 rounded-xs shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2 flex items-center gap-2">
            <Gauge className="w-4 h-4 text-[#652D3C]" />
            <span>Limites Free-Tier, Cache e Ajuste de Similaridade</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Dimensão do Vetor (Matryoshka)
              </label>
              <select
                disabled={!canEditCatalog}
                value={draft.outputDimensionality}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    outputDimensionality: Number(e.target.value) as 256 | 768 | 1536 | 3072,
                  })
                }
                className="w-full p-2.5 border border-zinc-300 rounded-xs bg-white font-mono"
              >
                <option value={256}>256d (Ultra leve — economiza RAM/disco)</option>
                <option value={768}>768d (Recomendado Free Tier)</option>
                <option value={1536}>1536d (Alta definição)</option>
                <option value={3072}>3072d (Dimensão máxima nativa)</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Teto Diário Local (20–1500 req/dia)
              </label>
              <input
                type="number"
                min={20}
                max={1500}
                step={10}
                disabled={!canEditCatalog}
                value={draft.dailyRequestSoftLimit}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    dailyRequestSoftLimit: Number(e.target.value) || 450,
                  })
                }
                className="w-full p-2.5 border border-zinc-300 rounded-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Intervalo no Lote (150–2000 ms)
              </label>
              <input
                type="number"
                min={150}
                max={2000}
                step={50}
                disabled={!canEditCatalog}
                value={draft.reindexDelayMs}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    reindexDelayMs: Number(e.target.value) || 250,
                  })
                }
                className="w-full p-2.5 border border-zinc-300 rounded-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Cache de Consultas (5–1440 min)
              </label>
              <input
                type="number"
                min={5}
                max={1440}
                step={5}
                disabled={!canEditCatalog}
                value={draft.queryCacheTtlMinutes}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    queryCacheTtlMinutes: Number(e.target.value) || 60,
                  })
                }
                className="w-full p-2.5 border border-zinc-300 rounded-xs font-mono tabular-nums"
              />
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Modo de TaskType
              </label>
              <select
                disabled={!canEditCatalog}
                value={draft.taskTypeMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    taskTypeMode: e.target.value as EmbeddingConfig['taskTypeMode'],
                  })
                }
                className="w-full p-2.5 border border-zinc-300 rounded-xs bg-white"
              >
                <option value="auto">Automático (RETRIEVAL_DOCUMENT / QUERY)</option>
                <option value="semantic_similarity">SEMANTIC_SIMILARITY</option>
                <option value="none">Padrão sem TaskType</option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Fallback na Cota / Desativado
              </label>
              <select
                disabled={!canEditCatalog}
                value={draft.fallbackBehavior}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    fallbackBehavior: e.target.value as EmbeddingConfig['fallbackBehavior'],
                  })
                }
                className="w-full p-2.5 border border-zinc-300 rounded-xs bg-white"
              >
                <option value="keyword_and_vectors">
                  Busca tradicional + vetores já salvos
                </option>
                <option value="keyword_only">
                  Apenas busca tradicional e categorias
                </option>
              </select>
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Similaridade Mínima ({draft.minSimilarityThreshold.toFixed(2)})
              </label>
              <input
                type="range"
                min={0.15}
                max={0.75}
                step={0.01}
                disabled={!canEditCatalog}
                value={draft.minSimilarityThreshold}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    minSimilarityThreshold: Number(e.target.value),
                  })
                }
                className="w-full accent-[#652D3C]"
              />
              <span className="text-[10px] text-zinc-500">
                Mais alto = resultados mais restritos; mais baixo = mais abrangente.
              </span>
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">
                Peso Híbrido Palavra-Chave ({draft.lexicalBoostWeight.toFixed(2)})
              </label>
              <input
                type="range"
                min={0}
                max={0.3}
                step={0.02}
                disabled={!canEditCatalog}
                value={draft.lexicalBoostWeight}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    lexicalBoostWeight: Number(e.target.value),
                  })
                }
                className="w-full accent-[#652D3C]"
              />
              <span className="text-[10px] text-zinc-500">
                Reforça termos exatos (ex: linho, seda, preto) sobre o vetor.
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-bold text-zinc-700 mb-1 text-[11px]">
                  Máx. Texto
                </label>
                <input
                  type="number"
                  min={4}
                  max={24}
                  disabled={!canEditCatalog}
                  value={draft.maxSemanticResults}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxSemanticResults: Number(e.target.value) || 12,
                    })
                  }
                  className="w-full p-2 border border-zinc-300 rounded-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-700 mb-1 text-[11px]">
                  Máx. Foto
                </label>
                <input
                  type="number"
                  min={2}
                  max={16}
                  disabled={!canEditCatalog}
                  value={draft.maxVisualResults}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      maxVisualResults: Number(e.target.value) || 8,
                    })
                  }
                  className="w-full p-2 border border-zinc-300 rounded-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-700 mb-1 text-[11px]">
                  Vitrine PDP
                </label>
                <input
                  type="number"
                  min={2}
                  max={6}
                  disabled={!canEditCatalog}
                  value={draft.recommendationsLimit}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      recommendationsLimit: Number(e.target.value) || 4,
                    })
                  }
                  className="w-full p-2 border border-zinc-300 rounded-xs font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          {canEditCatalog && (
            <div className="pt-4 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={savingConfig}
                onClick={handleResetDefaults}
                className="px-3.5 py-2 border border-zinc-300 bg-white hover:border-zinc-900 text-zinc-800 text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restaurar Padrões Free-Tier</span>
              </button>

              <button
                type="submit"
                disabled={savingConfig}
                className="px-5 py-2.5 bg-zinc-950 hover:bg-black text-white text-xs font-bold uppercase tracking-wider rounded-xs flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
              >
                <Check className="w-4 h-4 text-emerald-400" />
                <span>{savingConfig ? 'Salvando...' : 'Salvar Configurações IA'}</span>
              </button>
            </div>
          )}
        </div>
      </form>

      {/* Maintenance & Index Operations */}
      {canEditCatalog && (
        <div className="bg-white p-5 border border-zinc-200 rounded-xs shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2 flex items-center gap-2">
            <Database className="w-4 h-4 text-[#652D3C]" />
            <span>Operações de Índice & Manutenção</span>
          </h3>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={reindexing || !draft.enabled}
              onClick={() => onReindex(false)}
              className="px-4 py-2 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${reindexing ? 'animate-spin' : ''}`} />
              <span>{reindexing ? 'Processando...' : 'Indexar Pendentes'}</span>
            </button>

            <button
              type="button"
              disabled={reindexing || !draft.enabled}
              onClick={() => onReindex(true)}
              className="px-4 py-2 border border-zinc-300 bg-white hover:border-zinc-950 text-zinc-900 text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Forçar Reindexação Total</span>
            </button>

            <button
              type="button"
              disabled={clearingCache}
              onClick={handleClearCache}
              className="px-4 py-2 border border-zinc-300 bg-white hover:border-zinc-950 text-zinc-900 text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
            >
              <span>{clearingCache ? 'Limpando...' : 'Limpar Cache de Consultas'}</span>
            </button>

            {confirmClearVectors ? (
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  disabled={clearingVectors}
                  onClick={handleClearVectors}
                  className="px-3 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xs cursor-pointer"
                >
                  Confirmar exclusão de vetores
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearVectors(false)}
                  className="px-2.5 py-2 bg-zinc-200 text-zinc-800 text-xs font-bold rounded-xs cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={clearingVectors}
                onClick={() => setConfirmClearVectors(true)}
                className="px-3.5 py-2 border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Zerar Vetores Salvos</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
