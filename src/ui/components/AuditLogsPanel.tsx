import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  RefreshCw,
  Search,
  Shield,
  X,
} from 'lucide-react';

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorName?: string | null;
  actorRole?: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  liveId?: string | null;
  itemId?: string | null;
  outcome?: string | null;
  oldValue: unknown;
  newValue: unknown;
  ipAddress: string | null;
  createdAt: string;
}

interface AuditActorOption {
  id: string;
  name: string;
  role: string;
}

interface AuditFiltersMeta {
  actions: string[];
  entityTypes: string[];
  actors: AuditActorOption[];
}

interface AuditLogsPanelProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  initialLogs?: AuditLogEntry[];
  staffUsers?: Array<{ id: string; name: string; role: string }>;
}

type PeriodPreset = 'all' | 'today' | '7d' | '30d';

const ACTION_LABELS: Record<string, string> = {
  ACHADINHO_CREATED: 'Achadinho criado',
  ACHADINHO_UPDATED: 'Achadinho atualizado',
  ACHADINHO_PUBLISHED: 'Achadinho publicado',
  ACHADINHO_UNPUBLISHED: 'Achadinho pausado',
  ACHADINHO_ARCHIVED: 'Achadinho arquivado',
  LIVE_STARTED: 'Live iniciada',
  LIVE_ENDED: 'Live encerrada',
  LIVE_SETTINGS_UPDATED: 'Configurações da Live alteradas',
  LIVE_MODE_CHANGED: 'Modo da Live alterado',
  LIVE_PRODUCT_HIGHLIGHTED: 'Produto destacado na Live',
  LIVE_ACHADINHO_HIGHLIGHTED: 'Achadinho destacado na Live',
  LIVE_HIGHLIGHT_CLEARED: 'Destaque da Live removido',
  LIVE_STORYBOARD_UPDATED: 'Roteiro da Live atualizado',
  LIVE_SCENE_TRIGGERED: 'Cena da Live disparada',
  LIVE_CHAT_MESSAGE_DELETED: 'Mensagem do chat removida',
  LIVE_CHAT_CLEARED: 'Chat da Live limpo',
  LIVE_VOICE_STARTED: 'Narração por voz iniciada',
  LIVE_VOICE_ENDED: 'Narração por voz encerrada',
  LIVE_AUTOMATION_PAUSED: 'Automação na Live pausada',
  LIVE_AUTOMATION_RESUMED: 'Automação na Live retomada',
  INTEGRATION_TOKEN_CREATED: 'Chave de integração criada',
  INTEGRATION_TOKEN_UPDATED: 'Permissões da chave alteradas',
  INTEGRATION_TOKEN_PAUSED: 'Chave de integração pausada',
  INTEGRATION_TOKEN_RESUMED: 'Chave de integração retomada',
  INTEGRATION_TOKEN_REVOKED: 'Chave de integração revogada',
  AI_VISION_SETTINGS_UPDATED: 'Política de IA (Muse/Gemini) alterada',
  AI_CATALOG_DRAFT_GENERATED: 'Foto analisada por IA no catálogo',
};

const ENTITY_LABELS: Record<string, string> = {
  LiveSession: 'Live',
  LiveChatMessage: 'Chat da Live',
  Achadinho: 'Achadinho',
  Product: 'Produto',
  IntegrationToken: 'Integração',
  Order: 'Pedido',
  Coupon: 'Cupom',
  User: 'Usuário',
  StoreSettings: 'Loja',
  Category: 'Categoria',
};

function stripInternalMeta(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === '_meta') continue;
    clean[k] = v;
  }
  return Object.keys(clean).length > 0 ? clean : null;
}

function formatDiffValue(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return val || '—';
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function getActionTone(action: string): string {
  if (
    action.includes('DELETED') ||
    action.includes('ARCHIVED') ||
    action.includes('CLEARED') ||
    action.includes('ENDED') ||
    action.includes('REVOKED')
  ) {
    return 'text-rose-700';
  }
  if (
    action.includes('HIGHLIGHTED') ||
    action.includes('STARTED') ||
    action.includes('PUBLISHED') ||
    action.includes('RESUMED')
  ) {
    return 'text-emerald-700';
  }
  if (
    action.includes('UNPUBLISHED') ||
    action.includes('MODE_CHANGED') ||
    action.includes('PAUSED')
  ) {
    return 'text-amber-700';
  }
  return 'text-zinc-900';
}

function computeFromIso(period: PeriodPreset): string | null {
  const now = new Date();
  if (period === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    return start.toISOString();
  }
  if (period === '7d') {
    return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
  }
  if (period === '30d') {
    return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  }
  return null;
}

export const AuditLogsPanel: React.FC<AuditLogsPanelProps> = ({
  authFetch,
  initialLogs = [],
  staffUsers = [],
}) => {
  const [logs, setLogs] = useState<AuditLogEntry[]>(initialLogs);
  const [filtersMeta, setFiltersMeta] = useState<AuditFiltersMeta>({
    actions: [],
    entityTypes: [],
    actors: [],
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [period, setPeriod] = useState<PeriodPreset>('7d');
  const [selectedEntity, setSelectedEntity] = useState('');
  const [selectedAction, setSelectedAction] = useState('');
  const [selectedActor, setSelectedActor] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 280);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', '120');
      const fromIso = computeFromIso(period);
      if (fromIso) params.set('from', fromIso);
      if (selectedEntity) params.set('entityType', selectedEntity);
      if (selectedAction) params.set('action', selectedAction);
      if (selectedActor) params.set('actorId', selectedActor);
      if (debouncedSearch) params.set('q', debouncedSearch);

      const res = await authFetch(`/api/v1/admin/audit-logs?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json?.error?.message || 'Não foi possível carregar os registros de auditoria.');
        return;
      }
      setLogs(Array.isArray(json.data) ? json.data : []);
      if (json.meta?.filters) {
        setFiltersMeta({
          actions: Array.isArray(json.meta.filters.actions) ? json.meta.filters.actions : [],
          entityTypes: Array.isArray(json.meta.filters.entityTypes)
            ? json.meta.filters.entityTypes
            : [],
          actors: Array.isArray(json.meta.filters.actors) ? json.meta.filters.actors : [],
        });
      }
    } catch {
      setErrorMsg('Falha de conexão ao consultar a trilha de auditoria.');
    } finally {
      setLoading(false);
    }
  }, [authFetch, period, selectedEntity, selectedAction, selectedActor, debouncedSearch]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const actorOptions = useMemo(() => {
    const map = new Map<string, AuditActorOption>();
    for (const u of staffUsers) {
      map.set(u.id, { id: u.id, name: u.name, role: u.role });
    }
    for (const a of filtersMeta.actors) {
      map.set(a.id, a);
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [staffUsers, filtersMeta.actors]);

  const hasActiveFilters = Boolean(
    period !== 'all' || selectedEntity || selectedAction || selectedActor || searchInput.trim()
  );

  const handleClearFilters = () => {
    setPeriod('all');
    setSelectedEntity('');
    setSelectedAction('');
    setSelectedActor('');
    setSearchInput('');
    setDebouncedSearch('');
  };

  return (
    <section className="bg-white border border-zinc-200 rounded-xs shadow-xs">
      <div className="px-5 py-4 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-zinc-700" />
            <span>Trilha de Auditoria Operacional</span>
          </h3>
          <p className="text-xs text-zinc-500 mt-1 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-zinc-400" />
            <span>Registro imutável somente leitura · Exclusivo OWNER · {logs.length} evento(s)</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-900 border border-zinc-200 rounded-xs bg-white hover:bg-zinc-50 flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Limpar filtros</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void fetchLogs()}
            disabled={loading}
            className="px-3 py-1.5 text-xs font-semibold text-zinc-800 border border-zinc-300 rounded-xs bg-white hover:bg-zinc-50 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="px-5 py-3 bg-zinc-50/70 border-b border-zinc-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex border border-zinc-200 rounded-xs bg-white overflow-hidden">
            {(
              [
                { id: 'today', label: 'Hoje' },
                { id: '7d', label: '7 dias' },
                { id: '30d', label: '30 dias' },
                { id: 'all', label: 'Tudo' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium border-r last:border-r-0 border-zinc-200 transition-colors cursor-pointer ${
                  period === opt.id
                    ? 'bg-zinc-900 text-white'
                    : 'bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Buscar por ID de Live, Achadinho, Produto, IP ou texto..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-zinc-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={selectedEntity}
            onChange={(e) => setSelectedEntity(e.target.value)}
            aria-label="Filtrar por entidade"
            className="px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-800 focus:outline-none focus:border-zinc-900 cursor-pointer"
          >
            <option value="">Todas as entidades</option>
            {filtersMeta.entityTypes.map((ent) => (
              <option key={ent} value={ent}>
                {ENTITY_LABELS[ent] ? `${ENTITY_LABELS[ent]} (${ent})` : ent}
              </option>
            ))}
          </select>

          <select
            value={selectedAction}
            onChange={(e) => setSelectedAction(e.target.value)}
            aria-label="Filtrar por ação"
            className="px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-800 focus:outline-none focus:border-zinc-900 cursor-pointer"
          >
            <option value="">Todas as ações</option>
            {filtersMeta.actions.map((act) => (
              <option key={act} value={act}>
                {ACTION_LABELS[act] ? `${ACTION_LABELS[act]} (${act})` : act}
              </option>
            ))}
          </select>

          <select
            value={selectedActor}
            onChange={(e) => setSelectedActor(e.target.value)}
            aria-label="Filtrar por operador"
            className="px-2.5 py-1.5 text-xs bg-white border border-zinc-300 rounded-xs text-zinc-800 focus:outline-none focus:border-zinc-900 cursor-pointer"
          >
            <option value="">Todos os operadores</option>
            {actorOptions.map((actor) => (
              <option key={actor.id} value={actor.id}>
                {actor.name} · {actor.role}
              </option>
            ))}
          </select>
        </div>
      </div>

      {errorMsg && (
        <div className="px-5 py-3 bg-rose-50 border-b border-rose-200 text-xs text-rose-700 font-medium">
          {errorMsg}
        </div>
      )}

      {/* Tabela de eventos */}
      <div className="overflow-x-auto max-h-[540px] overflow-y-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="sticky top-0 bg-zinc-50 border-b border-zinc-200 z-10">
            <tr className="text-[11px] uppercase tracking-wider text-zinc-500">
              <th className="py-2.5 px-4 font-semibold">Data / Hora</th>
              <th className="py-2.5 px-3 font-semibold">Ação</th>
              <th className="py-2.5 px-3 font-semibold">Entidade e Referência</th>
              <th className="py-2.5 px-3 font-semibold">Operador</th>
              <th className="py-2.5 px-3 font-semibold">IP (OWNER)</th>
              <th className="py-2.5 px-4 font-semibold text-right">Alterações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 px-4 text-center text-zinc-500 text-xs">
                  {loading
                    ? 'Carregando registros de auditoria...'
                    : 'Nenhum registro encontrado para os filtros aplicados.'}
                </td>
              </tr>
            ) : (
              logs.map((log) => {
                const isExpanded = expandedId === log.id;
                const oldObj = stripInternalMeta(log.oldValue);
                const newObj = stripInternalMeta(log.newValue);
                const allKeys = Array.from(
                  new Set([
                    ...(oldObj ? Object.keys(oldObj) : []),
                    ...(newObj ? Object.keys(newObj) : []),
                  ])
                );
                const hasDetails = allKeys.length > 0 || Boolean(log.liveId) || Boolean(log.itemId);
                const label = ACTION_LABELS[log.action] || log.action;
                const entityLabel = ENTITY_LABELS[log.entityType] || log.entityType;

                return (
                  <React.Fragment key={log.id}>
                    <tr className="hover:bg-zinc-50/80 transition-colors align-top">
                      <td className="py-2.5 px-4 font-mono tabular-nums text-[11px] text-zinc-500 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('pt-BR')}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className={`font-semibold ${getActionTone(log.action)}`}>{label}</div>
                        <div className="font-mono text-[10px] text-zinc-400 mt-0.5">
                          {log.action}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-zinc-800">{entityLabel}</div>
                        <div className="font-mono text-[11px] text-zinc-500 mt-0.5 break-all">
                          {log.entityId}
                          {log.itemId && log.itemId !== log.entityId && (
                            <span className="text-zinc-400"> · item: {log.itemId}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-zinc-900">
                          {log.actorName || log.actorId || 'SYSTEM'}
                        </div>
                        {log.actorRole && (
                          <div className="font-mono text-[10px] text-zinc-500 mt-0.5">
                            {log.actorRole}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[11px] text-zinc-600 whitespace-nowrap">
                        {log.ipAddress || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {hasDetails ? (
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 cursor-pointer"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Ocultar</span>
                              </>
                            ) : (
                              <>
                                <ChevronRight className="w-3.5 h-3.5" />
                                <span>Ver diff</span>
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-zinc-300">—</span>
                        )}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-zinc-50/90">
                        <td colSpan={6} className="px-5 py-3 border-t border-zinc-200/80">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-zinc-600 pb-2.5 mb-2.5 border-b border-zinc-200">
                            <span>
                              <strong className="text-zinc-800">Resultado:</strong>{' '}
                              {log.outcome || 'SUCCESS'}
                            </span>
                            {log.liveId && (
                              <span className="font-mono">
                                <strong className="font-sans text-zinc-800">Live:</strong>{' '}
                                {log.liveId}
                              </span>
                            )}
                            {log.itemId && (
                              <span className="font-mono">
                                <strong className="font-sans text-zinc-800">Item:</strong>{' '}
                                {log.itemId}
                              </span>
                            )}
                            {log.actorEmail && (
                              <span className="font-mono">
                                <strong className="font-sans text-zinc-800">E-mail:</strong>{' '}
                                {log.actorEmail}
                              </span>
                            )}
                          </div>

                          {allKeys.length > 0 ? (
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-[11px] border-collapse">
                                <thead>
                                  <tr className="text-zinc-500 border-b border-zinc-200">
                                    <th className="py-1.5 pr-3 font-semibold w-44">Campo</th>
                                    <th className="py-1.5 px-3 font-semibold">Valor anterior</th>
                                    <th className="py-1.5 pl-3 font-semibold">Valor posterior</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-zinc-200/60 font-mono">
                                  {allKeys.map((key) => (
                                    <tr key={key}>
                                      <td className="py-1.5 pr-3 font-sans font-medium text-zinc-700">
                                        {key}
                                      </td>
                                      <td className="py-1.5 px-3 text-zinc-500 break-all">
                                        {formatDiffValue(oldObj?.[key])}
                                      </td>
                                      <td className="py-1.5 pl-3 text-zinc-900 font-medium break-all">
                                        {formatDiffValue(newObj?.[key])}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <p className="text-[11px] text-zinc-500">
                              Evento registrado sem alteração adicional de campos.
                            </p>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
