import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Clock,
  Repeat,
  Wand2,
  Check,
  Plus,
  X,
  ArrowLeft,
  ArrowRight,
  StopCircle,
  Shuffle,
  Layers,
  Trash2,
} from 'lucide-react';
import {
  LivePlaybackMode,
  LiveStoryboardScene,
  SmartStoryboardAfterBlock,
  SmartStoryboardBaseItem,
  SmartStoryboardTimingMode,
  SmartStoryboardVariation,
  buildSmartStoryboardPlan,
  formatSecondsToMMSS,
  parseMMSSToSeconds,
} from '../../shared/domain/liveStoryboard.ts';

interface SmartStoryboardBuilderProps {
  products: any[];
  baseItems: SmartStoryboardBaseItem[];
  setBaseItems: React.Dispatch<React.SetStateAction<SmartStoryboardBaseItem[]>>;
  detectedDurationSeconds: number;
  defaultDiscount: number;
  currentPlaybackMode: LivePlaybackMode;
  saving: boolean;
  onApplyPlan: (
    generatedScenes: LiveStoryboardScene[],
    switchToVideoAuto: boolean,
    summaryText: string
  ) => Promise<void>;
}

const ITEM_COLORS = [
  { bg: 'bg-rose-600', light: 'bg-rose-100 text-rose-800 border-rose-300', dot: 'bg-rose-600' },
  { bg: 'bg-amber-500', light: 'bg-amber-100 text-amber-900 border-amber-300', dot: 'bg-amber-500' },
  { bg: 'bg-emerald-600', light: 'bg-emerald-100 text-emerald-800 border-emerald-300', dot: 'bg-emerald-600' },
  { bg: 'bg-sky-600', light: 'bg-sky-100 text-sky-900 border-sky-300', dot: 'bg-sky-600' },
  { bg: 'bg-violet-600', light: 'bg-violet-100 text-violet-900 border-violet-300', dot: 'bg-violet-600' },
  { bg: 'bg-zinc-800', light: 'bg-zinc-200 text-zinc-900 border-zinc-400', dot: 'bg-zinc-800' },
];

const QUICK_CUSTOM_STEPS = [15, 20, 30, 45, 60, 90, 120];
const QUICK_VIDEO_DURATIONS = [240, 480, 600, 900, 1800];

export const SmartStoryboardBuilder: React.FC<SmartStoryboardBuilderProps> = ({
  products,
  baseItems,
  setBaseItems,
  detectedDurationSeconds,
  defaultDiscount,
  currentPlaybackMode,
  saving,
  onApplyPlan,
}) => {
  const [durationSeconds, setDurationSeconds] = useState<number>(
    detectedDurationSeconds > 0 ? detectedDurationSeconds : 480
  );
  const [durationInput, setDurationInput] = useState<string>(
    formatSecondsToMMSS(detectedDurationSeconds > 0 ? detectedDurationSeconds : 480)
  );
  const [manualDurationEdited, setManualDurationEdited] = useState(false);

  const [timingMode, setTimingMode] = useState<SmartStoryboardTimingMode>('AUTO_SMART');
  const [autoSelectedStep, setAutoSelectedStep] = useState<number | undefined>(undefined);
  const [customStepSeconds, setCustomStepSeconds] = useState<number>(30);
  const [customStepInput, setCustomStepInput] = useState<string>('00:30');
  const [afterBlockBehavior, setAfterBlockBehavior] =
    useState<SmartStoryboardAfterBlock>('FILL_SMART_REST');
  const [variationPattern, setVariationPattern] =
    useState<SmartStoryboardVariation>('SMART_SHUFFLE');
  const [switchToVideoAuto, setSwitchToVideoAuto] = useState<boolean>(
    currentPlaybackMode !== 'VIDEO_TIME_AUTO'
  );
  const [productToAddId, setProductToAddId] = useState<string>('');

  // Atualiza duração automaticamente quando o player do YouTube reporta o tempo real do vídeo
  useEffect(() => {
    if (detectedDurationSeconds > 0 && !manualDurationEdited) {
      setDurationSeconds(detectedDurationSeconds);
      setDurationInput(formatSecondsToMMSS(detectedDurationSeconds));
    }
  }, [detectedDurationSeconds, manualDurationEdited]);

  const availableProductsToAdd = useMemo(() => {
    const selectedIds = new Set(baseItems.map((b) => b.productId));
    return products.filter((p) => !selectedIds.has(p.id));
  }, [products, baseItems]);

  useEffect(() => {
    if (availableProductsToAdd.length > 0 && !availableProductsToAdd.some((p) => p.id === productToAddId)) {
      setProductToAddId(availableProductsToAdd[0].id);
    }
  }, [availableProductsToAdd, productToAddId]);

  const plan = useMemo(
    () =>
      buildSmartStoryboardPlan({
        baseItems,
        videoDurationSeconds: durationSeconds,
        timingMode,
        customStepSeconds,
        autoSelectedStepSeconds: autoSelectedStep,
        afterBlockBehavior,
        variationPattern,
      }),
    [
      baseItems,
      durationSeconds,
      timingMode,
      customStepSeconds,
      autoSelectedStep,
      afterBlockBehavior,
      variationPattern,
    ]
  );

  // Mantém a cadência selecionada válida quando duração ou nº de peças muda
  useEffect(() => {
    if (
      timingMode === 'AUTO_SMART' &&
      autoSelectedStep !== undefined &&
      !plan.suggestions.some((s) => s.stepSeconds === autoSelectedStep)
    ) {
      setAutoSelectedStep(undefined);
    }
  }, [timingMode, autoSelectedStep, plan.suggestions]);

  const productColorMap = useMemo(() => {
    const map = new Map<string, (typeof ITEM_COLORS)[number]>();
    baseItems.forEach((item, idx) => {
      map.set(item.productId, ITEM_COLORS[idx % ITEM_COLORS.length]);
    });
    return map;
  }, [baseItems]);

  const handleDurationTextChange = (val: string) => {
    setDurationInput(val);
    setManualDurationEdited(true);
    const parsed = parseMMSSToSeconds(val);
    if (parsed >= 15) {
      setDurationSeconds(parsed);
    }
  };

  const handleSetPresetDuration = (sec: number) => {
    setDurationSeconds(sec);
    setDurationInput(formatSecondsToMMSS(sec));
    setManualDurationEdited(true);
  };

  const handleSnapToDetectedDuration = () => {
    if (detectedDurationSeconds <= 0) return;
    setDurationSeconds(detectedDurationSeconds);
    setDurationInput(formatSecondsToMMSS(detectedDurationSeconds));
    setManualDurationEdited(false);
  };

  const handleAddBaseItem = (prodId?: string) => {
    const targetId = prodId || productToAddId;
    if (!targetId) return;
    const prod = products.find((p) => p.id === targetId);
    if (!prod) return;
    setBaseItems((prev) => [
      ...prev,
      {
        productId: prod.id,
        title: prod.name,
        variantId: null,
        discountPercent: defaultDiscount,
        customLivePriceCents: null,
      },
    ]);
  };

  const handleRemoveBaseItem = (productId: string) => {
    setBaseItems((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleMoveBaseItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= baseItems.length) return;
    setBaseItems((prev) => {
      const next = [...prev];
      const tmp = next[idx];
      next[idx] = next[target];
      next[target] = tmp;
      return next;
    });
  };

  const handleUpdateBaseDiscount = (productId: string, discount: number) => {
    setBaseItems((prev) =>
      prev.map((item) =>
        item.productId === productId
          ? { ...item, discountPercent: Math.min(90, Math.max(0, discount)) }
          : item
      )
    );
  };

  const openingBlockSeconds = baseItems.length * customStepSeconds;
  const hasRemainingVideoAfterCustomBlock =
    timingMode === 'CUSTOM_FIXED' && openingBlockSeconds < durationSeconds;
  const showsVariationControls =
    timingMode === 'AUTO_SMART' ||
    (timingMode === 'CUSTOM_FIXED' &&
      hasRemainingVideoAfterCustomBlock &&
      afterBlockBehavior !== 'STOP_AT_END');

  return (
    <div className="bg-gradient-to-br from-zinc-50 via-white to-rose-50/40 border border-zinc-200 rounded-xs p-4 space-y-4">
      {/* Cabeçalho + Duração do Vídeo */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-200/80">
        <div>
          <div className="flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-rose-600" />
            <h4 className="text-xs font-black uppercase tracking-wider text-zinc-950">
              Distribuidor Inteligente de Storyboard (Números Redondos)
            </h4>
            {detectedDurationSeconds > 0 && (
              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold rounded-xs">
                YouTube: {formatSecondsToMMSS(detectedDurationSeconds)}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-600 mt-0.5">
            Detecta a duração do vídeo e distribui suas peças em tempos redondos exatos — ou respeita o tempo escolhido por você com opção de encerrar ou completar o restante do vídeo variando as peças.
          </p>
        </div>

        {/* Controle de Duração do Vídeo */}
        <div className="flex flex-wrap items-center gap-2 bg-white border border-zinc-200 px-3 py-2 rounded-xs shrink-0">
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-zinc-500" />
            <span className="text-[11px] font-bold text-zinc-700">Duração:</span>
            <input
              type="text"
              value={durationInput}
              onChange={(e) => handleDurationTextChange(e.target.value)}
              onBlur={() => setDurationInput(formatSecondsToMMSS(durationSeconds))}
              className="w-16 px-2 py-1 text-xs font-mono font-black text-center border border-zinc-300 rounded-xs bg-zinc-50 focus:bg-white focus:border-zinc-900 focus:outline-none"
              placeholder="08:00"
            />
          </div>
          <div className="flex items-center gap-1">
            {QUICK_VIDEO_DURATIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => handleSetPresetDuration(sec)}
                className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-xs border cursor-pointer transition-colors ${
                  durationSeconds === sec
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100'
                }`}
              >
                {sec / 60}m
              </button>
            ))}
          </div>
          {detectedDurationSeconds > 0 && durationSeconds !== detectedDurationSeconds && (
            <button
              type="button"
              onClick={handleSnapToDetectedDuration}
              className="text-[10px] font-bold text-emerald-700 underline cursor-pointer"
            >
              Usar {formatSecondsToMMSS(detectedDurationSeconds)} do vídeo
            </button>
          )}
        </div>
      </div>

      {/* Passo 1: Seleção das Peças / Imagens Base */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-black uppercase tracking-wider text-zinc-800 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-rose-600" />
              1. Peças selecionadas para rodar ({baseItems.length})
            </span>
            {baseItems.length > 0 && (
              <button
                type="button"
                onClick={() => setBaseItems([])}
                className="px-2 py-0.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-[10px] font-bold rounded-xs flex items-center gap-1 cursor-pointer transition-colors"
                title="Remover todas as peças selecionadas da fila do Storyboard"
              >
                <Trash2 className="w-3 h-3" />
                <span>Limpar tudo</span>
              </button>
            )}
          </div>
          {availableProductsToAdd.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                value={productToAddId}
                onChange={(e) => setProductToAddId(e.target.value)}
                className="px-2 py-1 text-[11px] border border-zinc-300 rounded-xs bg-white max-w-[220px]"
              >
                {availableProductsToAdd.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleAddBaseItem()}
                className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Incluir</span>
              </button>
            </div>
          )}
        </div>

        {baseItems.length === 0 ? (
          <div className="p-3 text-center text-xs text-zinc-500 border border-dashed border-zinc-300 rounded-xs bg-white">
            Nenhuma peça selecionada. Inclua acima ou marque o checkbox <strong>"Rodar no Storyboard"</strong> nas fotos do catálogo abaixo.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
            {baseItems.map((item, idx) => {
              const prod = products.find((p) => p.id === item.productId);
              const palette = ITEM_COLORS[idx % ITEM_COLORS.length];
              const appearances = plan.itemAppearances[item.productId] || 0;
              return (
                <div
                  key={item.productId}
                  className="bg-white border border-zinc-200 rounded-xs p-2 flex items-center gap-2 shadow-2xs"
                >
                  <div className="relative shrink-0">
                    <img
                      src={
                        prod?.coverImage ||
                        prod?.primaryImage ||
                        prod?.images?.[0]?.url ||
                        '/assets/aistudio/image_e205ea13.png'
                      }
                      alt={item.title}
                      className="w-10 h-12 object-cover rounded-xs border border-zinc-200"
                    />
                    <span
                      className={`absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full ${palette.bg} text-white text-[9px] font-black flex items-center justify-center shadow-xs`}
                    >
                      {idx + 1}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-zinc-900 truncate" title={item.title}>
                      {item.title}
                    </p>
                    <div className="flex items-center gap-1.5 mt-1">
                      <label className="text-[10px] text-zinc-500">OFF:</label>
                      <input
                        type="number"
                        min={0}
                        max={90}
                        value={item.discountPercent}
                        onChange={(e) =>
                          handleUpdateBaseDiscount(item.productId, Number(e.target.value))
                        }
                        className="w-11 px-1 py-0.5 text-[10px] font-mono font-bold border border-zinc-300 rounded-xs text-center"
                      />
                      <span className="text-[10px] font-mono text-zinc-500">
                        % · {appearances}×
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-0.5 shrink-0">
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveBaseItem(idx, -1)}
                        className="p-0.5 text-zinc-500 hover:text-zinc-900 disabled:opacity-30 cursor-pointer"
                        title="Mover antes"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === baseItems.length - 1}
                        onClick={() => handleMoveBaseItem(idx, 1)}
                        className="p-0.5 text-zinc-500 hover:text-zinc-900 disabled:opacity-30 cursor-pointer"
                        title="Mover depois"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveBaseItem(item.productId)}
                      className="p-0.5 text-zinc-400 hover:text-red-600 cursor-pointer self-end"
                      title="Remover peça"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Passo 2: Modo de Tempo (Automático vs Escolha do ADM) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-3">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-800 block">
            2. Estratégia de Tempo
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTimingMode('AUTO_SMART')}
              className={`text-left p-3 rounded-xs border-2 transition-all cursor-pointer ${
                timingMode === 'AUTO_SMART'
                  ? 'border-rose-600 bg-rose-50/70'
                  : 'border-zinc-200 bg-white hover:border-zinc-300'
              }`}
            >
              <div className="flex items-center gap-1.5 mb-0.5">
                <Sparkles className="w-3.5 h-3.5 text-rose-600" />
                <span className="text-xs font-black text-zinc-950">Automático Inteligente</span>
              </div>
              <p className="text-[11px] text-zinc-600 leading-snug">
                Calcula os melhores tempos redondos para girar suas peças no vídeo inteiro sem números quebrados.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTimingMode('CUSTOM_FIXED')}
              className={`text-left p-3 rounded-xs border-2 transition-all cursor-pointer ${
                timingMode === 'CUSTOM_FIXED'
                  ? 'border-rose-600 bg-rose-50/70'
                  : 'border-zinc-200 bg-white hover:border-zinc-300'
              }`}
            >
              <div className="flex items-center gap-1.5 mb-0.5">
                <Clock className="w-3.5 h-3.5 text-rose-600" />
                <span className="text-xs font-black text-zinc-950">ADM Escolhe o Tempo</span>
              </div>
              <p className="text-[11px] text-zinc-600 leading-snug">
                Você define o tempo de cada peça (ex: 30s ou 1 min) e decide se para no fim ou completa o resto do vídeo.
              </p>
            </button>
          </div>

          {timingMode === 'AUTO_SMART' ? (
            <div className="space-y-2">
              <span className="text-[11px] font-bold text-zinc-700 block">
                Cadências redondas recomendadas para {formatSecondsToMMSS(durationSeconds)} com{' '}
                {baseItems.length} peça(s):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {plan.suggestions.map((sug) => {
                  const isSelected = plan.primaryStepSeconds === sug.stepSeconds;
                  return (
                    <button
                      key={sug.stepSeconds}
                      type="button"
                      onClick={() => setAutoSelectedStep(sug.stepSeconds)}
                      className={`text-left px-3 py-2 rounded-xs border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-zinc-950 text-white border-zinc-950 shadow-xs'
                          : 'bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-black">
                          {sug.stepFormatted} / peça
                        </span>
                        {sug.recommended && (
                          <span
                            className={`px-1.5 py-0.5 text-[9px] font-black uppercase rounded-xs ${
                              isSelected
                                ? 'bg-amber-400 text-zinc-950'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            Recomendado
                          </span>
                        )}
                      </div>
                      <span
                        className={`block text-[11px] mt-0.5 ${
                          isSelected ? 'text-zinc-300' : 'text-zinc-500'
                        }`}
                      >
                        {sug.summaryLabel} · {sug.coveragePercent}% coberto
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-3 bg-white border border-zinc-200 p-3 rounded-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-zinc-800">
                  Tempo escolhido por peça (arredondado):
                </label>
                <div className="flex flex-wrap items-center gap-1">
                  {QUICK_CUSTOM_STEPS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setCustomStepSeconds(sec);
                        setCustomStepInput(formatSecondsToMMSS(sec));
                      }}
                      className={`px-2 py-1 text-[11px] font-mono font-bold rounded-xs border cursor-pointer ${
                        customStepSeconds === sec
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                      }`}
                    >
                      {formatSecondsToMMSS(sec)}
                    </button>
                  ))}
                  <input
                    type="text"
                    value={customStepInput}
                    onChange={(e) => {
                      setCustomStepInput(e.target.value);
                      const parsed = parseMMSSToSeconds(e.target.value);
                      if (parsed >= 5) setCustomStepSeconds(parsed);
                    }}
                    onBlur={() => setCustomStepInput(formatSecondsToMMSS(plan.primaryStepSeconds))}
                    className="w-16 px-2 py-1 text-[11px] font-mono font-bold text-center border border-zinc-300 rounded-xs"
                    placeholder="00:30"
                  />
                </div>
              </div>

              {hasRemainingVideoAfterCustomBlock ? (
                <div className="space-y-1.5 pt-2 border-t border-zinc-100">
                  <span className="text-[11px] font-bold text-zinc-700 block">
                    Seu bloco inicial dura{' '}
                    <strong className="font-mono text-zinc-950">
                      {formatSecondsToMMSS(openingBlockSeconds)}
                    </strong>{' '}
                    (restam{' '}
                    <strong className="font-mono text-rose-700">
                      {formatSecondsToMMSS(durationSeconds - openingBlockSeconds)}
                    </strong>{' '}
                    de vídeo). O que fazer após o fim?
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        {
                          id: 'STOP_AT_END' as SmartStoryboardAfterBlock,
                          icon: StopCircle,
                          title: `Encerrar ao fim do bloco (${formatSecondsToMMSS(openingBlockSeconds)})`,
                          desc: 'Exibe suas peças uma vez no tempo escolhido e encerra o card automaticamente.',
                        },
                        {
                          id: 'FILL_SAME_STEP' as SmartStoryboardAfterBlock,
                          icon: Repeat,
                          title: `Completar o resto no mesmo tempo (${formatSecondsToMMSS(customStepSeconds)})`,
                          desc: 'Continua variando as peças com o mesmo ritmo até o final do vídeo.',
                        },
                        {
                          id: 'FILL_SMART_REST' as SmartStoryboardAfterBlock,
                          icon: Sparkles,
                          title: 'Abertura rápida + completar o resto no automático inteligente',
                          desc: `Mantém sua abertura (${baseItems.length}×${formatSecondsToMMSS(customStepSeconds)}) e divide o restante do vídeo em blocos redondos equilibrados.`,
                        },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = afterBlockBehavior === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAfterBlockBehavior(opt.id)}
                          className={`text-left px-3 py-2 rounded-xs border flex items-start gap-2 cursor-pointer transition-all ${
                            active
                              ? 'border-rose-600 bg-rose-50/70'
                              : 'border-zinc-200 bg-zinc-50/40 hover:bg-zinc-50'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              active ? 'text-rose-600' : 'text-zinc-400'
                            }`}
                          />
                          <div>
                            <span className="text-xs font-bold text-zinc-900 block">
                              {opt.title}
                            </span>
                            <span className="text-[11px] text-zinc-500">{opt.desc}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-xs">
                  Com {formatSecondsToMMSS(customStepSeconds)} por peça, as {baseItems.length} peças já cobrem 100% dos {formatSecondsToMMSS(durationSeconds)} do vídeo.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Coluna Direita: Estilo de Variação + Resumo */}
        <div className="lg:col-span-5 space-y-3">
          <span className="text-[11px] font-black uppercase tracking-wider text-zinc-800 block">
            3. Variação das Peças ao Longo do Vídeo
          </span>

          <div className="space-y-1.5">
            {(
              [
                {
                  id: 'SMART_SHUFFLE' as SmartStoryboardVariation,
                  title: 'Alternado Inteligente (Equilibrado)',
                  desc: 'Muda a ordem a cada giro, mantém tempo igual para todas e nunca repete a mesma peça seguida.',
                },
                {
                  id: 'SEQUENTIAL' as SmartStoryboardVariation,
                  title: 'Sequencial (Giro Limpo)',
                  desc: 'Mantém sempre a ordem 1 → 2 → 3 → 4 a cada giro completo do vídeo.',
                },
                {
                  id: 'PING_PONG' as SmartStoryboardVariation,
                  title: 'Vai-e-Vem (Onda Contínua)',
                  desc: 'Vai de 1 até 4 e volta 3 → 2 → 1 com transição suave sem corte seco na virada.',
                },
              ] as const
            ).map((pat) => {
              const active = variationPattern === pat.id;
              return (
                <button
                  key={pat.id}
                  type="button"
                  disabled={!showsVariationControls}
                  onClick={() => setVariationPattern(pat.id)}
                  className={`w-full text-left px-3 py-2 rounded-xs border transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active && showsVariationControls
                      ? 'border-zinc-950 bg-zinc-950 text-white'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold flex items-center gap-1.5">
                      <Shuffle className="w-3.5 h-3.5" />
                      {pat.title}
                    </span>
                    {active && showsVariationControls && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                  <p
                    className={`text-[11px] mt-0.5 ${
                      active && showsVariationControls ? 'text-zinc-300' : 'text-zinc-500'
                    }`}
                  >
                    {pat.desc}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="bg-zinc-950 text-white p-3 rounded-xs space-y-1.5">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
              Resumo Calculado
            </span>
            <p className="text-xs font-bold leading-snug">{plan.headlineSummary}</p>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {baseItems.map((item, idx) => {
                const palette = ITEM_COLORS[idx % ITEM_COLORS.length];
                const count = plan.itemAppearances[item.productId] || 0;
                return (
                  <span
                    key={item.productId}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded-xs text-[10px] font-mono text-zinc-200"
                  >
                    <span className={`w-2 h-2 rounded-full ${palette.dot}`} />
                    #{idx + 1}: {count}×
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Prévia Visual da Linha do Tempo */}
      {plan.scenes.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-xs p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-zinc-800">
              Prévia da Linha do Tempo ({plan.scenes.length} trocas de{' '}
              {formatSecondsToMMSS(0)} até {formatSecondsToMMSS(durationSeconds)})
            </span>
            <span className="font-mono text-zinc-500">
              {plan.stopsAtEnd
                ? `Encerra em ${formatSecondsToMMSS(plan.coveredUntilSeconds)}`
                : '100% do vídeo preenchido'}
            </span>
          </div>

          <div className="w-full h-9 bg-zinc-100 rounded-xs overflow-hidden flex border border-zinc-200">
            {plan.scenes.map((sc, i) => {
              const end = sc.endSeconds ?? durationSeconds;
              const segDuration = Math.max(1, end - sc.startSeconds);
              const widthPct = (segDuration / durationSeconds) * 100;
              const palette = productColorMap.get(sc.productId) || ITEM_COLORS[0];
              const baseIdx = baseItems.findIndex((b) => b.productId === sc.productId) + 1;
              return (
                <div
                  key={sc.id}
                  style={{ width: `${widthPct}%` }}
                  title={`${formatSecondsToMMSS(sc.startSeconds)} → ${formatSecondsToMMSS(end)} • ${sc.title}`}
                  className={`${palette.bg} text-white border-r border-white/30 flex flex-col items-center justify-center overflow-hidden px-0.5`}
                >
                  <span className="text-[10px] font-black leading-none truncate">
                    #{baseIdx}
                  </span>
                  {widthPct >= 7 && (
                    <span className="text-[9px] font-mono opacity-90 leading-tight truncate">
                      {formatSecondsToMMSS(sc.startSeconds)}
                    </span>
                  )}
                </div>
              );
            })}

            {plan.stopsAtEnd && plan.coveredUntilSeconds < durationSeconds && (
              <div
                style={{
                  width: `${((durationSeconds - plan.coveredUntilSeconds) / durationSeconds) * 100}%`,
                }}
                title={`${formatSecondsToMMSS(plan.coveredUntilSeconds)} → ${formatSecondsToMMSS(durationSeconds)} • Sem oferta (fim do bloco)`}
                className="bg-zinc-200 text-zinc-600 flex items-center justify-center text-[10px] font-bold px-2 truncate"
              >
                Fim ({formatSecondsToMMSS(plan.coveredUntilSeconds)}–
                {formatSecondsToMMSS(durationSeconds)})
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5 pt-1 max-h-20 overflow-y-auto">
            {plan.scenes.map((sc) => {
              const palette = productColorMap.get(sc.productId) || ITEM_COLORS[0];
              return (
                <span
                  key={`chip-${sc.id}`}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 border rounded-xs text-[10px] font-mono ${palette.light}`}
                >
                  <strong>
                    {formatSecondsToMMSS(sc.startSeconds)}–
                    {formatSecondsToMMSS(sc.endSeconds ?? durationSeconds)}
                  </strong>
                  <span className="truncate max-w-[120px] font-sans font-semibold">
                    {sc.title}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Rodapé: Aplicar e Salvar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-zinc-200/80">
        <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
          <input
            type="checkbox"
            checked={switchToVideoAuto}
            onChange={(e) => setSwitchToVideoAuto(e.target.checked)}
            className="rounded-xs"
          />
          <span>
            Ativar automaticamente o modo{' '}
            <strong>"Automático por Tempo do Vídeo"</strong> ao salvar
          </span>
        </label>

        <button
          type="button"
          disabled={saving || plan.scenes.length === 0}
          onClick={() => onApplyPlan(plan.scenes, switchToVideoAuto, plan.headlineSummary)}
          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-wider rounded-xs flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-50"
        >
          <Wand2 className="w-4 h-4" />
          <span>
            {saving
              ? 'Aplicando Storyboard...'
              : `Aplicar e Salvar (${plan.scenes.length} cenas)`}
          </span>
        </button>
      </div>
    </div>
  );
};
