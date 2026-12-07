import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Copy,
  Edit3,
  ImageOff,
  Plus,
  Search,
  Sliders,
  Trash2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { formatBRL } from '../../../shared/domain/money.ts';
import {
  LivePlaybackMode,
  LiveStoryboardScene,
  SmartStoryboardBaseItem,
  buildLiveDirectLink,
  formatSecondsToMMSS,
} from '../../../shared/domain/liveStoryboard.ts';
import { LiveSessionData } from '../../types.ts';
import { SmartStoryboardBuilder } from '../SmartStoryboardBuilder.tsx';
import { AchadinhosLibraryManager } from './AchadinhosLibraryManager.tsx';

interface LivePrepareSectionProps {
  liveSession: LiveSessionData | null;
  products: any[];
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  canEditAchadinhos: boolean;
  storeName: string;
  onNotify: (text: string, type?: 'success' | 'error') => void;
  onAchadinhosChanged?: () => void;
  origin: string;
  activeDirectLink: string;
  copiedKey: string | null;
  onCopyText: (key: string, text: string, label?: string) => void;
  // Config YouTube / Sala
  titleInput: string;
  setTitleInput: (v: string) => void;
  youtubeUrlInput: string;
  setYoutubeUrlInput: (v: string) => void;
  detectedYoutubeId: string;
  statusInput: 'LIVE' | 'UPCOMING' | 'ENDED';
  setStatusInput: (v: 'LIVE' | 'UPCOMING' | 'ENDED') => void;
  flashDiscount: number;
  setFlashDiscount: (v: number) => void;
  pinnedInput: string;
  setPinnedInput: (v: string) => void;
  playbackMode: LivePlaybackMode;
  savingSettings: boolean;
  onSaveSettings: (override?: Record<string, unknown>) => Promise<void>;
  onChangePlaybackMode: (mode: LivePlaybackMode) => Promise<void>;
  // Storyboard
  storyboardSectionRef: React.RefObject<HTMLDivElement | null>;
  scenes: LiveStoryboardScene[];
  setScenes: React.Dispatch<React.SetStateAction<LiveStoryboardScene[]>>;
  showSmartBuilder: boolean;
  setShowSmartBuilder: React.Dispatch<React.SetStateAction<boolean>>;
  smartBaseItems: SmartStoryboardBaseItem[];
  setSmartBaseItems: React.Dispatch<React.SetStateAction<SmartStoryboardBaseItem[]>>;
  monitorSeconds: number;
  monitorDurationSeconds: number;
  savingStoryboard: boolean;
  onSaveStoryboard: (
    nextScenes?: LiveStoryboardScene[],
    nextQuickReplies?: any,
    toastMsg?: string,
    overridePlaybackMode?: LivePlaybackMode
  ) => Promise<void>;
  onApplySmartPlan: (
    generatedScenes: LiveStoryboardScene[],
    switchToVideoAuto: boolean,
    summaryText: string
  ) => Promise<void>;
  onTriggerScene: (sceneId: string) => Promise<void>;
  onMoveScene: (idx: number, dir: -1 | 1) => Promise<void>;
  onEditScene: (scene: LiveStoryboardScene) => void;
  onDeleteScene: (id: string) => Promise<void>;
  // Scene form
  editingSceneId: string | null;
  resetSceneForm: () => void;
  sceneProductId: string;
  setSceneProductId: (v: string) => void;
  sceneTitle: string;
  setSceneTitle: (v: string) => void;
  sceneTimeMMSS: string;
  setSceneTimeMMSS: (v: string) => void;
  sceneDiscount: number;
  setSceneDiscount: (v: number) => void;
  sceneCustomPriceReais: string;
  setSceneCustomPriceReais: (v: string) => void;
  scenePinnedMessage: string;
  setScenePinnedMessage: (v: string) => void;
  sceneHostNote: string;
  setSceneHostNote: (v: string) => void;
  onAddOrUpdateScene: (e: React.FormEvent) => Promise<void>;
  // Catalog
  catalogSearch: string;
  setCatalogSearch: (v: string) => void;
  onToggleProductInSmartStoryboard: (product: any) => void;
  onAddVisibleToSmartStoryboard: (visibleProducts: any[]) => void;
  onClearSmartSelection: () => void;
  onHighlightOverride: (productId: string) => Promise<void>;
  onClearHighlight: () => Promise<void>;
}

function resolveProductImg(prod: any): string {
  return prod?.coverImage || prod?.primaryImage || prod?.images?.[0]?.url || '';
}

export const LivePrepareSection: React.FC<LivePrepareSectionProps> = ({
  liveSession,
  products,
  authFetch,
  canEditAchadinhos,
  storeName,
  onNotify,
  onAchadinhosChanged,
  origin,
  activeDirectLink,
  copiedKey,
  onCopyText,
  titleInput,
  setTitleInput,
  youtubeUrlInput,
  setYoutubeUrlInput,
  detectedYoutubeId,
  statusInput,
  setStatusInput,
  flashDiscount,
  setFlashDiscount,
  pinnedInput,
  setPinnedInput,
  playbackMode,
  savingSettings,
  onSaveSettings,
  onChangePlaybackMode,
  storyboardSectionRef,
  scenes,
  showSmartBuilder,
  setShowSmartBuilder,
  smartBaseItems,
  setSmartBaseItems,
  monitorSeconds,
  monitorDurationSeconds,
  savingStoryboard,
  onSaveStoryboard,
  onApplySmartPlan,
  onTriggerScene,
  onMoveScene,
  onEditScene,
  onDeleteScene,
  editingSceneId,
  resetSceneForm,
  sceneProductId,
  setSceneProductId,
  sceneTitle,
  setSceneTitle,
  sceneTimeMMSS,
  setSceneTimeMMSS,
  sceneDiscount,
  setSceneDiscount,
  sceneCustomPriceReais,
  setSceneCustomPriceReais,
  scenePinnedMessage,
  setScenePinnedMessage,
  sceneHostNote,
  setSceneHostNote,
  onAddOrUpdateScene,
  catalogSearch,
  setCatalogSearch,
  onToggleProductInSmartStoryboard,
  onAddVisibleToSmartStoryboard,
  onClearSmartSelection,
  onHighlightOverride,
  onClearHighlight,
}) => {
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const filteredCatalogProducts = products.filter(
    (p) =>
      !catalogSearch ||
      String(p.name || '').toLowerCase().includes(catalogSearch.toLowerCase()) ||
      String(p.slug || '').toLowerCase().includes(catalogSearch.toLowerCase())
  );

  const notYetSelectedCount = filteredCatalogProducts.filter(
    (p) => !smartBaseItems.some((b) => b.productId === p.id)
  ).length;

  return (
    <div className="space-y-6">
      {/* Modo de Operação + Link/Configurações do YouTube */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-zinc-200 p-5 rounded-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-zinc-100">
            <div>
              <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-rose-600" />
                Modo de operação da live
              </h3>
              <p className="text-xs text-zinc-500">
                Alterne entre apresentação manual, vídeo gravado automático ou estreia sincronizada.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onCopyText('live-link', activeDirectLink, 'Link direto da live copiado!')
              }
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              {copiedKey === 'live-link' ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>Copiar link</span>
            </button>
          </div>

          <div className="space-y-2.5">
            {(
              [
                {
                  mode: 'LIVE_MANUAL' as LivePlaybackMode,
                  title: 'Ao Vivo Manual (OBS / Câmera)',
                  subtitle: 'Apresentação real',
                  desc: 'Você escolhe quando trocar cada peça durante a transmissão ou clica nas cenas do roteiro.',
                },
                {
                  mode: 'VIDEO_TIME_AUTO' as LivePlaybackMode,
                  title: 'Automático pelo Tempo do Vídeo',
                  subtitle: 'Vídeo gravado 24h',
                  desc: 'Cada cliente vê a peça trocar no segundo exato (MM:SS) que está assistindo no YouTube.',
                },
                {
                  mode: 'SERVER_PREMIERE_AUTO' as LivePlaybackMode,
                  title: 'Estreia Sincronizada (Relógio)',
                  subtitle: 'Evento programado',
                  desc: 'O servidor dispara as trocas do roteiro no mesmo instante para todos os dispositivos.',
                },
              ] as const
            ).map((item) => {
              const active = playbackMode === item.mode;
              return (
                <button
                  key={item.mode}
                  type="button"
                  onClick={() => onChangePlaybackMode(item.mode)}
                  className={`w-full text-left p-3.5 rounded-xs border transition-colors cursor-pointer ${
                    active
                      ? 'border-rose-600 bg-rose-50/50'
                      : 'border-zinc-200 bg-zinc-50/40 hover:border-zinc-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="text-xs font-bold text-zinc-950">{item.title}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        active ? 'text-rose-700' : 'text-zinc-500'
                      }`}
                    >
                      {active ? 'Ativo' : item.subtitle}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-600 leading-snug">{item.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Link do YouTube / OBS & Configurações da Sala */}
        <div className="lg:col-span-6 bg-white border border-zinc-200 p-5 rounded-xs space-y-3">
          <h3 className="text-sm font-bold text-zinc-950 pb-2 border-b border-zinc-100">
            Link do YouTube / OBS e configurações da sala
          </h3>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-1">
              Link ou ID do YouTube (Live ou vídeo gravado)
            </label>
            <input
              type="text"
              value={youtubeUrlInput}
              onChange={(e) => setYoutubeUrlInput(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs font-mono focus:outline-none focus:border-zinc-900"
              placeholder="https://www.youtube.com/watch?v=... ou https://youtube.com/live/..."
            />
            <p className="text-[11px] text-zinc-500 mt-1">
              ID detectado:{' '}
              <strong className="font-mono text-emerald-700">{detectedYoutubeId}</strong>
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Título da live
              </label>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Desconto padrão (%)
              </label>
              <input
                type="number"
                min={0}
                max={90}
                value={flashDiscount}
                onChange={(e) => setFlashDiscount(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs font-mono font-bold tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">Status</label>
              <select
                value={statusInput}
                onChange={(e) =>
                  setStatusInput(e.target.value as 'LIVE' | 'UPCOMING' | 'ENDED')
                }
                className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs font-semibold bg-white"
              >
                <option value="LIVE">Ao Vivo</option>
                <option value="UPCOMING">Agendada</option>
                <option value="ENDED">Replay / Encerrada</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Faixa fixada no topo da tela do cliente
              </label>
              <input
                type="text"
                value={pinnedInput}
                onChange={(e) => setPinnedInput(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs"
                placeholder="Ex: Use o cupom LIVE20 para 20% OFF + Frete Grátis!"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={savingSettings}
            onClick={() => onSaveSettings()}
            className="w-full py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {savingSettings ? 'Aplicando em tempo real...' : 'Salvar e aplicar configurações'}
          </button>
        </div>
      </div>

      {/* Storyboard da Live */}
      <div
        ref={storyboardSectionRef}
        className="bg-white border border-zinc-200 rounded-xs p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
              <Clock className="w-4 h-4 text-rose-600" />
              Storyboard da live (roteiro de peças, tempos e preços)
            </h3>
            <p className="text-xs text-zinc-500">
              Planeje cada troca antes da transmissão ou use o Distribuidor Inteligente para calcular tempos redondos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSmartBuilder((v) => !v)}
              className={`px-3 py-2 text-xs font-semibold rounded-xs border flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                showSmartBuilder
                  ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                  : 'bg-white text-zinc-800 border-zinc-300 hover:bg-zinc-50'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{showSmartBuilder ? 'Ocultar distribuidor' : 'Distribuidor inteligente'}</span>
            </button>
            <button
              type="button"
              disabled={savingStoryboard}
              onClick={() => onSaveStoryboard(scenes)}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {savingStoryboard ? 'Salvando...' : 'Salvar storyboard'}
            </button>
          </div>
        </div>

        {showSmartBuilder && (
          <SmartStoryboardBuilder
            products={products}
            baseItems={smartBaseItems}
            setBaseItems={setSmartBaseItems}
            detectedDurationSeconds={monitorDurationSeconds}
            defaultDiscount={flashDiscount}
            currentPlaybackMode={playbackMode}
            saving={savingStoryboard}
            onApplyPlan={onApplySmartPlan}
          />
        )}

        {/* Lista de Cenas */}
        <div className="space-y-2">
          {scenes.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-300 rounded-xs">
              Nenhuma cena no roteiro ainda. Use o Distribuidor Inteligente acima ou adicione a primeira peça abaixo.
            </div>
          ) : (
            scenes.map((scene, index) => {
              const prod = products.find((p) => p.id === scene.productId);
              const imgUrl = resolveProductImg(prod);
              const basePrice = prod?.variants?.[0]?.priceCents || 29900;
              const effectivePrice = scene.customLivePriceCents
                ? scene.customLivePriceCents
                : Math.round(basePrice * (1 - (scene.discountPercent ?? 20) / 100));
              const isCurrentScene = liveSession?.activeSceneId === scene.id;
              const sceneLink = prod
                ? buildLiveDirectLink({ origin, productSlug: prod.slug, sceneId: scene.id })
                : buildLiveDirectLink({ origin, sceneId: scene.id });

              return (
                <div
                  key={scene.id}
                  className={`p-3 rounded-xs border flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                    isCurrentScene
                      ? 'border-rose-500 bg-rose-50/50'
                      : 'border-zinc-200 bg-zinc-50/30 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="px-2.5 py-1.5 bg-zinc-900 text-white font-mono text-xs font-semibold rounded-xs shrink-0 tabular-nums">
                      {formatSecondsToMMSS(scene.startSeconds)}
                      {scene.endSeconds ? ` → ${formatSecondsToMMSS(scene.endSeconds)}` : ''}
                    </div>
                    {imgUrl && !brokenImages[`scene-${scene.id}`] ? (
                      <img
                        src={imgUrl}
                        alt={prod?.name || scene.title}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [`scene-${scene.id}`]: true,
                          }))
                        }
                        className="w-11 h-14 object-cover rounded-xs border border-zinc-200 shrink-0 bg-white"
                      />
                    ) : (
                      <div className="w-11 h-14 rounded-xs border border-zinc-200 bg-zinc-100 flex items-center justify-center text-zinc-400 shrink-0">
                        <ImageOff className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-semibold text-zinc-950 truncate">
                          {index + 1}. {scene.title}
                        </span>
                        {(scene.cycleNumber || 1) > 1 && (
                          <span className="text-[11px] text-zinc-500">
                            · Giro {scene.cycleNumber}
                          </span>
                        )}
                        {isCurrentScene && (
                          <span className="text-[11px] font-bold text-rose-700">· No ar agora</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] mt-0.5 tabular-nums">
                        <span className="font-mono font-bold text-rose-700">
                          {formatBRL(effectivePrice)}
                        </span>
                        <span className="text-zinc-400 line-through font-mono">
                          {formatBRL(basePrice)}
                        </span>
                        <span className="text-emerald-700 font-semibold">
                          {scene.customLivePriceCents
                            ? 'Preço fixo'
                            : `${scene.discountPercent}% OFF`}
                        </span>
                        {scene.hostNote && (
                          <span className="text-zinc-500 italic truncate max-w-md">
                            · Nota: {scene.hostNote}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onTriggerScene(scene.id)}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Zap className="w-3 h-3" />
                      <span>Colocar no ar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(`scene-${scene.id}`, sceneLink, 'Link direto da cena copiado!')
                      }
                      className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Link</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onMoveScene(index, -1)}
                      disabled={index === 0}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-600 hover:text-zinc-900 disabled:opacity-40 cursor-pointer"
                      title="Subir cena"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveScene(index, 1)}
                      disabled={index === scenes.length - 1}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-600 hover:text-zinc-900 disabled:opacity-40 cursor-pointer"
                      title="Descer cena"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditScene(scene)}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                      title="Editar cena"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteScene(scene.id)}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-400 hover:text-red-600 cursor-pointer"
                      title="Excluir cena"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Formulário Adicionar / Editar Cena */}
        <form
          onSubmit={onAddOrUpdateScene}
          className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-rose-600" />
              {editingSceneId ? 'Editar cena selecionada' : 'Adicionar nova cena ao storyboard'}
            </h4>
            {editingSceneId && (
              <button
                type="button"
                onClick={resetSceneForm}
                className="text-xs text-zinc-500 hover:text-zinc-900 underline cursor-pointer"
              >
                Cancelar edição
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            <div className="sm:col-span-4">
              <label className="block font-semibold text-zinc-700 mb-1">Produto da cena</label>
              <select
                value={sceneProductId}
                onChange={(e) => setSceneProductId(e.target.value)}
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              >
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatBRL(p.variants?.[0]?.priceCents || 0)})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-zinc-700 mb-1">Início (MM:SS)</label>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={sceneTimeMMSS}
                  onChange={(e) => setSceneTimeMMSS(e.target.value)}
                  placeholder="00:45"
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setSceneTimeMMSS(formatSecondsToMMSS(monitorSeconds))}
                  className="px-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-xs font-semibold cursor-pointer"
                  title="Puxar tempo atual do monitor"
                >
                  <Clock className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-zinc-700 mb-1">Desconto (%)</label>
              <input
                type="number"
                min={0}
                max={90}
                value={sceneDiscount}
                onChange={(e) => setSceneDiscount(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-zinc-700 mb-1">Preço fixo (opcional)</label>
              <input
                type="text"
                value={sceneCustomPriceReais}
                onChange={(e) => setSceneCustomPriceReais(e.target.value)}
                placeholder="Ex: 299.90"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-zinc-700 mb-1">Título da cena</label>
              <input
                type="text"
                value={sceneTitle}
                onChange={(e) => setSceneTitle(e.target.value)}
                placeholder="Look Linho Areia"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block font-semibold text-zinc-700 mb-1">
                Nota interna para apresentadora
              </label>
              <input
                type="text"
                value={sceneHostNote}
                onChange={(e) => setSceneHostNote(e.target.value)}
                placeholder="Ex: Mostrar detalhe da fenda e avisar que o M tem só 2 unidades"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block font-semibold text-zinc-700 mb-1">
                Faixa fixada desta cena (opcional)
              </label>
              <input
                type="text"
                value={scenePinnedMessage}
                onChange={(e) => setScenePinnedMessage(e.target.value)}
                placeholder="Ex: Cena 2 · Blazer Alfaiataria com 25% OFF"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xs cursor-pointer"
              >
                {editingSceneId ? 'Atualizar cena' : 'Adicionar cena'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Catálogo Completo para montar o Storyboard */}
      <div className="bg-white border border-zinc-200 rounded-xs p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div>
            <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-500" />
              Catálogo da loja: escolher peças para o roteiro
            </h3>
            <p className="text-xs text-zinc-500">
              Marque <strong>"Rodar no Storyboard"</strong> nas peças desejadas ou dispare diretamente ({flashDiscount}% OFF).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {notYetSelectedCount > 0 && (
              <button
                type="button"
                onClick={() => onAddVisibleToSmartStoryboard(filteredCatalogProducts)}
                className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 border border-zinc-300 text-xs font-semibold rounded-xs cursor-pointer whitespace-nowrap"
              >
                + Selecionar visíveis ({notYetSelectedCount})
              </button>
            )}
            {smartBaseItems.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={onClearSmartSelection}
                  className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Limpar seleção ({smartBaseItems.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowSmartBuilder(true);
                    storyboardSectionRef.current?.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    });
                  }}
                  className="px-2.5 py-1.5 bg-zinc-900 hover:bg-black text-white text-xs font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ArrowUp className="w-3 h-3 text-amber-400" />
                  <span>Ver no storyboard ({smartBaseItems.length})</span>
                </button>
              </>
            )}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder="Buscar peça do acervo..."
                className="pl-8 pr-3 py-1.5 text-xs border border-zinc-300 rounded-xs w-52 sm:w-60"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredCatalogProducts.map((product) => {
            const imgUrl = resolveProductImg(product);
            const isCurrentlyActive =
              liveSession?.activeHighlight?.type !== 'ACHADINHO' &&
              liveSession?.activeProductId === product.id;
            const storyboardIndex = smartBaseItems.findIndex(
              (item) => item.productId === product.id
            );
            const isInStoryboard = storyboardIndex !== -1;
            const savedSceneCount = scenes.filter((s) => s.productId === product.id).length;
            const basePrice = product.variants?.[0]?.priceCents || 29900;
            const liveDiscountedPrice = Math.round(basePrice * (1 - flashDiscount / 100));

            return (
              <div
                key={product.id}
                className={`border rounded-xs p-3.5 flex flex-col justify-between transition-colors ${
                  isCurrentlyActive
                    ? 'border-rose-500 bg-rose-50/35'
                    : isInStoryboard
                      ? 'border-emerald-500 bg-emerald-50/20'
                      : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div>
                  <div className="relative aspect-[3/4] w-full bg-zinc-100 rounded-xs overflow-hidden mb-2.5 border border-zinc-200">
                    {imgUrl && !brokenImages[`cat-${product.id}`] ? (
                      <img
                        src={imgUrl}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [`cat-${product.id}`]: true,
                          }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-zinc-400 gap-1 p-3 text-center">
                        <ImageOff className="w-6 h-6" />
                        <span className="text-[11px] line-clamp-2">{product.name}</span>
                      </div>
                    )}
                    {isCurrentlyActive && (
                      <span className="absolute top-2 left-2 bg-rose-600 text-white font-bold text-[10px] px-2 py-0.5 rounded-xs">
                        No ar
                      </span>
                    )}
                    {isInStoryboard && (
                      <span className="absolute top-2 right-2 bg-emerald-700 text-white font-bold text-[10px] px-2 py-0.5 rounded-xs tabular-nums">
                        #{storyboardIndex + 1} Roteiro
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] text-zinc-500 truncate">
                    {product.categoryName || product.category?.name || 'Coleção'}
                    {savedSceneCount > 0 && (
                      <span className="text-emerald-700 font-semibold">
                        {' · '}
                        {savedSceneCount} {savedSceneCount === 1 ? 'cena salva' : 'cenas salvas'}
                      </span>
                    )}
                  </p>
                  <h4 className="font-semibold text-xs text-zinc-950 line-clamp-2 leading-snug mt-0.5">
                    {product.name}
                  </h4>

                  <div className="mt-2 flex items-baseline justify-between tabular-nums">
                    <div>
                      <span className="text-xs font-bold text-rose-700 font-mono">
                        {formatBRL(liveDiscountedPrice)}
                      </span>
                      <span className="text-[11px] text-zinc-400 line-through font-mono ml-1.5">
                        {formatBRL(basePrice)}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {flashDiscount}% OFF
                    </span>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-zinc-100 space-y-2">
                  <label
                    className={`w-full px-2.5 py-1.5 rounded-xs border text-[11px] font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors select-none ${
                      isInStoryboard
                        ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                        : 'bg-zinc-50 hover:bg-zinc-100 border-zinc-200 text-zinc-700'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isInStoryboard}
                        onChange={() => onToggleProductInSmartStoryboard(product)}
                        className="accent-emerald-600 w-3.5 h-3.5 cursor-pointer"
                      />
                      <span>Rodar no Storyboard</span>
                    </span>
                    {isInStoryboard && (
                      <span className="text-[11px] font-mono font-bold text-emerald-700 tabular-nums">
                        #{storyboardIndex + 1}
                      </span>
                    )}
                  </label>

                  {isCurrentlyActive ? (
                    <button
                      type="button"
                      onClick={onClearHighlight}
                      className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Pausar oferta</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onHighlightOverride(product.id)}
                      className="w-full py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Disparar agora</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Biblioteca de Achadinhos integrada ao preparo da Live */}
      <AchadinhosLibraryManager
        authFetch={authFetch}
        canEdit={canEditAchadinhos}
        storeName={storeName}
        origin={origin}
        compactHeader
        onNotify={onNotify}
        onChanged={onAchadinhosChanged}
      />
    </div>
  );
};
