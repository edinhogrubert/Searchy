import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Copy,
  ExternalLink,
  ImageOff,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  SkipForward,
  Sparkles,
  Tag,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { formatBRL } from '../../../shared/domain/money.ts';
import {
  LivePlaybackMode,
  LiveStoryboardScene,
} from '../../../shared/domain/liveStoryboard.ts';
import {
  detectPartnerSourceLabel,
  normalizeAchadinhoCode,
  suggestNextAchadinhoCode,
} from '../../../shared/domain/liveHighlight.ts';
import { AchadinhoRecord, LiveSessionData } from '../../types.ts';

export interface HighlightUndoSnapshot {
  type: 'NONE' | 'PRODUCT' | 'ACHADINHO';
  id: string | null;
  label: string;
}

interface LiveOperateHighlightCardProps {
  liveSession: LiveSessionData | null;
  products: any[];
  achadinhos: AchadinhoRecord[];
  scenes: LiveStoryboardScene[];
  flashDiscount: number;
  playbackMode: LivePlaybackMode;
  activeDirectLink: string;
  canEditAchadinhos: boolean;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  undoSnapshot: HighlightUndoSnapshot | null;
  onUndoHighlight: () => Promise<void>;
  onDismissUndo: () => void;
  onHighlightProduct: (
    productId: string,
    opts?: { announceInChat?: boolean }
  ) => Promise<void>;
  onHighlightAchadinho: (
    achadinhoId: string,
    opts?: { announceInChat?: boolean }
  ) => Promise<void>;
  onClearHighlight: () => Promise<void>;
  onNextScene: () => Promise<void>;
  onCopyDirectLink: () => void;
  onAnnounceInChat: (text: string) => Promise<void>;
  onAchadinhoCreated: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

function resolveProductImage(product: any): string {
  return (
    product?.coverImage ||
    product?.primaryImage ||
    product?.images?.[0]?.url ||
    ''
  );
}

export const LiveOperateHighlightCard: React.FC<LiveOperateHighlightCardProps> = ({
  liveSession,
  products,
  achadinhos,
  scenes,
  flashDiscount,
  playbackMode,
  activeDirectLink,
  canEditAchadinhos,
  authFetch,
  undoSnapshot,
  onUndoHighlight,
  onDismissUndo,
  onHighlightProduct,
  onHighlightAchadinho,
  onClearHighlight,
  onNextScene,
  onCopyDirectLink,
  onAnnounceInChat,
  onAchadinhoCreated,
  onNotify,
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'PRODUCT' | 'ACHADINHO'>('PRODUCT');
  const [pickerSearch, setPickerSearch] = useState('');
  const [announceInChat, setAnnounceInChat] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Mini-formulário rápido de Achadinho sem sair de "Operar agora"
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [qUrl, setQUrl] = useState('');
  const [qCode, setQCode] = useState('');
  const [qTitle, setQTitle] = useState('');
  const [qSource, setQSource] = useState('');
  const [qImage, setQImage] = useState('');
  const [qPrice, setQPrice] = useState('');
  const [qCoupon, setQCoupon] = useState('');
  const [fetchingMeta, setFetchingMeta] = useState(false);
  const [creatingQuick, setCreatingQuick] = useState(false);

  const activeAchadinho =
    liveSession?.activeHighlight?.type === 'ACHADINHO'
      ? liveSession.activeHighlight.achadinho
      : null;
  const activeProduct = !activeAchadinho ? liveSession?.activeProduct || null : null;
  const hasActiveHighlight = Boolean(activeAchadinho || activeProduct);

  const activeAchadinhosList = useMemo(
    () => achadinhos.filter((a) => a.isActive),
    [achadinhos]
  );

  const filteredProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = !q
      ? products
      : products.filter(
          (p) =>
            String(p.name || '').toLowerCase().includes(q) ||
            String(p.slug || '').toLowerCase().includes(q) ||
            String(p.categoryName || p.category?.name || '')
              .toLowerCase()
              .includes(q)
        );
    return list.slice(0, 14);
  }, [products, pickerSearch]);

  const filteredAchadinhos = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = !q
      ? activeAchadinhosList
      : activeAchadinhosList.filter(
          (a) =>
            a.code.toLowerCase().includes(q) ||
            a.title.toLowerCase().includes(q) ||
            a.sourceLabel.toLowerCase().includes(q) ||
            String(a.categoryTag || '').toLowerCase().includes(q)
        );
    return list.slice(0, 14);
  }, [activeAchadinhosList, pickerSearch]);

  const handleSelectProduct = async (productId: string) => {
    if (busyKey) return;
    setBusyKey(`prod:${productId}`);
    try {
      await onHighlightProduct(productId, { announceInChat });
      setPickerOpen(false);
      setPickerSearch('');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSelectAchadinho = async (achadinhoId: string) => {
    if (busyKey) return;
    setBusyKey(`ach:${achadinhoId}`);
    try {
      await onHighlightAchadinho(achadinhoId, { announceInChat });
      setPickerOpen(false);
      setPickerSearch('');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClear = async () => {
    if (busyKey) return;
    setBusyKey('clear');
    try {
      await onClearHighlight();
    } finally {
      setBusyKey(null);
    }
  };

  const handleUndo = async () => {
    if (busyKey) return;
    setBusyKey('undo');
    try {
      await onUndoHighlight();
    } finally {
      setBusyKey(null);
    }
  };

  const openQuickCreate = () => {
    setQCode(suggestNextAchadinhoCode(achadinhos.map((a) => a.code)));
    setQUrl('');
    setQTitle('');
    setQSource('');
    setQImage('');
    setQPrice('');
    setQCoupon('');
    setQuickCreateOpen(true);
  };

  const handleQuickFetchMeta = async () => {
    const cleanUrl = qUrl.trim();
    if (!cleanUrl) return;
    setFetchingMeta(true);
    try {
      const res = await authFetch('/api/v1/admin/achadinhos/fetch-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleanUrl }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        if (json.data.title && !qTitle.trim()) setQTitle(json.data.title);
        if (json.data.imageUrl && !qImage.trim()) setQImage(json.data.imageUrl);
        if (json.data.sourceLabel && !qSource.trim()) setQSource(json.data.sourceLabel);
        if (json.data.priceLabel && !qPrice.trim()) setQPrice(json.data.priceLabel);
        if (!json.data.ok || json.data.fallbackReason) {
          onNotify(
            json.data.fallbackReason ||
              'Link parcialmente lido — revise ou preencha os campos manualmente.'
          );
        } else {
          onNotify('Dados puxados do link! Revise antes de destacar.');
        }
      } else {
        setQSource((prev) => prev || detectPartnerSourceLabel(cleanUrl));
        onNotify(
          json.error?.message || 'Não foi possível ler o link — preencha manualmente.',
          'error'
        );
      }
    } catch {
      setQSource((prev) => prev || detectPartnerSourceLabel(cleanUrl));
      onNotify('Leitura automática indisponível — preencha os campos manualmente.', 'error');
    } finally {
      setFetchingMeta(false);
    }
  };

  const handleQuickCreateAndHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingQuick || busyKey) return;
    const cleanCode = normalizeAchadinhoCode(qCode);
    if (!cleanCode || !qTitle.trim() || !qUrl.trim()) {
      onNotify('Preencha código, título e link externo do achadinho.', 'error');
      return;
    }

    setCreatingQuick(true);
    try {
      const res = await authFetch('/api/v1/admin/achadinhos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: cleanCode,
          title: qTitle.trim(),
          sourceLabel: qSource.trim() || detectPartnerSourceLabel(qUrl.trim()),
          destinationType: 'EXTERNAL_LINK',
          destinationUrl: qUrl.trim(),
          imageUrl: qImage.trim(),
          priceLabel: qPrice.trim(),
          couponCode: qCoupon.trim(),
          isActive: true,
          isPublished: true,
        }),
      });
      const json = await res.json();
      if (!json.success || !json.data?.id) {
        onNotify(json.error?.message || 'Erro ao cadastrar achadinho.', 'error');
        return;
      }

      await onAchadinhoCreated();
      await onHighlightAchadinho(json.data.id, { announceInChat });
      setQuickCreateOpen(false);
      setPickerOpen(false);
      setPickerSearch('');
    } catch {
      onNotify('Erro de conexão ao cadastrar achadinho.', 'error');
    } finally {
      setCreatingQuick(false);
    }
  };

  return (
    <div className="bg-white border border-zinc-200 p-4 rounded-xs space-y-3">
      {/* Cabeçalho do Card de Destaque */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-zinc-100">
        <div className="flex items-center gap-2 min-w-0">
          {hasActiveHighlight && (
            <span
              className={`w-2 h-2 rounded-full animate-ping shrink-0 ${
                activeAchadinho ? 'bg-amber-500' : 'bg-rose-600'
              }`}
            />
          )}
          <h3 className="text-xs font-bold text-zinc-950 tracking-wide truncate">
            Destaque atual na tela do cliente
          </h3>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!pickerOpen) {
                setPickerTab(activeAchadinho ? 'ACHADINHO' : 'PRODUCT');
              }
              setPickerOpen((v) => !v);
            }}
            className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {hasActiveHighlight ? (
              <>
                <RefreshCw className="w-3 h-3" />
                <span>{pickerOpen ? 'Fechar lista' : 'Trocar'}</span>
              </>
            ) : (
              <>
                <Zap className="w-3 h-3" />
                <span>{pickerOpen ? 'Fechar lista' : 'Exibir'}</span>
              </>
            )}
          </button>

          {scenes.length > 0 && (
            <button
              type="button"
              onClick={onNextScene}
              disabled={Boolean(busyKey)}
              className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
              title="Avançar para a próxima cena do storyboard"
            >
              <SkipForward className="w-3 h-3 text-amber-600" />
              <span>Próxima</span>
            </button>
          )}

          {hasActiveHighlight && (
            <>
              <button
                type="button"
                onClick={onCopyDirectLink}
                className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Copy className="w-3 h-3" />
                <span>Link</span>
              </button>
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={handleClear}
                className="px-2.5 py-1.5 bg-zinc-50 hover:bg-red-50 text-zinc-700 hover:text-red-700 border border-zinc-200 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <X className="w-3 h-3" />
                <span>Pausar</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Barra temporária de Desfazer destaque (8 segundos) */}
      {undoSnapshot && (
        <div className="px-3 py-2 bg-zinc-900 text-white rounded-xs flex items-center justify-between gap-2 text-[11px]">
          <span className="truncate">
            Destaque alterado. Anterior: <strong>{undoSnapshot.label}</strong>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={Boolean(busyKey)}
              onClick={handleUndo}
              className="px-2 py-1 bg-amber-400 hover:bg-amber-300 text-zinc-950 font-bold rounded-xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Desfazer</span>
            </button>
            <button
              type="button"
              onClick={onDismissUndo}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Fechar aviso de desfazer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Visualização do Destaque Ativo (Achadinho OR Produto da Loja OR Vazio) */}
      {activeAchadinho ? (
        <div className="flex gap-3 items-center bg-amber-50/50 p-3 rounded-xs border border-amber-300/80">
          {activeAchadinho.imageUrl && !brokenImages[`ach-${activeAchadinho.id}`] ? (
            <img
              src={activeAchadinho.imageUrl}
              alt={activeAchadinho.title}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenImages((prev) => ({
                  ...prev,
                  [`ach-${activeAchadinho.id}`]: true,
                }))
              }
              className="w-16 h-20 object-cover rounded-xs border border-zinc-200 bg-white shrink-0"
            />
          ) : (
            <div className="w-16 h-20 rounded-xs border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-400 shrink-0">
              <ImageOff className="w-5 h-5" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <p className="text-[11px] text-zinc-600 truncate">
              <span className="font-mono font-bold text-amber-800">
                Achadinho #{activeAchadinho.code}
              </span>
              <span aria-hidden="true"> · </span>
              <span>Vendido por {activeAchadinho.sourceLabel}</span>
            </p>
            <h4 className="font-semibold text-sm text-zinc-950 truncate mt-0.5">
              {activeAchadinho.title}
            </h4>
            <div className="flex flex-wrap items-baseline gap-2 mt-1 text-xs tabular-nums">
              {activeAchadinho.priceLabel ? (
                <span className="font-bold text-amber-900 font-mono">
                  Ref. {activeAchadinho.priceLabel}
                </span>
              ) : (
                <span className="text-[11px] text-zinc-500">
                  Preço verificado na loja parceira
                </span>
              )}
              {activeAchadinho.couponCode && (
                <span className="text-[11px] font-mono font-semibold text-emerald-700">
                  · Cupom {activeAchadinho.couponCode}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  onAnnounceInChat(
                    `Achadinho #${activeAchadinho.code} no ar: "${activeAchadinho.title}" (${activeAchadinho.sourceLabel})${
                      activeAchadinho.couponCode
                        ? ` · Cupom: ${activeAchadinho.couponCode}`
                        : ''
                    } — toque no card ao lado ou acesse ${activeDirectLink}`
                  )
                }
                className="text-[11px] font-semibold text-amber-800 hover:text-amber-950 underline underline-offset-2 cursor-pointer"
              >
                Anunciar este achadinho no chat
              </button>
              <a
                href={activeAchadinho.destinationUrl}
                target="_blank"
                rel="noopener noreferrer sponsored"
                className="text-[11px] text-zinc-500 hover:text-zinc-900 inline-flex items-center gap-1"
              >
                <span>Abrir link</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>
      ) : activeProduct ? (
        <div className="flex gap-3 items-center bg-rose-50/40 p-3 rounded-xs border border-rose-200/70">
          {activeProduct.primaryImage && !brokenImages[activeProduct.id] ? (
            <img
              src={activeProduct.primaryImage}
              alt={activeProduct.name}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenImages((prev) => ({ ...prev, [activeProduct.id]: true }))
              }
              className="w-16 h-20 object-cover rounded-xs border border-zinc-200 bg-white shrink-0"
            />
          ) : (
            <div className="w-16 h-20 rounded-xs border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-400 shrink-0">
              <ImageOff className="w-5 h-5" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <p className="text-[11px] text-zinc-500 truncate">
              <span>Produto da loja</span>
              <span aria-hidden="true"> · </span>
              <span>{activeProduct.categoryName}</span>
              {liveSession?.activeSceneId && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono text-zinc-700">Cena ativa</span>
                </>
              )}
            </p>
            <h4 className="font-semibold text-sm text-zinc-950 truncate mt-0.5">
              {activeProduct.name}
            </h4>
            <div className="flex items-baseline gap-2 mt-1 tabular-nums">
              <span className="text-base font-bold text-rose-700 font-mono">
                {activeProduct.livePriceFormatted}
              </span>
              {activeProduct.originalPriceCents > activeProduct.livePriceCents && (
                <span className="text-xs text-zinc-400 line-through font-mono">
                  {activeProduct.originalPriceFormatted}
                </span>
              )}
              <span className="text-[11px] font-semibold text-rose-700">
                {activeProduct.discountPercent}% OFF
              </span>
            </div>
            <div className="mt-1.5">
              <button
                type="button"
                onClick={() =>
                  onAnnounceInChat(
                    `Link direto da peça "${activeProduct.name}" (${activeProduct.livePriceFormatted}): toque em "Comprar Agora" ao lado ou acesse ${activeDirectLink}`
                  )
                }
                className="text-[11px] font-semibold text-rose-700 hover:text-rose-900 underline underline-offset-2 cursor-pointer"
              >
                Anunciar esta peça no chat
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-5 px-3 text-center bg-zinc-50 border border-dashed border-zinc-200 rounded-xs space-y-1.5">
          <p className="text-xs font-semibold text-zinc-700">
            Nenhum item em destaque na tela dos clientes.
          </p>
          <p className="text-[11px] text-zinc-500">
            Clique em <strong>Exibir</strong> acima para colocar uma peça da loja ou um achadinho no ar sem sair desta tela.
          </p>
        </div>
      )}

      {/* Seletor Inline: Produto da Loja | Achadinho */}
      {pickerOpen && (
        <div className="pt-2.5 border-t border-zinc-100 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Abas segmentadas */}
            <div
              role="tablist"
              aria-label="Tipo de destaque na live"
              className="inline-flex items-center p-0.5 bg-zinc-100 border border-zinc-200 rounded-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={pickerTab === 'PRODUCT'}
                onClick={() => {
                  setPickerTab('PRODUCT');
                  setQuickCreateOpen(false);
                }}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                  pickerTab === 'PRODUCT'
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <ShoppingBag className="w-3 h-3" />
                <span>Produto da loja</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={pickerTab === 'ACHADINHO'}
                onClick={() => setPickerTab('ACHADINHO')}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer transition-colors ${
                  pickerTab === 'ACHADINHO'
                    ? 'bg-amber-600 text-white'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span>Achadinho ({activeAchadinhosList.length})</span>
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={announceInChat}
                onChange={(e) => setAnnounceInChat(e.target.checked)}
                className="accent-rose-600 w-3.5 h-3.5 cursor-pointer"
              />
              <span>Avisar no chat ao destacar</span>
            </label>
          </div>

          {/* Aviso de modo automático quando selecionando Achadinho */}
          {pickerTab === 'ACHADINHO' && playbackMode !== 'LIVE_MANUAL' && (
            <div className="px-2.5 py-2 bg-amber-50 border border-amber-200 rounded-xs flex items-start gap-2 text-[11px] text-amber-900">
              <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                Ao destacar um achadinho, a live muda automaticamente para{' '}
                <strong>Ao Vivo Manual</strong> para que o roteiro de vídeo não sobrescreva o achadinho no ar.
              </span>
            </div>
          )}

          {/* Barra de busca + botão cadastrar rápido (aba Achadinho) */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder={
                  pickerTab === 'PRODUCT'
                    ? `Filtrar peça da loja (${flashDiscount}% OFF)...`
                    : 'Buscar por #código, título ou loja parceira...'
                }
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-zinc-300 rounded-xs bg-white focus:outline-none focus:border-zinc-900"
              />
            </div>

            {pickerTab === 'ACHADINHO' && canEditAchadinhos && (
              <button
                type="button"
                onClick={() =>
                  quickCreateOpen ? setQuickCreateOpen(false) : openQuickCreate()
                }
                className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{quickCreateOpen ? 'Fechar cadastro' : 'Cadastrar rápido'}</span>
              </button>
            )}
          </div>

          {/* Mini-formulário de cadastro rápido de Achadinho */}
          {pickerTab === 'ACHADINHO' && quickCreateOpen && canEditAchadinhos && (
            <form
              onSubmit={handleQuickCreateAndHighlight}
              className="p-3 bg-amber-50/50 border border-amber-200 rounded-xs space-y-2 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-zinc-900 flex items-center gap-1.5 text-[11px]">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                  Cadastrar achadinho rápido e destacar agora
                </span>
              </div>

              <div className="flex gap-1.5">
                <input
                  type="url"
                  required
                  value={qUrl}
                  onChange={(e) => {
                    const nextUrl = e.target.value;
                    setQUrl(nextUrl);
                    if (!qSource.trim() && nextUrl.startsWith('http')) {
                      setQSource(detectPartnerSourceLabel(nextUrl));
                    }
                  }}
                  placeholder="Cole o link https://... da loja parceira"
                  className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs font-mono"
                />
                <button
                  type="button"
                  disabled={fetchingMeta || !qUrl.trim()}
                  onClick={handleQuickFetchMeta}
                  className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  title="Tenta puxar título e imagem automaticamente (opcional)"
                >
                  {fetchingMeta ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wand2 className="w-3 h-3" />
                  )}
                  <span>Puxar dados</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={qCode}
                  onChange={(e) => setQCode(e.target.value.toUpperCase())}
                  placeholder="ACH-001"
                  className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs font-mono font-bold"
                />
                <input
                  type="text"
                  required
                  value={qTitle}
                  onChange={(e) => setQTitle(e.target.value)}
                  placeholder="Título curto do achadinho"
                  className="sm:col-span-6 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs"
                />
                <input
                  type="text"
                  value={qSource}
                  onChange={(e) => setQSource(e.target.value)}
                  placeholder="Loja (ex: Shopee)"
                  className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={qPrice}
                  onChange={(e) => setQPrice(e.target.value)}
                  placeholder="Preço ref. (ex: R$ 79,90)"
                  className="sm:col-span-4 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs font-mono"
                />
                <input
                  type="text"
                  value={qCoupon}
                  onChange={(e) => setQCoupon(e.target.value.toUpperCase())}
                  placeholder="Cupom (opcional)"
                  className="sm:col-span-3 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs font-mono"
                />
                <input
                  type="text"
                  value={qImage}
                  onChange={(e) => setQImage(e.target.value)}
                  placeholder="URL da foto (opcional)"
                  className="sm:col-span-5 px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQuickCreateOpen(false)}
                  className="px-3 py-1.5 bg-white border border-zinc-300 text-zinc-700 text-[11px] font-semibold rounded-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingQuick}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {creatingQuick ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Zap className="w-3.5 h-3.5" />
                  )}
                  <span>Salvar e colocar no ar</span>
                </button>
              </div>
            </form>
          )}

          {/* Lista de Produtos da Loja */}
          {pickerTab === 'PRODUCT' ? (
            filteredProducts.length === 0 ? (
              <p className="text-xs text-zinc-500 py-3 text-center">
                Nenhuma peça encontrada para &ldquo;{pickerSearch}&rdquo;.
              </p>
            ) : (
              <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-xs bg-white">
                {filteredProducts.map((product) => {
                  const img = resolveProductImage(product);
                  const basePrice = product.variants?.[0]?.priceCents || 0;
                  const discounted = Math.round(basePrice * (1 - flashDiscount / 100));
                  const isCurrent =
                    !activeAchadinho && liveSession?.activeProductId === product.id;

                  return (
                    <div
                      key={product.id}
                      className={`px-3 py-2 flex items-center justify-between gap-3 text-xs ${
                        isCurrent ? 'bg-rose-50/50' : 'hover:bg-zinc-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {img && !brokenImages[product.id] ? (
                          <img
                            src={img}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [product.id]: true,
                              }))
                            }
                            className="w-9 h-11 object-cover rounded-xs border border-zinc-200 bg-zinc-100 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-11 rounded-xs border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-400 shrink-0">
                            <ImageOff className="w-3.5 h-3.5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-zinc-900 truncate">
                            {product.name}
                          </p>
                          <p className="text-[11px] text-zinc-500 tabular-nums">
                            <span className="font-mono font-semibold text-rose-700">
                              {formatBRL(discounted)}
                            </span>
                            {basePrice > 0 && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="line-through font-mono">
                                  {formatBRL(basePrice)}
                                </span>
                              </>
                            )}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleSelectProduct(product.id)}
                        className={`px-3 py-1.5 text-[11px] font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                          isCurrent
                            ? 'bg-zinc-200 text-zinc-800'
                            : 'bg-rose-600 hover:bg-rose-700 text-white'
                        }`}
                      >
                        {busyKey === `prod:${product.id}`
                          ? 'Exibindo...'
                          : isCurrent
                            ? 'No ar'
                            : 'Exibir'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )
          ) : filteredAchadinhos.length === 0 ? (
            <div className="py-4 px-3 text-center text-xs text-zinc-500 border border-dashed border-zinc-200 rounded-xs">
              {pickerSearch
                ? `Nenhum achadinho encontrado para "${pickerSearch}".`
                : 'Nenhum achadinho ativo cadastrado ainda. Use "Cadastrar rápido" acima ou acesse Preparar live.'}
            </div>
          ) : (
            <div className="max-h-56 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-xs bg-white">
              {filteredAchadinhos.map((item) => {
                const isCurrent = activeAchadinho?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`px-3 py-2 flex items-center justify-between gap-3 text-xs ${
                      isCurrent ? 'bg-amber-50/60' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.imageUrl && !brokenImages[`ach-list-${item.id}`] ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({
                              ...prev,
                              [`ach-list-${item.id}`]: true,
                            }))
                          }
                          className="w-9 h-11 object-cover rounded-xs border border-zinc-200 bg-zinc-100 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-11 rounded-xs border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-400 shrink-0">
                          <ImageOff className="w-3.5 h-3.5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-mono font-bold text-amber-800 truncate">
                          #{item.code} · {item.sourceLabel}
                        </p>
                        <p className="font-semibold text-zinc-900 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-zinc-500 tabular-nums truncate">
                          {item.priceLabel ? (
                            <span className="font-mono font-semibold text-zinc-800">
                              {item.priceLabel}
                            </span>
                          ) : (
                            <span>Link externo</span>
                          )}
                          {item.couponCode && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono text-emerald-700">
                                {item.couponCode}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(busyKey)}
                      onClick={() => handleSelectAchadinho(item.id)}
                      className={`px-3 py-1.5 text-[11px] font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        isCurrent
                          ? 'bg-zinc-200 text-zinc-800'
                          : 'bg-amber-600 hover:bg-amber-700 text-white'
                      }`}
                    >
                      {busyKey === `ach:${item.id}`
                        ? 'Exibindo...'
                        : isCurrent
                          ? 'No ar'
                          : 'Destacar'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
