import dns from 'node:dns/promises';
import net from 'node:net';
import {
  detectPartnerSourceLabel,
  isValidExternalHttpUrl,
} from '../../shared/domain/liveHighlight.ts';
import { AppError } from '../../shared/domain/result.ts';

export interface LinkMetadataResult {
  ok: boolean;
  finalUrl: string;
  sourceLabel: string;
  title: string;
  description: string;
  imageUrl: string;
  priceLabel: string;
  fallbackReason?: string;
}

const FETCH_TIMEOUT_MS = 4000;
const MAX_RESPONSE_BYTES = 512 * 1024; // 512 KB cap for 1 GB RAM VM
const MAX_REDIRECTS = 3;
const MAX_CONCURRENT_FETCHES = 2;
const MAX_FETCHES_PER_MINUTE = 12;

let activeMetadataFetches = 0;
const recentFetchTimestamps: number[] = [];

function acquireMetadataSlot(): () => void {
  const now = Date.now();
  while (recentFetchTimestamps.length > 0 && now - recentFetchTimestamps[0] > 60_000) {
    recentFetchTimestamps.shift();
  }
  if (activeMetadataFetches >= MAX_CONCURRENT_FETCHES) {
    throw AppError.validation(
      'Há outras leituras de link em andamento. Aguarde alguns segundos e tente novamente.'
    );
  }
  if (recentFetchTimestamps.length >= MAX_FETCHES_PER_MINUTE) {
    throw AppError.validation(
      'Limite temporário de leituras automáticas atingido (proteção do servidor gratuito). Preencha manualmente ou aguarde 1 minuto.'
    );
  }
  activeMetadataFetches += 1;
  recentFetchTimestamps.push(now);
  let released = false;
  return () => {
    if (!released) {
      released = true;
      activeMetadataFetches = Math.max(0, activeMetadataFetches - 1);
    }
  };
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
  '0.0.0.0',
]);

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmark
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
  if (
    normalized.startsWith('fe8') ||
    normalized.startsWith('fe9') ||
    normalized.startsWith('fea') ||
    normalized.startsWith('feb')
  ) {
    return true; // Link-local fe80::/10
  }
  if (normalized.startsWith('ff')) return true; // Multicast ff00::/8
  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mapped)) {
      return isBlockedIpv4(mapped);
    }
    return true;
  }
  return false;
}

function isBlockedIpAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isBlockedIpv4(ip);
  if (version === 6) return isBlockedIpv6(ip);
  return true;
}

async function assertPublicHttpTarget(rawUrl: string): Promise<URL> {
  if (!isValidExternalHttpUrl(rawUrl)) {
    throw AppError.validation(
      'URL inválida. Informe um endereço completo com https:// ou http://.'
    );
  }

  const parsed = new URL(rawUrl.trim());
  const port = parsed.port;
  if (port && port !== '80' && port !== '443') {
    throw AppError.validation(
      'Apenas portas web padrão (80/443) são permitidas na leitura automática.'
    );
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    throw AppError.validation('Endereços locais ou internos não são permitidos.');
  }

  if (net.isIP(host)) {
    if (isBlockedIpAddress(host)) {
      throw AppError.validation('Endereços de rede privada ou interna não são permitidos.');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true, verbatim: true });
  if (!resolved || resolved.length === 0) {
    throw AppError.validation('Não foi possível localizar o domínio informado.');
  }
  for (const record of resolved) {
    if (isBlockedIpAddress(record.address)) {
      throw AppError.validation('O domínio informado resolve para um endereço interno bloqueado.');
    }
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaContent(html: string, attrName: 'property' | 'name', attrValue: string): string {
  const escaped = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern1 = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*>`,
    'i'
  );
  const m1 = html.match(pattern1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);

  const pattern2 = new RegExp(
    `<meta[^>]*\\bcontent\\s*=\\s*["']([^"']+)["'][^>]*\\b${attrName}\\s*=\\s*["']${escaped}["'][^>]*>`,
    'i'
  );
  const m2 = html.match(pattern2);
  if (m2?.[1]) return decodeHtmlEntities(m2[1]);

  return '';
}

function extractTitleTag(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match?.[1]) return '';
  return decodeHtmlEntities(match[1]);
}

function formatExtractedPrice(rawAmount: string): string {
  const cleaned = String(rawAmount || '')
    .replace(/[^\d.,]/g, '')
    .trim();
  if (!cleaned) return '';
  const normalized = cleaned.includes(',') && cleaned.includes('.')
    ? cleaned.replace(/\./g, '').replace(',', '.')
    : cleaned.replace(',', '.');
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num <= 0 || num > 1_000_000) return '';
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

async function readHeadLimited(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    return text.slice(0, MAX_RESPONSE_BYTES);
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let combined = '';

  try {
    while (totalBytes < MAX_RESPONSE_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = MAX_RESPONSE_BYTES - totalBytes;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      totalBytes += slice.byteLength;
      combined += decoder.decode(slice, { stream: true });
      if (/<\/head>/i.test(combined)) {
        break;
      }
    }
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignora cancelamento já encerrado
    }
  }

  combined += decoder.decode();
  return combined;
}

export async function extractLinkMetadata(rawUrl: string): Promise<LinkMetadataResult> {
  const initialSourceLabel = detectPartnerSourceLabel(rawUrl);
  const releaseSlot = acquireMetadataSlot();
  try {
    let currentUrl = await assertPublicHttpTarget(rawUrl);
    let redirects = 0;

    while (redirects <= MAX_REDIRECTS) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; SearchyCuradoriaBot/1.0; +https://searchy.local)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || redirects >= MAX_REDIRECTS) {
          return {
            ok: false,
            finalUrl: currentUrl.toString(),
            sourceLabel: detectPartnerSourceLabel(currentUrl.toString()),
            title: '',
            description: '',
            imageUrl: '',
            priceLabel: '',
            fallbackReason:
              'A loja parceira redirecionou demais o link. Você pode preencher título e foto manualmente.',
          };
        }
        const resolvedNext = new URL(location, currentUrl).toString();
        currentUrl = await assertPublicHttpTarget(resolvedNext);
        redirects += 1;
        continue;
      }

      if (!response.ok) {
        return {
          ok: false,
          finalUrl: currentUrl.toString(),
          sourceLabel: detectPartnerSourceLabel(currentUrl.toString()),
          title: '',
          description: '',
          imageUrl: '',
          priceLabel: '',
          fallbackReason:
            'A loja parceira bloqueou a leitura automática (comum em marketplaces). A loja foi detectada; preencha título e foto manualmente.',
        };
      }

      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml')) {
        return {
          ok: false,
          finalUrl: currentUrl.toString(),
          sourceLabel: detectPartnerSourceLabel(currentUrl.toString()),
          title: '',
          description: '',
          imageUrl: '',
          priceLabel: '',
          fallbackReason:
            'O link informado não retornou uma página HTML com prévia. Preencha título e foto manualmente.',
        };
      }

      const html = await readHeadLimited(response);
      const finalUrl = currentUrl.toString();
      const sourceLabel = detectPartnerSourceLabel(finalUrl);

      const rawTitle =
        extractMetaContent(html, 'property', 'og:title') ||
        extractMetaContent(html, 'name', 'twitter:title') ||
        extractTitleTag(html);

      const rawDescription =
        extractMetaContent(html, 'property', 'og:description') ||
        extractMetaContent(html, 'name', 'twitter:description') ||
        extractMetaContent(html, 'name', 'description');

      const rawImage =
        extractMetaContent(html, 'property', 'og:image:secure_url') ||
        extractMetaContent(html, 'property', 'og:image') ||
        extractMetaContent(html, 'name', 'twitter:image');

      const rawPrice =
        extractMetaContent(html, 'property', 'product:price:amount') ||
        extractMetaContent(html, 'property', 'og:price:amount');

      let safeImageUrl = '';
      if (rawImage) {
        try {
          const resolvedImg = new URL(rawImage, currentUrl).toString();
          if (isValidExternalHttpUrl(resolvedImg)) {
            safeImageUrl = resolvedImg;
          }
        } catch {
          safeImageUrl = '';
        }
      }

      const title = rawTitle.slice(0, 160);
      const description = rawDescription.slice(0, 400);
      const priceLabel = formatExtractedPrice(rawPrice);

      if (!title && !safeImageUrl) {
        return {
          ok: false,
          finalUrl,
          sourceLabel,
          title: '',
          description,
          imageUrl: '',
          priceLabel,
          fallbackReason:
            'A página não expôs título ou foto de prévia. A loja parceira foi identificada; complete os campos manualmente.',
        };
      }

      return {
        ok: true,
        finalUrl,
        sourceLabel,
        title,
        description,
        imageUrl: safeImageUrl,
        priceLabel,
      };
    } catch (err) {
      if (err instanceof AppError) {
        throw err;
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        finalUrl: currentUrl.toString(),
        sourceLabel: initialSourceLabel,
        title: '',
        description: '',
        imageUrl: '',
        priceLabel: '',
        fallbackReason: isAbort
          ? 'A loja parceira demorou mais de 4s para responder. Preencha título e foto manualmente.'
          : 'Não foi possível ler a prévia automática deste link. Você pode cadastrar título e foto manualmente.',
      };
    } finally {
      clearTimeout(timeoutId);
    }
  }

  return {
    ok: false,
    finalUrl: currentUrl.toString(),
    sourceLabel: initialSourceLabel,
    title: '',
    description: '',
    imageUrl: '',
    priceLabel: '',
    fallbackReason: 'Preencha título e foto manualmente para este link.',
  };
  } finally {
    releaseSlot();
  }
}
