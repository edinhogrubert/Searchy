import React, { useEffect, useState } from 'react';
import { ChevronRight, Gift, Zap, Check } from 'lucide-react';
import { formatBRL } from '../../shared/domain/money.ts';
import { PublicCoupon } from '../types.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

export type QuickDiscoveryFilter =
  | 'para-voce'
  | 'envio-nacional'
  | 'novidades'
  | 'desconto'
  | 'mais-vendidos';

interface SuperOfertasBannerProps {
  products: any[];
  onSelectProduct: (slug: string) => void;
  onApplyCoupon?: (code: string) => Promise<boolean>;
  activeQuickFilter: QuickDiscoveryFilter;
  onSelectQuickFilter: (filter: QuickDiscoveryFilter) => void;
  onViewMore: () => void;
  ctaLabel?: string;
}

export const SuperOfertasBanner: React.FC<SuperOfertasBannerProps> = ({
  products = [],
  onSelectProduct,
  onApplyCoupon,
  activeQuickFilter,
  onSelectQuickFilter,
  onViewMore,
  ctaLabel = 'Ver mais',
}) => {
  const [secondsLeft, setSecondsLeft] = useState(4 * 3600 + 59 * 60 + 39);
  const [coupons, setCoupons] = useState<PublicCoupon[]>([]);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 4 * 3600 + 59 * 60 + 59));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    fetch('/api/v1/coupons/active')
      .then((r) => r.json())
      .then((json) => {
        if (json.success && Array.isArray(json.data)) {
          setCoupons(json.data);
        }
      })
      .catch(() => {});
  }, []);

  const hours = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const featuredCoupon = coupons[0] || {
    id: 'default-primeira',
    code: 'PRIMEIRACOMPRA',
    discountType: 'FIXED' as const,
    discountValue: 4000,
    minOrderCents: 19900,
    minOrderFormatted: 'R$ 199,00',
    expiresAt: null,
  };

  const couponHeadlineValue =
    featuredCoupon.discountType === 'PERCENT'
      ? `${featuredCoupon.discountValue}% OFF`
      : formatBRL(featuredCoupon.discountValue).replace(',00', '');

  const handleCopyCoupon = async () => {
    try {
      await navigator.clipboard.writeText(featuredCoupon.code);
    } catch {
      // Silencioso
    }
    if (onApplyCoupon) {
      await onApplyCoupon(featuredCoupon.code);
    }
    setCopiedCode(featuredCoupon.code);
    setTimeout(() => setCopiedCode(null), 2200);
  };

  // Ordena priorizando produtos com desconto real e limita até 8 cards na vitrine horizontal
  const offerProducts = [...products]
    .map((p) => {
      const currentPriceCents =
        p.minPriceCents ?? p.variants?.[0]?.promoPriceCents ?? p.variants?.[0]?.priceCents ?? 29900;
      const comparePriceCents =
        p.maxPriceCents ?? p.variants?.[0]?.priceCents ?? currentPriceCents;
      const discountPct =
        comparePriceCents > currentPriceCents
          ? Math.round(((comparePriceCents - currentPriceCents) / comparePriceCents) * 100)
          : 10;
      const syntheticOriginal =
        comparePriceCents > currentPriceCents
          ? comparePriceCents
          : Math.round(currentPriceCents * 1.12);

      return {
        id: p.id,
        slug: p.slug,
        name: p.name,
        img:
          p.coverImage ||
          p.primaryImage ||
          p.images?.[0]?.url ||
          '/src/assets/images/product_vestido_bordo_1796440654301.jpg',
        currentPriceCents,
        originalPriceCents: syntheticOriginal,
        discountPct,
        hasRealPromo: comparePriceCents > currentPriceCents,
      };
    })
    .sort((a, b) => Number(b.hasRealPromo) - Number(a.hasRealPromo) || b.discountPct - a.discountPct)
    .slice(0, 8);

  const quickChips: { id: QuickDiscoveryFilter; label: string }[] = [
    { id: 'para-voce', label: 'Para você' },
    { id: 'envio-nacional', label: '🇧🇷 Envio Nacional' },
    { id: 'novidades', label: '✨ Novidades' },
    { id: 'desconto', label: '🏷️ Desconto' },
    { id: 'mais-vendidos', label: '🔥 Mais Vendidos' },
  ];

  return (
    <section
      aria-label="SuperOfertas e Cupons"
      className="w-full px-3 sm:px-5 py-3 sm:py-4 space-y-3"
    >
      {/* Cabeçalho SuperOfertas + Relógio Regressivo + Ver mais */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          <div className="flex items-center gap-1 text-[#EE4D2D] font-extrabold text-sm sm:text-base tracking-tight">
            <Zap className="w-4 h-4 fill-[#EE4D2D] text-[#EE4D2D]" />
            <span>SuperOfertas</span>
          </div>

          <div
            className="flex items-center gap-1 font-mono text-[11px] font-bold"
            aria-label="Tempo restante das ofertas"
          >
            <span className="bg-[#171717] text-white px-1.5 py-0.5 rounded-xs tabular-nums">
              {hours}
            </span>
            <span className="text-[#171717] font-black">:</span>
            <span className="bg-[#171717] text-white px-1.5 py-0.5 rounded-xs tabular-nums">
              {mins}
            </span>
            <span className="text-[#171717] font-black">:</span>
            <span className="bg-[#171717] text-white px-1.5 py-0.5 rounded-xs tabular-nums">
              {secs}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onViewMore}
          className="text-xs font-medium text-zinc-600 hover:text-[#EE4D2D] flex items-center gap-0.5 cursor-pointer shrink-0 transition-colors"
        >
          <span>{ctaLabel}</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Linha Horizontal: Card de Cupom à esquerda + Ofertas Relâmpago */}
      <div className="flex items-stretch gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1">
        {/* Card de Cupom em Destaque */}
        <div className="w-36 sm:w-44 shrink-0 rounded-sm border border-[#F5B9A3] bg-gradient-to-b from-[#FFF9F6] to-[#FFF2EC] p-3 flex flex-col items-center justify-between text-center">
          <div className="space-y-1 flex flex-col items-center">
            <div className="w-8 h-8 rounded-full bg-[#FFE6DC] flex items-center justify-center text-[#EE4D2D]">
              <Gift className="w-4 h-4" />
            </div>
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#B83A1E] pt-0.5">
              NOVOS CLIENTES
            </p>
            <p className="text-xl sm:text-2xl font-black text-[#171717] leading-none tabular-nums">
              {couponHeadlineValue}
            </p>
            <p className="text-[11px] text-zinc-600 leading-tight">
              Cupom na 1ª compra
            </p>
          </div>

          <button
            type="button"
            onClick={handleCopyCoupon}
            className="w-full mt-2.5 py-1.5 px-2 bg-[#EE4D2D] hover:bg-[#D73211] text-white text-[10px] sm:text-[11px] font-black uppercase tracking-wide rounded-xs transition-colors cursor-pointer flex items-center justify-center gap-1 shadow-xs"
            title="Clique para copiar e aplicar cupom"
          >
            {copiedCode === featuredCoupon.code ? (
              <>
                <Check className="w-3 h-3" />
                <span>COPIADO!</span>
              </>
            ) : (
              <span className="truncate">{featuredCoupon.code}</span>
            )}
          </button>
        </div>

        {/* Cards de Produtos em SuperOferta */}
        {offerProducts.map((item) => (
          <article
            key={item.id}
            onClick={() => onSelectProduct(item.slug)}
            className="w-32 sm:w-36 shrink-0 group cursor-pointer flex flex-col justify-between bg-white border border-zinc-200/80 hover:border-[#EE4D2D]/60 rounded-sm overflow-hidden transition-all"
          >
            <div className="relative aspect-[3/4] w-full bg-[#EDE6DB] overflow-hidden">
              <BoutiqueImage
                src={item.img}
                alt={item.name}
                fallbackLabel={item.name}
                className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute top-1.5 left-1.5 bg-[#D92D20] text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-xs tabular-nums shadow-xs">
                -{item.discountPct}%
              </span>
            </div>

            <div className="p-2 space-y-0.5">
              <p className="text-xs sm:text-sm font-extrabold text-[#EE4D2D] tabular-nums leading-tight">
                {formatBRL(item.currentPriceCents)}
              </p>
              <p className="text-[10px] text-zinc-400 line-through tabular-nums leading-tight">
                {formatBRL(item.originalPriceCents)}
              </p>
            </div>
          </article>
        ))}
      </div>

      {/* Chips de Descoberta Rápida abaixo das ofertas */}
      <div className="pt-2 border-t border-zinc-200/70 flex items-center gap-2 overflow-x-auto no-scrollbar">
        {quickChips.map((chip) => {
          const isActive = activeQuickFilter === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => onSelectQuickFilter(chip.id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                isActive
                  ? 'bg-[#171717] text-white border-[#171717]'
                  : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700 border-zinc-200'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </section>
  );
};
