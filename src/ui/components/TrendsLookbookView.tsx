import React, { useEffect, useState } from 'react';
import { ArrowRight, Share2, Check } from 'lucide-react';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface LookbookHotspot {
  id: string;
  productId: string;
  xPercent: number;
  yPercent: number;
  label?: string;
  product: {
    id: string;
    name: string;
    slug: string;
    coverImage: string;
    minPriceCents: number;
    minPriceFormatted: string;
    basePriceFormatted: string;
    hasPromo: boolean;
    totalAvailable: number;
    inStock: boolean;
  };
}

interface LookbookPost {
  id: string;
  title: string;
  slug: string;
  subtitle: string;
  collectionTag: string;
  coverImageUrl: string;
  hotspots: LookbookHotspot[];
}

interface TrendsLookbookViewProps {
  onSelectProduct: (slug: string) => void;
}

export const TrendsLookbookView: React.FC<TrendsLookbookViewProps> = ({ onSelectProduct }) => {
  const [looks, setLooks] = useState<LookbookPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [selectedHotspotByPost, setSelectedHotspotByPost] = useState<Record<string, string>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchLooks = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/lookbook');
      const json = await res.json();
      if (json.success) {
        const list: LookbookPost[] = json.data || [];
        setLooks(list);
        const initialSelection: Record<string, string> = {};
        for (const post of list) {
          if (post.hotspots?.[0]) {
            initialSelection[post.id] = post.hotspots[0].id;
          }
        }
        setSelectedHotspotByPost(initialSelection);
      } else {
        setError('Não foi possível carregar os editoriais do Lookbook.');
      }
    } catch {
      setError('Falha ao conectar ao catálogo editorial.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLooks();
  }, []);

  const collections = Array.from(new Set(looks.map((l) => l.collectionTag))).filter(Boolean);
  const visibleLooks =
    collectionFilter === 'all'
      ? looks
      : looks.filter((l) => l.collectionTag === collectionFilter);

  const handleShareLook = async (post: LookbookPost) => {
    const shareUrl = `${window.location.origin}/?look=${post.slug}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedId(post.id);
      setTimeout(() => setCopiedId(null), 2400);
    } catch {
      setCopiedId(post.id);
      setTimeout(() => setCopiedId(null), 2400);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-8 pb-20">
      <div className="bg-[#EDE6DB] border border-[var(--searchy-border)] p-6 sm:p-8 rounded-md flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-[#652D3C] mb-1.5">
            Tendências & Lookbook Searchy · by Edson Grubert
          </p>
          <h2 className="text-2xl sm:text-3xl font-serif font-medium text-[#171717]">
            Editorial Interativo Conectado ao Acervo
          </h2>
          <p className="text-xs sm:text-sm text-[#5C574F] mt-2 max-w-2xl">
            Toque nos marcadores numerados sobre cada fotografia para explorar a modelagem, conferir preço atualizado em tempo real e abrir a peça desejada.
          </p>
        </div>

        {collections.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setCollectionFilter('all')}
              className={`px-3.5 py-2 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                collectionFilter === 'all'
                  ? 'bg-[#171717] text-[#F8F6F1]'
                  : 'bg-[#FFFDF9] text-[#5C574F] border border-[var(--searchy-border)] hover:text-[#171717]'
              }`}
            >
              Todos os Looks
            </button>
            {collections.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setCollectionFilter(tag)}
                className={`px-3.5 py-2 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  collectionFilter === tag
                    ? 'bg-[#171717] text-[#F8F6F1]'
                    : 'bg-[#FFFDF9] text-[#5C574F] border border-[var(--searchy-border)] hover:text-[#171717]'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[1, 2].map((sk) => (
            <div
              key={sk}
              className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-md overflow-hidden"
            >
              <div className="aspect-[4/3] w-full skeleton-shimmer" />
              <div className="p-5 space-y-3">
                <div className="h-4 w-1/3 skeleton-shimmer rounded-xs" />
                <div className="h-6 w-2/3 skeleton-shimmer rounded-xs" />
                <div className="h-14 w-full skeleton-shimmer rounded-xs" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] p-10 rounded-md text-center space-y-3">
          <p className="font-serif text-lg text-[#171717]">{error}</p>
          <button
            type="button"
            onClick={fetchLooks}
            className="px-5 py-2 bg-[#171717] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer hover:bg-[#652D3C]"
          >
            Tentar novamente
          </button>
        </div>
      ) : visibleLooks.length === 0 ? (
        <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] p-10 rounded-md text-center">
          <p className="font-serif text-lg text-[#171717]">Nenhum editorial publicado nesta coleção.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {visibleLooks.map((look, i) => {
            const selectedHs =
              look.hotspots.find((h) => h.id === selectedHotspotByPost[look.id]) ||
              look.hotspots[0] ||
              null;

            return (
              <article
                key={look.id}
                className={`bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-md overflow-hidden flex flex-col justify-between ${
                  i === 0 ? 'md:col-span-2' : ''
                }`}
              >
                <div className={`relative w-full bg-[#EDE6DB] ${i === 0 ? 'aspect-[16/9]' : 'aspect-[4/3]'}`}>
                  <BoutiqueImage
                    src={look.coverImageUrl}
                    alt={look.title}
                    fallbackLabel={look.title}
                    className="w-full h-full object-cover"
                  />

                  {look.hotspots.map((hs, idx) => {
                    const isSelected = selectedHs?.id === hs.id;
                    return (
                      <button
                        key={hs.id}
                        type="button"
                        aria-label={`Ver peça ${hs.product.name}`}
                        onClick={() =>
                          setSelectedHotspotByPost((prev) => ({ ...prev, [look.id]: hs.id }))
                        }
                        style={{ left: `${hs.xPercent}%`, top: `${hs.yPercent}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 flex items-center justify-center text-xs font-bold shadow-lg transition-all cursor-pointer tabular-nums ${
                          isSelected
                            ? 'bg-[#652D3C] text-[#F8F6F1] border-[#F8F6F1] scale-115 ring-4 ring-[#652D3C]/30'
                            : 'bg-[#171717]/85 text-[#F8F6F1] border-[#F8F6F1] hover:bg-[#652D3C]'
                        }`}
                      >
                        {idx + 1}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => handleShareLook(look)}
                    className="absolute top-3 right-3 px-3 py-1.5 bg-[#FFFDF9]/95 text-[#171717] border border-[var(--searchy-border)] rounded-sm text-[11px] font-medium flex items-center gap-1.5 hover:bg-[#171717] hover:text-[#F8F6F1] transition-colors cursor-pointer"
                  >
                    {copiedId === look.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Link copiado</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Compartilhar</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#A58B64] font-medium tabular-nums">
                      {look.collectionTag} · {look.hotspots.length}{' '}
                      {look.hotspots.length === 1 ? 'peça catalogada' : 'peças catalogadas'}
                    </p>
                    <h3 className="text-xl font-serif text-[#171717] font-medium mt-1">
                      {look.title}
                    </h3>
                    <p className="text-xs text-[#5C574F] mt-1">{look.subtitle}</p>
                  </div>

                  {look.hotspots.length > 1 && (
                    <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                      {look.hotspots.map((hs, idx) => {
                        const active = selectedHs?.id === hs.id;
                        return (
                          <button
                            key={hs.id}
                            type="button"
                            onClick={() =>
                              setSelectedHotspotByPost((prev) => ({ ...prev, [look.id]: hs.id }))
                            }
                            className={`px-3 py-1.5 text-xs rounded-sm border whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                              active
                                ? 'bg-[#171717] text-[#F8F6F1] border-[#171717]'
                                : 'bg-[#F8F6F1] text-[#5C574F] border-[var(--searchy-border)] hover:text-[#171717]'
                            }`}
                          >
                            {idx + 1}. {hs.label || hs.product.name}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {selectedHs ? (
                    <div className="bg-[#F8F6F1] border border-[var(--searchy-border)] p-3.5 rounded-sm flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-16 bg-[#EDE6DB] rounded-xs overflow-hidden shrink-0 border border-[var(--searchy-border)]">
                          <BoutiqueImage
                            src={selectedHs.product.coverImage}
                            alt={selectedHs.product.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] uppercase tracking-wider text-[#5C574F] block">
                            Peça do Look ·{' '}
                            {selectedHs.product.inStock
                              ? `${selectedHs.product.totalAvailable} un. disponíveis`
                              : 'Sob consulta'}
                          </span>
                          <span className="text-xs sm:text-sm font-medium text-[#171717] block truncate">
                            {selectedHs.product.name}
                          </span>
                          <div className="flex items-baseline gap-2 mt-0.5 tabular-nums">
                            <span className="text-xs font-semibold text-[#652D3C]">
                              {selectedHs.product.minPriceFormatted}
                            </span>
                            {selectedHs.product.hasPromo && (
                              <span className="text-[11px] text-[#5C574F] line-through">
                                {selectedHs.product.basePriceFormatted}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(selectedHs.product.slug)}
                        className="px-4 py-2 bg-[#171717] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider flex items-center gap-1.5 rounded-sm hover:bg-[#652D3C] transition-colors shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        <span>Ver peça</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
