import React from 'react';
import { formatBRL } from '../../shared/domain/money.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface ProductCardProps {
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
    promoPercent?: number;
    colors: { name: string; hex: string }[];
    sizes: string[];
    variantCount: number;
  };
  onSelect: (slug: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelect }) => {
  const hasPromo = product.minPriceCents < product.maxPriceCents;
  const promoPercent =
    product.promoPercent && product.promoPercent > 0
      ? product.promoPercent
      : hasPromo && product.maxPriceCents > 0
      ? Math.round(((product.maxPriceCents - product.minPriceCents) / product.maxPriceCents) * 100)
      : 0;
  const installments = Math.round(product.minPriceCents / 6);
  const pixCents = product.pixPriceCents ?? Math.round(product.minPriceCents * 0.95);
  const secondaryImage =
    product.images?.find((url) => url && url !== product.coverImage) || null;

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
          className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-500 ease-out"
        />

        {secondaryImage && (
          <BoutiqueImage
            src={secondaryImage}
            alt={`${product.name} - vista alternativa`}
            fallbackLabel={product.name}
            className="hidden sm:block absolute inset-0 w-full h-full object-cover object-center opacity-0 group-hover:opacity-100 transition-opacity duration-500 ease-out"
          />
        )}

        {hasPromo && promoPercent > 0 && (
          <span className="absolute top-3 left-3 bg-[#652D3C] text-[#F8F6F1] text-[10px] tracking-widest uppercase font-semibold px-2.5 py-0.5 rounded-xs tabular-nums">
            -{promoPercent}% OFF
          </span>
        )}

        <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/60 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          <span className="text-[#171717] text-xs font-medium uppercase tracking-wider bg-[#F8F6F1] px-4 py-1.5 rounded-xs">
            Ver Medidas & Comprar
          </span>
        </div>
      </div>

      <div className="p-4 flex flex-col flex-1 justify-between gap-2">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-[#5C574F] truncate">
            {product.fabricDetails ? product.fabricDetails.split(',')[0] : 'Searchy Autoral'}
            {product.colors.length > 0 && ` · ${product.colors.length} ${product.colors.length === 1 ? 'tom' : 'tons'}`}
          </p>

          <h3 className="font-serif text-lg text-[#171717] group-hover:text-[#652D3C] transition-colors line-clamp-1 mt-1">
            {product.name}
          </h3>
        </div>

        <div className="pt-2 border-t border-[var(--searchy-border)] flex items-baseline justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold text-[#171717] tabular-nums">
                {product.minPriceFormatted}
              </span>
              {hasPromo && (
                <span className="text-[11px] text-[#5C574F]/70 line-through tabular-nums">
                  {formatBRL(product.maxPriceCents)}
                </span>
              )}
            </div>
            <span className="block text-[11px] font-medium text-[#652D3C] tabular-nums">
              {formatBRL(pixCents)} no PIX
            </span>
            <span className="block text-[11px] text-[#5C574F] tabular-nums">
              6x de {formatBRL(installments)} sem juros
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {product.colors.slice(0, 4).map((c, i) => (
              <span
                key={i}
                className="w-2.5 h-2.5 rounded-full border border-black/15"
                style={{ backgroundColor: c.hex }}
                title={c.name}
              />
            ))}
          </div>
        </div>
      </div>
    </article>
  );
};
