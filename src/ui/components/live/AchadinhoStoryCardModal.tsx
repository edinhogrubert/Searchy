import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Info, RefreshCw, Sparkles, X } from 'lucide-react';
import {
  AchadinhoRecord,
  buildAchadinhoDirectLink,
} from '../../../shared/domain/liveHighlight.ts';

interface AchadinhoStoryCardModalProps {
  achadinho: AchadinhoRecord | null;
  storeName: string;
  origin: string;
  onClose: () => void;
  onNotify?: (text: string, type?: 'success' | 'error') => void;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    if (words.join(' ').length > lines.join(' ').length) {
      lines[maxLines - 1] = `${last.replace(/[.,;:\s]+$/, '')}…`;
    }
  }
  return lines;
}

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    const isSameOrigin =
      url.startsWith('/') ||
      (typeof window !== 'undefined' && url.startsWith(window.location.origin));
    if (!isSameOrigin) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export const AchadinhoStoryCardModal: React.FC<AchadinhoStoryCardModalProps> = ({
  achadinho,
  storeName,
  origin,
  onClose,
  onNotify,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rendering, setRendering] = useState(false);
  const [imageBlockedByCors, setImageBlockedByCors] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [renderTick, setRenderTick] = useState(0);

  useEffect(() => {
    if (!achadinho) return;
    let cancelled = false;

    const drawCard = async () => {
      setRendering(true);
      setImageBlockedByCors(false);
      const canvas = canvasRef.current;
      if (!canvas) {
        setRendering(false);
        return;
      }

      const W = 1080;
      const H = 1920;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setRendering(false);
        return;
      }

      // 1. Fundo Marfim Searchy (#F8F6F1)
      ctx.fillStyle = '#F8F6F1';
      ctx.fillRect(0, 0, W, H);

      // Moldura editorial sutil
      ctx.strokeStyle = '#D8CBBB';
      ctx.lineWidth = 2;
      ctx.strokeRect(48, 48, W - 96, H - 96);

      // 2. Cabeçalho Editorial
      ctx.fillStyle = '#652D3C';
      ctx.font = '600 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `${(storeName || 'SEARCHY').toUpperCase()}  ·  CURADORIA DE ACHADINHOS`,
        W / 2,
        138
      );

      // Linha divisória champagne
      ctx.strokeStyle = '#A58B64';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(W / 2 - 90, 166);
      ctx.lineTo(W / 2 + 90, 166);
      ctx.stroke();

      // 3. Código em destaque tipográfico limpo
      ctx.fillStyle = '#171717';
      ctx.font = '700 72px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(`CÓDIGO #${achadinho.code}`, W / 2, 260);

      ctx.fillStyle = '#525252';
      ctx.font = '500 28px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      const metaSubtitle = [
        `Vendido por ${achadinho.sourceLabel || 'Loja parceira'}`,
        achadinho.categoryTag ? achadinho.categoryTag : null,
      ]
        .filter(Boolean)
        .join('  ·  ');
      ctx.fillText(metaSubtitle, W / 2, 312);

      // 4. Quadro de imagem central (elevação única #FFFDF9)
      const cardX = 96;
      const cardY = 368;
      const cardW = W - 192;
      const cardH = 820;

      ctx.fillStyle = '#FFFDF9';
      ctx.fillRect(cardX, cardY, cardW, cardH);
      ctx.strokeStyle = '#D8CBBB';
      ctx.lineWidth = 2;
      ctx.strokeRect(cardX, cardY, cardW, cardH);

      const loadedImg = achadinho.imageUrl ? await loadCorsImage(achadinho.imageUrl) : null;
      if (cancelled) return;

      if (loadedImg && loadedImg.naturalWidth > 0) {
        const pad = 28;
        const boxX = cardX + pad;
        const boxY = cardY + pad;
        const boxW = cardW - pad * 2;
        const boxH = cardH - pad * 2;

        const imgRatio = loadedImg.naturalWidth / loadedImg.naturalHeight;
        const boxRatio = boxW / boxH;
        let drawW = boxW;
        let drawH = boxH;
        let offsetX = boxX;
        let offsetY = boxY;

        if (imgRatio > boxRatio) {
          drawH = boxW / imgRatio;
          offsetY = boxY + (boxH - drawH) / 2;
        } else {
          drawW = boxH * imgRatio;
          offsetX = boxX + (boxW - drawW) / 2;
        }

        ctx.drawImage(loadedImg, offsetX, offsetY, drawW, drawH);
      } else {
        if (achadinho.imageUrl) {
          setImageBlockedByCors(true);
        }
        // Frame editorial limpo quando não há foto ou quando a loja externa bloqueia CORS no canvas
        ctx.fillStyle = '#EDE6DB';
        ctx.fillRect(cardX + 28, cardY + 28, cardW - 56, cardH - 56);

        ctx.fillStyle = '#652D3C';
        ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
        ctx.fillText('ACHADINHO SELECIONADO', W / 2, cardY + cardH / 2 - 42);

        ctx.fillStyle = '#171717';
        ctx.font = '700 118px "Cormorant Garamond", Georgia, serif';
        ctx.fillText(`#${achadinho.code}`, W / 2, cardY + cardH / 2 + 64);

        ctx.fillStyle = '#525252';
        ctx.font = '500 28px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(
          `Disponível em ${achadinho.sourceLabel || 'loja parceira'}`,
          W / 2,
          cardY + cardH / 2 + 128
        );
      }

      // 5. Título Editorial do Achadinho
      ctx.fillStyle = '#171717';
      ctx.font = '600 54px "Cormorant Garamond", Georgia, serif';
      const titleLines = wrapCanvasText(ctx, achadinho.title, W - 192, 3);
      let cursorY = 1272;
      for (const line of titleLines) {
        ctx.fillText(line, W / 2, cursorY);
        cursorY += 64;
      }

      // 6. Preço referencial & Cupom (quando preenchidos)
      cursorY += 20;
      if (achadinho.priceLabel || achadinho.couponCode) {
        const infoParts: string[] = [];
        if (achadinho.priceLabel) infoParts.push(`Ref. ${achadinho.priceLabel}`);
        if (achadinho.couponCode) infoParts.push(`Cupom: ${achadinho.couponCode}`);

        ctx.fillStyle = '#652D3C';
        ctx.font = '700 36px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(infoParts.join('   ·   '), W / 2, cursorY);
        cursorY += 54;
      }

      // 7. Bloco de CTA & Link Direto no rodapé
      const ctaY = 1580;
      const ctaX = 96;
      const ctaW = W - 192;
      const ctaH = 172;
      ctx.fillStyle = '#171717';
      ctx.fillRect(ctaX, ctaY, ctaW, ctaH);

      ctx.fillStyle = '#F8F6F1';
      ctx.font = '600 30px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `DIGITE #${achadinho.code} NA PÁGINA DE ACHADINHOS`,
        W / 2,
        ctaY + 68
      );

      const cleanUrlDisplay = buildAchadinhoDirectLink(origin, achadinho.code).replace(
        /^https?:\/\//i,
        ''
      );
      ctx.fillStyle = '#D8CBBB';
      ctx.font = '500 24px ui-monospace, SFMono-Regular, Menlo, monospace';
      const urlLines = wrapCanvasText(ctx, cleanUrlDisplay, ctaW - 64, 1);
      ctx.fillText(urlLines[0] || '/achadinhos', W / 2, ctaY + 124);

      // 8. Nota de transparência brasileira (CDC / CONAR)
      ctx.fillStyle = '#666666';
      ctx.font = '400 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(
        `Link externo de parceiro (${achadinho.sourceLabel || 'loja parceira'}). Preço referencial sujeito a alteração.`,
        W / 2,
        1826
      );

      if (!cancelled) {
        setRendering(false);
      }
    };

    void drawCard();
    return () => {
      cancelled = true;
    };
  }, [achadinho, storeName, origin, renderTick]);

  if (!achadinho) return null;

  const directLink = buildAchadinhoDirectLink(origin, achadinho.code);
  const whatsappCaption = [
    `✨ Achadinho #${achadinho.code} — ${achadinho.title}`,
    `🏪 Vendido por: ${achadinho.sourceLabel || 'Loja parceira'}`,
    achadinho.priceLabel ? `💰 Preço ref.: ${achadinho.priceLabel} (sujeito a alteração)` : null,
    achadinho.couponCode ? `🎟️ Cupom: ${achadinho.couponCode}` : null,
    `🔗 Acesse aqui: ${directLink}`,
    `_(Link externo de curadoria parceira)_`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.download = `achadinho-${achadinho.code.toLowerCase()}-stories.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      onNotify?.(`Card Stories #${achadinho.code} baixado com sucesso!`);
    } catch {
      onNotify?.(
        'Não foi possível exportar a imagem externa por bloqueio do site parceiro. Salve a foto na Biblioteca de Mídia para exportar com imagem.',
        'error'
      );
    }
  };

  const handleCopyCaption = () => {
    navigator.clipboard?.writeText(whatsappCaption).catch(() => {});
    setCopiedCaption(true);
    onNotify?.('Legenda pronta para WhatsApp/Instagram copiada!');
    setTimeout(() => setCopiedCaption(false), 2200);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="bg-white border border-zinc-200 rounded-xs w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#A58B64] shrink-0" />
            <span className="text-xs font-bold uppercase tracking-wider truncate">
              Card Stories &amp; WhatsApp · #{achadinho.code} (1080×1920 · Local R$ 0,00)
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-white cursor-pointer"
            aria-label="Fechar gerador de card"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-12 gap-6 bg-[#F8F6F1]">
          {/* Prévia real do Canvas 9:16 */}
          <div className="md:col-span-6 flex flex-col items-center justify-center">
            <div className="w-full max-w-[290px] aspect-[9/16] bg-white border border-[#D8CBBB] rounded-xs overflow-hidden relative">
              <canvas
                ref={canvasRef}
                className="w-full h-full object-contain block"
              />
              {rendering && (
                <div className="absolute inset-0 bg-white/80 flex items-center justify-center text-xs font-semibold text-zinc-700 gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Desenhando card...</span>
                </div>
              )}
            </div>
          </div>

          {/* Ações + Legenda pronta */}
          <div className="md:col-span-6 flex flex-col justify-between space-y-4">
            <div className="space-y-4">
              <div>
                <h4 className="font-serif text-xl text-zinc-950 leading-tight">
                  Pronto para divulgar nos Stories e grupos
                </h4>
                <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                  A imagem é desenhada 100% no seu navegador em alta definição (1080×1920), sem consumir servidor nem API externa.
                </p>
              </div>

              {imageBlockedByCors && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xs text-xs text-amber-900 flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    O site parceiro bloqueou a foto externa no desenho local. Para incluir a foto no card baixado, edite o achadinho e envie a imagem pelo botão <strong>Enviar foto (WebP)</strong> ou escolha na Biblioteca de Mídia.
                  </span>
                </div>
              )}

              <div className="bg-white border border-zinc-200 rounded-xs p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    Legenda pronta (WhatsApp / Instagram)
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyCaption}
                    className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {copiedCaption ? (
                      <Check className="w-3 h-3 text-emerald-700" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedCaption ? 'Copiada' : 'Copiar legenda'}</span>
                  </button>
                </div>
                <pre className="text-xs text-zinc-700 whitespace-pre-wrap font-sans leading-relaxed bg-zinc-50 p-2.5 rounded-xs border border-zinc-100">
                  {whatsappCaption}
                </pre>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#D8CBBB]">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={rendering}
                className="flex-1 py-2.5 px-4 bg-[#171717] hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                <span>Baixar imagem PNG (Stories)</span>
              </button>
              <button
                type="button"
                onClick={() => setRenderTick((t) => t + 1)}
                className="py-2.5 px-3 bg-white hover:bg-zinc-100 text-zinc-800 border border-zinc-300 text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Redesenhar prévia"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Atualizar</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
