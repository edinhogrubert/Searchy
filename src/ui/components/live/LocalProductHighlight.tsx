import React, { useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  ImageOff,
  MessageCircle,
  ShieldCheck,
  ShoppingBag,
  Zap,
} from 'lucide-react';
import { LiveActiveProduct, LiveActiveProductVariant } from '../../types.ts';

interface LocalProductHighlightProps {
  activeProduct: LiveActiveProduct;
  selectedVariantId: string | null;
  selectedVariant?: LiveActiveProductVariant;
  onSelectVariant: (variantId: string) => void;
  onOpenProduct: (slug: string) => void;
  onAddToCart: () => void;
  onBuyNow: () => void;
  addedSuccess: boolean;
  copiedProductLink: boolean;
  onCopyProductDirectLink: () => void;
  whatsappDirectHref: string | null;
}

export const LocalProductHighlight: React.FC<LocalProductHighlightProps> = ({
  activeProduct,
  selectedVariantId,
  selectedVariant,
  onSelectVariant,
  onOpenProduct,
  onAddToCart,
  onBuyNow,
  addedSuccess,
  copiedProductLink,
  onCopyProductDirectLink,
  whatsappDirectHref,
}) => {
  const [imgBroken, setImgBroken] = useState(false);

  return (
    <div className="bg-zinc-900 border-2 border-rose-500 rounded-xs p-3.5 sm:p-4 shadow-2xl relative overflow-hidden transition-all duration-200 shrink-0">
      <div className="flex items-center justify-between mb-3 border-b border-zinc-800 pb-2.5 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-rose-400 truncate">
            OFERTA NO AR AGORA
          </span>
        </div>
        {activeProduct.discountPercent > 0 && (
          <span className="px-2 py-0.5 bg-rose-600 text-white text-[11px] font-black uppercase rounded-xs shrink-0 tabular-nums">
            {activeProduct.discountPercent}% OFF NA LIVE
          </span>
        )}
      </div>

      <div className="flex gap-3 sm:gap-4">
        {activeProduct.primaryImage && !imgBroken ? (
          <img
            src={activeProduct.primaryImage}
            alt={activeProduct.name}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="w-20 h-28 sm:w-28 sm:h-36 object-cover rounded-xs border border-zinc-700 bg-zinc-800 shrink-0 cursor-pointer"
            onClick={() => onOpenProduct(activeProduct.slug)}
          />
        ) : (
          <div
            onClick={() => onOpenProduct(activeProduct.slug)}
            className="w-20 h-28 sm:w-28 sm:h-36 rounded-xs border border-zinc-700 bg-zinc-800 flex items-center justify-center text-zinc-500 shrink-0 cursor-pointer"
          >
            <ImageOff className="w-6 h-6" />
          </div>
        )}

        <div className="flex-1 min-w-0 flex flex-col justify-between">
          <div>
            <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-mono">
              {activeProduct.categoryName}
            </span>
            <h3
              className="font-bold text-sm sm:text-base text-zinc-100 leading-tight cursor-pointer hover:text-rose-400 transition-colors"
              onClick={() => onOpenProduct(activeProduct.slug)}
            >
              {activeProduct.name}
            </h3>

            <div className="mt-2 flex items-baseline gap-2 tabular-nums">
              <span className="text-lg sm:text-xl font-black text-rose-400 font-mono">
                {activeProduct.livePriceFormatted}
              </span>
              {activeProduct.originalPriceCents > activeProduct.livePriceCents && (
                <span className="text-xs text-zinc-500 line-through font-mono">
                  {activeProduct.originalPriceFormatted}
                </span>
              )}
            </div>
            {activeProduct.savingsCents > 0 && (
              <span className="text-[11px] text-emerald-400 font-medium block mt-0.5 tabular-nums">
                Você economiza {activeProduct.savingsFormatted} nesta live!
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenProduct(activeProduct.slug)}
            className="text-[11px] text-zinc-400 hover:text-zinc-200 underline mt-1 flex items-center gap-1 cursor-pointer self-start"
          >
            <span>Ver fotos e tabela de medidas</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {activeProduct.variants.length > 0 && (
        <div className="mt-3.5 pt-3 border-t border-zinc-800">
          <div className="flex justify-between items-center text-xs mb-1.5">
            <span className="text-zinc-300 font-medium">Selecione seu Tamanho:</span>
            {selectedVariant && (
              <span className="text-zinc-400 text-[11px] font-mono tabular-nums">
                Estoque:{' '}
                <strong className="text-emerald-400">
                  {selectedVariant.availableStock} un.
                </strong>
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {activeProduct.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => onSelectVariant(v.id)}
                disabled={!v.isAvailable}
                className={`px-3 py-1.5 text-xs font-bold rounded-xs border transition-all cursor-pointer ${
                  selectedVariantId === v.id
                    ? 'bg-rose-600 border-rose-500 text-white shadow-md'
                    : v.isAvailable
                      ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                      : 'bg-zinc-900 border-zinc-800 text-zinc-600 line-through cursor-not-allowed'
                }`}
              >
                {v.size} {v.colorName ? `(${v.colorName.slice(0, 10)})` : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onAddToCart}
          className="py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 text-xs font-bold uppercase tracking-wider rounded-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {addedSuccess ? (
            <>
              <Check className="w-4 h-4 text-emerald-400" />
              <span className="text-emerald-400">Adicionado!</span>
            </>
          ) : (
            <>
              <ShoppingBag className="w-4 h-4" />
              <span>+ Sacola</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onBuyNow}
          className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider rounded-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-rose-900/30 cursor-pointer"
        >
          <Zap className="w-4 h-4 fill-white" />
          <span>Comprar Agora</span>
        </button>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px] text-zinc-400">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Compra protegida · Estoque real</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onCopyProductDirectLink}
            className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xs flex items-center gap-1 cursor-pointer"
            title="Copiar link direto desta peça na live"
          >
            {copiedProductLink ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            <span>{copiedProductLink ? 'Copiado!' : 'Link Direct'}</span>
          </button>
          {whatsappDirectHref && (
            <a
              href={whatsappDirectHref}
              target="_blank"
              rel="noreferrer"
              className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xs flex items-center gap-1 font-bold"
            >
              <MessageCircle className="w-3 h-3" />
              <span>WhatsApp</span>
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
