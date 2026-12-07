import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  ImageOff,
  Info,
  Share2,
  Ticket,
} from 'lucide-react';
import {
  AchadinhoRecord,
  buildAchadinhoDirectLink,
  buildAchadinhoGoUrl,
} from '../../../shared/domain/liveHighlight.ts';

interface AchadinhoHighlightProps {
  achadinho: AchadinhoRecord;
}

export const AchadinhoHighlight: React.FC<AchadinhoHighlightProps> = ({ achadinho }) => {
  const [imgBroken, setImgBroken] = useState(false);
  const [copiedCoupon, setCopiedCoupon] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [achadinho.id, achadinho.imageUrl]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const directLink = buildAchadinhoDirectLink(origin, achadinho.code);
  const goUrl = buildAchadinhoGoUrl(achadinho.code, 'LIVE');

  const handleCopyCoupon = () => {
    if (!achadinho.couponCode) return;
    navigator.clipboard?.writeText(achadinho.couponCode).catch(() => {});
    setCopiedCoupon(true);
    setTimeout(() => setCopiedCoupon(false), 2000);
  };

  const handleCopyDirect = () => {
    navigator.clipboard?.writeText(directLink).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="bg-zinc-900 border-2 border-[#A58B64] rounded-xs p-3.5 sm:p-4 shadow-2xl relative overflow-hidden transition-all duration-200 shrink-0">
      <div className="flex items-center justify-between mb-3 border-b border-zinc-800 pb-2.5 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-[#A58B64] animate-ping shrink-0" />
          <span className="text-xs font-black uppercase tracking-wider text-[#E5D5BC] truncate">
            ACHADINHO NO AR · <span className="font-mono tabular-nums">#{achadinho.code}</span>
          </span>
        </div>
        <span className="text-[11px] font-semibold text-zinc-300 shrink-0 truncate max-w-[140px]">
          Vendido por {achadinho.sourceLabel}
        </span>
      </div>

      <div className="flex gap-3 sm:gap-4">
        {achadinho.imageUrl && !imgBroken ? (
          <img
            src={achadinho.imageUrl}
            alt={achadinho.title}
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="w-20 h-24 sm:w-28 sm:h-32 object-cover rounded-xs border border-zinc-700 bg-zinc-800 shrink-0"
          />
        ) : (
          <div className="w-20 h-24 sm:w-28 sm:h-32 rounded-xs border border-zinc-700 bg-zinc-800 flex flex-col items-center justify-center text-zinc-400 shrink-0 p-2 text-center">
            <ImageOff className="w-5 h-5 mb-1" />
            <span className="font-mono text-[11px] text-[#E5D5BC]">#{achadinho.code}</span>
          </div>
        )}

        <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
          <div>
            <p className="text-[11px] text-zinc-400 truncate">
              <span className="font-mono font-bold text-[#E5D5BC] tabular-nums">
                #{achadinho.code}
              </span>
              {' · '}
              <span>{achadinho.sourceLabel}</span>
              {achadinho.categoryTag ? ` · ${achadinho.categoryTag}` : ''}
            </p>
            <h3 className="font-bold text-sm sm:text-base text-zinc-100 leading-snug mt-0.5 line-clamp-2">
              {achadinho.title}
            </h3>
            {achadinho.description && (
              <p className="text-[11px] text-zinc-400 mt-1 line-clamp-2 leading-snug">
                {achadinho.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            {achadinho.priceLabel && (
              <div className="flex items-baseline gap-1.5">
                <span className="text-base sm:text-lg font-black text-[#E5D5BC] font-mono">
                  Ref. {achadinho.priceLabel}
                </span>
                <span className="text-[10px] text-zinc-400">(sujeito a alteração)</span>
              </div>
            )}

            {achadinho.couponCode && (
              <button
                type="button"
                onClick={handleCopyCoupon}
                className="inline-flex items-center gap-1 px-2 py-1 bg-zinc-800 hover:bg-zinc-700 border border-[#A58B64]/50 rounded-xs text-[11px] font-mono font-bold text-[#E5D5BC] cursor-pointer whitespace-nowrap"
                title="Copiar cupom"
              >
                <Ticket className="w-3 h-3" />
                <span>Cupom {achadinho.couponCode}</span>
                {copiedCoupon ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* CTA Externo com contagem confiável server-side (/go?source=LIVE) */}
      <div className="mt-4 flex items-center gap-2">
        <a
          href={goUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          className="flex-1 py-2.5 px-4 bg-[#A58B64] hover:bg-[#b89d74] text-zinc-950 text-xs font-black uppercase tracking-wider rounded-xs transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
        >
          <span className="truncate">Ver achadinho na {achadinho.sourceLabel}</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </a>

        <button
          type="button"
          onClick={handleCopyDirect}
          className="px-3 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-semibold rounded-xs flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
          title={`Copiar link direto do achadinho #${achadinho.code}`}
        >
          {copiedLink ? (
            <Check className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Share2 className="w-3.5 h-3.5" />
          )}
          <span className="hidden sm:inline">{copiedLink ? 'Copiado' : 'Link'}</span>
        </button>
      </div>

      {/* Transparência e boas práticas de divulgação */}
      <div className="mt-3 pt-2.5 border-t border-zinc-800 flex items-start gap-2 text-[10px] text-zinc-400 leading-snug">
        <Info className="w-3.5 h-3.5 text-[#A58B64] shrink-0 mt-0.5" />
        <span>
          Curadoria Searchy (link externo de parceiro). A compra, entrega, troca e garantia são de responsabilidade da loja de destino.
        </span>
      </div>
    </div>
  );
};
