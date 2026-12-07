import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  History,
  Layers,
  Monitor,
  Palette,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  UploadCloud,
} from 'lucide-react';
import {
  createDefaultStudioLayout,
  getContrastRatio,
  getReadableTextColor,
  hexToRgba,
  STUDIO_COLOR_PALETTE,
  STUDIO_COMPONENT_LIBRARY,
  STUDIO_THEME_PRESETS,
  StudioBodyFont,
  StudioComponentConfig,
  StudioHeadingFont,
  StudioLayoutState,
  StudioLibraryTemplate,
} from '../../shared/domain/studio.ts';

interface LayoutVersionRecord {
  id: string;
  pageSlug: string;
  versionNumber: number;
  label: string;
  summary: string;
  state: StudioLayoutState;
  createdBy: string | null;
  createdAt: string;
}

interface SearchyStudioViewProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  onPublished?: () => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';
type InspectorTab = 'structure' | 'theme' | 'versions';

export const SearchyStudioView: React.FC<SearchyStudioViewProps> = ({
  authFetch,
  onPublished,
  onNotify,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [draft, setDraft] = useState<StudioLayoutState>(() => createDefaultStudioLayout());
  const [published, setPublished] = useState<StudioLayoutState | null>(null);
  const [publishedVersionId, setPublishedVersionId] = useState<string | null>(null);
  const [versions, setVersions] = useState<LayoutVersionRecord[]>([]);

  const [undoStack, setUndoStack] = useState<StudioLayoutState[]>([]);
  const [redoStack, setRedoStack] = useState<StudioLayoutState[]>([]);

  const [selectedId, setSelectedId] = useState<string>('home-lookbook-04');
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('structure');
  const [showLibrary, setShowLibrary] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [publishLabel, setPublishLabel] = useState('');

  const loadStudio = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/studio');
      const json = await res.json();
      if (json.success && json.data) {
        const nextDraft: StudioLayoutState = json.data.draftState;
        setDraft(nextDraft);
        setPublished(json.data.publishedState);
        setPublishedVersionId(json.data.publishedVersionId || null);
        setVersions(json.data.versions || []);
        setUndoStack([]);
        setRedoStack([]);
        if (nextDraft.components.length > 0) {
          setSelectedId((prev) =>
            nextDraft.components.some((c) => c.id === prev)
              ? prev
              : nextDraft.components[0].id
          );
        }
      } else {
        onNotify(json.error?.message || 'Não foi possível carregar o Searchy Studio.', 'error');
      }
    } catch {
      onNotify('Erro de conexão ao carregar o Searchy Studio.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStudio();
  }, []);

  const hasUnsavedChanges = published
    ? JSON.stringify(draft) !== JSON.stringify(published)
    : false;

  const commitDraftChange = (updater: (prev: StudioLayoutState) => StudioLayoutState) => {
    setDraft((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-24), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, draft]);
    setUndoStack((u) => u.slice(0, -1));
    setDraft(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u, draft]);
    setRedoStack((r) => r.slice(0, -1));
    setDraft(next);
  };

  const selectedIndex = draft.components.findIndex((c) => c.id === selectedId);
  const selectedComponent =
    selectedIndex >= 0 ? draft.components[selectedIndex] : draft.components[0] || null;

  const updateSelectedComponent = (
    updater: (comp: StudioComponentConfig) => StudioComponentConfig
  ) => {
    if (!selectedComponent) return;
    commitDraftChange((prev) => ({
      ...prev,
      components: prev.components.map((c) =>
        c.id === selectedComponent.id ? updater(c) : c
      ),
    }));
  };

  const moveComponent = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= draft.components.length || fromIdx === toIdx) return;
    commitDraftChange((prev) => {
      const next = [...prev.components];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, components: next };
    });
  };

  const duplicateComponent = (idx: number) => {
    const source = draft.components[idx];
    if (!source || draft.components.length >= 15) return;
    const clone: StudioComponentConfig = {
      ...source,
      id: `${source.type}-${Date.now().toString(36)}`,
      name: `${source.name} (Cópia)`,
      style: { ...source.style },
    };
    commitDraftChange((prev) => {
      const next = [...prev.components];
      next.splice(idx + 1, 0, clone);
      return { ...prev, components: next };
    });
    setSelectedId(clone.id);
  };

  const removeComponent = (id: string) => {
    if (draft.components.length <= 1) {
      onNotify('A página precisa manter pelo menos 1 componente.', 'error');
      return;
    }
    commitDraftChange((prev) => {
      const filtered = prev.components.filter((c) => c.id !== id);
      if (selectedId === id && filtered[0]) {
        setSelectedId(filtered[0].id);
      }
      return { ...prev, components: filtered };
    });
  };

  const addComponentFromLibrary = (tpl: StudioLibraryTemplate) => {
    if (draft.components.length >= 15) {
      onNotify('Limite máximo de 15 componentes na página atingido.', 'error');
      return;
    }
    const newComp: StudioComponentConfig = {
      id: `${tpl.type}-${Date.now().toString(36)}`,
      type: tpl.type,
      name: tpl.name,
      subtitle: tpl.subtitle,
      ctaLabel: tpl.ctaLabel,
      visible: true,
      width: tpl.defaultWidth,
      style: {
        backgroundColor: tpl.defaultBg,
        textColor: getReadableTextColor(tpl.defaultBg, 100, draft.theme.canvasColor),
        backgroundOpacity: 100,
        borderRadius: 6,
        paddingY: 32,
      },
    };
    commitDraftChange((prev) => ({
      ...prev,
      components: [...prev.components, newComp],
    }));
    setSelectedId(newComp.id);
    setShowLibrary(false);
  };

  const handleSaveDraft = async () => {
    setSaving(true);
    try {
      const res = await authFetch('/api/v1/admin/studio/draft', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: draft }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDraft(json.data.draftState);
        setPublished(json.data.publishedState);
        setVersions(json.data.versions || []);
        onNotify('Rascunho salvo no banco PostgreSQL (a loja pública continua intacta).');
      } else {
        onNotify(json.error?.message || 'Erro ao salvar rascunho.', 'error');
      }
    } catch {
      onNotify('Erro de conexão ao salvar rascunho.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const res = await authFetch('/api/v1/admin/studio/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state: draft,
          label: publishLabel.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setDraft(json.data.draftState);
        setPublished(json.data.publishedState);
        setPublishedVersionId(json.data.publishedVersionId);
        setVersions(json.data.versions || []);
        setPublishLabel('');
        onNotify('Novo layout publicado na loja pública!');
        if (onPublished) onPublished();
      } else {
        onNotify(json.error?.message || 'Erro ao publicar layout.', 'error');
      }
    } catch {
      onNotify('Erro de conexão ao publicar layout.', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleResetDefault = async () => {
    setSaving(true);
    try {
      const res = await authFetch('/api/v1/admin/studio/reset-default', {
        method: 'POST',
      });
      const json = await res.json();
      if (json.success && json.data) {
        setUndoStack((u) => [...u.slice(-24), draft]);
        setDraft(json.data.draftState);
        setSelectedId(json.data.draftState.components[0]?.id || '');
        onNotify('Layout original restaurado no rascunho. Clique em Publicar para aplicar na loja.');
      } else {
        onNotify(json.error?.message || 'Erro ao restaurar layout original.', 'error');
      }
    } catch {
      onNotify('Erro ao restaurar layout original.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreVersion = async (versionId: string, publishNow: boolean) => {
    setSaving(true);
    try {
      const res = await authFetch(`/api/v1/admin/studio/restore/${versionId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ publishNow }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setUndoStack((u) => [...u.slice(-24), draft]);
        setDraft(json.data.draftState);
        setPublished(json.data.publishedState);
        setPublishedVersionId(json.data.publishedVersionId);
        setVersions(json.data.versions || []);
        onNotify(
          publishNow
            ? 'Versão restaurada e publicada na loja!'
            : 'Versão carregada no rascunho para edição.'
        );
        if (publishNow && onPublished) onPublished();
      } else {
        onNotify(json.error?.message || 'Erro ao restaurar versão.', 'error');
      }
    } catch {
      onNotify('Erro de conexão ao restaurar versão.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const applyThemePreset = (presetKey: string) => {
    const preset = STUDIO_THEME_PRESETS[presetKey];
    if (!preset) return;
    commitDraftChange(() => JSON.parse(JSON.stringify(preset.layout)) as StudioLayoutState);
    setSelectedId(preset.layout.components[0]?.id || '');
    onNotify(`Identidade "${preset.label}" aplicada ao rascunho.`);
  };

  if (loading) {
    return (
      <div className="bg-white border border-zinc-200 rounded-sm p-12 text-center space-y-2">
        <div className="w-6 h-6 border-2 border-[#171717] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-[#5C574F]">Carregando Searchy Studio e histórico de versões...</p>
      </div>
    );
  }

  const contrastRatio = selectedComponent
    ? getContrastRatio(
        getReadableTextColor(
          selectedComponent.style.backgroundColor,
          selectedComponent.style.backgroundOpacity,
          draft.theme.canvasColor
        ),
        selectedComponent.style.backgroundOpacity > 20
          ? selectedComponent.style.backgroundColor
          : draft.theme.canvasColor
      )
    : 7;

  return (
    <div className="space-y-4">
      {/* Studio Workspace Toolbar */}
      <div className="bg-white border border-zinc-200 rounded-sm p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-xl font-semibold text-[#171717]">
              Searchy Studio
            </h2>
            <span className="text-xs text-[#5C574F]" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-[#5C574F]">
              {draft.theme.presetName}
            </span>
            <span className="text-xs text-[#5C574F]" aria-hidden="true">
              ·
            </span>
            <span
              className={`text-xs font-medium ${
                hasUnsavedChanges ? 'text-[#B45309]' : 'text-[#15803D]'
              }`}
            >
              {hasUnsavedChanges ? 'Rascunho pendente de publicação' : 'Publicado na loja'}
            </span>
          </div>
          <p className="text-xs text-[#5C574F] mt-0.5">
            Reorganize seções, ajuste paleta e opacidade e publique alterações sem interromper a loja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Viewport Switcher */}
          <div className="flex items-center gap-1 p-1 bg-[#F8F6F1] border border-zinc-200 rounded-sm">
            {(
              [
                { id: 'desktop', label: 'Desktop', Icon: Monitor },
                { id: 'tablet', label: 'Tablet', Icon: Tablet },
                { id: 'mobile', label: 'Celular', Icon: Smartphone },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewport(id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  viewport === id
                    ? 'bg-[#171717] text-[#F8F6F1]'
                    : 'text-[#5C574F] hover:text-[#171717]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Desfazer"
              className="p-2 border border-zinc-200 bg-white hover:bg-zinc-50 rounded-sm text-zinc-700 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Refazer"
              className="p-2 border border-zinc-200 bg-white hover:bg-zinc-50 rounded-sm text-zinc-700 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Draft & Publish Actions */}
          <button
            type="button"
            onClick={handleSaveDraft}
            disabled={saving}
            className="px-3.5 py-2 border border-[#171717] text-[#171717] bg-white hover:bg-[#F8F6F1] text-xs font-medium rounded-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Salvando...' : 'Salvar rascunho'}</span>
          </button>

          <button
            type="button"
            onClick={handlePublish}
            disabled={publishing}
            className="px-4 py-2 bg-[#652D3C] hover:bg-[#171717] text-[#F8F6F1] text-xs font-semibold rounded-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-50"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>{publishing ? 'Publicando...' : 'Publicar na loja'}</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Visual Interactive Page Canvas */}
        <div className="lg:col-span-7 bg-[#F8F6F1] border border-zinc-200 rounded-sm p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3 text-xs text-[#5C574F]">
            <span>
              Pré-visualização modular · Clique em qualquer bloco para editar ou arraste para reordenar
            </span>
            <span className="font-mono tabular-nums">
              {draft.components.filter((c) => c.visible).length}/{draft.components.length} visíveis
            </span>
          </div>

          <div
            className={`mx-auto transition-all duration-200 border border-zinc-300/80 rounded-md p-3 sm:p-4 shadow-xs ${
              viewport === 'mobile'
                ? 'max-w-[380px]'
                : viewport === 'tablet'
                  ? 'max-w-[640px]'
                  : 'w-full'
            }`}
            style={{
              backgroundColor: draft.theme.canvasColor,
              fontFamily: `'${draft.theme.bodyFont}', sans-serif`,
            }}
          >
            <div className="grid grid-cols-12 gap-3">
              {draft.components.map((comp, idx) => {
                const isSelected = selectedComponent?.id === comp.id;
                const colClass =
                  viewport === 'mobile'
                    ? 'col-span-12'
                    : comp.width === '50%'
                      ? 'col-span-6'
                      : 'col-span-12';
                const effectiveTextColor = getReadableTextColor(
                  comp.style.backgroundColor,
                  comp.style.backgroundOpacity,
                  draft.theme.canvasColor
                );
                const bgRgba = hexToRgba(
                  comp.style.backgroundColor,
                  comp.style.backgroundOpacity
                );

                return (
                  <div
                    key={comp.id}
                    draggable
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) {
                        moveComponent(dragIndex, idx);
                      }
                      setDragIndex(null);
                    }}
                    onClick={() => {
                      setSelectedId(comp.id);
                      setInspectorTab('structure');
                    }}
                    style={{
                      backgroundColor: bgRgba,
                      color: effectiveTextColor,
                      borderRadius: `${comp.style.borderRadius}px`,
                    }}
                    className={`${colClass} relative border p-4 sm:p-5 cursor-pointer transition-all select-none ${
                      isSelected
                        ? 'ring-2 ring-[#2563EB] border-[#2563EB]'
                        : 'border-black/15 hover:border-black/35'
                    } ${!comp.visible ? 'opacity-45 border-dashed' : ''}`}
                  >
                    <span className="absolute top-2.5 left-2.5 w-6 h-6 rounded-full bg-white/90 text-[#171717] text-xs font-semibold tabular-nums flex items-center justify-center border border-black/10">
                      {idx + 1}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        commitDraftChange((prev) => ({
                          ...prev,
                          components: prev.components.map((c) =>
                            c.id === comp.id ? { ...c, visible: !c.visible } : c
                          ),
                        }));
                      }}
                      title={comp.visible ? 'Ocultar esta div na loja' : 'Mostrar esta div na loja'}
                      className={`absolute top-2.5 right-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-xs flex items-center gap-1 cursor-pointer border transition-colors ${
                        comp.visible
                          ? 'bg-white/90 text-[#171717] border-black/15 hover:bg-white'
                          : 'bg-[#171717] text-[#F8F6F1] border-[#171717]'
                      }`}
                    >
                      {comp.visible ? (
                        <>
                          <Eye className="w-3 h-3" />
                          <span>Ocultar</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" />
                          <span>Oculto</span>
                        </>
                      )}
                    </button>

                    {/* Schematic Block Preview matching Layout Studio */}
                    <div className="pt-5 pb-1 flex flex-col items-center justify-center text-center min-h-[112px]">
                      {comp.type === 'categories' && (
                        <div className="flex items-center justify-center gap-2 mb-2.5">
                          {[0, 1, 2, 3, 4].map((dot) => (
                            <span
                              key={dot}
                              className="w-7 h-7 rounded-full border border-current/25"
                              style={{ backgroundColor: 'rgba(255,255,255,0.3)' }}
                            />
                          ))}
                        </div>
                      )}

                      {comp.type === 'flash_offers' && (
                        <div className="flex items-center justify-center gap-1.5 mb-2.5">
                          <span className="w-8 h-10 rounded-xs border border-[#EE4D2D]/60 bg-[#EE4D2D]/20" />
                          {[0, 1, 2].map((rect) => (
                            <span
                              key={rect}
                              className="w-7 h-10 rounded-xs border border-current/20"
                              style={{ backgroundColor: 'rgba(255,255,255,0.28)' }}
                            />
                          ))}
                        </div>
                      )}

                      {comp.type === 'releases' && (
                        <div className="flex items-center justify-center gap-2 mb-3">
                          {[0, 1, 2].map((rect) => (
                            <span
                              key={rect}
                              className="w-7 h-9 rounded-xs border border-current/15"
                              style={{ backgroundColor: 'rgba(255,255,255,0.24)' }}
                            />
                          ))}
                        </div>
                      )}

                      {comp.type === 'lookbook' && (
                        <div className="flex items-center justify-center gap-2 mb-3">
                          {[0, 1].map((rect) => (
                            <span
                              key={rect}
                              className="w-8 h-10 rounded-xs border border-current/20"
                              style={{ backgroundColor: 'rgba(255,255,255,0.2)' }}
                            />
                          ))}
                        </div>
                      )}

                      {comp.type === 'live_commerce' && (
                        <div className="w-10 h-10 rounded-full bg-white/20 border border-current/25 flex items-center justify-center mb-2.5">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      )}

                      {comp.type === 'achadinhos_showcase' && (
                        <div className="flex items-center justify-center gap-2 mb-2.5">
                          {['#001', '#002', '#003'].map((tag) => (
                            <span
                              key={tag}
                              className="px-2 py-1.5 rounded-xs border border-current/25 text-[9px] font-mono font-bold"
                              style={{ backgroundColor: 'rgba(255,255,255,0.28)' }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      {comp.type === 'catalog_grid' && (
                        <div className="grid grid-cols-4 gap-1.5 w-36 mb-2.5">
                          {[0, 1, 2, 3].map((box) => (
                            <span
                              key={box}
                              className="h-7 rounded-xs border border-current/15"
                              style={{ backgroundColor: 'rgba(255,255,255,0.22)' }}
                            />
                          ))}
                        </div>
                      )}

                      <p
                        className="text-base sm:text-lg font-medium leading-tight"
                        style={{ fontFamily: `'${draft.theme.headingFont}', serif` }}
                      >
                        {comp.name}
                      </p>
                      <p className="text-xs opacity-85 mt-1 max-w-xs line-clamp-2">
                        {comp.subtitle}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Structure, Inspector, Themes & Version History */}
        <div className="lg:col-span-5 space-y-4">
          {/* Inspector Mode Tabs */}
          <div className="bg-white border border-zinc-200 rounded-sm p-1 flex items-center gap-1">
            {(
              [
                { id: 'structure', label: 'Estrutura e Bloco', Icon: Layers },
                { id: 'theme', label: 'Temas e Fontes', Icon: Palette },
                { id: 'versions', label: `Versões (${versions.length})`, Icon: History },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setInspectorTab(id)}
                className={`flex-1 py-2 px-2 text-xs font-medium rounded-xs flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  inspectorTab === id
                    ? 'bg-[#171717] text-[#F8F6F1]'
                    : 'text-[#5C574F] hover:text-[#171717]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {inspectorTab === 'structure' && (
            <>
              {/* Estrutura da página */}
              <div className="bg-white border border-zinc-200 rounded-sm p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#171717]">
                    Estrutura da página
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowLibrary((v) => !v)}
                    className="px-2.5 py-1.5 bg-[#F8F6F1] hover:bg-[#EDE6DB] border border-zinc-200 text-[#171717] text-xs font-medium rounded-sm flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar componente</span>
                  </button>
                </div>

                {showLibrary && (
                  <div className="p-3 bg-[#F8F6F1] border border-zinc-200 rounded-sm space-y-2">
                    <p className="text-[11px] font-medium text-[#5C574F]">
                      Biblioteca de componentes Searchy
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {STUDIO_COMPONENT_LIBRARY.map((tpl) => (
                        <button
                          key={tpl.type}
                          type="button"
                          onClick={() => addComponentFromLibrary(tpl)}
                          className="text-left p-2 bg-white hover:bg-[#EDE6DB]/50 border border-zinc-200 rounded-xs text-xs cursor-pointer transition-colors"
                        >
                          <span className="font-semibold text-[#171717] block">{tpl.name}</span>
                          <span className="text-[11px] text-[#5C574F] line-clamp-1">
                            Largura padrão: {tpl.defaultWidth}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  {draft.components.map((comp, idx) => {
                    const isSelected = selectedComponent?.id === comp.id;
                    return (
                      <div
                        key={comp.id}
                        draggable
                        onDragStart={() => setDragIndex(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (dragIndex !== null && dragIndex !== idx) {
                            moveComponent(dragIndex, idx);
                          }
                          setDragIndex(null);
                        }}
                        onClick={() => setSelectedId(comp.id)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-sm border text-xs cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#F8F6F1] border-[#171717] font-semibold text-[#171717]'
                            : 'bg-zinc-50/70 border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <GripVertical className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          <span className="tabular-nums text-zinc-500 shrink-0">{idx + 1}.</span>
                          <span className={`truncate ${!comp.visible ? 'line-through opacity-55' : ''}`}>
                            {comp.name}
                          </span>
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => moveComponent(idx, idx - 1)}
                            disabled={idx === 0}
                            title="Mover para cima"
                            className="p-1.5 rounded-full border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveComponent(idx, idx + 1)}
                            disabled={idx === draft.components.length - 1}
                            title="Mover para baixo"
                            className="p-1.5 rounded-full border border-zinc-200 bg-white hover:bg-zinc-100 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              commitDraftChange((prev) => ({
                                ...prev,
                                components: prev.components.map((c) =>
                                  c.id === comp.id ? { ...c, visible: !c.visible } : c
                                ),
                              }));
                            }}
                            title={comp.visible ? 'Ocultar div na loja' : 'Exibir div na loja'}
                            className={`px-2 py-1 rounded-full border text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                              comp.visible
                                ? 'border-zinc-200 bg-white text-[#171717] hover:bg-zinc-100'
                                : 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            {comp.visible ? (
                              <>
                                <Eye className="w-3 h-3" />
                                <span className="hidden sm:inline">Ocultar</span>
                              </>
                            ) : (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span className="hidden sm:inline">Oculto</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateComponent(idx)}
                            title="Duplicar componente"
                            className="p-1.5 rounded-full border border-zinc-200 bg-white hover:bg-zinc-100 cursor-pointer"
                          >
                            <Copy className="w-3 h-3 text-zinc-600" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeComponent(comp.id)}
                            title="Remover componente"
                            className="p-1.5 rounded-full border border-zinc-200 bg-white hover:bg-red-50 text-zinc-500 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Editar: Componente Selecionado */}
              {selectedComponent && (
                <div className="bg-white border border-zinc-200 rounded-sm p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
                    <h3 className="text-sm font-semibold text-[#171717]">
                      Editar: {selectedComponent.name}
                    </h3>
                    <span className="text-xs text-[#5C574F] tabular-nums">
                      Posição {selectedIndex + 1}
                    </span>
                  </div>

                  {/* Cor de fundo */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#5C574F] font-medium">Cor de fundo</span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          contrastRatio >= 4.5 ? 'text-[#15803D]' : 'text-[#B45309]'
                        }`}
                      >
                        Contraste AA: {contrastRatio}:1
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {STUDIO_COLOR_PALETTE.map((swatch) => {
                        const active =
                          selectedComponent.style.backgroundColor.toUpperCase() ===
                          swatch.hex.toUpperCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={`${swatch.name} (${swatch.hex})`}
                            onClick={() =>
                              updateSelectedComponent((c) => ({
                                ...c,
                                style: {
                                  ...c.style,
                                  backgroundColor: swatch.hex,
                                  textColor: getReadableTextColor(
                                    swatch.hex,
                                    c.style.backgroundOpacity,
                                    draft.theme.canvasColor
                                  ),
                                },
                              }))
                            }
                            style={{ backgroundColor: swatch.hex }}
                            className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer transition-transform ${
                              active
                                ? 'ring-2 ring-offset-2 ring-[#2563EB] scale-105 border-zinc-400'
                                : 'border-zinc-300 hover:scale-105'
                            }`}
                          >
                            {active && (
                              <Check
                                className="w-3.5 h-3.5"
                                style={{
                                  color: getReadableTextColor(swatch.hex, 100),
                                }}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Opacidade do fundo */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label htmlFor="studio-opacity" className="text-[#5C574F] font-medium">
                        Opacidade do fundo
                      </label>
                      <span className="font-mono font-semibold text-[#171717] tabular-nums">
                        {selectedComponent.style.backgroundOpacity}%
                      </span>
                    </div>
                    <input
                      id="studio-opacity"
                      type="range"
                      min={10}
                      max={100}
                      step={5}
                      value={selectedComponent.style.backgroundOpacity}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        updateSelectedComponent((c) => ({
                          ...c,
                          style: {
                            ...c.style,
                            backgroundOpacity: val,
                            textColor: getReadableTextColor(
                              c.style.backgroundColor,
                              val,
                              draft.theme.canvasColor
                            ),
                          },
                        }));
                      }}
                      className="w-full accent-[#171717] cursor-pointer"
                    />
                  </div>

                  {/* Largura e Raio */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <span className="block text-xs text-[#5C574F] font-medium">
                        Largura do componente
                      </span>
                      <div className="flex items-center gap-1 p-1 bg-[#F8F6F1] border border-zinc-200 rounded-sm">
                        {(['50%', '100%'] as const).map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() =>
                              updateSelectedComponent((c) => ({ ...c, width: w }))
                            }
                            className={`flex-1 py-1 text-xs font-medium rounded-xs cursor-pointer transition-colors ${
                              selectedComponent.width === w
                                ? 'bg-white text-[#171717] shadow-xs font-semibold'
                                : 'text-[#5C574F] hover:text-[#171717]'
                            }`}
                          >
                            {w}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs text-[#5C574F] font-medium">
                        Arredondamento
                      </span>
                      <div className="flex items-center gap-1 p-1 bg-[#F8F6F1] border border-zinc-200 rounded-sm">
                        {[0, 6, 12, 16].map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() =>
                              updateSelectedComponent((c) => ({
                                ...c,
                                style: { ...c.style, borderRadius: r },
                              }))
                            }
                            className={`flex-1 py-1 text-xs tabular-nums rounded-xs cursor-pointer transition-colors ${
                              selectedComponent.style.borderRadius === r
                                ? 'bg-white text-[#171717] shadow-xs font-semibold'
                                : 'text-[#5C574F] hover:text-[#171717]'
                            }`}
                          >
                            {r}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Edição de Conteúdo Editorial */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1 border-t border-zinc-100">
                    <div>
                      <label className="block text-[#5C574F] font-medium mb-1">
                        Título do bloco
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={selectedComponent.name}
                        onChange={(e) =>
                          updateSelectedComponent((c) => ({ ...c, name: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-[#F8F6F1] border border-zinc-300 rounded-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[#5C574F] font-medium mb-1">
                        Texto do botão (CTA)
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={selectedComponent.ctaLabel}
                        onChange={(e) =>
                          updateSelectedComponent((c) => ({ ...c, ctaLabel: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-[#F8F6F1] border border-zinc-300 rounded-sm"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[#5C574F] font-medium mb-1">
                        Subtítulo / chamada
                      </label>
                      <input
                        type="text"
                        maxLength={240}
                        value={selectedComponent.subtitle}
                        onChange={(e) =>
                          updateSelectedComponent((c) => ({ ...c, subtitle: e.target.value }))
                        }
                        className="w-full px-2.5 py-1.5 bg-[#F8F6F1] border border-zinc-300 rounded-sm"
                      />
                    </div>
                  </div>

                  {/* Visibilidade na loja */}
                  <label className="flex items-center gap-2.5 text-xs font-medium text-[#171717] cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={selectedComponent.visible}
                      onChange={(e) =>
                        updateSelectedComponent((c) => ({
                          ...c,
                          visible: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-[#171717] rounded-xs"
                    />
                    <span>Componente visível na loja</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleResetDefault}
                    className="w-full py-2.5 border border-zinc-300 bg-white hover:bg-[#F8F6F1] text-xs font-medium text-[#171717] rounded-full flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar layout original</span>
                  </button>
                </div>
              )}
            </>
          )}

          {inspectorTab === 'theme' && (
            <div className="bg-white border border-zinc-200 rounded-sm p-4 space-y-5">
              <div>
                <h3 className="text-sm font-semibold text-[#171717]">
                  Identidades de Temporada & Temas
                </h3>
                <p className="text-xs text-[#5C574F] mt-0.5">
                  Alterne a identidade visual inteira da loja sem alterar código ou afetar pedidos.
                </p>
              </div>

              <div className="space-y-2">
                {Object.entries(STUDIO_THEME_PRESETS).map(([key, preset]) => {
                  const isActive = draft.theme.presetName === preset.label;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyThemePreset(key)}
                      className={`w-full text-left p-3 rounded-sm border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                        isActive
                          ? 'bg-[#F8F6F1] border-[#171717]'
                          : 'bg-white border-zinc-200 hover:bg-zinc-50'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#171717]">{preset.label}</p>
                        <p className="text-[11px] text-[#5C574F] mt-0.5">{preset.description}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <span
                          className="w-4 h-4 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.layout.theme.canvasColor }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-black/15"
                          style={{ backgroundColor: preset.layout.theme.accentColor }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="space-y-3 pt-3 border-t border-zinc-100 text-xs">
                <div>
                  <label className="block font-medium text-[#171717] mb-1">
                    Tipografia de Títulos
                  </label>
                  <select
                    value={draft.theme.headingFont}
                    onChange={(e) =>
                      commitDraftChange((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          presetName: 'Personalizado',
                          headingFont: e.target.value as StudioHeadingFont,
                        },
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-zinc-300 rounded-sm"
                  >
                    <option value="Cormorant Garamond">Cormorant Garamond (Editorial Clássica)</option>
                    <option value="Playfair Display">Playfair Display (Alta Costura)</option>
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans (Contemporânea)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#171717] mb-1">
                    Tipografia de Textos
                  </label>
                  <select
                    value={draft.theme.bodyFont}
                    onChange={(e) =>
                      commitDraftChange((prev) => ({
                        ...prev,
                        theme: {
                          ...prev.theme,
                          presetName: 'Personalizado',
                          bodyFont: e.target.value as StudioBodyFont,
                        },
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#F8F6F1] border border-zinc-300 rounded-sm"
                  >
                    <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                    <option value="DM Sans">DM Sans</option>
                  </select>
                </div>

                <div>
                  <span className="block font-medium text-[#171717] mb-1.5">
                    Fundo Geral da Loja
                  </span>
                  <div className="flex items-center gap-2">
                    {['#F8F6F1', '#FFFFFF', '#EDE6DB', '#D8CBBB'].map((bgHex) => (
                      <button
                        key={bgHex}
                        type="button"
                        onClick={() =>
                          commitDraftChange((prev) => ({
                            ...prev,
                            theme: {
                              ...prev.theme,
                              presetName: 'Personalizado',
                              canvasColor: bgHex,
                            },
                          }))
                        }
                        style={{ backgroundColor: bgHex }}
                        className={`w-7 h-7 rounded-full border cursor-pointer ${
                          draft.theme.canvasColor.toUpperCase() === bgHex
                            ? 'ring-2 ring-offset-1 ring-[#171717] border-zinc-400'
                            : 'border-zinc-300'
                        }`}
                        title={bgHex}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {inspectorTab === 'versions' && (
            <div className="bg-white border border-zinc-200 rounded-sm p-4 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[#171717]">
                  Publicação & Histórico de Versões
                </h3>
                <p className="text-xs text-[#5C574F] mt-0.5">
                  Cada publicação cria um ponto de restauração imutável no PostgreSQL.
                </p>
              </div>

              <div className="p-3 bg-[#F8F6F1] border border-zinc-200 rounded-sm space-y-2 text-xs">
                <label className="block font-medium text-[#171717]">
                  Nomear nova publicação (opcional)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={80}
                    value={publishLabel}
                    onChange={(e) => setPublishLabel(e.target.value)}
                    placeholder="Ex: Campanha Outono Linho"
                    className="flex-1 px-2.5 py-1.5 bg-white border border-zinc-300 rounded-sm"
                  />
                  <button
                    type="button"
                    onClick={handlePublish}
                    disabled={publishing}
                    className="px-3 py-1.5 bg-[#652D3C] hover:bg-[#171717] text-white font-medium rounded-sm whitespace-nowrap cursor-pointer disabled:opacity-50"
                  >
                    Publicar agora
                  </button>
                </div>
              </div>

              <div className="divide-y divide-zinc-100 border border-zinc-200 rounded-sm">
                {versions.length === 0 ? (
                  <p className="p-4 text-xs text-[#5C574F] text-center">
                    Nenhuma versão publicada registrada ainda.
                  </p>
                ) : (
                  versions.map((ver) => {
                    const isLive = ver.id === publishedVersionId;
                    return (
                      <div key={ver.id} className="p-3 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#171717]">
                              {ver.label}
                              {isLive && (
                                <span className="ml-2 text-[11px] font-medium text-[#15803D]">
                                  · Ativa na loja
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#5C574F] mt-0.5">
                              {ver.summary} · {ver.createdBy || 'Sistema'} ·{' '}
                              <span className="tabular-nums">
                                {new Date(ver.createdAt).toLocaleString('pt-BR')}
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestoreVersion(ver.id, false)}
                            disabled={saving}
                            className="px-2.5 py-1 border border-zinc-300 bg-white hover:bg-[#F8F6F1] text-[11px] font-medium rounded-xs cursor-pointer"
                          >
                            Carregar no rascunho
                          </button>
                          {!isLive && (
                            <button
                              type="button"
                              onClick={() => handleRestoreVersion(ver.id, true)}
                              disabled={saving}
                              className="px-2.5 py-1 bg-[#171717] hover:bg-[#652D3C] text-white text-[11px] font-medium rounded-xs cursor-pointer"
                            >
                              Restaurar e publicar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
