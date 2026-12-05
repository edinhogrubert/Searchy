import React from 'react';
import { ArrowRight } from 'lucide-react';
import { formatBRL } from '../../shared/domain/money.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface FlashSaleSectionProps {
  onSelectProduct: (slug: string) => void;
  products?: any[];
}

export const FlashSaleSection: React.FC<FlashSaleSectionProps> = ({
  onSelectProduct,
  products = [],
}) => {
  const defaultHighlights = [
    {
      title: 'Alfaiataria em Linho',
      subtitle: 'Cortes precisos com caimento natural em linho europeu.',
      slug: 'blazer-estruturado-linho-misto-abotoamento-duplo',
      img: '/src/assets/images/product_alfaiataria_blazer_1796440652241.jpg',
      fallbackPriceCents: 58900,
      fallbackCompareCents: 68900,
      surface: 'bg-[#EDE6DB] text-[#171717]',
    },
    {
      title: 'Noite & Seda Crepe',
      subtitle: 'Silhuetas assimétricas assinadas by Edson Grubert.',
      slug: 'vestido-midi-seda-crepe-assimetrico-bordo',
      img: '/src/assets/images/product_vestido_bordo_1796440654301.jpg',
      fallbackPriceCents: 56900,
      fallbackCompareCents: 64900,
      surface: 'bg-[#FFFDF9] text-[#171717]',
    },
  ];

  const editorialHighlights = defaultHighlights.map((item) => {
    const matched = products.find((p) => p.slug === item.slug);
    const currentPriceCents = matched?.minPriceCents ?? item.fallbackPriceCents;
    const comparePriceCents = matched?.maxPriceCents ?? item.fallbackCompareCents;
    const hasPromo = comparePriceCents > currentPriceCents;
    return {
      ...item,
      img: matched?.coverImage || item.img,
      currentPriceCents,
      comparePriceCents,
      hasPromo,
      pixPriceCents: Math.round(currentPriceCents * 0.95),
    };
  });

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-10">
      <div className="text-center max-w-xl mx-auto mb-6 sm:mb-8">
        <h2
          className="font-serif text-[#171717] font-medium tracking-tight"
          style={{ fontSize: 'var(--text-section)' }}
        >
          Novidades da coleção
        </h2>
        <p className="text-xs sm:text-sm text-[#5C574F] mt-1">
          Peças selecionadas com preços especiais de atelier.
        </p>
      </div>

      {/* Bento 2-column Asymmetric Editorial Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-6 items-stretch">
        {editorialHighlights.map((item, idx) => (
          <article
            key={item.slug}
            onClick={() => onSelectProduct(item.slug)}
            className={`${
              idx === 0 ? 'md:col-span-7' : 'md:col-span-5'
            } group cursor-pointer rounded-md overflow-hidden border border-[var(--searchy-border)] ${item.surface} flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--searchy-border-strong)]`}
          >
            <div className="relative aspect-[4/3] md:aspect-[16/11] w-full overflow-hidden bg-[#D8CBBB]">
              <BoutiqueImage
                src={item.img}
                alt={item.title}
                fallbackLabel={item.title}
                className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-[1.03]"
              />
              {item.hasPromo && (
                <span className="absolute top-3 left-3 bg-[#652D3C] text-[#F8F6F1] text-[10px] font-semibold tracking-widest uppercase px-2.5 py-1 rounded-xs tabular-nums">
                  -{Math.round(((item.comparePriceCents - item.currentPriceCents) / item.comparePriceCents) * 100)}% OFF
                </span>
              )}
            </div>

            <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-serif text-lg sm:text-xl text-[#171717] font-medium truncate">
                  {item.title}
                </h3>
                <p className="text-xs text-[#5C574F] mt-0.5 line-clamp-1">
                  {item.subtitle}
                </p>
                <div className="flex items-baseline gap-2 mt-2 flex-wrap">
                  <span className="text-sm font-semibold text-[#171717] tabular-nums">
                    {formatBRL(item.currentPriceCents)}
                  </span>
                  {item.hasPromo && (
                    <span className="text-[11px] text-[#5C574F]/75 line-through tabular-nums">
                      {formatBRL(item.comparePriceCents)}
                    </span>
                  )}
                  <span className="text-[11px] font-medium text-[#652D3C] tabular-nums">
                    · {formatBRL(item.pixPriceCents)} no PIX
                  </span>
                </div>
              </div>
              <span className="shrink-0 inline-flex items-center gap-1.5 text-xs font-medium text-[#171717] border border-[var(--searchy-border-strong)] px-3.5 py-1.5 rounded-sm group-hover:bg-[#171717] group-hover:text-[#F8F6F1] transition-colors whitespace-nowrap">
                <span>Conheça a peça</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
