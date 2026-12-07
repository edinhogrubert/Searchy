import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  ImageOff,
  Info,
  Search,
  Share2,
  Ticket,
  X,
} from 'lucide-react';
import {
  AchadinhoRecord,
  buildAchadinhoDirectLink,
  buildAchadinhoGoUrl,
  normalizeAchadinhoCode,
} from '../../shared/domain/liveHighlight.ts';

interface AchadinhosPageViewProps {
  initialCode?: string | null;
  storeName?: string;
  onBackToStore: () => void;
  onSyncCodeInUrl?: (code: string | null) => void;
}

export const AchadinhosPageView: React.FC<AchadinhosPageViewProps> = ({
  initialCode = null,
  storeName = 'SEARCHY',
  onBackToStore,
  onSyncCodeInUrl,
}) => {
  const [items, setItems] = useState<AchadinhoRecord[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [focusedCode, setFocusedCode] = useState<string | null>(
    initialCode ? normalizeAchadinhoCode(initialCode) : null
  );

  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  useEffect(() => {
    setFocusedCode(initialCode ? normalizeAchadinhoCode(initialCode) : null);
  }, [initialCode]);

  const loadAchadinhos = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/achadinhos');
      const json = await res.json();
      if (json.success) {
        setItems(json.data || []);
        setSources(Array.isArray(json.meta?.sources) ? json.meta.sources : []);
        setTags(Array.isArray(json.meta?.tags) ? json.meta.tags : []);
      } else {
        setError(json.error?.message || 'Não foi possível carregar os achadinhos.');
      }
    } catch {
      setError('Erro de conexão ao carregar a curadoria de achadinhos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAchadinhos();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const handleCopy = (key: string, text: string, feedback: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    showToast(feedback);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  };

  const focusedItem = useMemo(() => {
    if (!focusedCode) return null;
    return items.find((item) => item.code === focusedCode) || null;
  }, [items, focusedCode]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const normalizedQ = normalizeAchadinhoCode(q);
    return items.filter((item) => {
      if (selectedSource !== 'all' && item.sourceLabel !== selectedSource) {
        return false;
      }
      if (selectedTag !== 'all' && item.categoryTag !== selectedTag) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.code,
        item.title,
        item.description,
        item.sourceLabel,
        item.categoryTag,
        item.couponCode,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q) || (normalizedQ.length > 0 && item.code.includes(normalizedQ));
    });
  }, [items, searchQuery, selectedSource, selectedTag]);

  const clearFocusedCode = () => {
    setFocusedCode(null);
    onSyncCodeInUrl?.(null);
  };

  return (
    <div className="min-h-[75vh] bg-[#F8F6F1] text-[#171717]">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-40 px-4 py-2.5 bg-[#171717] text-[#F8F6F1] text-xs font-medium rounded-sm border border-[#A58B64]/40 flex items-center gap-2"
        >
          <Check className="w-3.5 h-3.5 text-[#D8CBBB]" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6">
        {/* Topo Editorial */}
        <div className="flex flex-col gap-4 border-b border-[var(--searchy-border)] pb-6">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C574F] hover:text-[#171717] transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Voltar para a loja {storeName}</span>
            </button>

            <span className="text-[11px] uppercase tracking-[0.18em] text-[#A58B64] font-medium">
              Curadoria Externa · Parceiros
            </span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-1.5">
              <h1
                className="font-serif text-3xl sm:text-4xl font-medium text-[#171717] tracking-tight"
                style={{ textWrap: 'balance' }}
              >
                Achadinhos Selecionados
              </h1>
              <p className="text-xs sm:text-sm text-[#5C574F] leading-relaxed">
                Encontre rapidamente os itens citados nas nossas lives e redes sociais pesquisando pelo{' '}
                <strong className="text-[#171717] font-semibold">código numérico</strong> (ex.:{' '}
                <span className="font-mono text-[#652D3C]">001</span>) ou pelo nome da loja parceira.
              </p>
            </div>

            {/* Campo de busca instantânea por código / título / loja */}
            <div className="w-full lg:w-96 relative">
              <Search className="w-4 h-4 text-[#5C574F] absolute left-3.5 top-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Digite o código (ex: 042), produto ou loja..."
                className="w-full pl-10 pr-10 py-2.5 bg-[#FFFDF9] border border-[var(--searchy-border-strong)] rounded-sm text-xs sm:text-sm text-[#171717] placeholder:text-[#5C574F]/70 focus:outline-none focus:border-[#171717]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-3 top-2.5 p-0.5 text-[#5C574F] hover:text-[#171717] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Aviso de Transparência e Boas Práticas de Divulgação */}
          <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm px-4 py-3 flex items-start gap-3 text-xs text-[#5C574F]">
            <Info className="w-4 h-4 text-[#652D3C] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-[#171717] font-semibold">
                Transparência e boas práticas de divulgação:
              </strong>{' '}
              os itens desta página são curadoria Searchy com links para{' '}
              <strong className="text-[#171717]">lojas externas parceiras</strong> (podemos receber comissão de afiliado sem custo extra para você). Preços exibidos aqui são apenas{' '}
              <strong className="text-[#171717]">referenciais</strong> e podem variar no site de destino. A compra, entrega, troca e garantia são de responsabilidade da loja de destino. Registramos apenas a contagem anônima de cliques, sem coletar dados pessoais.
            </p>
          </div>
        </div>

        {/* Destaque por Deep Link (?achadinho=CODIGO) */}
        {!loading && focusedCode && (
          <section
            aria-label={`Achadinho código ${focusedCode}`}
            className="bg-[#FFFDF9] border border-[#652D3C]/35 rounded-sm p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-4 border-b border-[var(--searchy-border)]">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono font-bold text-[#652D3C] tabular-nums">
                  CÓDIGO #{focusedCode}
                </span>
                <span aria-hidden="true" className="text-[#A58B64]">
                  ·
                </span>
                <span className="text-[#5C574F]">
                  {focusedItem
                    ? 'Item localizado pelo link direto'
                    : 'Código não encontrado entre os achadinhos publicados'}
                </span>
              </div>
              <button
                type="button"
                onClick={clearFocusedCode}
                className="text-xs font-medium text-[#5C574F] hover:text-[#171717] underline underline-offset-2 cursor-pointer whitespace-nowrap"
              >
                Ver todos os achadinhos
              </button>
            </div>

            {focusedItem ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-4">
                  <div className="aspect-[4/3] w-full bg-[#EDE6DB] rounded-sm overflow-hidden border border-[var(--searchy-border)]">
                    {focusedItem.imageUrl && !brokenImages[`focus-${focusedItem.id}`] ? (
                      <img
                        src={focusedItem.imageUrl}
                        alt={focusedItem.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [`focus-${focusedItem.id}`]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-[#5C574F] gap-1.5 p-4 text-center">
                        <ImageOff className="w-6 h-6 opacity-60" />
                        <span className="text-xs font-mono">#{focusedItem.code}</span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="md:col-span-8 space-y-3">
                  <p className="text-xs text-[#5C574F]">
                    <span className="font-mono font-semibold text-[#652D3C] tabular-nums">
                      #{focusedItem.code}
                    </span>
                    {' · '}
                    <span>Vendido por {focusedItem.sourceLabel}</span>
                    {focusedItem.categoryTag && (
                      <>
                        {' · '}
                        <span>{focusedItem.categoryTag}</span>
                      </>
                    )}
                  </p>

                  <h2
                    className="font-serif text-2xl sm:text-3xl font-medium text-[#171717] leading-tight"
                    style={{ textWrap: 'balance' }}
                  >
                    {focusedItem.title}
                  </h2>

                  {focusedItem.description && (
                    <p className="text-xs sm:text-sm text-[#5C574F] leading-relaxed max-w-2xl">
                      {focusedItem.description}
                    </p>
                  )}

                  <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2 pt-1 tabular-nums">
                    {focusedItem.priceLabel && (
                      <div>
                        <span className="text-lg font-mono font-bold text-[#171717]">
                          Ref. {focusedItem.priceLabel}
                        </span>
                        <span className="text-[11px] text-[#5C574F] ml-2">
                          (sujeito a alteração na loja parceira)
                        </span>
                      </div>
                    )}
                    {focusedItem.couponCode && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `focus-coupon-${focusedItem.id}`,
                            focusedItem.couponCode,
                            `Cupom ${focusedItem.couponCode} copiado!`
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#F8F6F1] hover:bg-[#EDE6DB] border border-[#D8CBBB] rounded-xs text-xs font-mono font-semibold text-[#652D3C] cursor-pointer whitespace-nowrap"
                      >
                        <Ticket className="w-3.5 h-3.5" />
                        <span>Cupom: {focusedItem.couponCode}</span>
                        {copiedKey === `focus-coupon-${focusedItem.id}` ? (
                          <Check className="w-3 h-3 text-emerald-700" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <a
                      href={buildAchadinhoGoUrl(focusedItem.code, 'PAGE')}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors whitespace-nowrap"
                    >
                      <span>Ver achadinho na {focusedItem.sourceLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          `focus-link-${focusedItem.id}`,
                          buildAchadinhoDirectLink(origin, focusedItem.code),
                          `Link direto do #${focusedItem.code} copiado!`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-3 bg-[#F8F6F1] hover:bg-[#EDE6DB] text-[#171717] border border-[var(--searchy-border-strong)] text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === `focus-link-${focusedItem.id}` ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" />
                      )}
                      <span>Compartilhar link</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#5C574F]">
                O código <strong className="font-mono text-[#171717]">#{focusedCode}</strong> não está disponível no momento. Confira abaixo os demais achadinhos publicados.
              </p>
            )}
          </section>
        )}

        {/* Controles segmentados de filtro por Loja Parceira e Categoria */}
        {!loading && items.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {sources.length > 1 && (
                <div
                  role="group"
                  aria-label="Filtrar por loja parceira"
                  className="inline-flex flex-wrap border border-[var(--searchy-border-strong)] rounded-sm overflow-hidden bg-[#FFFDF9] text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedSource('all')}
                    className={`px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      selectedSource === 'all'
                        ? 'bg-[#171717] text-[#F8F6F1]'
                        : 'text-[#5C574F] hover:text-[#171717]'
                    }`}
                  >
                    Todas as lojas
                  </button>
                  {sources.map((src) => (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setSelectedSource(src)}
                      className={`px-3 py-1.5 font-medium border-l border-[var(--searchy-border)] transition-colors cursor-pointer whitespace-nowrap ${
                        selectedSource === src
                          ? 'bg-[#171717] text-[#F8F6F1]'
                          : 'text-[#5C574F] hover:text-[#171717]'
                      }`}
                    >
                      {src}
                    </button>
                  ))}
                </div>
              )}

              {tags.length > 0 && (
                <div
                  role="group"
                  aria-label="Filtrar por categoria"
                  className="inline-flex flex-wrap border border-[var(--searchy-border)] rounded-sm overflow-hidden bg-[#FFFDF9] text-xs"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedTag('all')}
                    className={`px-3 py-1.5 font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      selectedTag === 'all'
                        ? 'bg-[#652D3C] text-[#F8F6F1]'
                        : 'text-[#5C574F] hover:text-[#171717]'
                    }`}
                  >
                    Todas as tags
                  </button>
                  {tags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setSelectedTag(tag)}
                      className={`px-3 py-1.5 font-medium border-l border-[var(--searchy-border)] transition-colors cursor-pointer whitespace-nowrap ${
                        selectedTag === tag
                          ? 'bg-[#652D3C] text-[#F8F6F1]'
                          : 'text-[#5C574F] hover:text-[#171717]'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="text-xs text-[#5C574F] tabular-nums whitespace-nowrap">
              {filteredItems.length}{' '}
              {filteredItems.length === 1 ? 'achadinho encontrado' : 'achadinhos encontrados'}
            </div>
          </div>
        )}

        {/* Grade Editorial de Achadinhos */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#EDE6DB]" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-28 bg-[#EDE6DB] rounded-xs" />
                  <div className="h-5 w-4/5 bg-[#EDE6DB] rounded-xs" />
                  <div className="h-9 w-full bg-[#EDE6DB] rounded-xs mt-3" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-10 text-center space-y-3">
            <p className="font-serif text-xl text-[#171717]">{error}</p>
            <button
              type="button"
              onClick={() => void loadAchadinhos()}
              className="px-5 py-2 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer transition-colors"
            >
              Tentar novamente
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-12 text-center space-y-3">
            <p className="font-serif text-2xl text-[#171717]">
              {items.length === 0
                ? 'Em breve novos achadinhos selecionados'
                : 'Nenhum achadinho encontrado para este filtro'}
            </p>
            <p className="text-xs text-[#5C574F] max-w-md mx-auto">
              {items.length === 0
                ? 'Ainda não há links parceiros publicados. Volte para explorar a coleção autoral da loja.'
                : 'Verifique o código digitado ou limpe os filtros para ver toda a seleção.'}
            </p>
            {items.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedSource('all');
                  setSelectedTag('all');
                }}
                className="px-5 py-2 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer transition-colors"
              >
                Limpar filtros
              </button>
            ) : (
              <button
                type="button"
                onClick={onBackToStore}
                className="px-5 py-2 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer transition-colors"
              >
                Explorar coleção {storeName}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredItems.map((item) => {
              const isBroken = brokenImages[item.id];
              const isFocused = focusedCode === item.code;
              const directLink = buildAchadinhoDirectLink(origin, item.code);

              return (
                <article
                  key={item.id}
                  className={`bg-[#FFFDF9] border rounded-sm overflow-hidden flex flex-col justify-between transition-colors ${
                    isFocused
                      ? 'border-[#652D3C]'
                      : 'border-[var(--searchy-border)] hover:border-[#A58B64]'
                  }`}
                >
                  <div>
                    {/* Imagem uniforme 4:3 com fallback resiliente */}
                    <div className="aspect-[4/3] w-full bg-[#EDE6DB] overflow-hidden border-b border-[var(--searchy-border)]">
                      {item.imageUrl && !isBroken ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[#5C574F] gap-1.5 p-4 text-center">
                          <ImageOff className="w-6 h-6 opacity-50" />
                          <span className="font-mono text-xs font-semibold text-[#652D3C]">
                            #{item.code}
                          </span>
                          <span className="text-[11px] opacity-75">{item.sourceLabel}</span>
                        </div>
                      )}
                    </div>

                    {/* Corpo tipográfico limpo (zero pílulas decorativas) */}
                    <div className="p-4 sm:p-5 space-y-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#5C574F]">
                        <span className="font-mono font-bold text-[#652D3C] tabular-nums">
                          #{item.code}
                        </span>
                        <span className="truncate">
                          Vendido por <strong className="font-semibold text-[#171717]">{item.sourceLabel}</strong>
                          {item.categoryTag ? ` · ${item.categoryTag}` : ''}
                        </span>
                      </div>

                      <h2 className="font-serif text-lg sm:text-xl font-medium text-[#171717] leading-snug line-clamp-2">
                        {item.title}
                      </h2>

                      {item.description && (
                        <p className="text-xs text-[#5C574F] leading-relaxed line-clamp-2">
                          {item.description}
                        </p>
                      )}

                      {(item.priceLabel || item.couponCode) && (
                        <div className="pt-1.5 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                          {item.priceLabel ? (
                            <div className="text-xs">
                              <span className="font-mono font-bold text-sm text-[#171717]">
                                Ref. {item.priceLabel}
                              </span>
                              <span className="text-[10px] text-[#5C574F] block">
                                Preço referencial na loja externa
                              </span>
                            </div>
                          ) : (
                            <span />
                          )}

                          {item.couponCode && (
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  `coupon-${item.id}`,
                                  item.couponCode,
                                  `Cupom ${item.couponCode} copiado!`
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#F8F6F1] hover:bg-[#EDE6DB] border border-[#D8CBBB] rounded-xs text-[11px] font-mono font-semibold text-[#652D3C] cursor-pointer whitespace-nowrap"
                              title="Copiar código do cupom"
                            >
                              <Ticket className="w-3 h-3" />
                              <span>{item.couponCode}</span>
                              {copiedKey === `coupon-${item.id}` ? (
                                <Check className="w-3 h-3 text-emerald-700" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Ação Externa Explícita (sem carrinho nem checkout) */}
                  <div className="px-4 sm:px-5 pb-4 sm:pb-5 pt-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <a
                        href={buildAchadinhoGoUrl(item.code, 'PAGE')}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium tracking-wide rounded-sm transition-colors whitespace-nowrap"
                      >
                        <span className="truncate">Ver achadinho na {item.sourceLabel}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            `share-${item.id}`,
                            directLink,
                            `Link do achadinho #${item.code} copiado!`
                          )
                        }
                        className="p-2.5 bg-[#F8F6F1] hover:bg-[#EDE6DB] text-[#171717] border border-[var(--searchy-border-strong)] rounded-sm cursor-pointer shrink-0 transition-colors"
                        title={`Copiar link direto do achadinho #${item.code}`}
                        aria-label={`Copiar link direto do achadinho #${item.code}`}
                      >
                        {copiedKey === `share-${item.id}` ? (
                          <Check className="w-4 h-4 text-emerald-700" />
                        ) : (
                          <Share2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <p className="text-[10px] text-[#5C574F] leading-snug">
                      Curadoria Searchy. Compra, entrega, troca e garantia são de responsabilidade da loja de destino.
                    </p>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
