import React from 'react';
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
  const defaultCurated = [
    {
      id: 'alfaiataria',
      slug: 'calcas-alfaiataria',
      name: 'Alfaiataria',
      img: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=600&q=85',
    },
    {
      id: 'vestidos',
      slug: 'vestidos-macacoes',
      name: 'Vestidos',
      img: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?auto=format&fit=crop&w=600&q=85',
    },
    {
      id: 'essenciais',
      slug: 'blusas-camisas',
      name: 'Essenciais',
      img: 'https://images.unsplash.com/photo-1564257631407-4deb1f99d992?auto=format&fit=crop&w=600&q=85',
    },
  ];

  const featuredCards =
    categories && categories.length >= 3
      ? categories
          .filter(c => c.isActive)
          .slice(0, 3)
          .map((c, idx) => ({
            id: c.id,
            slug: c.slug,
            name: c.name.split('&')[0].trim(),
            img: c.imageUrl || defaultCurated[idx % defaultCurated.length].img,
          }))
      : defaultCurated;

  return (
    <section aria-label="Categorias em destaque" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="grid grid-cols-3 gap-3 sm:gap-6">
        {featuredCards.map((item) => {
          const isActive = selectedCategory === item.slug;
          return (
            <button
              key={item.id}
              onClick={() => onSelectCategory(isActive ? null : item.slug)}
              className="group text-center cursor-pointer focus:outline-none"
            >
              <div
                className={`relative aspect-[3/4] w-full overflow-hidden rounded-md bg-[#EDE6DB] border transition-all duration-300 ${
                  isActive
                    ? 'border-[#171717] ring-1 ring-[#171717]'
                    : 'border-[var(--searchy-border)] group-hover:border-[#A58B64]'
                }`}
              >
                <BoutiqueImage
                  src={item.img}
                  alt={item.name}
                  fallbackLabel={item.name}
                  className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                />
              </div>
              <span
                className={`mt-2.5 block text-xs sm:text-sm tracking-wide transition-colors ${
                  isActive
                    ? 'font-semibold text-[#652D3C]'
                    : 'font-medium text-[#171717] group-hover:text-[#652D3C]'
                }`}
              >
                {item.name}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
