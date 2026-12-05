import React from 'react';
import { ArrowRight } from 'lucide-react';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface FlashSaleSectionProps {
  onSelectProduct: (slug: string) => void;
}

export const FlashSaleSection: React.FC<FlashSaleSectionProps> = ({ onSelectProduct }) => {
  const editorialHighlights = [
    {
      title: 'Alfaiataria em Linho',
      subtitle: 'Cortes precisos com caimento natural em linho europeu.',
      slug: 'blazer-estruturado-linho-misto-abotoamento-duplo',
      img: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=900&q=85',
      surface: 'bg-[#EDE6DB] text-[#171717]',
    },
    {
      title: 'Coleção Autoral',
      subtitle: 'Silhuetas atemporais assinadas by Edson Grubert.',
      slug: 'vestido-midi-linho-puro-fenda-lateral',
      img: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=900&q=85',
      surface: 'bg-[#FFFDF9] text-[#171717]',
    },
  ];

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
          Peças para todos os seus momentos.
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
            </div>

            <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
              <div>
                <h3 className="font-serif text-lg sm:text-xl text-[#171717] font-medium">
                  {item.title}
                </h3>
                <p className="text-xs text-[#5C574F] mt-0.5 line-clamp-1">
                  {item.subtitle}
                </p>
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
