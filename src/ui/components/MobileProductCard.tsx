import React from 'react';
import { formatBRL } from '../../shared/domain/money.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface MobileProductCardProps {
  product: {
    id: string;
    name: string;
    slug: string;
    description: string;
    fabricDetails: string;
    coverImage: string;
    images?: string[];
    minPriceCents: number;
    maxPriceCents: number;
    minPriceFormatted: string;
    pixPriceCents?: number;
    pixPriceFormatted?: string;
    promoPercent?: number;
    colors: { name: string; hex: string }[];
    sizes: string[];
    variantCount: number;
    affinityPercent?: number;
  };
  onSelect: (slug: string) => void;
}

export const MobileProductCard: React.FC<MobileProductCardProps> = ({ product, onSelect }) => {
  const hasPromo = product.minPriceCents < product.maxPriceCents;
  const promoPercent =
    product.promoPercent && product.promoPercent > 0
      ? product.promoPercent
      : hasPromo && product.maxPriceCents > 0
      ? Math.round(((product.maxPriceCents - product.minPriceCents) / product.maxPriceCents) * 100)
      : 0;
  const installmentCents = Math.round(product.minPriceCents / 6);
  const pixCents = product.pixPriceCents ?? Math.round(product.minPriceCents * 0.95);
  const secondaryImage =
    product.images?.find((url) => url && url !== product.coverImage) || null;
  const photoCount = product.images?.length || 1;
  const hasAffinity = typeof product.affinityPercent === 'number' && product.affinityPercent > 0;

  return (
    <article
      onClick={() => onSelect(product.slug)}
      className="group cursor-pointer flex flex-col bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--searchy-border-strong)] hover:shadow-sm"
    >
      <div className="relative aspect-[3/4] w-full bg-[#EDE6DB] overflow-hidden">
        <BoutiqueImage
          src={product.coverImage}
          alt={product.name}
          fallbackLabel={product.name}
          className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />

        {secondaryImage && (
          <BoutiqueImage
            src={secondaryImage}
            alt={`${product.name} - vista alternativa`}
            fallbackLabel={product.name}
            className="hidden sm:block absolute inset-0 w-full h-full object-cover object-center opacity-0 group-hover:opacity-100 transition-opacity duration-500 ease-out"
          />
        )}

        {hasAffinity ? (
          <span className="absolute top-2.5 left-2.5 bg-[#171717]/85 text-[#F8F6F1] text-[10px] tracking-wider uppercase font-medium px-2 py-0.5 rounded-xs tabular-nums">
            {product.affinityPercent}% afinidade
          </span>
        ) : hasPromo && promoPercent > 0 ? (
          <span className="absolute top-2.5 left-2.5 bg-[#652D3C] text-[#F8F6F1] text-[10px] tracking-widest uppercase font-semibold px-2 py-0.5 rounded-xs tabular-nums">
            -{promoPercent}% OFF
          </span>
        ) : null}

        {photoCount > 1 && (
          <span className="absolute top-2.5 right-2.5 bg-[#171717]/65 text-[#F8F6F1] text-[10px] tracking-wider uppercase px-1.5 py-0.5 rounded-xs tabular-nums backdrop-blur-xs">
            {photoCount} fotos
          </span>
        )}

        <div className="hidden sm:flex absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/55 via-black/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 justify-center">
          <span className="bg-[#F8F6F1] text-[#171717] text-[11px] font-medium tracking-wider uppercase px-4 py-1.5 rounded-xs">
            Conheça a peça
          </span>
        </div>
      </div>

      <div className="p-3 sm:p-4 flex flex-col justify-between flex-1 gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#5C574F] truncate">
            {product.fabricDetails ? product.fabricDetails.split(',')[0] : 'Coleção Autoral'}
            {product.colors.length > 0 && ` · ${product.colors.length} ${product.colors.length === 1 ? 'cor' : 'cores'}`}
          </p>

          <h3 className="font-serif text-base sm:text-lg text-[#171717] leading-snug line-clamp-2 mt-1 group-hover:text-[#652D3C] transition-colors">
            {product.name}
          </h3>
        </div>

        <div className="pt-2 border-t border-[var(--searchy-border)] flex items-end justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-sm sm:text-[15px] font-semibold text-[#171717] tabular-nums">
                {product.minPriceFormatted}
              </span>
              {hasPromo && (
                <span className="text-[11px] text-[#5C574F]/70 line-through tabular-nums">
                  {formatBRL(product.maxPriceCents)}
                </span>
              )}
            </div>
            <span className="block text-[11px] font-medium text-[#652D3C] tabular-nums mt-0.5">
              {formatBRL(pixCents)} no PIX
            </span>
            <span className="block text-[10px] text-[#5C574F] tabular-nums">
              ou 6x de {formatBRL(installmentCents)} sem juros
            </span>
          </div>

          {product.colors.length > 0 && (
            <div className="flex items-center gap-1 pb-1 shrink-0" aria-label="Cores disponíveis">
              {product.colors.slice(0, 3).map((c, i) => (
                <span
                  key={i}
                  className="w-2.5 h-2.5 rounded-full border border-black/15"
                  style={{ backgroundColor: c.hex }}
                  title={c.name}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
