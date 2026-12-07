import React from 'react';
import { Tv } from 'lucide-react';
import {
  AchadinhoRecord,
  LiveActiveProduct,
  LiveActiveProductVariant,
} from '../../types.ts';
import { LocalProductHighlight } from './LocalProductHighlight.tsx';
import { AchadinhoHighlight } from './AchadinhoHighlight.tsx';

interface LiveHighlightContainerProps {
  loading: boolean;
  activeAchadinho: AchadinhoRecord | null;
  activeProduct: LiveActiveProduct | null;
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

export const LiveHighlightContainer: React.FC<LiveHighlightContainerProps> = ({
  loading,
  activeAchadinho,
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
  if (loading) {
    return (
      <div className="bg-zinc-900/80 border border-zinc-800 p-6 text-center rounded-xs text-zinc-400">
        <div className="w-6 h-6 border-2 border-rose-500 border-t-transparent animate-spin rounded-full mx-auto mb-2" />
        <p className="text-xs font-mono">Sincronizando transmissão...</p>
      </div>
    );
  }

  if (activeAchadinho) {
    return <AchadinhoHighlight achadinho={activeAchadinho} />;
  }

  if (activeProduct) {
    return (
      <LocalProductHighlight
        activeProduct={activeProduct}
        selectedVariantId={selectedVariantId}
        selectedVariant={selectedVariant}
        onSelectVariant={onSelectVariant}
        onOpenProduct={onOpenProduct}
        onAddToCart={onAddToCart}
        onBuyNow={onBuyNow}
        addedSuccess={addedSuccess}
        copiedProductLink={copiedProductLink}
        onCopyProductDirectLink={onCopyProductDirectLink}
        whatsappDirectHref={whatsappDirectHref}
      />
    );
  }

  return (
    <div className="bg-zinc-900/80 border border-zinc-800 p-6 text-center rounded-xs text-zinc-400">
      <Tv className="w-10 h-10 mx-auto mb-2 text-zinc-600" />
      <p className="text-xs font-bold text-zinc-200">
        Aguardando próximo destaque no ar...
      </p>
      <p className="text-[11px] text-zinc-500 mt-1">
        A apresentadora exibirá as peças da loja e achadinhos selecionados a qualquer momento.
      </p>
    </div>
  );
};
