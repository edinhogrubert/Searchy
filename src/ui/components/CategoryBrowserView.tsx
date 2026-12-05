import React, { useState } from 'react';
import { formatBRL } from '../../shared/domain/money.ts';
import { CategoryItem } from '../types.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface CategoryBrowserViewProps {
  onSelectProduct: (slug: string) => void;
  products: any[];
  categories?: CategoryItem[];
}

export const CategoryBrowserView: React.FC<CategoryBrowserViewProps> = ({
  onSelectProduct,
  products,
  categories = [],
}) => {
  const activeCategories = categories && categories.length > 0
    ? categories.filter(c => c.isActive)
    : [
        { id: 'cat-1', slug: 'vestidos-macacoes', name: 'Vestidos & Macacões' },
        { id: 'cat-3', slug: 'calcas-alfaiataria', name: 'Calças & Alfaiataria' },
        { id: 'cat-2', slug: 'blusas-camisas', name: 'Blusas & Camisas' },
        { id: 'cat-4', slug: 'casacos-blazers', name: 'Casacos & Blazers' },
        { id: 'cat-5', slug: 'saias-shorts', name: 'Saias & Shorts' },
        { id: 'cat-6', slug: 'bolsas-acessorios', name: 'Bolsas & Acessórios' },
      ];

  const [activeCategorySlug, setActiveCategorySlug] = useState<string>(activeCategories[0]?.slug || 'vestidos-macacoes');

  const currentCat = activeCategories.find(c => c.slug === activeCategorySlug) || activeCategories[0];

  const filteredProducts = products.filter(p => {
    if (currentCat && p.categoryId === currentCat.id) {
      return true;
    }
    if (activeCategorySlug === 'vestidos-macacoes') return p.slug.includes('vestido') || p.slug.includes('macacao');
    if (activeCategorySlug === 'calcas-alfaiataria') return p.slug.includes('calca');
    if (activeCategorySlug === 'blusas-camisas') return p.slug.includes('camiseta') || p.slug.includes('camisa') || p.slug.includes('blusa') || p.slug.includes('regata');
    if (activeCategorySlug === 'casacos-blazers') return p.slug.includes('blazer') || p.slug.includes('trench') || p.slug.includes('conjunto');
    if (activeCategorySlug === 'saias-shorts') return p.slug.includes('saia') || p.slug.includes('shorts');
    if (activeCategorySlug === 'bolsas-acessorios') return p.slug.includes('bolsa') || p.slug.includes('clutch');
    return false;
  });

  return (
    <div className="max-w-7xl mx-auto flex bg-[#F8F6F1] min-h-[calc(100vh-140px)] border-b border-[var(--searchy-border)]">
      <div className="w-32 sm:w-48 bg-[#EDE6DB]/60 border-r border-[var(--searchy-border)] shrink-0 overflow-y-auto">
        {activeCategories.map((cat) => {
          const isActive = activeCategorySlug === cat.slug;
          return (
            <button
              key={cat.slug}
              onClick={() => setActiveCategorySlug(cat.slug)}
              className={`w-full py-4 px-3 text-left text-xs transition-colors border-b border-[var(--searchy-border)] cursor-pointer ${
                isActive
                  ? 'bg-[#FFFDF9] text-[#171717] font-semibold'
                  : 'text-[#5C574F] hover:text-[#171717] hover:bg-[#EDE6DB]/50'
              }`}
            >
              <span className="leading-snug line-clamp-2">{cat.name}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 p-4 sm:p-6 overflow-y-auto">
        <div className="mb-4 flex items-baseline justify-between border-b border-[var(--searchy-border)] pb-3">
          <h2 className="font-serif text-xl sm:text-2xl text-[#171717] font-medium">
            {activeCategories.find(c => c.slug === activeCategorySlug)?.name}
          </h2>
          <span className="text-xs text-[#5C574F] tabular-nums">
            {filteredProducts.length} {filteredProducts.length === 1 ? 'peça' : 'peças'}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5">
          {filteredProducts.map((prod) => {
            const hasPromo = prod.minPriceCents < prod.maxPriceCents;
            const pixCents = prod.pixPriceCents ?? Math.round(prod.minPriceCents * 0.95);
            return (
              <article
                key={prod.id}
                onClick={() => onSelectProduct(prod.slug)}
                className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm overflow-hidden cursor-pointer group hover:border-[var(--searchy-border-strong)] transition-colors"
              >
                <div className="relative aspect-[3/4] bg-[#EDE6DB] overflow-hidden">
                  <BoutiqueImage
                    src={prod.coverImage}
                    alt={prod.name}
                    fallbackLabel={prod.name}
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  {hasPromo && prod.promoPercent > 0 && (
                    <span className="absolute top-2 left-2 bg-[#652D3C] text-[#F8F6F1] text-[10px] font-semibold px-1.5 py-0.5 rounded-xs tabular-nums">
                      -{prod.promoPercent}%
                    </span>
                  )}
                </div>
                <div className="p-2.5 sm:p-3">
                  <h3 className="font-serif text-sm text-[#171717] line-clamp-1">
                    {prod.name}
                  </h3>
                  <div className="flex items-baseline gap-1.5 mt-1">
                    <span className="text-xs font-semibold text-[#171717] tabular-nums">
                      {prod.minPriceFormatted}
                    </span>
                    {hasPromo && (
                      <span className="text-[10px] text-[#5C574F]/75 line-through tabular-nums">
                        {formatBRL(prod.maxPriceCents)}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-[#652D3C] font-medium tabular-nums block">
                    {formatBRL(pixCents)} no PIX
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
};
