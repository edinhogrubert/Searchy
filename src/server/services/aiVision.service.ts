import { GoogleGenAI, Type } from '@google/genai';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { AppError } from '../../shared/domain/result.ts';
import {
  AiOperationId,
  AiPolicyMode,
  AiVisionAdminSettingsPayload,
  AiVisionProviderId,
  AiVisionProviderSetting,
  AiVisionRuntimeSettings,
  AiVisionStatus,
  CatalogDraftSuggestion,
  ServerSecretsReadOnlyStatus,
  catalogDraftResultSchema,
} from '../../shared/domain/integrations.ts';

const VALID_OPERATIONS: readonly AiOperationId[] = [
  'catalog_draft',
  'copy_suggestion',
  'live_plan',
  'live_highlight',
];

const IMAGE_DATA_URL_REGEX = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\r\n]+)$/i;
const MAX_DECODED_IMAGE_BYTES = 2_500_000;
const REQUEST_TIMEOUT_MS = 25_000;
const MAX_CONCURRENT_REQUESTS = 2;

let activeVisionRequests = 0;

let cachedDbSettings: AiVisionRuntimeSettings | null | undefined = undefined;
let cachedDbLoadedAt = 0;
const SETTINGS_CACHE_TTL_MS = 30_000;

function isPlaceholderKey(val?: string): boolean {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  return trimmed === 'MY_GEMINI_API_KEY' || trimmed === 'YOUR_API_KEY';
}

export function isSafeHttpsEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function parseAllowedOperationsFromRaw(raw: string): AiOperationId[] {
  const parsed = raw
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is AiOperationId => (VALID_OPERATIONS as readonly string[]).includes(s));
  return parsed.length > 0 ? parsed : ['catalog_draft'];
}

function parsePolicyModeFromRaw(raw: string): AiPolicyMode {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'off' || normalized === 'auto' || normalized === 'suggest') return normalized;
  return 'suggest';
}

function parseProviderSettingFromRaw(raw: string): AiVisionProviderSetting {
  const normalized = raw.trim().toLowerCase();
  if (
    normalized === 'auto' ||
    normalized === 'muse' ||
    normalized === 'gemini' ||
    normalized === 'off'
  ) {
    return normalized;
  }
  return 'auto';
}

export function getDefaultAiVisionSettingsFromEnv(): AiVisionRuntimeSettings {
  const globalDisabled =
    String(process.env.AI_VISION_ENABLED || '').trim().toLowerCase() === 'false';
  const envProvider = globalDisabled
    ? 'off'
    : parseProviderSettingFromRaw(String(process.env.AI_VISION_PROVIDER || 'auto'));

  return {
    provider: envProvider,
    museEnabled: String(process.env.MUSE_ENABLED || 'false').trim().toLowerCase() === 'true',
    museMode: parsePolicyModeFromRaw(String(process.env.MUSE_MODE || 'suggest')),
    museAllowedOperations: parseAllowedOperationsFromRaw(
      process.env.MUSE_ALLOWED_OPERATIONS || 'catalog_draft,copy_suggestion,live_plan'
    ),
    museApiBaseUrl: (process.env.MUSE_API_BASE_URL || 'https://api.meta.ai/v1')
      .trim()
      .replace(/\/+$/, ''),
    museModel: (process.env.MUSE_MODEL || 'muse-spark-1.3').trim(),
  };
}

export function setCachedAiVisionRuntimeSettings(next: AiVisionRuntimeSettings | null): void {
  cachedDbSettings = next;
  cachedDbLoadedAt = Date.now();
}

export async function loadEffectiveAiVisionSettings(): Promise<{
  settings: AiVisionRuntimeSettings;
  usingDbOverride: boolean;
}> {
  const now = Date.now();
  if (cachedDbSettings === undefined || now - cachedDbLoadedAt > SETTINGS_CACHE_TTL_MS) {
    try {
      const [row] = await db
        .select({ config: schema.storeSettings.config })
        .from(schema.storeSettings)
        .where(eq(schema.storeSettings.id, 'settings-main'))
        .limit(1);
      cachedDbSettings = row?.config?.aiVisionSettings ?? null;
      cachedDbLoadedAt = now;
    } catch {
      // Em falha transitória de leitura, mantém fallback seguro do ambiente
    }
  }

  const envDefaults = getDefaultAiVisionSettingsFromEnv();
  if (!cachedDbSettings) {
    return { settings: envDefaults, usingDbOverride: false };
  }

  const merged: AiVisionRuntimeSettings = {
    provider: parseProviderSettingFromRaw(cachedDbSettings.provider || envDefaults.provider),
    museEnabled: Boolean(cachedDbSettings.museEnabled),
    museMode: parsePolicyModeFromRaw(cachedDbSettings.museMode || envDefaults.museMode),
    museAllowedOperations: Array.isArray(cachedDbSettings.museAllowedOperations)
      ? cachedDbSettings.museAllowedOperations.filter((op): op is AiOperationId =>
          (VALID_OPERATIONS as readonly string[]).includes(op)
        )
      : envDefaults.museAllowedOperations,
    museApiBaseUrl: (cachedDbSettings.museApiBaseUrl || envDefaults.museApiBaseUrl)
      .trim()
      .replace(/\/+$/, ''),
    museModel: (cachedDbSettings.museModel || envDefaults.museModel).trim(),
  };

  return { settings: merged, usingDbOverride: true };
}

export function getServerSecretsReadOnlyStatus(): ServerSecretsReadOnlyStatus {
  const modelApiKeyConfigured = !isPlaceholderKey(process.env.MODEL_API_KEY);
  const geminiApiKeyConfigured = !isPlaceholderKey(process.env.GEMINI_API_KEY);
  const webrtcTurnUrlConfigured = Boolean(process.env.WEBRTC_TURN_URL?.trim());
  const webrtcTurnUsernameConfigured = Boolean(process.env.WEBRTC_TURN_USERNAME?.trim());
  const webrtcTurnCredentialConfigured = Boolean(process.env.WEBRTC_TURN_CREDENTIAL?.trim());
  return {
    modelApiKeyConfigured,
    geminiApiKeyConfigured,
    webrtcTurnUrlConfigured,
    webrtcTurnUsernameConfigured,
    webrtcTurnCredentialConfigured,
    webrtcTurnReady:
      webrtcTurnUrlConfigured && webrtcTurnUsernameConfigured && webrtcTurnCredentialConfigured,
  };
}

function getMuseConfig(settings: AiVisionRuntimeSettings) {
  const enabledFlag = Boolean(settings.museEnabled);
  const apiKey = (process.env.MODEL_API_KEY || '').trim();
  const baseUrl = (settings.museApiBaseUrl || 'https://api.meta.ai/v1').trim().replace(/\/+$/, '');
  const model = (settings.museModel || 'muse-spark-1.3').trim();
  const configured = enabledFlag && !isPlaceholderKey(apiKey) && isSafeHttpsEndpoint(baseUrl);
  return { enabledFlag, apiKey, baseUrl, model, configured };
}

function getGeminiVisionConfig(settings: AiVisionRuntimeSettings) {
  const disabledFlag = settings.provider === 'off';
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const model = (process.env.GEMINI_VISION_MODEL || 'gemini-4-hydrogen').trim();
  const configured = !disabledFlag && !isPlaceholderKey(apiKey);
  return { apiKey, model, configured };
}

function computeAiVisionStatus(settings: AiVisionRuntimeSettings): AiVisionStatus {
  const muse = getMuseConfig(settings);
  const gemini = getGeminiVisionConfig(settings);
  const mode = settings.museMode;
  const allowedOperations = settings.museAllowedOperations;

  if (settings.provider === 'off' || mode === 'off') {
    return {
      enabled: false,
      configured: false,
      provider: 'none',
      providerLabel: 'Desativado',
      model: null,
      mode: 'off',
      allowedOperations,
      availableProviders: { muse: false, gemini: false },
      reason: 'Análise visual por IA desativada na configuração do administrador.',
    };
  }

  let chosen: AiVisionProviderId = 'none';
  if (settings.provider === 'muse') {
    if (muse.configured) chosen = 'muse';
  } else if (settings.provider === 'gemini') {
    if (gemini.configured) chosen = 'gemini';
  } else if (muse.configured) {
    chosen = 'muse';
  } else if (gemini.configured) {
    chosen = 'gemini';
  }

  if (chosen === 'muse') {
    return {
      enabled: true,
      configured: true,
      provider: 'muse',
      providerLabel: 'Meta Muse',
      model: muse.model,
      mode,
      allowedOperations,
      availableProviders: { muse: muse.configured, gemini: gemini.configured },
    };
  }

  if (chosen === 'gemini') {
    return {
      enabled: true,
      configured: true,
      provider: 'gemini',
      providerLabel: 'Gemini Vision',
      model: gemini.model,
      mode,
      allowedOperations,
      availableProviders: { muse: muse.configured, gemini: gemini.configured },
    };
  }

  const reason =
    settings.provider === 'muse'
      ? !settings.museEnabled
        ? 'Ative o botão "Habilitar Meta Muse" em Gestão → Equipe.'
        : 'Defina a chave secreta MODEL_API_KEY nos Secrets do servidor para conectar o Meta Muse.'
      : 'Configure MODEL_API_KEY (com Meta Muse habilitado) ou GEMINI_API_KEY nos Secrets do servidor.';

  return {
    enabled: false,
    configured: false,
    provider: 'none',
    providerLabel: 'Não configurado',
    model: null,
    mode,
    allowedOperations,
    availableProviders: { muse: false, gemini: false },
    reason,
  };
}

export async function getAiVisionStatus(): Promise<AiVisionStatus> {
  const { settings } = await loadEffectiveAiVisionSettings();
  return computeAiVisionStatus(settings);
}

export async function getAiVisionAdminSettingsPayload(): Promise<AiVisionAdminSettingsPayload> {
  const { settings, usingDbOverride } = await loadEffectiveAiVisionSettings();
  return {
    settings,
    status: computeAiVisionStatus(settings),
    serverSecrets: getServerSecretsReadOnlyStatus(),
    usingDbOverride,
  };
}

function validateAndParseImage(imageDataUrl: string): {
  mimeType: string;
  base64Data: string;
  normalizedDataUrl: string;
} {
  const match = imageDataUrl.trim().match(IMAGE_DATA_URL_REGEX);
  if (!match) {
    throw AppError.validation(
      'Formato de imagem inválido. Envie JPG, PNG ou WebP em base64 (data URL).'
    );
  }
  const subtype = match[1].toLowerCase() === 'jpg' ? 'jpeg' : match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, '');
  const approxBytes = Math.floor((base64Data.length * 3) / 4);
  if (approxBytes > MAX_DECODED_IMAGE_BYTES) {
    throw AppError.validation('Imagem muito grande para análise (máximo 2,5 MB).');
  }
  const mimeType = `image/${subtype}`;
  return {
    mimeType,
    base64Data,
    normalizedDataUrl: `data:${mimeType};base64,${base64Data}`,
  };
}

function buildFashionCatalogPrompt(
  availableCategories: Array<{ id: string; name: string }>,
  fileName?: string
): { systemInstruction: string; userPrompt: string } {
  const categoryList =
    availableCategories.length > 0
      ? availableCategories.map((c) => `- ${c.name}`).join('\n')
      : '- Vestidos\n- Alfaiataria\n- Camisas & Blusas\n- Calças\n- Conjuntos\n- Acessórios';

  const systemInstruction =
    'Você é especialista em curadoria de moda autoral brasileira para a loja Searchy. ' +
    'Analise a fotografia da peça e devolva exclusivamente um JSON válido em português do Brasil, ' +
    'sem texto fora do JSON, descrevendo fielmente o que aparece na foto sem inventar marcas ou detalhes invisíveis.';

  const userPrompt = [
    'Analise esta foto de peça de vestuário/moda para cadastro de catálogo no e-commerce Searchy.',
    fileName ? `Nome do arquivo original (apenas referência secundária): ${fileName}` : '',
    'Categorias disponíveis na loja (escolha a mais aderente em categoryName):',
    categoryList,
    '',
    'Preencha:',
    '- name: nome comercial elegante e objetivo em pt-BR (máx. 65 caracteres, ex.: "Vestido Midi Linho Off-White").',
    '- description: descrição clara e atrativa da peça, modelagem e caimento em 1–2 frases (máx. 280 caracteres).',
    '- categoryName: nome exato de uma das categorias listadas acima.',
    '- fabricDetails: tecido/textura aparente (ex.: "Linho leve com toque natural" ou "Tecido estruturado de alfaiataria").',
    '- colorName: cor principal em pt-BR (ex.: "Off-White", "Preto Clássico", "Areia", "Terracota").',
    '- colorHex: código hexadecimal #RRGGBB aproximado da cor principal.',
    '- tags: 3 a 6 palavras-chave curtas em pt-BR para busca.',
    '- confidence: número de 0 a 1 indicando sua confiança visual.',
    '- notes: observação breve caso a foto esteja cortada, escura ou exija revisão humana (ou string vazia).',
  ]
    .filter(Boolean)
    .join('\n');

  return { systemInstruction, userPrompt };
}

function resolveCategoryId(
  categoryName: string,
  availableCategories: Array<{ id: string; name: string }>
): string | null {
  if (availableCategories.length === 0) return null;
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  const target = normalize(categoryName);
  const exact = availableCategories.find((c) => normalize(c.name) === target);
  if (exact) return exact.id;

  const partial = availableCategories.find(
    (c) => normalize(c.name).includes(target) || target.includes(normalize(c.name))
  );
  return partial ? partial.id : availableCategories[0].id;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 1
): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Tempo limite excedido na chamada de IA.');
}

async function analyzeWithMuse(params: {
  settings: AiVisionRuntimeSettings;
  normalizedDataUrl: string;
  systemInstruction: string;
  userPrompt: string;
  availableCategories: Array<{ id: string; name: string }>;
}): Promise<CatalogDraftSuggestion> {
  const muse = getMuseConfig(params.settings);
  if (!muse.configured) {
    throw new AppError(
      'AI_NOT_CONFIGURED',
      'Meta Muse não está habilitado ou configurado no servidor.',
      503
    );
  }

  const endpoint = `${muse.baseUrl}/chat/completions`;
  const payload = {
    model: muse.model,
    messages: [
      { role: 'system', content: params.systemInstruction },
      {
        role: 'user',
        content: [
          { type: 'text', text: params.userPrompt },
          {
            type: 'image_url',
            image_url: {
              url: params.normalizedDataUrl,
              detail: 'auto',
            },
          },
        ],
      },
    ],
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: 'searchy_catalog_draft',
        strict: true,
        schema: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            description: { type: 'string' },
            categoryName: { type: 'string' },
            fabricDetails: { type: 'string' },
            colorName: { type: 'string' },
            colorHex: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            confidence: { type: 'number' },
            notes: { type: 'string' },
          },
          required: [
            'name',
            'description',
            'categoryName',
            'fabricDetails',
            'colorName',
            'colorHex',
            'tags',
            'confidence',
            'notes',
          ],
          additionalProperties: false,
        },
      },
    },
  };

  const res = await fetchWithRetry(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${muse.apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new AppError(
      'AI_UPSTREAM_ERROR',
      `Meta Muse retornou HTTP ${res.status}${errText ? `: ${errText.slice(0, 140)}` : ''}`,
      res.status === 429 ? 429 : 502
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    throw new AppError('AI_EMPTY_RESPONSE', 'Resposta vazia retornada pelo Meta Muse.', 502);
  }

  const rawObj = JSON.parse(content);
  const validated = catalogDraftResultSchema.parse(rawObj);
  return {
    ...validated,
    suggestedCategoryId: resolveCategoryId(validated.categoryName, params.availableCategories),
    provider: 'muse',
    model: muse.model,
  };
}

async function analyzeWithGemini(params: {
  settings: AiVisionRuntimeSettings;
  mimeType: string;
  base64Data: string;
  systemInstruction: string;
  userPrompt: string;
  availableCategories: Array<{ id: string; name: string }>;
}): Promise<CatalogDraftSuggestion> {
  const gemini = getGeminiVisionConfig(params.settings);
  if (!gemini.configured) {
    throw new AppError('AI_NOT_CONFIGURED', 'Gemini Vision não está configurado no servidor.', 503);
  }

  const ai = new GoogleGenAI({
    apiKey: gemini.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: gemini.model,
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        { text: params.userPrompt },
      ],
    },
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          description: { type: Type.STRING },
          categoryName: { type: Type.STRING },
          fabricDetails: { type: Type.STRING },
          colorName: { type: Type.STRING },
          colorHex: { type: Type.STRING },
          tags: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          confidence: { type: Type.NUMBER },
          notes: { type: Type.STRING },
        },
        required: [
          'name',
          'description',
          'categoryName',
          'fabricDetails',
          'colorName',
          'colorHex',
          'tags',
          'confidence',
          'notes',
        ],
      },
    },
  });

  const rawText = (response.text || '').trim();
  if (!rawText) {
    throw new AppError('AI_EMPTY_RESPONSE', 'Resposta vazia retornada pelo Gemini Vision.', 502);
  }

  const rawObj = JSON.parse(rawText);
  const validated = catalogDraftResultSchema.parse(rawObj);
  return {
    ...validated,
    suggestedCategoryId: resolveCategoryId(validated.categoryName, params.availableCategories),
    provider: 'gemini',
    model: gemini.model,
  };
}

export async function generateCatalogDraftFromImage(input: {
  imageDataUrl: string;
  fileName?: string;
  availableCategories?: Array<{ id: string; name: string }>;
  preferredProvider?: 'auto' | 'muse' | 'gemini';
}): Promise<CatalogDraftSuggestion> {
  const { settings } = await loadEffectiveAiVisionSettings();
  const status = computeAiVisionStatus(settings);
  if (!status.enabled || !status.configured) {
    throw new AppError(
      'AI_NOT_CONFIGURED',
      status.reason || 'Nenhum provedor de análise visual está ativo no servidor.',
      503
    );
  }

  if (!status.allowedOperations.includes('catalog_draft')) {
    throw new AppError(
      'AI_OPERATION_BLOCKED',
      'A operação catalog_draft não está liberada na política de IA do servidor.',
      403
    );
  }

  if (activeVisionRequests >= MAX_CONCURRENT_REQUESTS) {
    throw new AppError(
      'AI_BUSY',
      'Já existem análises em andamento. Aguarde alguns segundos e tente novamente.',
      429
    );
  }

  const parsedImage = validateAndParseImage(input.imageDataUrl);
  const categories = input.availableCategories || [];
  const { systemInstruction, userPrompt } = buildFashionCatalogPrompt(categories, input.fileName);

  const requested = input.preferredProvider || 'auto';
  const targetProvider: Exclude<AiVisionProviderId, 'none'> =
    requested === 'muse' && status.availableProviders.muse
      ? 'muse'
      : requested === 'gemini' && status.availableProviders.gemini
        ? 'gemini'
        : status.provider === 'muse'
          ? 'muse'
          : 'gemini';

  activeVisionRequests += 1;
  try {
    if (targetProvider === 'muse') {
      return await analyzeWithMuse({
        settings,
        normalizedDataUrl: parsedImage.normalizedDataUrl,
        systemInstruction,
        userPrompt,
        availableCategories: categories,
      });
    }
    return await analyzeWithGemini({
      settings,
      mimeType: parsedImage.mimeType,
      base64Data: parsedImage.base64Data,
      systemInstruction,
      userPrompt,
      availableCategories: categories,
    });
  } finally {
    activeVisionRequests = Math.max(0, activeVisionRequests - 1);
  }
}
