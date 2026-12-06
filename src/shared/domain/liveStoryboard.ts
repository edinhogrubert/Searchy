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
  endSeconds?: number | null;
  cycleNumber?: number;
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
  T extends Pick<LiveStoryboardScene, 'startSeconds' | 'endSeconds'>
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
  if (!matched) {
    return sorted[0].startSeconds === 0 ? sorted[0] : null;
  }
  if (
    typeof matched.endSeconds === 'number' &&
    matched.endSeconds > matched.startSeconds &&
    elapsedSeconds >= matched.endSeconds
  ) {
    return null;
  }
  return matched;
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

// ============================================================================
// MOTOR DE DISTRIBUIÇÃO INTELIGENTE DE STORYBOARD (NÚMEROS REDONDOS)
// ============================================================================

export type SmartStoryboardTimingMode = 'AUTO_SMART' | 'CUSTOM_FIXED';

export type SmartStoryboardAfterBlock =
  | 'STOP_AT_END'
  | 'FILL_SAME_STEP'
  | 'FILL_SMART_REST';

export type SmartStoryboardVariation =
  | 'SEQUENTIAL'
  | 'SMART_SHUFFLE'
  | 'PING_PONG';

export interface SmartStoryboardBaseItem {
  productId: string;
  title: string;
  variantId?: string | null;
  discountPercent: number;
  customLivePriceCents?: number | null;
  pinnedMessage?: string;
  hostNote?: string;
}

export interface SmartCadenceSuggestion {
  stepSeconds: number;
  stepFormatted: string;
  totalSlots: number;
  fullCycles: number;
  isExactCycle: boolean;
  coveredSeconds: number;
  leftoverSeconds: number;
  coveragePercent: number;
  score: number;
  recommended: boolean;
  summaryLabel: string;
}

export interface SmartStoryboardPlanInput {
  baseItems: SmartStoryboardBaseItem[];
  videoDurationSeconds: number;
  timingMode: SmartStoryboardTimingMode;
  customStepSeconds?: number;
  autoSelectedStepSeconds?: number;
  afterBlockBehavior: SmartStoryboardAfterBlock;
  variationPattern: SmartStoryboardVariation;
}

export interface SmartStoryboardPlanResult {
  scenes: LiveStoryboardScene[];
  videoDurationSeconds: number;
  primaryStepSeconds: number;
  restStepSeconds: number | null;
  totalScenes: number;
  cyclesCount: number;
  coveredUntilSeconds: number;
  stopsAtEnd: boolean;
  itemAppearances: Record<string, number>;
  suggestions: SmartCadenceSuggestion[];
  headlineSummary: string;
}

/**
 * Paleta de intervalos estritamente redondos para transições limpas na Live.
 * Nenhum timestamp quebrado (ex: 01:13 ou 02:37) é gerado pelo algoritmo.
 */
export const ROUND_CADENCE_SECONDS = [
  15, 20, 30, 40, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480, 600,
] as const;

const SHORT_VIDEO_CADENCE_SECONDS = [5, 10, 15, 20, 30] as const;

const MAX_GENERATED_SLOTS = 120;

export function roundToNearestCleanSeconds(rawSeconds: number): number {
  const safe = Math.max(5, Math.round(rawSeconds || 30));
  if (safe <= 20) return Math.max(5, Math.round(safe / 5) * 5);
  if (safe <= 120) return Math.round(safe / 5) * 5;
  if (safe <= 600) return Math.round(safe / 15) * 15;
  return Math.round(safe / 30) * 30;
}

export function getSmartCadenceSuggestions(
  videoDurationSeconds: number,
  itemCount: number
): SmartCadenceSuggestion[] {
  const duration = Math.max(15, Math.floor(videoDurationSeconds || 0));
  const count = Math.max(1, Math.floor(itemCount || 1));

  const palette =
    duration < count * 15
      ? [...SHORT_VIDEO_CADENCE_SECONDS]
      : [...ROUND_CADENCE_SECONDS];

  const candidates: SmartCadenceSuggestion[] = [];

  for (const step of palette) {
    const rawSlots = Math.floor(duration / step);
    if (rawSlots < 1 || rawSlots > MAX_GENERATED_SLOTS) continue;

    // Exige que todas as peças apareçam ao menos 1 vez (a menos que nenhuma cadência permita)
    const coversAllItems = rawSlots >= count;
    const totalSlots = rawSlots;
    const fullCycles = Math.floor(totalSlots / count);
    const isExactCycle = coversAllItems && totalSlots % count === 0;
    const coveredSeconds = totalSlots * step;
    const leftoverSeconds = Math.max(0, duration - coveredSeconds);
    const coveragePercent = Math.min(100, Math.round((coveredSeconds / duration) * 100));

    let score = 0;
    if (coversAllItems) score += 50;
    else score -= 40;

    // Grande bônus por giros exatos (todas as peças com exatamente o mesmo tempo de tela)
    if (isExactCycle) score += 45;

    // Cobertura limpa do vídeo inteiro (sem sobra grande no final)
    if (leftoverSeconds === 0) score += 32;
    else if (leftoverSeconds <= Math.min(15, Math.floor(step * 0.3))) score += 22;
    else if (leftoverSeconds <= Math.floor(step * 0.5)) score += 10;

    // Faixa ideal de atenção em Live Commerce (45s a 120s por peça)
    if (step >= 45 && step <= 120) score += 28;
    else if (step >= 30 && step <= 180) score += 20;
    else if (step >= 20 && step <= 240) score += 10;

    // Bônus por 2 giros (quem chega no meio do vídeo ainda vê todas as peças!)
    if (fullCycles === 2) score += 18;
    else if (fullCycles === 1 || fullCycles === 3) score += 13;
    else if (fullCycles === 4) score += 8;
    else if (fullCycles > 6) score -= Math.min(20, (fullCycles - 6) * 3);

    const exactCyclesLabel = isExactCycle
      ? `${fullCycles} ${fullCycles === 1 ? 'giro exato' : 'giros exatos'}`
      : fullCycles >= 1
        ? `${fullCycles} ${fullCycles === 1 ? 'giro' : 'giros'} + ${totalSlots % count} extra`
        : `${totalSlots} trocas`;

    candidates.push({
      stepSeconds: step,
      stepFormatted: formatSecondsToMMSS(step),
      totalSlots,
      fullCycles,
      isExactCycle,
      coveredSeconds,
      leftoverSeconds,
      coveragePercent,
      score,
      recommended: false,
      summaryLabel: `${exactCyclesLabel} (${totalSlots} trocas)`,
    });
  }

  if (candidates.length === 0) {
    const fallbackStep = Math.max(5, Math.floor(duration / count / 5) * 5 || 5);
    const totalSlots = Math.max(1, Math.min(MAX_GENERATED_SLOTS, Math.floor(duration / fallbackStep)));
    const covered = totalSlots * fallbackStep;
    candidates.push({
      stepSeconds: fallbackStep,
      stepFormatted: formatSecondsToMMSS(fallbackStep),
      totalSlots,
      fullCycles: Math.floor(totalSlots / count),
      isExactCycle: totalSlots >= count && totalSlots % count === 0,
      coveredSeconds: covered,
      leftoverSeconds: Math.max(0, duration - covered),
      coveragePercent: Math.min(100, Math.round((covered / duration) * 100)),
      score: 100,
      recommended: true,
      summaryLabel: `${totalSlots} trocas`,
    });
  }

  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.leftoverSeconds - b.leftoverSeconds;
  });

  if (candidates[0]) {
    candidates[0].recommended = true;
  }

  return candidates.slice(0, 5);
}

/**
 * Gera a ordem de índices (0..N-1) para `totalSlots` seguindo o padrão escolhido,
 * garantindo sempre equilíbrio e zero repetições consecutivas em modos variados.
 */
function buildVariationIndexSequence(
  itemCount: number,
  totalSlots: number,
  pattern: SmartStoryboardVariation,
  previousIndex: number | null = null
): number[] {
  if (itemCount <= 0 || totalSlots <= 0) return [];
  if (itemCount === 1) return Array.from({ length: totalSlots }, () => 0);

  const result: number[] = [];
  let lastIdx = previousIndex;

  if (pattern === 'SEQUENTIAL') {
    for (let i = 0; i < totalSlots; i++) {
      let candidate = i % itemCount;
      if (i === 0 && lastIdx !== null && candidate === lastIdx) {
        candidate = (candidate + 1) % itemCount;
      }
      result.push(candidate);
      lastIdx = candidate;
    }
    return result;
  }

  if (pattern === 'PING_PONG') {
    // Onda suave: 0,1,2,3 -> 2,1,0 -> 1,2,3 ... (zero repetição na virada!)
    let cursor = lastIdx !== null ? lastIdx : -1;
    let direction: 1 | -1 = 1;
    if (cursor >= itemCount - 1) {
      direction = -1;
    }
    for (let i = 0; i < totalSlots; i++) {
      if (cursor === -1) {
        cursor = 0;
        direction = 1;
      } else {
        cursor += direction;
        if (cursor >= itemCount) {
          cursor = itemCount - 2;
          direction = -1;
        } else if (cursor < 0) {
          cursor = 1;
          direction = 1;
        }
      }
      result.push(cursor);
    }
    return result;
  }

  // SMART_SHUFFLE: alterna a ordem a cada giro com permutação determinística equilibrada,
  // mantendo contagem igual entre produtos e evitando dois iguais seguidos!
  let cycle = 0;
  while (result.length < totalSlots) {
    const baseOrder = Array.from({ length: itemCount }, (_, i) => i);
    let cycleOrder: number[];

    if (cycle === 0 && lastIdx === null) {
      cycleOrder = baseOrder;
    } else {
      // Intercalação determinística (ex: para 4 itens: [1,3,0,2], [2,0,3,1], [3,1,2,0])
      const shift = (cycle + 1) % itemCount;
      const evens: number[] = [];
      const odds: number[] = [];
      for (let i = 0; i < itemCount; i++) {
        const val = (i + shift) % itemCount;
        if (i % 2 === 0) evens.push(val);
        else odds.push(val);
      }
      cycleOrder = cycle % 2 === 1 ? [...odds, ...evens] : [...evens, ...odds];

      // Garante que o primeiro do novo ciclo não repita o último do ciclo anterior
      if (lastIdx !== null && cycleOrder[0] === lastIdx && cycleOrder.length > 1) {
        const swapWith = cycleOrder.findIndex((v) => v !== lastIdx);
        if (swapWith > 0) {
          const tmp = cycleOrder[0];
          cycleOrder[0] = cycleOrder[swapWith];
          cycleOrder[swapWith] = tmp;
        }
      }
    }

    for (const idx of cycleOrder) {
      if (result.length >= totalSlots) break;
      result.push(idx);
      lastIdx = idx;
    }
    cycle += 1;
  }

  return result;
}

export function buildSmartStoryboardPlan(
  input: SmartStoryboardPlanInput
): SmartStoryboardPlanResult {
  const baseItems = input.baseItems.filter((item) => Boolean(item.productId));
  const duration = Math.max(15, Math.floor(input.videoDurationSeconds || 480));
  const suggestions = getSmartCadenceSuggestions(duration, Math.max(1, baseItems.length));

  if (baseItems.length === 0) {
    return {
      scenes: [],
      videoDurationSeconds: duration,
      primaryStepSeconds: 60,
      restStepSeconds: null,
      totalScenes: 0,
      cyclesCount: 0,
      coveredUntilSeconds: 0,
      stopsAtEnd: false,
      itemAppearances: {},
      suggestions,
      headlineSummary: 'Selecione ao menos 1 produto para montar o Storyboard.',
    };
  }

  const itemCount = baseItems.length;
  const generatedScenes: LiveStoryboardScene[] = [];
  const itemAppearances: Record<string, number> = {};
  const stampPrefix = `auto-${Date.now().toString(36).slice(-4)}`;

  let primaryStepSeconds = suggestions[0]?.stepSeconds || 60;
  let restStepSeconds: number | null = null;
  let stopsAtEnd = false;
  let coveredUntilSeconds = duration;

  if (input.timingMode === 'AUTO_SMART') {
    const picked =
      input.autoSelectedStepSeconds && input.autoSelectedStepSeconds >= 5
        ? input.autoSelectedStepSeconds
        : suggestions[0]?.stepSeconds || 60;
    primaryStepSeconds = picked;

    const totalSlots = Math.max(
      1,
      Math.min(MAX_GENERATED_SLOTS, Math.floor(duration / primaryStepSeconds))
    );
    const seq = buildVariationIndexSequence(itemCount, totalSlots, input.variationPattern);

    seq.forEach((itemIdx, slotIdx) => {
      const base = baseItems[itemIdx];
      const startSeconds = slotIdx * primaryStepSeconds;
      const isLast = slotIdx === seq.length - 1;
      const endSeconds = isLast ? duration : (slotIdx + 1) * primaryStepSeconds;
      const cycleNumber = Math.floor(slotIdx / itemCount) + 1;

      itemAppearances[base.productId] = (itemAppearances[base.productId] || 0) + 1;
      generatedScenes.push({
        id: `${stampPrefix}-${slotIdx + 1}`,
        title: cycleNumber > 1 ? `${base.title} • Giro ${cycleNumber}` : base.title,
        productId: base.productId,
        variantId: base.variantId ?? null,
        discountPercent: base.discountPercent,
        customLivePriceCents: base.customLivePriceCents ?? null,
        startSeconds,
        endSeconds,
        cycleNumber,
        pinnedMessage: base.pinnedMessage,
        hostNote: base.hostNote,
      });
    });

    coveredUntilSeconds = duration;
  } else {
    // CUSTOM_FIXED: Admin escolheu o tempo por peça (ex: 30s, 1 min, etc.)
    primaryStepSeconds = roundToNearestCleanSeconds(input.customStepSeconds || 30);
    const openingBlockTotal = itemCount * primaryStepSeconds;

    if (input.afterBlockBehavior === 'STOP_AT_END' || openingBlockTotal >= duration) {
      // Exibe apenas o bloco escolhido pelo ADM (ex: 4 peças × 30s = 00:00 → 02:00 e encerra)
      stopsAtEnd = openingBlockTotal < duration;
      const maxSlots = Math.min(
        itemCount,
        Math.max(1, Math.ceil(duration / primaryStepSeconds))
      );

      for (let i = 0; i < maxSlots; i++) {
        const base = baseItems[i];
        const startSeconds = i * primaryStepSeconds;
        if (startSeconds >= duration) break;
        const endSeconds = Math.min(duration, (i + 1) * primaryStepSeconds);

        itemAppearances[base.productId] = (itemAppearances[base.productId] || 0) + 1;
        generatedScenes.push({
          id: `${stampPrefix}-${i + 1}`,
          title: base.title,
          productId: base.productId,
          variantId: base.variantId ?? null,
          discountPercent: base.discountPercent,
          customLivePriceCents: base.customLivePriceCents ?? null,
          startSeconds,
          endSeconds,
          cycleNumber: 1,
          pinnedMessage: base.pinnedMessage,
          hostNote: base.hostNote,
        });
      }

      coveredUntilSeconds =
        generatedScenes.length > 0
          ? generatedScenes[generatedScenes.length - 1].endSeconds || duration
          : 0;
    } else if (input.afterBlockBehavior === 'FILL_SAME_STEP') {
      // Mantém o mesmo tempo redondo escolhido até completar o vídeo inteiro
      const totalSlots = Math.max(
        itemCount,
        Math.min(MAX_GENERATED_SLOTS, Math.floor(duration / primaryStepSeconds))
      );
      const seq = buildVariationIndexSequence(itemCount, totalSlots, input.variationPattern);

      seq.forEach((itemIdx, slotIdx) => {
        const base = baseItems[itemIdx];
        const startSeconds = slotIdx * primaryStepSeconds;
        const isLast = slotIdx === seq.length - 1;
        const endSeconds = isLast ? duration : (slotIdx + 1) * primaryStepSeconds;
        const cycleNumber = Math.floor(slotIdx / itemCount) + 1;

        itemAppearances[base.productId] = (itemAppearances[base.productId] || 0) + 1;
        generatedScenes.push({
          id: `${stampPrefix}-${slotIdx + 1}`,
          title: cycleNumber > 1 ? `${base.title} • Giro ${cycleNumber}` : base.title,
          productId: base.productId,
          variantId: base.variantId ?? null,
          discountPercent: base.discountPercent,
          customLivePriceCents: base.customLivePriceCents ?? null,
          startSeconds,
          endSeconds,
          cycleNumber,
          pinnedMessage: base.pinnedMessage,
          hostNote: base.hostNote,
        });
      });

      coveredUntilSeconds = duration;
    } else {
      // FILL_SMART_REST: Abertura no tempo escolhido pelo ADM (ex: 4×30s = 02:00)
      // + preenchimento automático do restante (ex: 06:00 -> 4×01:30!) com números redondos
      for (let i = 0; i < itemCount; i++) {
        const base = baseItems[i];
        const startSeconds = i * primaryStepSeconds;
        const endSeconds = (i + 1) * primaryStepSeconds;
        itemAppearances[base.productId] = (itemAppearances[base.productId] || 0) + 1;
        generatedScenes.push({
          id: `${stampPrefix}-${i + 1}`,
          title: base.title,
          productId: base.productId,
          variantId: base.variantId ?? null,
          discountPercent: base.discountPercent,
          customLivePriceCents: base.customLivePriceCents ?? null,
          startSeconds,
          endSeconds,
          cycleNumber: 1,
          pinnedMessage: base.pinnedMessage,
          hostNote: base.hostNote,
        });
      }

      const remainingDuration = Math.max(0, duration - openingBlockTotal);
      if (remainingDuration >= 15) {
        const restSuggestions = getSmartCadenceSuggestions(remainingDuration, itemCount);
        restStepSeconds = restSuggestions[0]?.stepSeconds || primaryStepSeconds;
        const restSlots = Math.max(
          1,
          Math.min(
            MAX_GENERATED_SLOTS - generatedScenes.length,
            Math.floor(remainingDuration / restStepSeconds)
          )
        );
        const restSeq = buildVariationIndexSequence(
          itemCount,
          restSlots,
          input.variationPattern,
          itemCount - 1
        );

        restSeq.forEach((itemIdx, idx) => {
          const base = baseItems[itemIdx];
          const startSeconds = openingBlockTotal + idx * restStepSeconds!;
          const isLast = idx === restSeq.length - 1;
          const endSeconds = isLast ? duration : startSeconds + restStepSeconds!;
          const cycleNumber = 2 + Math.floor(idx / itemCount);

          itemAppearances[base.productId] = (itemAppearances[base.productId] || 0) + 1;
          generatedScenes.push({
            id: `${stampPrefix}-r${idx + 1}`,
            title: `${base.title} • Giro ${cycleNumber}`,
            productId: base.productId,
            variantId: base.variantId ?? null,
            discountPercent: base.discountPercent,
            customLivePriceCents: base.customLivePriceCents ?? null,
            startSeconds,
            endSeconds,
            cycleNumber,
            pinnedMessage: base.pinnedMessage,
            hostNote: base.hostNote,
          });
        });
      }

      coveredUntilSeconds = duration;
    }
  }

  const cyclesCount = Math.max(
    1,
    Math.round((generatedScenes.length / itemCount) * 10) / 10
  );

  let headlineSummary = '';
  if (stopsAtEnd) {
    headlineSummary = `${generatedScenes.length} trocas de ${formatSecondsToMMSS(primaryStepSeconds)} • encerra em ${formatSecondsToMMSS(coveredUntilSeconds)} (vídeo total ${formatSecondsToMMSS(duration)}).`;
  } else if (restStepSeconds && restStepSeconds !== primaryStepSeconds) {
    headlineSummary = `Abertura ${itemCount}×${formatSecondsToMMSS(primaryStepSeconds)} (até ${formatSecondsToMMSS(itemCount * primaryStepSeconds)}) + restante em blocos redondos de ${formatSecondsToMMSS(restStepSeconds)} até ${formatSecondsToMMSS(duration)}.`;
  } else {
    const exactFullCycles =
      generatedScenes.length % itemCount === 0
        ? `${generatedScenes.length / itemCount} ${generatedScenes.length / itemCount === 1 ? 'giro completo' : 'giros completos'}`
        : `${generatedScenes.length} trocas equilibradas`;
    headlineSummary = `${formatSecondsToMMSS(primaryStepSeconds)} por peça • ${exactFullCycles} cobrindo 100% de ${formatSecondsToMMSS(duration)}.`;
  }

  return {
    scenes: generatedScenes,
    videoDurationSeconds: duration,
    primaryStepSeconds,
    restStepSeconds,
    totalScenes: generatedScenes.length,
    cyclesCount,
    coveredUntilSeconds,
    stopsAtEnd,
    itemAppearances,
    suggestions,
    headlineSummary,
  };
}
