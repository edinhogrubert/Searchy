import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Heart,
  ImageOff,
  MessageCircle,
  MousePointerClick,
  RefreshCw,
  Share2,
  ShoppingBag,
  Smartphone,
  Tag,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { buildAchadinhoDirectLink } from '../../../shared/domain/liveHighlight.ts';
import { AchadinhoRecord, LiveSaleRecord } from '../../types.ts';
import { AchadinhoStoryCardModal } from './AchadinhoStoryCardModal.tsx';

interface LiveResultsSectionProps {
  sales: LiveSaleRecord[];
  achadinhos: AchadinhoRecord[];
  activeAchadinhoId: string | null;
  storeName: string;
  activeReservationsCount: number;
  viewerCount: number;
  likeCount: number;
  loadingSales: boolean;
  appManifest: any | null;
  activeDirectLink: string;
  storeWaDigits: string;
  origin: string;
  copiedKey: string | null;
  onCopyText: (key: string, text: string, label?: string) => void;
  onHighlightAchadinho: (achadinhoId: string) => Promise<void>;
  onRefreshResults: () => Promise<void>;
  onLoadManifest: () => Promise<void>;
}

function sanitizeWhatsappDigits(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
}

export const LiveResultsSection: React.FC<LiveResultsSectionProps> = ({
  sales,
  achadinhos,
  activeAchadinhoId,
  storeName,
  activeReservationsCount,
  viewerCount,
  likeCount,
  loadingSales,
  appManifest,
  activeDirectLink,
  storeWaDigits,
  origin,
  copiedKey,
  onCopyText,
  onHighlightAchadinho,
  onRefreshResults,
  onLoadManifest,
}) => {
  const [showAppIntegration, setShowAppIntegration] = useState(false);
  const [storyCardItem, setStoryCardItem] = useState<AchadinhoRecord | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [busyAchId, setBusyAchId] = useState<string | null>(null);

  const handleToggleManifest = async () => {
    const next = !showAppIntegration;
    setShowAppIntegration(next);
    if (next && !appManifest) {
      await onLoadManifest();
    }
  };

  const achadinhoStats = useMemo(() => {
    let totalClicks = 0;
    let liveClicks = 0;
    let pageClicks = 0;
    let activeCount = 0;

    for (const item of achadinhos) {
      totalClicks += Number(item.clickCount || 0);
      liveClicks += Number(item.liveClickCount || 0);
      pageClicks += Number(item.pageClickCount || 0);
      if (item.isActive) activeCount += 1;
    }

    const ranking = [...achadinhos]
      .filter((a) => a.isActive || a.clickCount > 0)
      .sort((a, b) => {
        if (b.clickCount !== a.clickCount) return b.clickCount - a.clickCount;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      })
      .slice(0, 12);

    return { totalClicks, liveClicks, pageClicks, activeCount, ranking };
  }, [achadinhos]);

  const achadinhosPageUrl = origin ? `${origin}/achadinhos` : '/achadinhos';

  const handleRehighlight = async (achadinhoId: string) => {
    if (busyAchId) return;
    setBusyAchId(achadinhoId);
    try {
      await onHighlightAchadinho(achadinhoId);
    } finally {
      setBusyAchId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Resumo consolidado da transmissão */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-zinc-200 p-4 rounded-xs">
          <p className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            Vendas recentes
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {sales.length}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 p-4 rounded-xs">
          <p className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
            Reservas ativas
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {activeReservationsCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 p-4 rounded-xs">
          <p className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <MousePointerClick className="w-3.5 h-3.5 text-amber-600" />
            Cliques em achadinhos
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {achadinhoStats.totalClicks}
          </p>
          <p className="text-[10px] text-zinc-500 font-mono tabular-nums mt-0.5">
            Live: {achadinhoStats.liveClicks} · Página: {achadinhoStats.pageClicks}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 p-4 rounded-xs">
          <p className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-rose-600" />
            Espectadores agora
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {viewerCount}
          </p>
        </div>
        <div className="bg-white border border-zinc-200 p-4 rounded-xs col-span-2 lg:col-span-1">
          <p className="text-[11px] font-medium text-zinc-500 flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5 text-rose-600" />
            Curtidas na live
          </p>
          <p className="text-xl font-bold font-mono tabular-nums text-zinc-950 mt-1">
            {likeCount}
          </p>
        </div>
      </div>

      {/* Desempenho de Achadinhos (Live vs Página) */}
      <div className="bg-white border border-zinc-200 rounded-xs p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between pb-2.5 border-b border-zinc-100 gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
              <Tag className="w-4 h-4 text-amber-600" />
              Achadinhos mais clicados (Live vs Página)
            </h3>
            <p className="text-xs text-zinc-500">
              Cliques contabilizados no redirecionamento do servidor sem coleta de dados pessoais (LGPD).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono text-zinc-600 tabular-nums">
              {achadinhoStats.activeCount} ativo(s)
            </span>
            <button
              type="button"
              onClick={onRefreshResults}
              className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSales ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>
        </div>

        {achadinhoStats.ranking.length === 0 ? (
          <p className="py-6 text-center text-xs text-zinc-500">
            Nenhum achadinho cadastrado ainda. Cadastre em <strong>Preparar live</strong> ou no menu <strong>Achadinhos</strong>.
          </p>
        ) : (
          <div className="divide-y divide-zinc-100 max-h-96 overflow-y-auto">
            {achadinhoStats.ranking.map((item, idx) => {
              const directUrl = buildAchadinhoDirectLink(origin, item.code);
              const isLiveActive = activeAchadinhoId === item.id;
              return (
                <div
                  key={item.id}
                  className={`py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                    isLiveActive ? 'bg-amber-50/40 px-2 -mx-2 rounded-xs' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-5 text-center font-mono text-[11px] font-bold text-zinc-400 shrink-0 tabular-nums">
                      {idx + 1}.
                    </span>
                    {item.imageUrl && !brokenImages[item.id] ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-10 h-12 object-cover rounded-xs border border-zinc-200 bg-zinc-50 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-12 rounded-xs border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-400 shrink-0">
                        <ImageOff className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                        <span className="font-mono font-bold text-amber-800">
                          #{item.code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.sourceLabel}</span>
                        {!item.isActive && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-zinc-400">Arquivado</span>
                          </>
                        )}
                        {isLiveActive && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-bold text-amber-700">No ar agora</span>
                          </>
                        )}
                      </div>
                      <p className="font-semibold text-zinc-950 truncate">{item.title}</p>
                      <div className="flex flex-wrap items-center gap-2.5 mt-0.5 text-[11px] font-mono tabular-nums text-zinc-600">
                        <span>
                          Total: <strong className="text-zinc-950">{item.clickCount}</strong>
                        </span>
                        <span>
                          Live: <strong className="text-rose-700">{item.liveClickCount}</strong>
                        </span>
                        <span>
                          Página:{' '}
                          <strong className="text-emerald-700">{item.pageClickCount}</strong>
                        </span>
                        {item.priceLabel && (
                          <span className="text-zinc-400">· {item.priceLabel}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {item.isActive && (
                      <button
                        type="button"
                        disabled={Boolean(busyAchId)}
                        onClick={() => handleRehighlight(item.id)}
                        className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          isLiveActive
                            ? 'bg-zinc-200 text-zinc-800'
                            : 'bg-amber-600 hover:bg-amber-700 text-white'
                        }`}
                      >
                        <Zap className="w-3 h-3" />
                        <span>
                          {busyAchId === item.id
                            ? 'Exibindo...'
                            : isLiveActive
                              ? 'No ar'
                              : 'Destacar na live'}
                        </span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStoryCardItem(item)}
                      className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title="Gerar card 1080×1920 para Stories e WhatsApp no navegador"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Card Stories</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(
                          `ach-rank-${item.id}`,
                          directUrl,
                          `Link do achadinho #${item.code} copiado!`
                        )
                      }
                      className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === `ach-rank-${item.id}` ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>Link</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Vendas Recentes & Atendimento Direct */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-xs p-5 space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-zinc-100 gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                Vendas recentes e atendimento direto
              </h3>
              <p className="text-xs text-zinc-500">
                Acompanhe os pedidos feitos na live e chame o cliente no WhatsApp ou Direct em 1 clique.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshResults}
              className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingSales ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-zinc-100">
            {sales.length === 0 ? (
              <p className="py-8 text-center text-xs text-zinc-500">
                Nenhum pedido registrado ainda. Assim que um cliente finalizar no checkout, ele aparecerá aqui.
              </p>
            ) : (
              sales.map((sale) => {
                const targetPhone = sanitizeWhatsappDigits(sale.customerPhone || storeWaDigits);
                const firstItem = sale.items[0]?.productName || 'seu pedido Searchy';
                const directText = `Olá ${sale.customerName}! Aqui é da equipe Searchy Live. Vimos seu pedido ${sale.displayId} (${firstItem} · ${sale.totalFormatted}). Podemos te ajudar com tamanho ou envio? Link da nossa Live: ${activeDirectLink}`;
                const waUrl = targetPhone
                  ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(directText)}`
                  : '';

                return (
                  <div
                    key={sale.orderId}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-zinc-800">
                        <span className="font-mono font-bold text-zinc-950">{sale.displayId}</span>
                        <span aria-hidden="true" className="text-zinc-300">·</span>
                        <span className="font-semibold truncate">{sale.customerName}</span>
                        <span aria-hidden="true" className="text-zinc-300">·</span>
                        <span className="text-[11px] font-mono text-zinc-500">
                          {sale.paymentMethod} ({sale.paymentStatus})
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5 tabular-nums">
                        {sale.items.map((it) => `${it.quantity}x ${it.productName} (${it.size})`).join(', ')} —{' '}
                        <strong className="text-emerald-700 font-mono">{sale.totalFormatted}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1 whitespace-nowrap"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onCopyText(`dm-${sale.orderId}`, directText, 'Texto para Direct copiado!')
                        }
                        className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        {copiedKey === `dm-${sale.orderId}` ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Direct IG</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Links Diretos & Manifesto Mobile */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-xs p-5 space-y-3">
          <div className="flex items-center justify-between pb-2.5 border-b border-zinc-100 gap-2">
            <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-rose-600" />
              Links diretos e app mobile
            </h3>
            <button
              type="button"
              onClick={handleToggleManifest}
              className="text-xs font-semibold text-rose-700 hover:text-rose-900 cursor-pointer whitespace-nowrap"
            >
              {showAppIntegration ? 'Ocultar manifesto' : 'Ver manifesto'}
            </button>
          </div>

          <p className="text-xs text-zinc-600 leading-relaxed">
            Compartilhe o link direto da live ou da página pública de achadinhos nos stories, bio e grupos de WhatsApp.
          </p>

          <div className="space-y-2 text-xs">
            <div className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold text-zinc-800 block">Link direto da live</span>
                <code className="text-[11px] text-zinc-600 font-mono truncate block">
                  {activeDirectLink}
                </code>
              </div>
              <button
                type="button"
                onClick={() => onCopyText('manifest-web', activeDirectLink, 'Link da live copiado!')}
                className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xs text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                {copiedKey === 'manifest-web' ? 'Copiado' : 'Copiar'}
              </button>
            </div>

            <div className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold text-zinc-800 block">Página pública de Achadinhos</span>
                <code className="text-[11px] text-zinc-600 font-mono truncate block">
                  {achadinhosPageUrl}
                </code>
              </div>
              <button
                type="button"
                onClick={() =>
                  onCopyText(
                    'manifest-achadinhos',
                    achadinhosPageUrl,
                    'Link da página de Achadinhos copiado!'
                  )
                }
                className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xs text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                {copiedKey === 'manifest-achadinhos' ? 'Copiado' : 'Copiar'}
              </button>
            </div>

            <div className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-semibold text-zinc-800 block">Manifesto JSON do app</span>
                <code className="text-[11px] text-zinc-600 font-mono truncate block">
                  /api/v1/app/live/manifest
                </code>
              </div>
              <button
                type="button"
                onClick={() =>
                  onCopyText(
                    'manifest-url',
                    `${origin}/api/v1/app/live/manifest`,
                    'Endpoint do manifesto copiado!'
                  )
                }
                className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xs text-[11px] font-semibold cursor-pointer shrink-0 whitespace-nowrap"
              >
                {copiedKey === 'manifest-url' ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>

          {showAppIntegration && appManifest && (
            <div className="p-3 bg-zinc-950 text-zinc-200 rounded-xs font-mono text-[11px] space-y-1 overflow-x-auto">
              <div>Scheme App: {appManifest.appSchemePattern}</div>
              <div>Sessão Atual: GET {appManifest.endpoints?.currentSession}</div>
              <div>Stream Tempo Real: SSE {appManifest.endpoints?.realtimeStreamSse}</div>
              <div>Chat: POST {appManifest.endpoints?.sendChat}</div>
              <div>Reação: POST {appManifest.endpoints?.sendReaction}</div>
              <div>Checkout: POST {appManifest.endpoints?.createOrder}</div>
            </div>
          )}
        </div>
      </div>

      {storyCardItem && (
        <AchadinhoStoryCardModal
          achadinho={storyCardItem}
          storeName={storeName}
          origin={origin}
          onClose={() => setStoryCardItem(null)}
        />
      )}
    </div>
  );
};
