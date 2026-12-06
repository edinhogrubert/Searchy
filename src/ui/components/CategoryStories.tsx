import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CategoryItem } from '../types.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface CategoryStoriesProps {
  onSelectCategory: (slug: string | null) => void;
  selectedCategory: string | null;
  categories?: CategoryItem[];
}

export const CategoryStories: React.FC<CategoryStoriesProps> = ({
  onSelectCategory,
  selectedCategory,
  categories = [],
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  const defaultCategories = [
    {
      id: 'vestidos',
      slug: 'vestidos-macacoes',
      name: 'Vestidos',
      img: '/src/assets/images/product_vestido_bordo_1796440654301.jpg',
    },
    {
      id: 'blusas',
      slug: 'blusas-camisas',
      name: 'Blusas, Ca...',
      img: '/src/assets/images/product_camisa_seda_1796440652111.jpg',
    },
    {
      id: 'calcas',
      slug: 'calcas-alfaiataria',
      name: 'Calças',
      img: '/src/assets/images/product_alfaiataria_blazer_1796440652241.jpg',
    },
    {
      id: 'casacos',
      slug: 'casacos-blazers',
      name: 'Casacos',
      img: '/src/assets/images/product_alfaiataria_blazer_1796440652241.jpg',
    },
    {
      id: 'saias',
      slug: 'saias-shorts',
      name: 'Saias',
      img: '/src/assets/images/product_vestido_linho_1796440652245.jpg',
    },
    {
      id: 'bolsas',
      slug: 'bolsas-acessorios',
      name: 'Bolsas',
      img: '/src/assets/images/searchy_hero_collection_1796440651830.jpg',
    },
  ];

  const activeCategoryItems =
    categories && categories.length > 0
      ? categories
          .filter((c) => c.isActive)
          .map((c, idx) => ({
            id: c.id,
            slug: c.slug,
            name: c.name.split('&')[0].trim(),
            img: c.imageUrl || defaultCategories[idx % defaultCategories.length].img,
          }))
      : defaultCategories;

  const circleItems: { id: string; slug: string | null; name: string; img: string }[] = [
    {
      id: 'ver-tudo',
      slug: null,
      name: 'Ver Tudo',
      img: '/src/assets/images/searchy_hero_collection_1796440651830.jpg',
    },
    ...activeCategoryItems,
  ];

  const scrollByAmount = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <section
      aria-label="Categorias rápidas"
      className="relative w-full px-3 sm:px-6 py-2 sm:py-2.5"
    >
      <div className="relative max-w-6xl mx-auto flex items-center justify-center">
        <button
          type="button"
          onClick={() => scrollByAmount(-240)}
          aria-label="Categorias anteriores"
          className="hidden sm:flex absolute left-0 z-10 w-7 h-7 rounded-full bg-white/95 border border-zinc-200 shadow-xs items-center justify-center text-zinc-700 hover:bg-zinc-100 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div
          ref={scrollRef}
          className="flex items-start justify-start sm:justify-center gap-3.5 sm:gap-6 overflow-x-auto no-scrollbar px-2 sm:px-9 py-0.5 w-full"
        >
          {circleItems.map((item) => {
            const isActive =
              item.slug === null ? selectedCategory === null : selectedCategory === item.slug;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  onSelectCategory(item.slug === null ? null : isActive ? null : item.slug)
                }
                className="group flex flex-col items-center shrink-0 w-16 sm:w-[74px] cursor-pointer focus:outline-none"
              >
                <div
                  className={`w-13 h-13 sm:w-15 sm:h-15 rounded-full overflow-hidden p-0.5 transition-all duration-200 bg-white ${
                    isActive
                      ? 'border-2 border-[#171717] ring-2 ring-[#171717]/15 shadow-sm'
                      : 'border border-zinc-200 group-hover:border-[#652D3C]'
                  }`}
                >
                  <div className="w-full h-full rounded-full overflow-hidden bg-[#EDE6DB]">
                    <BoutiqueImage
                      src={item.img}
                      alt={item.name}
                      fallbackLabel={item.name}
                      className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                </div>
                <span
                  className={`mt-1 text-[11px] leading-tight text-center w-full truncate transition-colors ${
                    isActive
                      ? 'font-bold text-[#171717]'
                      : 'font-medium text-zinc-600 group-hover:text-[#171717]'
                  }`}
                >
                  {item.name}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => scrollByAmount(240)}
          aria-label="Próximas categorias"
          className="hidden sm:flex absolute right-0 z-10 w-7 h-7 rounded-full bg-white/95 border border-zinc-200 shadow-xs items-center justify-center text-zinc-700 hover:bg-zinc-100 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
};
