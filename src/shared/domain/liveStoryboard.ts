export type LivePlaybackMode =
  | 'LIVE_MANUAL'
  | 'VIDEO_TIME_AUTO'
  | 'SERVER_PREMIERE_AUTO';

export interface LiveStoryboardScene {
  id: string;
  title: string;
  productId: string;
  variantId?: string | null;
  discountPercent: number;
  customLivePriceCents?: number | null;
  startSeconds: number;
  pinnedMessage?: string;
  hostNote?: string;
}

export interface LiveQuickReply {
  id: string;
  label: string;
  message: string;
}

export interface LiveStoryboardEnrichedScene extends LiveStoryboardScene {
  productName: string;
  productSlug: string;
  categoryName: string;
  primaryImage: string;
  originalPriceCents: number;
  originalPriceFormatted: string;
  livePriceCents: number;
  livePriceFormatted: string;
  discountPercent: number;
  variants: {
    id: string;
    sku: string;
    size: string;
    colorName: string;
    colorHex: string;
    availableStock: number;
    isAvailable: boolean;
  }[];
}

export const DEFAULT_LIVE_QUICK_REPLIES: LiveQuickReply[] = [
  {
    id: 'qr-1',
    label: 'Tamanhos e Caimento',
    message:
      'Meninas, nossa modelagem vai do 36 ao 44 com caimento fiel à tabela de medidas aqui ao lado!',
  },
  {
    id: 'qr-2',
    label: 'Frete Grátis Live',
    message:
      'Compras feitas durante esta apresentação têm condição especial e envio prioritário para todo o Brasil!',
  },
  {
    id: 'qr-3',
    label: 'Como Comprar Agora',
    message:
      'É só escolher seu tamanho no card da peça e tocar em "Comprar Agora" — o desconto já está aplicado automaticamente!',
  },
  {
    id: 'qr-4',
    label: 'Atendimento Direct / WhatsApp',
    message:
      'Ficou com dúvida sobre medidas? Chame nossa equipe pelo botão Direct / WhatsApp ou pergunte aqui no chat!',
  },
];

export function formatSecondsToMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseMMSSToSeconds(input: string | number): number {
  if (typeof input === 'number') {
    return Math.max(0, Math.floor(input));
  }
  const clean = String(input || '').trim();
  if (!clean) return 0;
  if (/^\d+$/.test(clean)) {
    return Math.max(0, parseInt(clean, 10));
  }
  const parts = clean.split(':').map((p) => parseInt(p, 10));
  if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

export function resolveSceneForElapsedSeconds<
  T extends Pick<LiveStoryboardScene, 'startSeconds'>
>(scenes: T[], elapsedSeconds: number): T | null {
  if (!scenes || scenes.length === 0) return null;
  const sorted = [...scenes].sort((a, b) => a.startSeconds - b.startSeconds);
  let matched: T | null = null;
  for (const scene of sorted) {
    if (elapsedSeconds >= scene.startSeconds) {
      matched = scene;
    } else {
      break;
    }
  }
  return matched || sorted[0];
}

export function buildLiveDirectLink(params: {
  origin?: string;
  productSlug?: string;
  sceneId?: string;
  couponCode?: string;
}): string {
  const base = (params.origin || '').replace(/\/$/, '');
  const search = new URLSearchParams();
  search.set('tab', 'live');
  if (params.productSlug) search.set('produto', params.productSlug);
  if (params.sceneId) search.set('cena', params.sceneId);
  if (params.couponCode) search.set('cupom', params.couponCode);
  return `${base}/?${search.toString()}`;
}
