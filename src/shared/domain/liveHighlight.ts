import { z } from 'zod';

export type AchadinhoDestinationType = 'EXTERNAL' | 'INTERNAL_PRODUCT';
export type LiveHighlightKind = 'NONE' | 'PRODUCT' | 'ACHADINHO';

export interface AchadinhoRecord {
  id: string;
  code: string;
  title: string;
  description: string;
  categoryTag: string;
  imageUrl: string;
  priceLabel: string;
  sourceLabel: string;
  couponCode: string;
  destinationType: AchadinhoDestinationType;
  destinationUrl: string;
  clickCount: number;
  liveClickCount: number;
  pageClickCount: number;
  isPublished: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type LiveHighlight =
  | {
      type: 'LOCAL_PRODUCT';
      productId: string;
      highlightedAt?: string | null;
    }
  | {
      type: 'ACHADINHO';
      achadinho: AchadinhoRecord;
      highlightedAt?: string | null;
    };

export function normalizeAchadinhoCode(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

export function isProductionRuntime(): boolean {
  try {
    return (
      typeof process !== 'undefined' &&
      typeof process.env !== 'undefined' &&
      process.env.NODE_ENV === 'production'
    );
  } catch {
    return false;
  }
}

export function isValidExternalHttpUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    const isHttps = parsed.protocol === 'https:';
    const isHttp = parsed.protocol === 'http:';
    if (isProductionRuntime()) {
      if (!isHttps) return false;
    } else if (!isHttps && !isHttp) {
      return false;
    }
    if (!parsed.hostname || parsed.hostname.length > 253) {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function isSafeAchadinhoImageUrl(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return true;
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/assets/')
  ) {
    return !trimmed.includes('..') && trimmed.length <= 512;
  }
  return isValidExternalHttpUrl(trimmed);
}

const KNOWN_PARTNER_STORES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(^|\.)(shopee|shp\.ee|s\.shopee)/i, label: 'Shopee' },
  { pattern: /(^|\.)(amazon|amzn\.to|a\.co)/i, label: 'Amazon' },
  { pattern: /(^|\.)(mercadolivre|mercadolibre|meli\.la)/i, label: 'Mercado Livre' },
  { pattern: /(^|\.)(magazineluiza|magalu|magazinevoce)/i, label: 'Magalu' },
  { pattern: /(^|\.)shein\./i, label: 'SHEIN' },
  { pattern: /(^|\.)aliexpress\./i, label: 'AliExpress' },
  { pattern: /(^|\.)lojasrenner\./i, label: 'Renner' },
  { pattern: /(^|\.)riachuelo\./i, label: 'Riachuelo' },
  { pattern: /(^|\.)cea\.com/i, label: 'C&A' },
  { pattern: /(^|\.)zara\./i, label: 'Zara' },
  { pattern: /(^|\.)amaro\./i, label: 'AMARO' },
  { pattern: /(^|\.)dafiti\./i, label: 'Dafiti' },
  { pattern: /(^|\.)centauro\./i, label: 'Centauro' },
  { pattern: /(^|\.)netshoes\./i, label: 'Netshoes' },
  { pattern: /(^|\.)belezanaweb\./i, label: 'Beleza na Web' },
  { pattern: /(^|\.)epocacosmeticos\./i, label: 'Época Cosméticos' },
  { pattern: /(^|\.)boticario\./i, label: 'O Boticário' },
  { pattern: /(^|\.)natura\./i, label: 'Natura' },
  { pattern: /(^|\.)sephora\./i, label: 'Sephora' },
  { pattern: /(^|\.)americanas\./i, label: 'Americanas' },
  { pattern: /(^|\.)casasbahia\./i, label: 'Casas Bahia' },
  { pattern: /(^|\.)kabum\./i, label: 'KaBuM!' },
  { pattern: /(^|\.)tiktok\./i, label: 'TikTok Shop' },
];

export function detectPartnerSourceLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const entry of KNOWN_PARTNER_STORES) {
      if (entry.pattern.test(host)) {
        return entry.label;
      }
    }
    const base = host.split('.')[0] || 'Loja parceira';
    if (!base || base.length < 2) return 'Loja parceira';
    return base.charAt(0).toUpperCase() + base.slice(1);
  } catch {
    return 'Loja parceira';
  }
}

export function buildAchadinhoDirectLink(origin: string, code: string): string {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const normalized = normalizeAchadinhoCode(code);
  const query = normalized ? `?achadinho=${encodeURIComponent(normalized)}` : '';
  return `${cleanOrigin}/achadinhos${query}`;
}

export function buildAchadinhoGoUrl(
  codeOrId: string,
  source: 'PAGE' | 'LIVE' = 'PAGE'
): string {
  const clean = encodeURIComponent(String(codeOrId || '').trim());
  return `/api/v1/achadinhos/${clean}/go?source=${source}`;
}

export function suggestNextAchadinhoCode(existingCodes: string[]): string {
  let maxNumber = 0;
  for (const raw of existingCodes) {
    const clean = normalizeAchadinhoCode(raw);
    const match = clean.match(/(\d+)$/);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNumber) {
        maxNumber = n;
      }
    }
  }
  return String(maxNumber + 1).padStart(3, '0');
}

export const createAchadinhoSchema = z.object({
  code: z
    .string()
    .trim()
    .max(24)
    .optional()
    .transform((v) => (v ? normalizeAchadinhoCode(v) : '')),
  title: z
    .string()
    .trim()
    .min(2, 'Informe o título do achadinho (mínimo 2 caracteres).')
    .max(160, 'Título muito longo (máximo 160 caracteres).'),
  description: z.string().trim().max(400).optional().default(''),
  categoryTag: z.string().trim().max(48).optional().default(''),
  imageUrl: z
    .string()
    .trim()
    .max(2048)
    .optional()
    .default('')
    .refine((v) => isSafeAchadinhoImageUrl(v), {
      message: 'URL de imagem inválida. Use uma foto da biblioteca ou link http/https.',
    }),
  priceLabel: z.string().trim().max(48).optional().default(''),
  sourceLabel: z.string().trim().max(64).optional().default(''),
  couponCode: z
    .string()
    .trim()
    .max(40)
    .optional()
    .default('')
    .transform((v) => v.toUpperCase()),
  destinationType: z.enum(['EXTERNAL', 'INTERNAL_PRODUCT']).optional().default('EXTERNAL'),
  destinationUrl: z
    .string()
    .trim()
    .min(8, 'Informe o link de destino do achadinho.')
    .max(2048, 'Link de destino muito longo.')
    .refine((v) => isValidExternalHttpUrl(v), {
      message: 'Informe um link válido começando com https:// ou http://.',
    }),
  isPublished: z.boolean().optional().default(true),
  isActive: z.boolean().optional().default(true),
});

export const updateAchadinhoSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, 'O código não pode ficar vazio.')
    .max(24)
    .transform((v) => normalizeAchadinhoCode(v))
    .refine((v) => v.length >= 1, { message: 'Código inválido.' })
    .optional(),
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(400).optional(),
  categoryTag: z.string().trim().max(48).optional(),
  imageUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => isSafeAchadinhoImageUrl(v), {
      message: 'URL de imagem inválida.',
    })
    .optional(),
  priceLabel: z.string().trim().max(48).optional(),
  sourceLabel: z.string().trim().max(64).optional(),
  couponCode: z
    .string()
    .trim()
    .max(40)
    .transform((v) => v.toUpperCase())
    .optional(),
  destinationType: z.enum(['EXTERNAL', 'INTERNAL_PRODUCT']).optional(),
  destinationUrl: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => isValidExternalHttpUrl(v), {
      message: 'Informe um link válido começando com https:// ou http://.',
    })
    .optional(),
  isPublished: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export const fetchLinkMetadataSchema = z.object({
  url: z
    .string()
    .trim()
    .min(8, 'Cole um link válido.')
    .max(2048, 'Link muito longo.')
    .refine((v) => isValidExternalHttpUrl(v), {
      message: 'Use um link completo começando com https:// ou http://.',
    }),
});

export const registerAchadinhoClickSchema = z.object({
  source: z.enum(['PAGE', 'LIVE']).optional().default('PAGE'),
});
