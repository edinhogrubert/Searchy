import { z } from 'zod';

export const INTEGRATION_SCOPES = [
  'catalog:read',
  'catalog:write',
  'achadinhos:write',
  'live:prepare',
  'live:operate',
] as const;

export type IntegrationScope = (typeof INTEGRATION_SCOPES)[number];

export interface IntegrationScopeMeta {
  id: IntegrationScope;
  label: string;
  description: string;
  risk: 'low' | 'medium' | 'high';
}

export const INTEGRATION_SCOPE_CATALOG: readonly IntegrationScopeMeta[] = [
  {
    id: 'catalog:read',
    label: 'Ler catálogo e acervo',
    description: 'Consultar produtos, categorias, estoque e achadinhos.',
    risk: 'low',
  },
  {
    id: 'catalog:write',
    label: 'Automatizar catálogo',
    description: 'Criar e atualizar produtos, subir fotos e importar lotes.',
    risk: 'medium',
  },
  {
    id: 'achadinhos:write',
    label: 'Automatizar achadinhos',
    description: 'Cadastrar, editar, publicar e arquivar Achadinhos.',
    risk: 'medium',
  },
  {
    id: 'live:prepare',
    label: 'Preparar Live',
    description: 'Montar storyboard, respostas rápidas, título e mensagem fixada.',
    risk: 'medium',
  },
  {
    id: 'live:operate',
    label: 'Operar Live ao vivo',
    description: 'Trocar destaques no ar, avançar cenas, pausar destaque e enviar avisos no chat.',
    risk: 'high',
  },
] as const;

export const createIntegrationTokenSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Informe um nome para identificar esta integração (ex.: Muse Automação).')
    .max(80),
  scopes: z
    .array(z.enum(INTEGRATION_SCOPES))
    .min(1, 'Selecione pelo menos um escopo de permissão.'),
  expiresInHours: z.coerce.number().int().min(1).max(8760).nullable().optional(),
  rateLimitPerMinute: z.coerce.number().int().min(5).max(240).optional().default(60),
});

export const updateIntegrationTokenSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  scopes: z.array(z.enum(INTEGRATION_SCOPES)).min(1).optional(),
  isPaused: z.boolean().optional(),
  rateLimitPerMinute: z.coerce.number().int().min(5).max(240).optional(),
});

export interface IntegrationTokenPublic {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: IntegrationScope[];
  isActive: boolean;
  isPaused: boolean;
  rateLimitPerMinute: number;
  usageCount: number;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AiVisionProviderId = 'muse' | 'gemini' | 'none';
export type AiPolicyMode = 'off' | 'suggest' | 'auto';
export type AiOperationId = 'catalog_draft' | 'copy_suggestion' | 'live_plan' | 'live_highlight';

export interface AiVisionStatus {
  enabled: boolean;
  configured: boolean;
  provider: AiVisionProviderId;
  providerLabel: string;
  model: string | null;
  mode: AiPolicyMode;
  allowedOperations: AiOperationId[];
  availableProviders: {
    muse: boolean;
    gemini: boolean;
  };
  reason?: string;
}

export const catalogDraftRequestSchema = z.object({
  imageDataUrl: z
    .string()
    .trim()
    .min(30, 'Imagem inválida.')
    .max(4_000_000, 'Imagem excede o limite permitido para análise.'),
  fileName: z.string().trim().max(160).optional(),
  availableCategories: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80),
        name: z.string().trim().min(1).max(80),
      })
    )
    .max(40)
    .optional(),
  preferredProvider: z.enum(['auto', 'muse', 'gemini']).optional().default('auto'),
});

export const catalogDraftResultSchema = z.object({
  name: z.string().trim().min(2).max(110),
  description: z.string().trim().min(5).max(500),
  categoryName: z.string().trim().max(80),
  suggestedCategoryId: z.string().trim().max(80).nullable().optional(),
  fabricDetails: z.string().trim().max(240),
  colorName: z.string().trim().min(2).max(40),
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .catch('#171717'),
  tags: z.array(z.string().trim().min(1).max(32)).max(8).default([]),
  confidence: z.number().min(0).max(1).default(0.8),
  notes: z.string().trim().max(240).default(''),
});

export type CatalogDraftSuggestion = z.infer<typeof catalogDraftResultSchema> & {
  provider: Exclude<AiVisionProviderId, 'none'>;
  model: string;
};

export const AI_OPERATIONS = [
  'catalog_draft',
  'copy_suggestion',
  'live_plan',
  'live_highlight',
] as const;

export interface AiOperationMeta {
  id: AiOperationId;
  label: string;
  description: string;
}

export const AI_OPERATION_CATALOG: readonly AiOperationMeta[] = [
  {
    id: 'catalog_draft',
    label: 'Rascunho de catálogo por foto',
    description: 'Analisa fotos no importador em lote e sugere nome, descrição, cor, tecido e categoria.',
  },
  {
    id: 'copy_suggestion',
    label: 'Sugestão de textos',
    description: 'Gera ideias de títulos, descrições curtas e chamadas de oferta para revisão.',
  },
  {
    id: 'live_plan',
    label: 'Planejamento de Live',
    description: 'Ajuda a estruturar roteiro, ordem de peças e tempos do Storyboard.',
  },
  {
    id: 'live_highlight',
    label: 'Sugestão de destaque ao vivo',
    description: 'Sugere o próximo produto ou achadinho a destacar durante a transmissão.',
  },
] as const;

export type AiVisionProviderSetting = 'auto' | 'muse' | 'gemini' | 'off';

export interface AiVisionRuntimeSettings {
  provider: AiVisionProviderSetting;
  museEnabled: boolean;
  museMode: AiPolicyMode;
  museAllowedOperations: AiOperationId[];
  museApiBaseUrl: string;
  museModel: string;
}

export const updateAiVisionSettingsSchema = z.object({
  provider: z.enum(['auto', 'muse', 'gemini', 'off']),
  museEnabled: z.boolean(),
  museMode: z.enum(['off', 'suggest', 'auto']),
  museAllowedOperations: z.array(z.enum(AI_OPERATIONS)).max(4),
  museApiBaseUrl: z
    .string()
    .trim()
    .min(8, 'Informe uma URL HTTPS válida para a API do Muse.')
    .max(240),
  museModel: z
    .string()
    .trim()
    .min(2, 'Informe o identificador do modelo (ex.: muse-spark-1.3).')
    .max(80),
});

export interface ServerSecretsReadOnlyStatus {
  modelApiKeyConfigured: boolean;
  geminiApiKeyConfigured: boolean;
  webrtcTurnUrlConfigured: boolean;
  webrtcTurnUsernameConfigured: boolean;
  webrtcTurnCredentialConfigured: boolean;
  webrtcTurnReady: boolean;
}

export interface AiVisionAdminSettingsPayload {
  settings: AiVisionRuntimeSettings;
  status: AiVisionStatus;
  serverSecrets: ServerSecretsReadOnlyStatus;
  usingDbOverride: boolean;
}

