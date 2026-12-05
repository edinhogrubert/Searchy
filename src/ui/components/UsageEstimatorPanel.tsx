import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  Database,
  Globe,
  HardDrive,
  Mail,
  Play,
  RefreshCw,
  Server,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { UsageBenchmarkResult, UsageFootprintSnapshot } from '../types.ts';

interface UsageEstimatorPanelProps {
  canRunLiveProbe: boolean;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  showNotification: (text: string, type?: 'success' | 'error') => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatBRLCurrency(usdValue: number, usdToBrl: number): string {
  const brl = usdValue * usdToBrl;
  return brl.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatUSDCurrency(usdValue: number): string {
  return `US$ ${usdValue.toFixed(2).replace('.', ',')}`;
}

export const UsageEstimatorPanel: React.FC<UsageEstimatorPanelProps> = ({
  canRunLiveProbe,
  authFetch,
  showNotification,
}) => {
  const [footprint, setFootprint] = useState<UsageFootprintSnapshot | null>(null);
  const [loadingFootprint, setLoadingFootprint] = useState(false);

  const [simulatedSearches, setSimulatedSearches] = useState<number>(100);
  const [runningBenchmark, setRunningBenchmark] = useState(false);
  const [runningLiveProbe, setRunningLiveProbe] = useState(false);
  const [benchmark, setBenchmark] = useState<UsageBenchmarkResult | null>(null);

  // Parâmetros do simulador interativo
  const [monthlyVisits, setMonthlyVisits] = useState<number>(2500);
  const [photosPerVisit, setPhotosPerVisit] = useState<number>(8);
  const [dailyTextSearches, setDailyTextSearches] = useState<number>(60);
  const [dailyVisualSearches, setDailyVisualSearches] = useState<number>(10);
  const [cacheHitPercent, setCacheHitPercent] = useState<number>(45);
  const [monthlyOrders, setMonthlyOrders] = useState<number>(45);
  const [catalogSize, setCatalogSize] = useState<number>(30);
  const [hostingMode, setHostingMode] = useState<'serverless' | 'vm_24h'>('serverless');
  const [usdToBrl, setUsdToBrl] = useState<number>(5.8);

  const loadFootprint = async () => {
    setLoadingFootprint(true);
    try {
      const res = await authFetch('/api/v1/admin/usage/footprint');
      const json = await res.json();
      if (json.success && json.data) {
        setFootprint(json.data);
        if (json.data.catalog?.activeProducts) {
          setCatalogSize((prev) =>
            prev === 30 ? Math.max(10, json.data.catalog.activeProducts) : prev
          );
        }
      } else {
        showNotification(json.error?.message || 'Erro ao medir consumo local.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação ao ler métricas locais.', 'error');
    } finally {
      setLoadingFootprint(false);
    }
  };

  useEffect(() => {
    loadFootprint();
  }, []);

  const handleRunBenchmark = async (includeLiveApiProbe: boolean) => {
    if (includeLiveApiProbe) {
      setRunningLiveProbe(true);
    } else {
      setRunningBenchmark(true);
    }
    try {
      const res = await authFetch('/api/v1/admin/usage/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          simulatedSearches,
          includeLiveApiProbe,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setBenchmark(json.data);
        await loadFootprint();
        if (includeLiveApiProbe) {
          if (json.data.liveProbe?.executed) {
            showNotification(
              `Teste real concluído em ${json.data.liveProbe.latencyMs} ms (1 chamada contada na cota diária).`
            );
          } else {
            showNotification(
              `Teste local concluído; chamada real não executada (${json.data.liveProbe?.reason}).`,
              'error'
            );
          }
        } else {
          showNotification(
            `Benchmark local concluído (${json.data.simulatedSearches} buscas · 0 chamadas externas · R$ 0,00).`
          );
        }
      } else {
        showNotification(json.error?.message || 'Falha ao executar teste de consumo.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação ao executar benchmark.', 'error');
    } finally {
      setRunningBenchmark(false);
      setRunningLiveProbe(false);
    }
  };

  const applyPreset = (preset: 'starter' | 'boutique' | 'live') => {
    if (preset === 'starter') {
      setMonthlyVisits(1200);
      setPhotosPerVisit(6);
      setDailyTextSearches(35);
      setDailyVisualSearches(5);
      setCacheHitPercent(50);
      setMonthlyOrders(20);
      setCatalogSize(Math.max(12, footprint?.catalog.activeProducts || 24));
      setHostingMode('serverless');
    } else if (preset === 'boutique') {
      setMonthlyVisits(8500);
      setPhotosPerVisit(9);
      setDailyTextSearches(220);
      setDailyVisualSearches(35);
      setCacheHitPercent(45);
      setMonthlyOrders(140);
      setCatalogSize(120);
      setHostingMode('serverless');
    } else {
      setMonthlyVisits(32000);
      setPhotosPerVisit(12);
      setDailyTextSearches(780);
      setDailyVisualSearches(140);
      setCacheHitPercent(35);
      setMonthlyOrders(480);
      setCatalogSize(350);
      setHostingMode('vm_24h');
    }
  };

  const estimation = useMemo(() => {
    const activeCount = Math.max(1, footprint?.catalog.activeProducts || 12);
    const avgImageBytes = footprint?.storage.avgImageBytes || 150 * 1024;
    const catalogPayloadBytes = footprint?.catalog.catalogApiPayloadBytes || 25 * 1024;
    const appShellBytes = 320 * 1024;
    const searchResponseBytes = benchmark?.avgSearchResponseBytes || 12 * 1024;
    const avgSearchMs = Math.max(0.2, benchmark?.avgVectorSearchMs || 0.8);
    const tokensPerProduct = footprint?.embeddings.avgTotalTokensPerProduct || 320;
    const dimRatio = (footprint?.embeddings.configuredDimension || 768) / 768;

    // 1. VM / Compute
    // Cada visita faz ~5 requests leves SSR/API (~25 ms CPU médio total/visita) + buscas vetoriais
    const totalMonthlyRequests =
      monthlyVisits * 5 + (dailyTextSearches + dailyVisualSearches) * 30 + monthlyOrders * 3;
    const computeSecondsPerMonth =
      (monthlyVisits * 0.035) +
      ((dailyTextSearches + dailyVisualSearches) * 30 * (avgSearchMs / 1000 + 0.01));
    const vcpuFreeTierSeconds = 180_000; // Ex: Cloud Run ~180k vCPU-s/mês grátis
    let vmUsd = 0;
    let vmFreeTierOk = true;
    let vmLimitSummary = '';
    if (hostingMode === 'serverless') {
      const overSeconds = Math.max(0, computeSecondsPerMonth - vcpuFreeTierSeconds);
      const overRequests = Math.max(0, totalMonthlyRequests - 2_000_000);
      vmUsd = overSeconds * 0.000024 + (overRequests / 1_000_000) * 0.4;
      vmFreeTierOk = vmUsd < 0.01;
      vmLimitSummary = '180.000 vCPU-seg + 2M req/mês grátis (Scale-to-Zero)';
    } else {
      // VM ligada 730h/mês: 1 vCPU / 1 GB RAM custa ~$7 a $14/mês dependendo do provedor; 0,25 vCPU micro free-tier (GCP e2-micro) aguenta até ~12k visitas/mês
      const needsBiggerVm = monthlyVisits > 12_000 || catalogSize > 300;
      vmUsd = needsBiggerVm ? 14.0 : 0;
      vmFreeTierOk = !needsBiggerVm;
      vmLimitSummary = needsBiggerVm
        ? 'Tráfego excede VM Free Tier (e2-micro 1 GB RAM) → precisa 2 GB RAM (~US$ 14/mês)'
        : 'Dentro de 1 VM Free Tier 730h/mês (ex: 1 GB RAM, tráfego baixo)';
    }

    // 2. Banda de Saída (Egress)
    const bytesPerVisit =
      appShellBytes +
      catalogPayloadBytes * (catalogSize / activeCount) +
      photosPerVisit * avgImageBytes;
    const monthlySearchBytes =
      (dailyTextSearches + dailyVisualSearches) * 30 * searchResponseBytes;
    const totalEgressBytes = monthlyVisits * bytesPerVisit + monthlySearchBytes;
    const egressGb = totalEgressBytes / (1024 * 1024 * 1024);
    const freeEgressGb = 10; // Referência conservadora de free-tier sem CDN (ex: Cloud Run/VPS barato 1–10 GB; Cloudflare R2/CDN dá muito mais)
    const overEgressGb = Math.max(0, egressGb - freeEgressGb);
    const egressUsd = overEgressGb * 0.12; // ~US$ 0,12/GB de egress direto em nuvem tradicional
    const egressFreeTierOk = egressGb <= freeEgressGb;

    // 3. Armazenamento (Banco + Imagens + Vetores)
    const baseDbBytes = footprint?.storage.databaseBytes || 4 * 1024 * 1024;
    const baseAssetsBytes =
      (footprint?.storage.catalogAssetsBytes || 5 * 1024 * 1024) +
      (footprint?.storage.uploadsBytes || 0);
    const scaleFactor = catalogSize / activeCount;
    const projectedVectorsBytes = catalogSize * 9.5 * 1024 * dimRatio;
    const projectedOrdersBytes = monthlyOrders * 12 * 4 * 1024; // ~12 meses de histórico
    const totalStorageBytes =
      baseDbBytes + baseAssetsBytes * scaleFactor + projectedVectorsBytes + projectedOrdersBytes;
    const storageGb = totalStorageBytes / (1024 * 1024 * 1024);
    const freeStorageGb = 5; // 5 GB grátis típicos em discos/buckets iniciais
    const storageUsd = Math.max(0, storageGb - freeStorageGb) * 0.08;
    const storageFreeTierOk = storageGb <= freeStorageGb;

    // 4. Gemini Embedding 2
    const uncachedTextPerDay = Math.round(dailyTextSearches * (1 - cacheHitPercent / 100));
    const apiCallsPerDay = uncachedTextPerDay + dailyVisualSearches;
    const apiCallsPerMonth = apiCallsPerDay * 30 + Math.ceil(catalogSize * 0.25); // ~25% reindexação/novas peças por mês
    const dailyTokens = uncachedTextPerDay * 14 + dailyVisualSearches * 278;
    const monthlyTokens =
      dailyTokens * 30 + Math.ceil(catalogSize * 0.25 * tokensPerProduct);
    const freeRpdLimit = footprint?.embeddings.dailyRequestSoftLimit || 800;
    const embeddingOverFreeRpd = apiCallsPerDay > freeRpdLimit;
    // Mesmo se passar em dias de pico, Searchy volta pro fallback gratuito; mostramos estimativa caso migrasse ao tier pago (~US$ 0,15 / 1M tokens)
    const embeddingPaidEquivalentUsd = embeddingOverFreeRpd
      ? (monthlyTokens / 1_000_000) * 0.15
      : 0;

    // 5. E-mail Transacional (3 disparos por pedido: pedido, pagamento, rastreio)
    const monthlyEmails = monthlyOrders * 3;
    const freeEmailsPerMonth = 3000; // Ex: Resend Free 3.000/mês (ou Brevo 300/dia)
    const overEmails = Math.max(0, monthlyEmails - freeEmailsPerMonth);
    const emailUsd = overEmails > 0 ? Math.max(15.0, (overEmails / 1000) * 0.9) : 0; // plano pago inicial ~US$ 15-20 ou pay-as-you-go SES ~$0,10/1k
    const emailFreeTierOk = monthlyEmails <= freeEmailsPerMonth;

    const totalUsd = vmUsd + egressUsd + storageUsd + embeddingPaidEquivalentUsd + emailUsd;

    return {
      totalMonthlyRequests,
      computeSecondsPerMonth,
      vmUsd,
      vmFreeTierOk,
      vmLimitSummary,
      bytesPerVisit,
      egressGb,
      freeEgressGb,
      egressUsd,
      egressFreeTierOk,
      totalStorageBytes,
      storageGb,
      freeStorageGb,
      storageUsd,
      storageFreeTierOk,
      apiCallsPerDay,
      apiCallsPerMonth,
      monthlyTokens,
      freeRpdLimit,
      embeddingOverFreeRpd,
      embeddingPaidEquivalentUsd,
      monthlyEmails,
      freeEmailsPerMonth,
      emailUsd,
      emailFreeTierOk,
      totalUsd,
    };
  }, [
    footprint,
    benchmark,
    monthlyVisits,
    photosPerVisit,
    dailyTextSearches,
    dailyVisualSearches,
    cacheHitPercent,
    monthlyOrders,
    catalogSize,
    hostingMode,
  ]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho Explicativo */}
      <div className="bg-[#FFFDF9] p-5 border border-[var(--searchy-border-strong)] rounded-xs shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Activity className="w-5 h-5 text-[#652D3C]" />
            <h2 className="text-sm sm:text-base font-bold text-[#171717] tracking-wide">
              Medição Real & Simulador de Cobrança em Nuvem
            </h2>
          </div>
          <p className="text-xs text-[#5C574F] max-w-3xl leading-relaxed">
            Os números da 1ª seção abaixo são lidos <strong>direto dos arquivos e do banco desta instalação</strong>.
            Use o teste prático para medir a velocidade real do servidor sem gastar sua cota gratuita e simule como
            <strong> VM, Banda (Egress), Disco, Embedding e E-mail</strong> são cobrados antes de subir para a nuvem.
          </p>
        </div>

        <button
          type="button"
          onClick={loadFootprint}
          disabled={loadingFootprint}
          className="px-4 py-2 bg-zinc-950 hover:bg-black text-white text-xs font-bold rounded-xs flex items-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingFootprint ? 'animate-spin' : ''}`} />
          <span>{loadingFootprint ? 'Medindo...' : 'Recalcular Medição Real'}</span>
        </button>
      </div>

      {/* Seção 1: Medição Real da Instalação */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between flex-wrap gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
            01. Raio-X Real Desta Instalação (Sem Simulação)
          </h3>
          {footprint && (
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
              Medido às {new Date(footprint.measuredAt).toLocaleTimeString('pt-BR')}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
            <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
              <span className="font-semibold text-zinc-700">Armazenamento em Disco</span>
              <HardDrive className="w-4 h-4 text-[#652D3C]" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-950">
              {footprint ? formatBytes(footprint.storage.totalAppBytes) : '--'}
            </p>
            <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed font-mono tabular-nums">
              Banco: {footprint ? formatBytes(footprint.storage.databaseBytes) : '--'} · Fotos:{' '}
              {footprint ? formatBytes(footprint.storage.catalogAssetsBytes + footprint.storage.uploadsBytes) : '--'}
            </p>
            <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
              Vetores IA: {footprint ? formatBytes(footprint.storage.vectorsJsonBytes) : '--'} (
              {footprint?.embeddings.readyVectors ?? 0} peças)
            </p>
          </div>

          <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
            <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
              <span className="font-semibold text-zinc-700">Peso por Visita na Loja</span>
              <Globe className="w-4 h-4 text-[#652D3C]" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-950">
              {footprint ? formatBytes(footprint.catalog.estimatedVisitPayloadBytes) : '--'}
            </p>
            <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed font-mono tabular-nums">
              JSON Catálogo: {footprint ? formatBytes(footprint.catalog.catalogApiPayloadBytes) : '--'}
            </p>
            <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
              Média por foto: {footprint ? formatBytes(footprint.storage.avgImageBytes) : '--'} (
              {footprint?.storage.catalogImageCount ?? 0} arquivos)
            </p>
          </div>

          <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
            <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
              <span className="font-semibold text-zinc-700">Cota Gemini Embedding Hoje</span>
              <Sparkles className="w-4 h-4 text-[#652D3C]" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-950">
              {footprint ? `${footprint.embeddings.dailyCallsToday} / ${footprint.embeddings.dailyRequestSoftLimit}` : '--'}
            </p>
            <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">
              Status IA: <strong>{footprint?.embeddings.enabled ? 'Ativa' : 'Desativada'}</strong> · Cache:{' '}
              <span className="font-mono tabular-nums">{footprint?.embeddings.queryCacheSize ?? 0}</span> consultas
            </p>
            <p className="text-[11px] text-zinc-500">
              Dimensão vetorial:{' '}
              <span className="font-mono tabular-nums">
                {footprint?.embeddings.configuredDimension ?? 768} dims
              </span>
            </p>
          </div>

          <div className="bg-white p-4 border border-zinc-200 rounded-xs shadow-xs">
            <div className="flex items-center justify-between text-xs text-zinc-500 mb-1.5">
              <span className="font-semibold text-zinc-700">Tokens para Indexar Catálogo</span>
              <Database className="w-4 h-4 text-[#652D3C]" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums text-zinc-950">
              {footprint ? `~${footprint.embeddings.estimatedFullCatalogIndexTokens.toLocaleString('pt-BR')} tk` : '--'}
            </p>
            <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed font-mono tabular-nums">
              ~{footprint?.embeddings.avgTotalTokensPerProduct ?? 0} tokens/peça (
              {footprint?.catalog.activeProducts ?? 0} peças ativas)
            </p>
            <p className="text-[11px] text-zinc-500">
              Vitrine / Combinar Look: <strong>0 tokens de API</strong>
            </p>
          </div>
        </div>
      </div>

      {/* Seção 2: Teste Prático de Consumo (Benchmark) */}
      <div className="bg-white border border-zinc-200 rounded-xs p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-100 pb-4">
          <div className="space-y-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#652D3C]" />
              <span>02. Teste Prático de Consumo & Velocidade (Benchmark)</span>
            </h3>
            <p className="text-xs text-zinc-600 max-w-2xl">
              Rode uma bateria real de buscas vetoriais e textuais direto no servidor da loja para medir{' '}
              <strong>tempo de CPU (ms)</strong>, <strong>tamanho da resposta em bytes</strong> e{' '}
              <strong>impacto em banda e tokens</strong> sem gastar dinheiro.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-zinc-100 p-1 rounded-xs">
              {[50, 100, 250, 500].map((qty) => (
                <button
                  key={qty}
                  type="button"
                  onClick={() => setSimulatedSearches(qty)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums font-bold rounded-xs cursor-pointer transition-colors ${
                    simulatedSearches === qty
                      ? 'bg-white text-zinc-950 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {qty}x
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={runningBenchmark || runningLiveProbe}
              onClick={() => handleRunBenchmark(false)}
              className="px-4 py-2 bg-[#652D3C] hover:bg-[#4e212e] text-white text-xs font-bold rounded-xs flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {runningBenchmark
                  ? 'Executando...'
                  : `Testar ${simulatedSearches} Buscas Locais (R$ 0,00)`}
              </span>
            </button>

            {canRunLiveProbe && (
              <button
                type="button"
                disabled={runningBenchmark || runningLiveProbe}
                onClick={() => handleRunBenchmark(true)}
                className="px-3.5 py-2 border border-zinc-300 hover:border-zinc-900 bg-white text-zinc-800 text-xs font-bold rounded-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title="Executa o benchmark local + 1 chamada real à API Gemini para medir latência de rede"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#652D3C]" />
                <span>
                  {runningLiveProbe ? 'Medindo API...' : '+ 1 Chamada Real IA'}
                </span>
              </button>
            )}
          </div>
        </div>

        {!benchmark ? (
          <div className="py-5 text-center text-xs text-zinc-500">
            Clique em <strong>“Testar {simulatedSearches} Buscas Locais (R$ 0,00)”</strong> para medir em tempo real
            quantos milissegundos sua loja gasta de CPU e quantos KB trafega por consulta.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xs">
                <span className="text-[11px] text-zinc-500 block">Leitura do Banco + Vetores</span>
                <strong className="text-base font-mono tabular-nums text-zinc-950">
                  {benchmark.catalogReadMs} ms
                </strong>
                <span className="text-[11px] text-zinc-500 block mt-0.5 font-mono tabular-nums">
                  {benchmark.indexedVectorsScanned} vetores · {benchmark.vectorDimensionsUsed} dims
                </span>
              </div>

              <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xs">
                <span className="text-[11px] text-zinc-500 block">Busca Vetorial Local (Média)</span>
                <strong className="text-base font-mono tabular-nums text-zinc-950">
                  {benchmark.avgVectorSearchMs} ms / busca
                </strong>
                <span className="text-[11px] text-emerald-700 block mt-0.5 font-mono tabular-nums">
                  ~{benchmark.estimatedOpsPerSecond.toLocaleString('pt-BR')} buscas/seg em RAM
                </span>
              </div>

              <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xs">
                <span className="text-[11px] text-zinc-500 block">Resposta JSON por Busca</span>
                <strong className="text-base font-mono tabular-nums text-zinc-950">
                  {formatBytes(benchmark.avgSearchResponseBytes)}
                </strong>
                <span className="text-[11px] text-zinc-500 block mt-0.5 font-mono tabular-nums">
                  {benchmark.simulatedSearches} buscas ={' '}
                  {formatBytes(benchmark.avgSearchResponseBytes * benchmark.simulatedSearches)}
                </span>
              </div>

              <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xs">
                <span className="text-[11px] text-zinc-500 block">Chamadas Externas Pagas no Teste</span>
                <strong className="text-base font-mono tabular-nums text-zinc-950">
                  {benchmark.externalApiCallsUsedInBatch} requisição
                </strong>
                <span className="text-[11px] text-zinc-500 block mt-0.5 font-mono tabular-nums">
                  Texto ~{benchmark.estimatedTokensPerTextSearch} tk · Foto ~
                  {benchmark.estimatedTokensPerVisualSearch} tk
                </span>
              </div>
            </div>

            {benchmark.liveProbe.requested && (
              <div className="p-3.5 bg-[#FFFDF9] border border-zinc-200 rounded-xs flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <strong>Resultado da 1 Chamada Real à API Gemini:</strong>{' '}
                  {benchmark.liveProbe.executed ? (
                    <span className="text-emerald-800">
                      Sucesso em <strong className="font-mono tabular-nums">{benchmark.liveProbe.latencyMs} ms</strong>{' '}
                      (vetor de {benchmark.liveProbe.dimensions} dimensões retornado).
                    </span>
                  ) : (
                    <span className="text-amber-800">
                      Não executada ({benchmark.liveProbe.reason}). A loja usou fallback local sem erro.
                    </span>
                  )}
                </div>
                <span className="font-mono tabular-nums text-zinc-600">
                  Cota hoje: {benchmark.liveProbe.dailyCallsToday} / {benchmark.liveProbe.dailyRequestSoftLimit}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Seção 3: Simulador Interativo de Conta em Nuvem (5 Pilares) */}
      <div className="bg-white border border-zinc-200 rounded-xs p-5 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
              03. Simulador de Tráfego & Lógica de Cobrança na Nuvem
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Arraste os controles para simular o mês da sua loja e ver exatamente qual recurso encarece ou permanece no Free Tier.
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-zinc-100 p-1 rounded-xs self-start">
            <button
              type="button"
              onClick={() => applyPreset('starter')}
              className="px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-white rounded-xs cursor-pointer transition-colors"
            >
              Início / Baixo Tráfego
            </button>
            <button
              type="button"
              onClick={() => applyPreset('boutique')}
              className="px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-white rounded-xs cursor-pointer transition-colors"
            >
              Boutique Média
            </button>
            <button
              type="button"
              onClick={() => applyPreset('live')}
              className="px-2.5 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-white rounded-xs cursor-pointer transition-colors"
            >
              Campanha / Live Intensa
            </button>
          </div>
        </div>

        {/* Sliders de Cenário */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Visitas por mês</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {monthlyVisits.toLocaleString('pt-BR')}
              </span>
            </div>
            <input
              type="range"
              min={100}
              max={50000}
              step={100}
              value={monthlyVisits}
              onChange={(e) => setMonthlyVisits(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Fotos vistas por visita</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {photosPerVisit} fotos
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={20}
              step={1}
              value={photosPerVisit}
              onChange={(e) => setPhotosPerVisit(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Buscas IA texto / dia</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {dailyTextSearches}/dia
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1500}
              step={10}
              value={dailyTextSearches}
              onChange={(e) => setDailyTextSearches(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Buscas por foto / dia</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {dailyVisualSearches}/dia
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={300}
              step={5}
              value={dailyVisualSearches}
              onChange={(e) => setDailyVisualSearches(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Reaproveitamento de Cache</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {cacheHitPercent}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={85}
              step={5}
              value={cacheHitPercent}
              onChange={(e) => setCacheHitPercent(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Pedidos no mês</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {monthlyOrders} pedidos
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2000}
              step={10}
              value={monthlyOrders}
              onChange={(e) => setMonthlyOrders(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Peças no catálogo</span>
              <span className="font-mono tabular-nums font-bold text-[#652D3C]">
                {catalogSize} peças
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={1000}
              step={10}
              value={catalogSize}
              onChange={(e) => setCatalogSize(Number(e.target.value))}
              className="w-full accent-[#652D3C] cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="font-semibold text-zinc-700">Modelo de Servidor</span>
              <span className="font-mono tabular-nums text-zinc-500">
                US$ 1 = R$ {usdToBrl.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center gap-1 bg-zinc-100 p-1 rounded-xs">
              <button
                type="button"
                onClick={() => setHostingMode('serverless')}
                className={`flex-1 py-1 px-2 text-[11px] font-bold rounded-xs cursor-pointer transition-colors ${
                  hostingMode === 'serverless'
                    ? 'bg-white text-zinc-950 shadow-xs'
                    : 'text-zinc-600'
                }`}
              >
                Serverless (Zera ocioso)
              </button>
              <button
                type="button"
                onClick={() => setHostingMode('vm_24h')}
                className={`flex-1 py-1 px-2 text-[11px] font-bold rounded-xs cursor-pointer transition-colors ${
                  hostingMode === 'vm_24h' ? 'bg-white text-zinc-950 shadow-xs' : 'text-zinc-600'
                }`}
              >
                VM 24h Ligada
              </button>
            </div>
          </div>
        </div>

        {/* Resumo Total Mensal Estimado */}
        <div className="p-4 bg-[#FFFDF9] border border-[var(--searchy-border-strong)] rounded-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-zinc-700 uppercase tracking-wider">
              Estimativa Total Mensal na Nuvem (Cenário Simulado)
            </p>
            <p className="text-xs text-zinc-500 mt-0.5">
              {estimation.totalUsd < 0.05
                ? 'Este volume cabe confortavelmente dentro das cotas gratuitas (Free Tier) sem surpresa na fatura.'
                : 'Alguns recursos ultrapassam o Free Tier nesse tráfego; veja abaixo qual item gerou o custo.'}
            </p>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <p className="text-2xl font-bold font-mono tabular-nums text-[#652D3C]">
              {formatBRLCurrency(estimation.totalUsd, usdToBrl)} / mês
            </p>
            <p className="text-[11px] font-mono tabular-nums text-zinc-500">
              Equivalente a {formatUSDCurrency(estimation.totalUsd)} (câmbio R$ {usdToBrl.toFixed(2)})
            </p>
          </div>
        </div>

        {/* Os 5 Pilares Explicados */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. VM / Compute */}
          <div className="p-4 border border-zinc-200 rounded-xs space-y-2.5 bg-zinc-50/50">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[#652D3C] shrink-0" />
                <h4 className="text-sm font-bold text-zinc-950">1. VM / Processamento (Compute)</h4>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  estimation.vmFreeTierOk ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {estimation.vmFreeTierOk
                  ? 'Free Tier (R$ 0,00)'
                  : `~${formatBRLCurrency(estimation.vmUsd, usdToBrl)}/mês`}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-800 space-y-0.5">
              <div>
                Requisições/mês: <strong>{estimation.totalMonthlyRequests.toLocaleString('pt-BR')}</strong> ·
                CPU ativa: <strong>{Math.round(estimation.computeSecondsPerMonth).toLocaleString('pt-BR')} s</strong>
              </div>
              <div className="text-zinc-500 text-[11px]">{estimation.vmLimitSummary}</div>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed border-t border-zinc-200/80 pt-2">
              <strong>Como é cobrado:</strong> Na <strong>VM tradicional</strong> você aluga a máquina inteira por hora
              (730 h/mês), pagando até de madrugada sem clientes. No modelo <strong>Serverless (Scale-to-Zero)</strong>{' '}
              você paga só pelos milissegundos em que o Node.js responde a uma visita.
            </p>
          </div>

          {/* 2. Banda de Saída / Egress */}
          <div className="p-4 border border-zinc-200 rounded-xs space-y-2.5 bg-zinc-50/50">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#652D3C] shrink-0" />
                <h4 className="text-sm font-bold text-zinc-950">2. Banda de Saída (Egress / Tráfego)</h4>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  estimation.egressFreeTierOk ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {estimation.egressFreeTierOk
                  ? 'Free Tier (R$ 0,00)'
                  : `~${formatBRLCurrency(estimation.egressUsd, usdToBrl)}/mês`}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-800 space-y-0.5">
              <div>
                Consumo estimado: <strong>{estimation.egressGb.toFixed(2)} GB / mês</strong> (
                {formatBytes(estimation.bytesPerVisit)}/visita)
              </div>
              <div className="text-zinc-500 text-[11px]">
                Referência Free Tier direto sem CDN: {estimation.freeEgressGb} GB/mês (~US$ 0,12/GB excedente)
              </div>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed border-t border-zinc-200/80 pt-2">
              <strong>Como é cobrado:</strong> Subir fotos para a nuvem costuma ser grátis, mas{' '}
              <strong>todo byte que sai do servidor para o celular da cliente é cobrado por GB</strong>. Em loja de moda,
              90% da banda são as fotos; usar formato WEBP otimizado ou CDN gratuita reduz esse gasto quase a zero.
            </p>
          </div>

          {/* 3. Armazenamento */}
          <div className="p-4 border border-zinc-200 rounded-xs space-y-2.5 bg-zinc-50/50">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#652D3C] shrink-0" />
                <h4 className="text-sm font-bold text-zinc-950">3. Armazenamento (Disco + Banco + Vetores)</h4>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  estimation.storageFreeTierOk ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {estimation.storageFreeTierOk
                  ? 'Free Tier (R$ 0,00)'
                  : `~${formatBRLCurrency(estimation.storageUsd, usdToBrl)}/mês`}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-800 space-y-0.5">
              <div>
                Espaço projetado: <strong>{formatBytes(estimation.totalStorageBytes)}</strong> (
                {estimation.storageGb.toFixed(3)} GB)
              </div>
              <div className="text-zinc-500 text-[11px]">
                Referência Free Tier: {estimation.freeStorageGb} GB permanentes (~US$ 0,02 a 0,10/GB extra)
              </div>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed border-t border-zinc-200/80 pt-2">
              <strong>Como é cobrado:</strong> Medido em <strong>GB armazenados por mês</strong>, somando fotos, tabelas
              de pedidos e os vetores de IA salvos no PostgreSQL. É o item mais barato da nuvem — centenas de peças e
              vetores raramente passam de 1 GB.
            </p>
          </div>

          {/* 4. Gemini Embedding */}
          <div className="p-4 border border-zinc-200 rounded-xs space-y-2.5 bg-zinc-50/50">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#652D3C] shrink-0" />
                <h4 className="text-sm font-bold text-zinc-950">4. Gemini Embedding 2 (Tokens & Chamadas)</h4>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  !estimation.embeddingOverFreeRpd ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {!estimation.embeddingOverFreeRpd
                  ? 'Free Tier (R$ 0,00)'
                  : `Passa limite diário (~${formatBRLCurrency(estimation.embeddingPaidEquivalentUsd, usdToBrl)} se pago)`}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-800 space-y-0.5">
              <div>
                Chamadas/dia à API: <strong>{estimation.apiCallsPerDay} / {estimation.freeRpdLimit} RPD</strong> ·{' '}
                <strong>{estimation.monthlyTokens.toLocaleString('pt-BR')} tokens/mês</strong>
              </div>
              <div className="text-zinc-500 text-[11px]">
                Com cache de {cacheHitPercent}%, {dailyTextSearches - Math.round(dailyTextSearches * (1 - cacheHitPercent / 100))}{' '}
                buscas/dia custam 0 chamadas
              </div>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed border-t border-zinc-200/80 pt-2">
              <strong>Como é cobrado:</strong> No <strong>Free Tier não há cobrança em dinheiro</strong> — existem tetos de
              requisições por minuto/dia (RPD) e tokens por minuto (TPM). Se atingir o teto, a Searchy ativa a busca por
              palavras-chave automaticamente. Em plano pago, cobra-se apenas por <strong>milhão de tokens de entrada</strong>.
            </p>
          </div>

          {/* 5. E-mail Transacional */}
          <div className="p-4 border border-zinc-200 rounded-xs space-y-2.5 bg-zinc-50/50 md:col-span-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#652D3C] shrink-0" />
                <h4 className="text-sm font-bold text-zinc-950">5. E-mail Transacional (Confirmação, PIX e Rastreio)</h4>
              </div>
              <span
                className={`text-xs font-mono tabular-nums font-bold ${
                  estimation.emailFreeTierOk ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {estimation.emailFreeTierOk
                  ? 'Free Tier (R$ 0,00)'
                  : `~${formatBRLCurrency(estimation.emailUsd, usdToBrl)}/mês`}
              </span>
            </div>
            <div className="text-xs font-mono tabular-nums text-zinc-800 flex flex-wrap gap-x-6 gap-y-1">
              <span>
                Volume mensal ({monthlyOrders} pedidos × 3 avisos):{' '}
                <strong>{estimation.monthlyEmails.toLocaleString('pt-BR')} e-mails/mês</strong>
              </span>
              <span className="text-zinc-500">
                Referência Free Tier típica: até {estimation.freeEmailsPerMonth.toLocaleString('pt-BR')} e-mails/mês grátis
              </span>
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed border-t border-zinc-200/80 pt-2">
              <strong>Como é cobrado:</strong> Provedores como Resend, Brevo ou AWS SES cobram{' '}
              <strong>por quantidade de mensagens enviadas no mês</strong> (independentemente de visitas na loja). Até
              ~1.000 pedidos/mês (~3.000 e-mails), planos gratuitos ou centavos por milhar costumam cobrir toda a operação.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
