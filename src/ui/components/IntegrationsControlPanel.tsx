import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import {
  AI_OPERATION_CATALOG,
  AiOperationId,
  AiPolicyMode,
  AiVisionAdminSettingsPayload,
  AiVisionProviderSetting,
  AiVisionRuntimeSettings,
  AiVisionStatus,
  INTEGRATION_SCOPE_CATALOG,
  IntegrationScope,
  IntegrationTokenPublic,
  ServerSecretsReadOnlyStatus,
} from '../../shared/domain/integrations.ts';

interface IntegrationsControlPanelProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  showNotification: (msg: string, type?: 'success' | 'error') => void;
}

interface LiveAutomationMeta {
  paused: boolean;
  pausedBy: string | null;
  pausedAt: string | null;
  activeLiveOperateTokensCount: number;
}

export const IntegrationsControlPanel: React.FC<IntegrationsControlPanelProps> = ({
  authFetch,
  showNotification,
}) => {
  const [tokens, setTokens] = useState<IntegrationTokenPublic[]>([]);
  const [liveAutomation, setLiveAutomation] = useState<LiveAutomationMeta>({
    paused: false,
    pausedBy: null,
    pausedAt: null,
    activeLiveOperateTokensCount: 0,
  });
  const [aiVision, setAiVision] = useState<AiVisionStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('Muse Automação');
  const [newScopes, setNewScopes] = useState<IntegrationScope[]>([
    'catalog:read',
    'catalog:write',
    'achadinhos:write',
    'live:prepare',
  ]);
  const [newExpiresHours, setNewExpiresHours] = useState<string>('');
  const [newRateLimit, setNewRateLimit] = useState<number>(60);
  const [creating, setCreating] = useState(false);

  const [newlyCreatedToken, setNewlyCreatedToken] = useState<{
    name: string;
    rawToken: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [busyTokenId, setBusyTokenId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [togglingLivePause, setTogglingLivePause] = useState(false);

  // Configurações operacionais não-secretas de IA (exclusivo OWNER) + status somente leitura dos Secrets
  const [aiSettingsDraft, setAiSettingsDraft] = useState<AiVisionRuntimeSettings>({
    provider: 'auto',
    museEnabled: false,
    museMode: 'suggest',
    museAllowedOperations: ['catalog_draft', 'copy_suggestion', 'live_plan'],
    museApiBaseUrl: 'https://api.meta.ai/v1',
    museModel: 'muse-spark-1.3',
  });
  const [serverSecrets, setServerSecrets] = useState<ServerSecretsReadOnlyStatus | null>(null);
  const [usingDbOverride, setUsingDbOverride] = useState(false);
  const [savingAiSettings, setSavingAiSettings] = useState(false);

  const loadAiSettings = useCallback(async () => {
    try {
      const res = await authFetch('/api/v1/admin/ai/settings');
      const json = await res.json();
      if (json.success && json.data) {
        const payload = json.data as AiVisionAdminSettingsPayload;
        setAiSettingsDraft(payload.settings);
        setAiVision(payload.status);
        setServerSecrets(payload.serverSecrets);
        setUsingDbOverride(Boolean(payload.usingDbOverride));
      }
    } catch {
      // Silencioso: loadTokens já notifica se houver erro geral
    }
  }, [authFetch]);

  const loadTokens = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/integrations/tokens');
      const json = await res.json();
      if (json.success) {
        setTokens(Array.isArray(json.data) ? json.data : []);
        if (json.meta?.liveAutomation) {
          setLiveAutomation(json.meta.liveAutomation);
        }
        if (json.meta?.aiVision) {
          setAiVision(json.meta.aiVision);
        }
      }
    } catch {
      showNotification('Erro ao carregar chaves de integração.', 'error');
    } finally {
      setLoading(false);
    }
  }, [authFetch, showNotification]);

  useEffect(() => {
    void loadTokens();
    void loadAiSettings();
  }, [loadTokens, loadAiSettings]);

  const toggleAiOperation = (op: AiOperationId) => {
    setAiSettingsDraft((prev) => ({
      ...prev,
      museAllowedOperations: prev.museAllowedOperations.includes(op)
        ? prev.museAllowedOperations.filter((item) => item !== op)
        : [...prev.museAllowedOperations, op],
    }));
  };

  const handleSaveAiSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAiSettings(true);
    try {
      const res = await authFetch('/api/v1/admin/ai/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(aiSettingsDraft),
      });
      const json = await res.json();
      if (json.success && json.data) {
        const payload = json.data as AiVisionAdminSettingsPayload;
        setAiSettingsDraft(payload.settings);
        setAiVision(payload.status);
        setServerSecrets(payload.serverSecrets);
        setUsingDbOverride(Boolean(payload.usingDbOverride));
        showNotification('Política de IA (Meta Muse / Gemini) salva com efeito imediato.');
      } else {
        showNotification(json.error?.message || 'Não foi possível salvar a política de IA.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao salvar configurações de IA.', 'error');
    } finally {
      setSavingAiSettings(false);
    }
  };

  const toggleNewScope = (scope: IntegrationScope) => {
    setNewScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || newScopes.length === 0) {
      showNotification('Informe um nome e selecione ao menos um escopo.', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await authFetch('/api/v1/admin/integrations/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          scopes: newScopes,
          expiresInHours: newExpiresHours ? Number(newExpiresHours) : null,
          rateLimitPerMinute: newRateLimit,
        }),
      });
      const json = await res.json();
      if (json.success && json.data?.rawToken) {
        setNewlyCreatedToken({
          name: json.data.token.name,
          rawToken: json.data.rawToken,
        });
        setCopiedSecret(false);
        setShowCreateForm(false);
        showNotification('Chave de integração criada. Copie agora — ela não será exibida novamente.');
        await loadTokens();
      } else {
        showNotification(json.error?.message || 'Não foi possível criar a chave.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao criar chave de integração.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleTogglePauseToken = async (token: IntegrationTokenPublic) => {
    setBusyTokenId(token.id);
    try {
      const res = await authFetch(`/api/v1/admin/integrations/tokens/${encodeURIComponent(token.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPaused: !token.isPaused }),
      });
      const json = await res.json();
      if (json.success) {
        showNotification(
          token.isPaused ? `Acesso de "${token.name}" retomado.` : `Acesso de "${token.name}" pausado imediatamente.`
        );
        await loadTokens();
      } else {
        showNotification(json.error?.message || 'Falha ao atualizar chave.', 'error');
      }
    } catch {
      showNotification('Erro de rede ao atualizar chave.', 'error');
    } finally {
      setBusyTokenId(null);
    }
  };

  const handleToggleTokenScope = async (
    token: IntegrationTokenPublic,
    scope: IntegrationScope
  ) => {
    const hasScope = token.scopes.includes(scope);
    const nextScopes = hasScope
      ? token.scopes.filter((s) => s !== scope)
      : [...token.scopes, scope];

    if (nextScopes.length === 0) {
      showNotification('A chave precisa ter pelo menos 1 permissão. Use Pausar ou Revogar para bloquear tudo.', 'error');
      return;
    }

    setBusyTokenId(token.id);
    try {
      const res = await authFetch(`/api/v1/admin/integrations/tokens/${encodeURIComponent(token.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopes: nextScopes }),
      });
      const json = await res.json();
      if (json.success) {
        showNotification(`Permissões de "${token.name}" atualizadas.`);
        await loadTokens();
      } else {
        showNotification(json.error?.message || 'Falha ao atualizar permissões.', 'error');
      }
    } catch {
      showNotification('Erro de rede ao alterar permissões.', 'error');
    } finally {
      setBusyTokenId(null);
    }
  };

  const handleRevokeToken = async (token: IntegrationTokenPublic) => {
    setBusyTokenId(token.id);
    try {
      const res = await authFetch(`/api/v1/admin/integrations/tokens/${encodeURIComponent(token.id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success) {
        setConfirmRevokeId(null);
        showNotification(`Chave "${token.name}" revogada permanentemente.`);
        await loadTokens();
      } else {
        showNotification(json.error?.message || 'Erro ao revogar chave.', 'error');
      }
    } catch {
      showNotification('Erro de rede ao revogar chave.', 'error');
    } finally {
      setBusyTokenId(null);
    }
  };

  const handleToggleLiveAutomationPause = async () => {
    setTogglingLivePause(true);
    try {
      const nextPaused = !liveAutomation.paused;
      const res = await authFetch('/api/v1/admin/integrations/live-pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: nextPaused }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setLiveAutomation(json.data);
        showNotification(
          nextPaused
            ? 'Automação ao vivo pausada imediatamente.'
            : 'Automação ao vivo liberada novamente.'
        );
      }
    } catch {
      showNotification('Falha ao alternar pausa da automação na Live.', 'error');
    } finally {
      setTogglingLivePause(false);
    }
  };

  const handleCopyRawToken = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedSecret(true);
      showNotification('Chave copiada para a área de transferência.');
    } catch {
      showNotification('Não foi possível copiar automaticamente. Selecione e copie o texto.', 'error');
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="space-y-6">
    <section className="bg-white border border-zinc-200 rounded-xs shadow-xs">
      <div className="px-5 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-zinc-700" />
            <span>Automações e Chaves de Integração (Muse / API)</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 mt-1">
            <span>Acesso programático revogável em 1 clique</span>
            <span aria-hidden="true">·</span>
            <span>
              Visão IA no servidor:{' '}
              <strong className={aiVision?.enabled ? 'text-emerald-700' : 'text-zinc-700'}>
                {aiVision?.enabled
                  ? `${aiVision.providerLabel} (${aiVision.model})`
                  : 'Desativada'}
              </strong>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(liveAutomation.activeLiveOperateTokensCount > 0 || liveAutomation.paused) && (
            <button
              type="button"
              disabled={togglingLivePause}
              onClick={handleToggleLiveAutomationPause}
              className={`px-3 py-1.5 text-xs font-semibold border rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                liveAutomation.paused
                  ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100'
                  : 'bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-50'
              }`}
            >
              {liveAutomation.paused ? (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Retomar automação na Live</span>
                </>
              ) : (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pausar automação na Live</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => void loadTokens()}
            disabled={loading}
            className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 border border-zinc-300 rounded-xs bg-white hover:bg-zinc-50 flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-zinc-900 hover:bg-black rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {showCreateForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showCreateForm ? 'Fechar' : 'Nova chave de integração'}</span>
          </button>
        </div>
      </div>

      {/* Exibição única da chave recém-criada */}
      {newlyCreatedToken && (
        <div className="px-5 py-4 bg-emerald-50/70 border-b border-emerald-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-emerald-700" />
              <span>
                Chave gerada para "{newlyCreatedToken.name}" — copie agora (não será exibida novamente)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setNewlyCreatedToken(null)}
              className="text-xs text-emerald-800 hover:text-emerald-950 font-medium cursor-pointer"
            >
              Ocultar
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <code className="flex-1 min-w-[260px] px-3 py-2 bg-white border border-emerald-300 rounded-xs font-mono text-xs text-zinc-900 break-all select-all">
              {newlyCreatedToken.rawToken}
            </code>
            <button
              type="button"
              onClick={() => void handleCopyRawToken(newlyCreatedToken.rawToken)}
              className="px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSecret ? 'Copiada' : 'Copiar chave'}</span>
            </button>
          </div>

          <p className="text-[11px] font-mono text-emerald-900/80 break-all">
            Header: Authorization: Bearer {newlyCreatedToken.rawToken.slice(0, 16)}... · Teste: GET {origin}/api/v1/admin/integrations/me
          </p>
        </div>
      )}

      {/* Formulário de geração de chave */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateToken}
          className="px-5 py-4 bg-zinc-50 border-b border-zinc-200 space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                Nome da integração
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex.: Muse Automação"
                className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-900 focus:outline-none focus:border-zinc-900"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                Validade da chave
              </label>
              <select
                value={newExpiresHours}
                onChange={(e) => setNewExpiresHours(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-900 cursor-pointer"
              >
                <option value="">Sem expiração (até revogar)</option>
                <option value="2">2 horas (duração de uma Live)</option>
                <option value="12">12 horas</option>
                <option value="168">7 dias</option>
                <option value="720">30 dias</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-800 mb-1">
                Limite de requisições / min
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={newRateLimit}
                onChange={(e) => setNewRateLimit(Math.max(5, Math.min(240, Number(e.target.value) || 60)))}
                className="w-full px-3 py-2 text-xs font-mono tabular-nums bg-white border border-zinc-300 rounded-xs text-zinc-900"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-800 mb-2">
              Permissões liberadas (você pode ligar ou desligar individualmente depois)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {INTEGRATION_SCOPE_CATALOG.map((scope) => {
                const checked = newScopes.includes(scope.id);
                return (
                  <label
                    key={scope.id}
                    className={`flex items-start gap-2.5 p-2.5 border rounded-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-white border-zinc-900'
                        : 'bg-white/60 border-zinc-200 hover:border-zinc-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleNewScope(scope.id)}
                      className="mt-0.5 cursor-pointer"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                        <span>{scope.label}</span>
                        {scope.risk === 'high' && (
                          <span className="text-[10px] font-mono text-amber-700">· ao vivo</span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                        {scope.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-zinc-500">
              Chaves de integração nunca têm acesso a usuários, auditoria, pedidos financeiros ou criação de novas chaves.
            </p>
            <button
              type="submit"
              disabled={creating || newScopes.length === 0}
              className="px-4 py-2 bg-zinc-900 hover:bg-black text-white text-xs font-semibold rounded-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {creating ? 'Gerando chave...' : 'Gerar chave revogável'}
            </button>
          </div>
        </form>
      )}

      {/* Lista de chaves */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-zinc-50 border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
            <tr>
              <th className="py-2.5 px-4 font-semibold">Integração / Prefixo</th>
              <th className="py-2.5 px-3 font-semibold">Escopos ativos (clique para alternar)</th>
              <th className="py-2.5 px-3 font-semibold">Uso / Último acesso</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-4 font-semibold text-right">Controle</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {tokens.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 px-4 text-center text-xs text-zinc-500">
                  Nenhuma chave de integração criada ainda. Clique em <strong>Nova chave de integração</strong> para liberar o acesso programático do Muse com revogação instantânea.
                </td>
              </tr>
            ) : (
              tokens.map((tok) => {
                const isExpired = Boolean(
                  tok.expiresAt && new Date(tok.expiresAt).getTime() <= Date.now()
                );
                const isRevoked = !tok.isActive || Boolean(tok.revokedAt);
                const isEditable = !isRevoked && !isExpired;
                const isBusy = busyTokenId === tok.id;

                const statusText = isRevoked
                  ? 'Revogada'
                  : isExpired
                    ? 'Expirada'
                    : tok.isPaused
                      ? 'Pausada'
                      : 'Ativa';
                const statusColor = isRevoked
                  ? 'text-zinc-400'
                  : isExpired
                    ? 'text-rose-700'
                    : tok.isPaused
                      ? 'text-amber-700'
                      : 'text-emerald-700';

                return (
                  <tr key={tok.id} className="hover:bg-zinc-50/70 align-top">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-zinc-900">{tok.name}</div>
                      <div className="font-mono tabular-nums text-[11px] text-zinc-500 mt-0.5">
                        {tok.tokenPrefix}… · {tok.rateLimitPerMinute} req/min
                      </div>
                      {tok.expiresAt && (
                        <div className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                          Expira: {new Date(tok.expiresAt).toLocaleString('pt-BR')}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1.5">
                        {INTEGRATION_SCOPE_CATALOG.map((scope) => {
                          const enabled = tok.scopes.includes(scope.id);
                          return (
                            <button
                              key={scope.id}
                              type="button"
                              disabled={!isEditable || isBusy}
                              onClick={() => void handleToggleTokenScope(tok, scope.id)}
                              title={scope.description}
                              className={`px-2 py-1 text-[11px] font-medium border rounded-xs transition-colors whitespace-nowrap ${
                                enabled
                                  ? 'bg-zinc-900 text-white border-zinc-900'
                                  : 'bg-white text-zinc-400 border-zinc-200 hover:border-zinc-400 hover:text-zinc-700'
                              } ${isEditable ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'}`}
                            >
                              {scope.id}
                            </button>
                          );
                        })}
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono tabular-nums text-[11px] text-zinc-600 whitespace-nowrap">
                      <div>{tok.usageCount} chamada(s)</div>
                      <div className="text-zinc-400 mt-0.5">
                        {tok.lastUsedAt
                          ? new Date(tok.lastUsedAt).toLocaleString('pt-BR')
                          : 'Nunca usada'}
                      </div>
                      {tok.lastUsedIp && (
                        <div className="text-zinc-400 text-[10px]">IP: {tok.lastUsedIp}</div>
                      )}
                    </td>

                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className={`font-semibold ${statusColor}`}>{statusText}</span>
                    </td>

                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEditable ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTogglePauseToken(tok)}
                            className="px-2.5 py-1 text-xs font-medium border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 rounded-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            {tok.isPaused ? (
                              <>
                                <Play className="w-3 h-3" />
                                <span>Retomar</span>
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3" />
                                <span>Pausar</span>
                              </>
                            )}
                          </button>

                          {confirmRevokeId === tok.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRevokeToken(tok)}
                                className="px-2.5 py-1 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-xs cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="px-2 py-1 text-xs border border-zinc-300 bg-white text-zinc-600 rounded-xs cursor-pointer"
                              >
                                Não
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmRevokeId(tok.id)}
                              className="px-2.5 py-1 text-xs font-medium border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Revogar</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-zinc-400">Encerrada</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>

    {/* Painel exclusivo ADM (OWNER): Política operacional de IA (Muse / Gemini) e status de segredos */}
    <section className="bg-white border border-zinc-200 rounded-xs shadow-xs">
      <div className="px-5 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-zinc-700" />
            <span>Configurações de IA (Meta Muse / Gemini) e Infra de Voz — Exclusivo ADM</span>
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 mt-1">
            <span>
              Motor ativo:{' '}
              <strong className={aiVision?.enabled ? 'text-emerald-700' : 'text-zinc-700'}>
                {aiVision?.enabled
                  ? `${aiVision.providerLabel}${aiVision.model ? ` (${aiVision.model})` : ''}`
                  : aiVision?.providerLabel || 'Desativado'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Origem: <strong>{usingDbOverride ? 'Painel ADM (banco)' : 'Padrão do servidor'}</strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAiSettings()}
          className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 border border-zinc-300 rounded-xs bg-white hover:bg-zinc-50 flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Recarregar status</span>
        </button>
      </div>

      <form onSubmit={handleSaveAiSettings} className="p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Provedor de Visão IA <span className="font-mono text-[10px] text-zinc-400">AI_VISION_PROVIDER</span>
            </label>
            <select
              value={aiSettingsDraft.provider}
              onChange={(e) =>
                setAiSettingsDraft((prev) => ({
                  ...prev,
                  provider: e.target.value as AiVisionProviderSetting,
                }))
              }
              className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-900 cursor-pointer"
            >
              <option value="auto">Automático (tenta Muse, depois Gemini)</option>
              <option value="muse">Somente Meta Muse</option>
              <option value="gemini">Somente Gemini Vision</option>
              <option value="off">Desligado</option>
            </select>
            <p className="text-[11px] text-zinc-500 mt-1">
              Escolhe qual IA analisa fotos de produtos no importador.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Habilitar Meta Muse <span className="font-mono text-[10px] text-zinc-400">MUSE_ENABLED</span>
            </label>
            <button
              type="button"
              onClick={() =>
                setAiSettingsDraft((prev) => ({ ...prev, museEnabled: !prev.museEnabled }))
              }
              className={`w-full px-3 py-2 text-xs font-semibold border rounded-xs text-left flex items-center justify-between cursor-pointer transition-colors ${
                aiSettingsDraft.museEnabled
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                  : 'bg-zinc-50 border-zinc-300 text-zinc-700'
              }`}
            >
              <span>{aiSettingsDraft.museEnabled ? 'Ligado (true)' : 'Desligado (false)'}</span>
              <span className="font-mono text-[10px] uppercase">
                {aiSettingsDraft.museEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
            <p className="text-[11px] text-zinc-500 mt-1">
              Chave geral do Muse. Requer MODEL_API_KEY nos Secrets do servidor.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Modo de atuação <span className="font-mono text-[10px] text-zinc-400">MUSE_MODE</span>
            </label>
            <select
              value={aiSettingsDraft.museMode}
              onChange={(e) =>
                setAiSettingsDraft((prev) => ({
                  ...prev,
                  museMode: e.target.value as AiPolicyMode,
                }))
              }
              className="w-full px-3 py-2 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-900 cursor-pointer"
            >
              <option value="suggest">suggest — Sugere rascunhos para você revisar</option>
              <option value="auto">auto — Automação assistida</option>
              <option value="off">off — Desligado</option>
            </select>
            <p className="text-[11px] text-zinc-500 mt-1">
              Recomendado: <strong>suggest</strong> (nada é salvo sem sua confirmação).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Endpoint da API do Muse <span className="font-mono text-[10px] text-zinc-400">MUSE_API_BASE_URL</span>
            </label>
            <input
              type="url"
              required
              value={aiSettingsDraft.museApiBaseUrl}
              onChange={(e) =>
                setAiSettingsDraft((prev) => ({ ...prev, museApiBaseUrl: e.target.value }))
              }
              placeholder="https://api.meta.ai/v1"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-zinc-300 rounded-xs text-zinc-900"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Endereço HTTPS oficial do Meta Model API (padrão: https://api.meta.ai/v1).
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              Modelo do Muse <span className="font-mono text-[10px] text-zinc-400">MUSE_MODEL</span>
            </label>
            <input
              type="text"
              required
              value={aiSettingsDraft.museModel}
              onChange={(e) =>
                setAiSettingsDraft((prev) => ({ ...prev, museModel: e.target.value }))
              }
              placeholder="muse-spark-1.3"
              className="w-full px-3 py-2 text-xs font-mono bg-white border border-zinc-300 rounded-xs text-zinc-900"
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              Nome do modelo multimodal chamado na API do Muse (padrão: muse-spark-1.3).
            </p>
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold text-zinc-900 mb-2">
            Operações liberadas para a IA{' '}
            <span className="font-mono text-[10px] text-zinc-400">MUSE_ALLOWED_OPERATIONS</span>
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {AI_OPERATION_CATALOG.map((op) => {
              const checked = aiSettingsDraft.museAllowedOperations.includes(op.id);
              return (
                <label
                  key={op.id}
                  className={`flex items-start gap-2.5 p-2.5 border rounded-xs cursor-pointer transition-colors ${
                    checked
                      ? 'bg-zinc-50 border-zinc-900'
                      : 'bg-white border-zinc-200 hover:border-zinc-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleAiOperation(op.id)}
                    className="mt-0.5 cursor-pointer"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                      <span>{op.label}</span>
                      <span className="font-mono text-[10px] text-zinc-400">{op.id}</span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug">
                      {op.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200">
          <p className="text-[11px] text-zinc-500">
            {aiVision?.reason
              ? aiVision.reason
              : 'Alterações aqui passam a valer na hora, sem precisar reiniciar o servidor.'}
          </p>
          <button
            type="submit"
            disabled={savingAiSettings}
            className="px-4 py-2 bg-zinc-900 hover:bg-black text-white text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingAiSettings ? 'Salvando...' : 'Salvar política de IA'}</span>
          </button>
        </div>

        {/* Status somente leitura dos segredos do servidor (sem campos de input de API key) */}
        {serverSecrets && (
          <div className="bg-zinc-50 border border-zinc-200 rounded-xs p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-zinc-600" />
                <span>Segredos protegidos no servidor (Secrets / .env — somente leitura)</span>
              </span>
              <span className="text-[10px] font-mono text-zinc-500">Nunca expostos no navegador</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="bg-white border border-zinc-200 rounded-xs p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                  Chaves de IA (Muse & Gemini)
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-zinc-800">MODEL_API_KEY (Meta Muse)</span>
                  <span
                    className={`font-semibold text-[11px] ${
                      serverSecrets.modelApiKeyConfigured ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {serverSecrets.modelApiKeyConfigured ? 'Configurada' : 'Pendente nos Secrets'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-zinc-800">GEMINI_API_KEY (Gemini)</span>
                  <span
                    className={`font-semibold text-[11px] ${
                      serverSecrets.geminiApiKeyConfigured ? 'text-emerald-700' : 'text-zinc-500'
                    }`}
                  >
                    {serverSecrets.geminiApiKeyConfigured ? 'Configurada' : 'Não definida'}
                  </span>
                </div>
              </div>

              <div className="bg-white border border-zinc-200 rounded-xs p-2.5 space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">
                  Voz da Live (WebRTC TURN — opcional)
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-zinc-800">WEBRTC_TURN_URL</span>
                  <span
                    className={`font-semibold text-[11px] ${
                      serverSecrets.webrtcTurnUrlConfigured ? 'text-emerald-700' : 'text-zinc-500'
                    }`}
                  >
                    {serverSecrets.webrtcTurnUrlConfigured ? 'Configurada' : 'Opcional (STUN padrão)'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-zinc-800">
                    WEBRTC_TURN_USERNAME / CREDENTIAL
                  </span>
                  <span
                    className={`font-semibold text-[11px] ${
                      serverSecrets.webrtcTurnReady ? 'text-emerald-700' : 'text-zinc-500'
                    }`}
                  >
                    {serverSecrets.webrtcTurnReady ? 'Configuradas' : 'Opcional'}
                  </span>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-zinc-500">
              Para conectar o Meta Muse, basta colar sua chave secreta em <strong>MODEL_API_KEY</strong> nos Secrets do servidor e ligar <strong>Habilitar Meta Muse</strong> acima. As variáveis <strong>WEBRTC_TURN_*</strong> são opcionais e servem apenas para melhorar a voz da Live em redes 4G/corporativas muito restritas.
            </p>
          </div>
        )}
      </form>
    </section>
    </div>
  );
};
