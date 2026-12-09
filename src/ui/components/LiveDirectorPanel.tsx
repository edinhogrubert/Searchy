import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Radio,
  Tv,
  Send,
  Trash2,
  X,
  Clock,
  Play,
  Pause,
  SkipForward,
  Rocket,
  Users,
  Heart,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Mic,
  MicOff,
  Sliders,
  BarChart3,
} from 'lucide-react';
import {
  DEFAULT_LIVE_QUICK_REPLIES,
  LivePlaybackMode,
  LiveQuickReply,
  LiveStoryboardScene,
  SmartStoryboardBaseItem,
  buildLiveDirectLink,
  formatSecondsToMMSS,
  parseMMSSToSeconds,
} from '../../shared/domain/liveStoryboard.ts';
import { buildAchadinhoDirectLink } from '../../shared/domain/liveHighlight.ts';
import {
  AchadinhoRecord,
  LiveSaleRecord,
  LiveSessionData,
  StoreSettings,
} from '../types.ts';
import { LiveVoiceHostControl } from './LiveVoiceHostControl.tsx';
import {
  HighlightUndoSnapshot,
  LiveOperateHighlightCard,
} from './live/LiveOperateHighlightCard.tsx';
import { LivePrepareSection } from './live/LivePrepareSection.tsx';
import { LiveResultsSection } from './live/LiveResultsSection.tsx';

type DirectorMode = 'OPERATE' | 'PREPARE' | 'RESULTS';

interface LiveDirectorPanelProps {
  liveSession: LiveSessionData | null;
  setLiveSession: React.Dispatch<React.SetStateAction<any>>;
  products: any[];
  storeSettings?: StoreSettings | null;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  user: { name?: string; role?: string } | null;
  showNotification: (msg: string, type?: 'success' | 'error') => void;
  onRefreshLive: () => Promise<void>;
}

function extractYoutubeIdClient(urlOrId?: string): string {
  if (!urlOrId) return '5D0i7mtlqLs';
  const clean = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
  const patterns = [
    /(?:youtube\.com\/live\/|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtube-nocookie\.com\/embed\/|youtu\.be\/|studio\.youtube\.com\/video\/)([a-zA-Z0-9_-]{11})/,
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /(?:\/v\/|\/u\/\w\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = clean.match(p);
    if (m && m[1]) return m[1];
  }
  return clean;
}

function sanitizeWhatsappDigits(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
}

export const LiveDirectorPanel: React.FC<LiveDirectorPanelProps> = ({
  liveSession,
  setLiveSession,
  products,
  storeSettings,
  authFetch,
  user,
  showNotification,
  onRefreshLive,
}) => {
  // Modo de navegação da Sala de Direção (padrão: Operar agora)
  const [directorMode, setDirectorMode] = useState<DirectorMode>('OPERATE');
  const [confirmEndLive, setConfirmEndLive] = useState(false);

  // Estado ao vivo do microfone WebRTC (para faixa de aviso quando fora de Operar agora)
  const [voiceBroadcastState, setVoiceBroadcastState] = useState({
    active: false,
    isMuted: false,
    connectedListeners: 0,
  });

  // Pausa rápida de automação externa (chaves com escopo live:operate)
  const [liveAutoState, setLiveAutoState] = useState<{
    paused: boolean;
    activeLiveOperateTokensCount: number;
  }>({ paused: false, activeLiveOperateTokensCount: 0 });
  const [togglingLiveAuto, setTogglingLiveAuto] = useState(false);

  useEffect(() => {
    let active = true;
    authFetch('/api/v1/admin/integrations/live-status')
      .then((r) => r.json())
      .then((json) => {
        if (active && json.success && json.data) {
          setLiveAutoState({
            paused: Boolean(json.data.paused),
            activeLiveOperateTokensCount: Number(json.data.activeLiveOperateTokensCount || 0),
          });
        }
      })
      .catch(() => {
        // Ignora silenciosamente se indisponível
      });
    return () => {
      active = false;
    };
  }, [authFetch]);

  const handleToggleLiveAutomationPause = async () => {
    setTogglingLiveAuto(true);
    try {
      const nextPaused = !liveAutoState.paused;
      const res = await authFetch('/api/v1/admin/integrations/live-pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: nextPaused }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setLiveAutoState({
          paused: Boolean(json.data.paused),
          activeLiveOperateTokensCount: Number(json.data.activeLiveOperateTokensCount || 0),
        });
        showNotification(
          nextPaused
            ? 'Automação externa pausada nesta Live. Você está 100% no comando manual.'
            : 'Automação externa retomada nesta Live.'
        );
      }
    } catch {
      showNotification('Erro ao alternar pausa da automação.', 'error');
    } finally {
      setTogglingLiveAuto(false);
    }
  };

  // Config geral
  const [titleInput, setTitleInput] = useState(liveSession?.title || '');
  const [youtubeUrlInput, setYoutubeUrlInput] = useState(
    liveSession?.youtubeUrl || liveSession?.youtubeVideoId || ''
  );
  const [statusInput, setStatusInput] = useState<'LIVE' | 'UPCOMING' | 'ENDED'>(
    liveSession?.status || 'LIVE'
  );
  const [flashDiscount, setFlashDiscount] = useState<number>(
    liveSession?.flashDiscountPercent ?? 20
  );
  const [pinnedInput, setPinnedInput] = useState(liveSession?.pinnedMessage || '');
  const [playbackMode, setPlaybackMode] = useState<LivePlaybackMode>(
    liveSession?.playbackMode || 'LIVE_MANUAL'
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Storyboard editor
  const [scenes, setScenes] = useState<LiveStoryboardScene[]>(liveSession?.storyboard || []);
  const [quickReplies, setQuickReplies] = useState<LiveQuickReply[]>(
    liveSession?.quickReplies?.length ? liveSession.quickReplies : DEFAULT_LIVE_QUICK_REPLIES
  );
  const [savingStoryboard, setSavingStoryboard] = useState(false);
  const [editingSceneId, setEditingSceneId] = useState<string | null>(null);
  const [sceneProductId, setSceneProductId] = useState<string>('');
  const [sceneTitle, setSceneTitle] = useState<string>('');
  const [sceneTimeMMSS, setSceneTimeMMSS] = useState<string>('00:00');
  const [sceneDiscount, setSceneDiscount] = useState<number>(20);
  const [sceneCustomPriceReais, setSceneCustomPriceReais] = useState<string>('');
  const [scenePinnedMessage, setScenePinnedMessage] = useState<string>('');
  const [sceneHostNote, setSceneHostNote] = useState<string>('');

  // Quick Replies editor
  const [showQuickReplyEditor, setShowQuickReplyEditor] = useState(false);
  const [newQrLabel, setNewQrLabel] = useState('');
  const [newQrMessage, setNewQrMessage] = useState('');

  // Chat & Moderação
  const [hostChatMessage, setHostChatMessage] = useState('');
  const [chatFilter, setChatFilter] = useState<'ALL' | 'CUSTOMERS'>('ALL');
  const [sendingChat, setSendingChat] = useState(false);

  // Monitor de Vídeo do Diretor (mantido montado ao alternar abas)
  const monitorIframeRef = useRef<HTMLIFrameElement>(null);
  const storyboardSectionRef = useRef<HTMLDivElement>(null);
  const [monitorSeconds, setMonitorSeconds] = useState<number>(0);
  const [monitorDurationSeconds, setMonitorDurationSeconds] = useState<number>(0);
  const [monitorPlaying, setMonitorPlaying] = useState<boolean>(false);
  const [showSmartBuilder, setShowSmartBuilder] = useState<boolean>(true);
  const [smartBaseItems, setSmartBaseItems] = useState<SmartStoryboardBaseItem[]>([]);
  const [initializedSmartItems, setInitializedSmartItems] = useState<boolean>(false);

  // Relógio da Estreia Sincronizada
  const [premiereClockSec, setPremiereClockSec] = useState<number>(
    liveSession?.serverElapsedSeconds || 0
  );

  // Catálogo override
  const [catalogSearch, setCatalogSearch] = useState('');

  // Vendas & App Manifest (manifesto carregado sob demanda, não em polling)
  const [sales, setSales] = useState<LiveSaleRecord[]>([]);
  const [activeReservationsCount, setActiveReservationsCount] = useState(0);
  const [loadingSales, setLoadingSales] = useState(false);
  const [appManifest, setAppManifest] = useState<any | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Achadinhos da curadoria + Desfazer destaque (8s)
  const [achadinhos, setAchadinhos] = useState<AchadinhoRecord[]>([]);
  const [undoSnapshot, setUndoSnapshot] = useState<HighlightUndoSnapshot | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!liveSession) return;
    setTitleInput(liveSession.title || '');
    setYoutubeUrlInput(liveSession.youtubeUrl || liveSession.youtubeVideoId || '');
    setStatusInput(liveSession.status || 'LIVE');
    setFlashDiscount(liveSession.flashDiscountPercent ?? 20);
    setPinnedInput(liveSession.pinnedMessage || '');
    setPlaybackMode(liveSession.playbackMode || 'LIVE_MANUAL');
    setScenes(liveSession.storyboard || []);
    setQuickReplies(
      liveSession.quickReplies?.length ? liveSession.quickReplies : DEFAULT_LIVE_QUICK_REPLIES
    );
    setPremiereClockSec(liveSession.serverElapsedSeconds || 0);
  }, [liveSession]);

  useEffect(() => {
    if (!sceneProductId && products.length > 0) {
      setSceneProductId(products[0].id);
    }
  }, [products, sceneProductId]);

  useEffect(() => {
    if (initializedSmartItems || products.length === 0) return;
    const seen = new Set<string>();
    const extracted: SmartStoryboardBaseItem[] = [];

    for (const sc of scenes) {
      if (!sc.productId || seen.has(sc.productId)) continue;
      seen.add(sc.productId);
      const prod = products.find((p) => p.id === sc.productId);
      extracted.push({
        productId: sc.productId,
        title: (sc.title || prod?.name || 'Oferta Live').replace(/\s*•\s*Giro\s+\d+$/i, ''),
        variantId: sc.variantId ?? null,
        discountPercent: sc.discountPercent ?? flashDiscount,
        customLivePriceCents: sc.customLivePriceCents ?? null,
        pinnedMessage: sc.pinnedMessage,
        hostNote: sc.hostNote,
      });
    }

    if (extracted.length === 0) {
      for (const prod of products.slice(0, 4)) {
        extracted.push({
          productId: prod.id,
          title: prod.name,
          variantId: null,
          discountPercent: flashDiscount,
          customLivePriceCents: null,
        });
      }
    }

    setSmartBaseItems(extracted);
    setInitializedSmartItems(true);
  }, [products, scenes, flashDiscount, initializedSmartItems]);

  const handleToggleProductInSmartStoryboard = (product: any) => {
    setSmartBaseItems((prev) => {
      const exists = prev.some((item) => item.productId === product.id);
      if (exists) {
        return prev.filter((item) => item.productId !== product.id);
      }
      return [
        ...prev,
        {
          productId: product.id,
          title: product.name,
          variantId: null,
          discountPercent: flashDiscount,
          customLivePriceCents: null,
        },
      ];
    });
  };

  const handleAddVisibleToSmartStoryboard = (visibleProducts: any[]) => {
    setSmartBaseItems((prev) => {
      const existing = new Set(prev.map((item) => item.productId));
      const toAdd: SmartStoryboardBaseItem[] = [];
      for (const prod of visibleProducts) {
        if (!existing.has(prod.id)) {
          existing.add(prod.id);
          toAdd.push({
            productId: prod.id,
            title: prod.name,
            variantId: null,
            discountPercent: flashDiscount,
            customLivePriceCents: null,
          });
        }
      }
      if (toAdd.length === 0) return prev;
      showNotification(`${toAdd.length} peça(s) adicionada(s) ao Storyboard.`);
      return [...prev, ...toAdd];
    });
  };

  useEffect(() => {
    if (playbackMode !== 'SERVER_PREMIERE_AUTO' || !liveSession?.timelineStartedAt) return;
    const startedMs = new Date(liveSession.timelineStartedAt).getTime();
    const updateClock = () => {
      setPremiereClockSec(Math.max(0, Math.floor((Date.now() - startedMs) / 1000)));
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [playbackMode, liveSession?.timelineStartedAt]);

  const detectedYoutubeId = extractYoutubeIdClient(youtubeUrlInput);

  useEffect(() => {
    setMonitorDurationSeconds(0);
    setMonitorSeconds(0);
    setMonitorPlaying(false);
  }, [detectedYoutubeId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      try {
        const payload = JSON.parse(event.data);
        if (
          (payload.event === 'infoDelivery' || payload.event === 'initialDelivery') &&
          payload.info
        ) {
          if (typeof payload.info.currentTime === 'number') {
            setMonitorSeconds(Math.floor(payload.info.currentTime));
          }
          if (typeof payload.info.duration === 'number' && payload.info.duration > 0) {
            setMonitorDurationSeconds(Math.round(payload.info.duration));
          }
          if (typeof payload.info.playerState === 'number') {
            setMonitorPlaying(payload.info.playerState === 1 || payload.info.playerState === 3);
          }
        }
      } catch {
        // Ignora mensagens de outros contextos
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!monitorPlaying) return;
    const t = setInterval(() => {
      setMonitorSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(t);
  }, [monitorPlaying]);

  const fetchSales = useCallback(async () => {
    setLoadingSales(true);
    try {
      const resSales = await authFetch('/api/v1/admin/live/sales').then((r) => r.json());
      if (resSales.success && resSales.data) {
        setSales(resSales.data.sales || []);
        setActiveReservationsCount(resSales.data.activeReservationsCount || 0);
      }
    } catch {
      // Silencioso
    } finally {
      setLoadingSales(false);
    }
  }, [authFetch]);

  const fetchManifest = useCallback(async () => {
    try {
      const resManifest = await authFetch('/api/v1/app/live/manifest').then((r) => r.json());
      if (resManifest.success && resManifest.data) {
        setAppManifest(resManifest.data);
      }
    } catch {
      // Silencioso
    }
  }, [authFetch]);

  const fetchAchadinhos = useCallback(async () => {
    try {
      const res = await authFetch('/api/v1/admin/achadinhos').then((r) => r.json());
      if (res.success && Array.isArray(res.data)) {
        setAchadinhos(res.data);
      }
    } catch {
      // Silencioso
    }
  }, [authFetch]);

  // Polling leve e econômico para VM de 1 GB (pausa quando aba não está visível; manifesto não entra no loop)
  useEffect(() => {
    fetchSales();
    fetchAchadinhos();
    const poll = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      onRefreshLive();
      fetchSales();
    }, 12000);
    return () => clearInterval(poll);
  }, [fetchSales, fetchAchadinhos, onRefreshLive]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  const copyText = (key: string, text: string, label = 'Copiado!') => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedKey(key);
    showNotification(label);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleMonitorLoad = () => {
    const postListening = () => {
      const win = monitorIframeRef.current?.contentWindow;
      if (!win) return;
      win.postMessage(
        JSON.stringify({
          event: 'listening',
          id: 'searchy-director-monitor',
          channel: 'widget',
        }),
        '*'
      );
    };
    postListening();
    window.setTimeout(postListening, 700);
  };

  const sendMonitorCommand = (func: string, args: unknown[] = []) => {
    const win = monitorIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  };

  const handleSaveSettings = async (override?: Record<string, unknown>) => {
    setSavingSettings(true);
    try {
      const res = await authFetch('/api/v1/admin/live/session', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          override || {
            title: titleInput,
            youtubeUrl: youtubeUrlInput,
            status: statusInput,
            playbackMode,
            flashDiscountPercent: flashDiscount,
            pinnedMessage: pinnedInput,
          }
        ),
      });
      const data = await res.json();
      if (data.success) {
        setLiveSession(data.data);
        setConfirmEndLive(false);
        const negCount = data.data?.preAudit?.summary?.negativeCount || 0;
        if (negCount > 0) {
          showNotification(
            `Live salva, mas Pré-Auditoria alertou ${negCount} item(ns) NEGATIVO(S). Confira em Auditoria de Preços.`,
            'error'
          );
        } else {
          showNotification('Sala da live atualizada para todos os espectadores.');
        }
      } else {
        showNotification(data.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao salvar configurações da live.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePlaybackMode = async (nextMode: LivePlaybackMode) => {
    setPlaybackMode(nextMode);
    try {
      const res = await authFetch('/api/v1/admin/live/storyboard', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playbackMode: nextMode }),
      });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        showNotification(
          `Modo alterado para: ${
            nextMode === 'LIVE_MANUAL'
              ? 'Ao Vivo Manual'
              : nextMode === 'VIDEO_TIME_AUTO'
                ? 'Sincronia pelo Tempo do Vídeo'
                : 'Estreia Sincronizada'
          }`
        );
      } else {
        showNotification(json.error?.message || 'Erro ao alterar modo.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao alterar modo.', 'error');
    }
  };

  const handleStartPremiere = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/premiere/start', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        showNotification('Estreia sincronizada iniciada em 00:00 para toda a audiência.');
      } else {
        showNotification(json.error?.message || 'Erro ao iniciar estreia.', 'error');
      }
    } catch {
      showNotification('Erro ao iniciar estreia sincronizada.', 'error');
    }
  };

  const handleNextScene = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/storyboard/next', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        showNotification('Avançou para a próxima cena do storyboard.');
      } else {
        showNotification(json.error?.message || 'Erro ao avançar cena.', 'error');
      }
    } catch {
      showNotification('Erro ao avançar cena.', 'error');
    }
  };

  const handleTriggerScene = async (sceneId: string) => {
    try {
      const res = await authFetch(
        `/api/v1/admin/live/storyboard/trigger/${encodeURIComponent(sceneId)}`,
        { method: 'POST' }
      );
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        showNotification('Cena colocada no ar para todos os espectadores.');
      } else {
        showNotification(json.error?.message || 'Erro ao disparar cena.', 'error');
      }
    } catch {
      showNotification('Erro ao disparar cena do roteiro.', 'error');
    }
  };

  const handleSaveStoryboard = async (
    nextScenes = scenes,
    nextQuickReplies = quickReplies,
    toastMsg = 'Storyboard e respostas rápidas salvos.',
    overridePlaybackMode?: LivePlaybackMode
  ) => {
    setSavingStoryboard(true);
    try {
      const sorted = [...nextScenes].sort((a, b) => a.startSeconds - b.startSeconds);
      const effectiveMode = overridePlaybackMode || playbackMode;
      const res = await authFetch('/api/v1/admin/live/storyboard', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playbackMode: effectiveMode,
          storyboard: sorted,
          quickReplies: nextQuickReplies,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        const negCount = json.data?.preAudit?.summary?.negativeCount || 0;
        if (negCount > 0) {
          showNotification(
            `Storyboard salvo, mas Pré-Auditoria alertou ${negCount} cenário(s) NEGATIVO(S).`,
            'error'
          );
        } else {
          showNotification(toastMsg);
        }
      } else {
        showNotification(json.error?.message || 'Erro ao salvar roteiro.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao salvar roteiro.', 'error');
    } finally {
      setSavingStoryboard(false);
    }
  };

  const resetSceneForm = () => {
    setEditingSceneId(null);
    setSceneTitle('');
    setSceneTimeMMSS(formatSecondsToMMSS(monitorSeconds));
    setSceneDiscount(flashDiscount);
    setSceneCustomPriceReais('');
    setScenePinnedMessage('');
    setSceneHostNote('');
  };

  const handleEditScene = (scene: LiveStoryboardScene) => {
    setEditingSceneId(scene.id);
    setSceneProductId(scene.productId);
    setSceneTitle(scene.title);
    setSceneTimeMMSS(formatSecondsToMMSS(scene.startSeconds));
    setSceneDiscount(scene.discountPercent ?? 20);
    setSceneCustomPriceReais(
      scene.customLivePriceCents ? (scene.customLivePriceCents / 100).toFixed(2) : ''
    );
    setScenePinnedMessage(scene.pinnedMessage || '');
    setSceneHostNote(scene.hostNote || '');
  };

  const handleAddOrUpdateScene = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sceneProductId) return;
    const prod = products.find((p) => p.id === sceneProductId);
    const parsedSeconds = parseMMSSToSeconds(sceneTimeMMSS);
    const parsedPrice = sceneCustomPriceReais.trim()
      ? Math.round(Number(sceneCustomPriceReais.replace(',', '.')) * 100)
      : null;

    const existingScene = editingSceneId ? scenes.find((s) => s.id === editingSceneId) : undefined;
    const sceneObj: LiveStoryboardScene = {
      id: editingSceneId || `scene-${Date.now()}`,
      title: sceneTitle.trim() || prod?.name || 'Oferta da Cena',
      productId: sceneProductId,
      variantId: null,
      discountPercent: Math.min(90, Math.max(0, Number(sceneDiscount) || 0)),
      customLivePriceCents: parsedPrice && parsedPrice > 0 ? parsedPrice : null,
      startSeconds: parsedSeconds,
      endSeconds:
        existingScene?.endSeconds && existingScene.endSeconds > parsedSeconds
          ? existingScene.endSeconds
          : undefined,
      cycleNumber: existingScene?.cycleNumber,
      pinnedMessage: scenePinnedMessage.trim() || undefined,
      hostNote: sceneHostNote.trim() || undefined,
    };

    const nextScenes = editingSceneId
      ? scenes.map((s) => (s.id === editingSceneId ? sceneObj : s))
      : [...scenes, sceneObj];

    const sorted = nextScenes.sort((a, b) => a.startSeconds - b.startSeconds);
    setScenes(sorted);
    resetSceneForm();
    await handleSaveStoryboard(
      sorted,
      quickReplies,
      editingSceneId ? 'Cena atualizada no storyboard.' : 'Nova cena adicionada ao storyboard.'
    );
  };

  const handleDeleteScene = async (id: string) => {
    const next = scenes.filter((s) => s.id !== id);
    setScenes(next);
    await handleSaveStoryboard(next, quickReplies, 'Cena removida do storyboard.');
  };

  const handleMoveScene = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= scenes.length) return;
    const copy = [...scenes];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setScenes(copy);
    await handleSaveStoryboard(copy, quickReplies, 'Ordem do roteiro atualizada.');
  };

  const captureCurrentHighlightForUndo = (): HighlightUndoSnapshot => {
    if (liveSession?.activeHighlight?.type === 'ACHADINHO') {
      const ach = liveSession.activeHighlight.achadinho;
      return {
        type: 'ACHADINHO',
        id: ach.id,
        label: `Achadinho #${ach.code} · ${ach.title}`,
      };
    }
    if (liveSession?.activeProduct) {
      return {
        type: 'PRODUCT',
        id: liveSession.activeProduct.id,
        label: liveSession.activeProduct.name,
      };
    }
    return { type: 'NONE', id: null, label: 'Sem destaque' };
  };

  const armUndoSnapshot = (snapshot: HighlightUndoSnapshot) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoSnapshot(snapshot);
    undoTimerRef.current = window.setTimeout(() => {
      setUndoSnapshot(null);
      undoTimerRef.current = null;
    }, 8000);
  };

  const dismissUndoSnapshot = () => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoSnapshot(null);
  };

  const handleHighlightOverride = async (
    productId: string,
    opts?: { announceInChat?: boolean; skipUndo?: boolean }
  ) => {
    const prevSnapshot = captureCurrentHighlightForUndo();
    try {
      const res = await authFetch('/api/v1/admin/live/highlight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'LOCAL_PRODUCT',
          productId,
          flashDiscountPercent: flashDiscount,
          pinnedMessage: `OFERTA NO AR: ${flashDiscount}% OFF exclusivo nesta live!`,
          announceInChat: Boolean(opts?.announceInChat),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        if (!opts?.skipUndo) armUndoSnapshot(prevSnapshot);
        showNotification('Oferta colocada no ar para todos os espectadores.');
      } else {
        showNotification(json.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao destacar produto.', 'error');
    }
  };

  const handleHighlightAchadinho = async (
    achadinhoId: string,
    opts?: { announceInChat?: boolean; skipUndo?: boolean }
  ) => {
    const prevSnapshot = captureCurrentHighlightForUndo();
    try {
      const res = await authFetch('/api/v1/admin/live/highlight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'ACHADINHO',
          achadinhoId,
          announceInChat: Boolean(opts?.announceInChat),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        setPlaybackMode('LIVE_MANUAL');
        if (!opts?.skipUndo) armUndoSnapshot(prevSnapshot);
        if (json.meta?.switchedToManual) {
          showNotification(
            'Achadinho colocado no ar! Modo ajustado para Ao Vivo Manual para proteger o destaque.'
          );
        } else {
          showNotification('Achadinho colocado no ar para todos os espectadores.');
        }
      } else {
        showNotification(json.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao destacar achadinho.', 'error');
    }
  };

  const handleClearHighlight = async (opts?: { skipUndo?: boolean }) => {
    const prevSnapshot = captureCurrentHighlightForUndo();
    try {
      const res = await authFetch('/api/v1/admin/live/clear-highlight', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        if (!opts?.skipUndo && prevSnapshot.type !== 'NONE') {
          armUndoSnapshot(prevSnapshot);
        }
        showNotification('Destaque pausado na tela da live.');
      }
    } catch {
      showNotification('Erro ao pausar destaque.', 'error');
    }
  };

  const handleUndoHighlight = async () => {
    if (!undoSnapshot) return;
    const snap = undoSnapshot;
    dismissUndoSnapshot();
    if (snap.type === 'ACHADINHO' && snap.id) {
      await handleHighlightAchadinho(snap.id, { skipUndo: true });
    } else if (snap.type === 'PRODUCT' && snap.id) {
      await handleHighlightOverride(snap.id, { skipUndo: true });
    } else {
      await handleClearHighlight({ skipUndo: true });
    }
  };

  const sendHostMessage = async (text: string) => {
    if (!text.trim()) return;
    setSendingChat(true);
    try {
      await authFetch('/api/v1/live/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: user?.name || 'Edson Grubert (Apresentador)',
          message: text.trim(),
          isHost: true,
        }),
      });
      setHostChatMessage('');
      await onRefreshLive();
      showNotification('Mensagem enviada no chat da live.');
    } catch {
      showNotification('Erro ao enviar mensagem no chat.', 'error');
    } finally {
      setSendingChat(false);
    }
  };

  const handleDeleteChat = async (msgId: string) => {
    try {
      const res = await authFetch(`/api/v1/admin/live/chat/${encodeURIComponent(msgId)}`, {
        method: 'DELETE',
      }).then((r) => r.json());
      if (res.success) {
        setLiveSession(res.data);
        showNotification('Mensagem removida.');
      }
    } catch {
      showNotification('Erro ao remover mensagem.', 'error');
    }
  };

  const handleResetDemo = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/reset-demo', {
        method: 'POST',
      }).then((r) => r.json());
      if (res.success) {
        setLiveSession(res.data);
        showNotification('Chat limpo e contadores zerados.');
      }
    } catch {
      showNotification('Erro ao limpar dados de teste.', 'error');
    }
  };

  const handleAddQuickReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQrLabel.trim() || !newQrMessage.trim()) return;
    const next = [
      ...quickReplies,
      { id: `qr-${Date.now()}`, label: newQrLabel.trim(), message: newQrMessage.trim() },
    ];
    setQuickReplies(next);
    setNewQrLabel('');
    setNewQrMessage('');
    await handleSaveStoryboard(scenes, next, 'Resposta rápida salva.');
  };

  const handleDeleteQuickReply = async (id: string) => {
    const next = quickReplies.filter((q) => q.id !== id);
    setQuickReplies(next);
    await handleSaveStoryboard(scenes, next, 'Resposta rápida removida.');
  };

  const handleVoiceBroadcastChange = useCallback(
    (state: { active: boolean; isMuted: boolean; connectedListeners: number }) => {
      setVoiceBroadcastState(state);
    },
    []
  );

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const storeWaDigits = sanitizeWhatsappDigits(storeSettings?.contact?.whatsapp);

  const visibleChatMessages = (liveSession?.chatMessages || []).filter((m) =>
    chatFilter === 'CUSTOMERS' ? !m.isHost : true
  );

  const activeDirectLink =
    liveSession?.activeHighlight?.type === 'ACHADINHO'
      ? buildAchadinhoDirectLink(origin, liveSession.activeHighlight.achadinho.code)
      : liveSession?.activeProduct
        ? buildLiveDirectLink({
            origin,
            productSlug: liveSession.activeProduct.slug,
            sceneId: liveSession.activeSceneId || undefined,
          })
        : buildLiveDirectLink({ origin });

  const isLiveNow = liveSession?.status === 'LIVE';
  const isVoiceActive =
    voiceBroadcastState.active || Boolean(liveSession?.voiceNarration?.active);
  const voiceListenersCount = voiceBroadcastState.active
    ? voiceBroadcastState.connectedListeners
    : liveSession?.voiceNarration?.connectedListeners || 0;

  return (
    <div className="space-y-5">
      {/* Cabeçalho Fixo e Enxuto da Sala de Direção */}
      <div className="bg-zinc-950 text-white p-4 sm:p-5 rounded-xs border border-zinc-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {isLiveNow && (
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping shrink-0" />
              )}
              <span className="font-semibold text-zinc-300">
                {isLiveNow
                  ? 'Ao vivo agora'
                  : liveSession?.status === 'UPCOMING'
                    ? 'Transmissão agendada'
                    : 'Transmissão encerrada'}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span className="text-zinc-400">
                {playbackMode === 'LIVE_MANUAL'
                  ? 'Modo Manual'
                  : playbackMode === 'VIDEO_TIME_AUTO'
                    ? 'Automático pelo vídeo'
                    : `Estreia ${formatSecondsToMMSS(premiereClockSec)}`}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-white mt-0.5 truncate">
              {liveSession?.title || 'Sala de Direção Searchy Live'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(liveAutoState.activeLiveOperateTokensCount > 0 || liveAutoState.paused) && (
              <button
                type="button"
                disabled={togglingLiveAuto}
                onClick={handleToggleLiveAutomationPause}
                className={`px-3 py-2 rounded-xs text-xs font-semibold border flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  liveAutoState.paused
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-200 hover:bg-amber-500/30'
                    : 'bg-zinc-900 border-emerald-500/50 text-emerald-300 hover:bg-zinc-800'
                }`}
                title="Pausar ou retomar ações automáticas de chaves com permissão live:operate"
              >
                {liveAutoState.paused ? (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Automação pausada</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Automação ativa</span>
                  </>
                )}
              </button>
            )}

            {scenes.length > 0 && (
              <button
                type="button"
                onClick={handleNextScene}
                className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 rounded-xs text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Avançar para a próxima cena do storyboard"
              >
                <SkipForward className="w-3.5 h-3.5 text-amber-400" />
                <span>Próxima cena</span>
              </button>
            )}

            {playbackMode === 'SERVER_PREMIERE_AUTO' && (
              <button
                type="button"
                onClick={handleStartPremiere}
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xs text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title="Iniciar estreia sincronizada em 00:00"
              >
                <Rocket className="w-3.5 h-3.5" />
                <span>Iniciar estreia 00:00</span>
              </button>
            )}

            {isLiveNow ? (
              confirmEndLive ? (
                <div className="flex items-center gap-1.5 bg-zinc-900 border border-rose-500/60 p-1 rounded-xs">
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={() => handleSaveSettings({ status: 'ENDED' })}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xs cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    Confirmar encerramento
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmEndLive(false)}
                    className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-medium rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmEndLive(true)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xs text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Encerrar live</span>
                </button>
              )
            ) : (
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => handleSaveSettings({ status: 'LIVE' })}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xs text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Colocar ao vivo</span>
              </button>
            )}
          </div>
        </div>

        {/* Métricas essenciais em linha + Seletor dos 3 Modos */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-zinc-800">
          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300 tabular-nums">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-rose-400" />
              <strong className="font-mono text-white">{liveSession?.viewerCount ?? 0}</strong>{' '}
              <span className="text-zinc-400">espectadores</span>
            </span>
            <span className="flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-rose-400" />
              <strong className="font-mono text-white">{liveSession?.likeCount ?? 0}</strong>{' '}
              <span className="text-zinc-400">curtidas</span>
            </span>
            <span className="flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" />
              <strong className="font-mono text-white">{activeReservationsCount}</strong>{' '}
              <span className="text-zinc-400">reservas ativas</span>
            </span>
          </div>

          {/* Navegação em 3 Modos */}
          <div
            role="tablist"
            aria-label="Modos da Sala de Direção"
            className="inline-flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-xs self-start md:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={directorMode === 'OPERATE'}
              onClick={() => setDirectorMode('OPERATE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                directorMode === 'OPERATE'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Operar agora</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={directorMode === 'PREPARE'}
              onClick={() => setDirectorMode('PREPARE')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                directorMode === 'PREPARE'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Preparar live</span>
              {scenes.length > 0 && (
                <span className="font-mono text-[11px] opacity-75 tabular-nums">
                  ({scenes.length})
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={directorMode === 'RESULTS'}
              onClick={() => setDirectorMode('RESULTS')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                directorMode === 'RESULTS'
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Resultados</span>
              {sales.length > 0 && (
                <span className="font-mono text-[11px] opacity-75 tabular-nums">
                  ({sales.length})
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Faixa compacta de aviso caso o microfone WebRTC esteja ativo fora de "Operar agora" */}
      {isVoiceActive && directorMode !== 'OPERATE' && (
        <div className="bg-emerald-950 text-emerald-50 border border-emerald-700 px-4 py-2.5 rounded-xs flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {voiceBroadcastState.isMuted ? (
              <MicOff className="w-4 h-4 text-amber-300 shrink-0" />
            ) : (
              <Mic className="w-4 h-4 text-emerald-300 shrink-0" />
            )}
            <span className="font-medium truncate">
              {voiceBroadcastState.isMuted
                ? 'Narração WebRTC ativa (microfone silenciado)'
                : 'Microfone ao vivo ativo'}
              {' · '}
              <strong className="font-mono tabular-nums">{voiceListenersCount}</strong> ouvinte(s)
              conectado(s) — o áudio continua normal enquanto você navega.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDirectorMode('OPERATE')}
            className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xs cursor-pointer whitespace-nowrap shrink-0"
          >
            Voltar para Operar agora
          </button>
        </div>
      )}

      {/* MODO 1: OPERAR AGORA — Monitor e WebRTC permanecem sempre montados via CSS (hidden quando fora da aba) */}
      <div className={directorMode === 'OPERATE' ? 'block' : 'hidden'}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Coluna Esquerda: Monitor do Diretor + Narração por Voz WebRTC */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-zinc-950 border border-zinc-800 rounded-xs overflow-hidden text-white">
              <div className="px-4 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold flex items-center gap-2 truncate">
                  <Tv className="w-4 h-4 text-rose-500 shrink-0" />
                  Monitor do diretor
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs font-mono text-amber-300 tabular-nums">
                    {formatSecondsToMMSS(monitorSeconds)}
                    {monitorDurationSeconds > 0
                      ? ` / ${formatSecondsToMMSS(monitorDurationSeconds)}`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (monitorPlaying) {
                        sendMonitorCommand('pauseVideo');
                        setMonitorPlaying(false);
                      } else {
                        sendMonitorCommand('playVideo');
                        setMonitorPlaying(true);
                      }
                    }}
                    className="p-1.5 bg-rose-600 hover:bg-rose-500 rounded-xs cursor-pointer"
                    title={monitorPlaying ? 'Pausar monitor' : 'Reproduzir monitor'}
                  >
                    {monitorPlaying ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
              <div className="aspect-video w-full bg-black">
                <iframe
                  key={detectedYoutubeId}
                  ref={monitorIframeRef}
                  onLoad={handleMonitorLoad}
                  src={`https://www.youtube.com/embed/${detectedYoutubeId}?autoplay=0&mute=1&playsinline=1&controls=1&rel=0&enablejsapi=1${origin ? `&origin=${encodeURIComponent(origin)}` : ''}`}
                  title="Monitor do Diretor Searchy"
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
              <div className="px-3 py-2 bg-zinc-900 border-t border-zinc-800 flex items-center justify-between gap-2 text-xs text-zinc-300">
                <span className="truncate">
                  Capture o tempo atual do vídeo para usar no roteiro.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSceneTimeMMSS(formatSecondsToMMSS(monitorSeconds));
                    showNotification(
                      `Tempo ${formatSecondsToMMSS(monitorSeconds)} capturado para o Storyboard.`
                    );
                  }}
                  className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-semibold rounded-xs cursor-pointer shrink-0 whitespace-nowrap tabular-nums"
                >
                  Usar {formatSecondsToMMSS(monitorSeconds)} na cena
                </button>
              </div>
            </div>

            <LiveVoiceHostControl
              authFetch={authFetch}
              hostDisplayName={user?.name || 'Apresentador Searchy'}
              monitorSeconds={monitorSeconds}
              monitorPlaying={monitorPlaying}
              serverVoiceState={liveSession?.voiceNarration}
              showNotification={showNotification}
              onBroadcastStateChange={handleVoiceBroadcastChange}
            />
          </div>

          {/* Coluna Direita: Destaque Atual + Chat/Moderação & Respostas Rápidas */}
          <div className="lg:col-span-6 space-y-4">
            <LiveOperateHighlightCard
              liveSession={liveSession}
              products={products}
              achadinhos={achadinhos}
              scenes={scenes}
              flashDiscount={flashDiscount}
              playbackMode={playbackMode}
              activeDirectLink={activeDirectLink}
              canEditAchadinhos={
                user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'EDITOR'
              }
              authFetch={authFetch}
              undoSnapshot={undoSnapshot}
              onUndoHighlight={handleUndoHighlight}
              onDismissUndo={dismissUndoSnapshot}
              onHighlightProduct={handleHighlightOverride}
              onHighlightAchadinho={handleHighlightAchadinho}
              onClearHighlight={() => handleClearHighlight()}
              onNextScene={handleNextScene}
              onCopyDirectLink={() =>
                copyText(
                  'active-direct',
                  activeDirectLink,
                  liveSession?.activeHighlight?.type === 'ACHADINHO'
                    ? 'Link do achadinho copiado!'
                    : 'Link direto da peça copiado!'
                )
              }
              onAnnounceInChat={sendHostMessage}
              onAchadinhoCreated={fetchAchadinhos}
              onNotify={showNotification}
            />

            {/* Central de Chat, Moderação & Respostas Rápidas */}
            <div className="bg-white border border-zinc-200 p-4 rounded-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-zinc-950 flex items-center gap-2">
                  <Send className="w-4 h-4 text-rose-600" />
                  Chat, moderação e respostas rápidas
                </h3>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChatFilter((f) => (f === 'ALL' ? 'CUSTOMERS' : 'ALL'))}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-xs border cursor-pointer whitespace-nowrap ${
                      chatFilter === 'CUSTOMERS'
                        ? 'bg-zinc-900 text-white border-zinc-900'
                        : 'bg-zinc-100 text-zinc-700 border-zinc-200'
                    }`}
                  >
                    {chatFilter === 'CUSTOMERS' ? 'Só clientes' : 'Todas mensagens'}
                  </button>
                  <button
                    type="button"
                    onClick={onRefreshLive}
                    className="p-1.5 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 rounded-xs cursor-pointer"
                    title="Atualizar chat agora"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-zinc-700" />
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    Limpar chat
                  </button>
                </div>
              </div>

              {/* Respostas Rápidas */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-zinc-500 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-amber-500" />
                    Respostas rápidas (1 clique envia no chat)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickReplyEditor((v) => !v)}
                    className="text-[11px] font-semibold text-zinc-600 hover:text-zinc-900 underline cursor-pointer"
                  >
                    {showQuickReplyEditor ? 'Fechar edição' : 'Editar respostas'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickReplies.map((qr) => (
                    <div key={qr.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => sendHostMessage(qr.message)}
                        title={qr.message}
                        className="px-2.5 py-1 bg-zinc-100 hover:bg-rose-600 hover:text-white text-zinc-800 border border-zinc-200 rounded-xs text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        {qr.label}
                      </button>
                      {showQuickReplyEditor && (
                        <button
                          type="button"
                          onClick={() => handleDeleteQuickReply(qr.id)}
                          className="ml-0.5 p-1 text-red-500 hover:text-red-700 cursor-pointer"
                          title="Remover resposta rápida"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {showQuickReplyEditor && (
                  <form
                    onSubmit={handleAddQuickReply}
                    className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-xs grid grid-cols-1 sm:grid-cols-12 gap-2"
                  >
                    <input
                      type="text"
                      value={newQrLabel}
                      onChange={(e) => setNewQrLabel(e.target.value)}
                      placeholder="Nome do botão (ex: Troca Fácil)"
                      className="sm:col-span-4 px-2.5 py-1.5 text-xs border border-zinc-300 rounded-xs bg-white"
                    />
                    <input
                      type="text"
                      value={newQrMessage}
                      onChange={(e) => setNewQrMessage(e.target.value)}
                      placeholder="Texto da resposta que irá para o chat"
                      className="sm:col-span-6 px-2.5 py-1.5 text-xs border border-zinc-300 rounded-xs bg-white"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-2 px-2 py-1.5 bg-zinc-900 text-white text-xs font-semibold rounded-xs cursor-pointer"
                    >
                      Salvar
                    </button>
                  </form>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendHostMessage(hostChatMessage);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={hostChatMessage}
                  onChange={(e) => setHostChatMessage(e.target.value)}
                  placeholder="Responder como apresentadora / equipe..."
                  className="flex-1 px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
                />
                <button
                  type="submit"
                  disabled={sendingChat}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar</span>
                </button>
              </form>

              <div className="border border-zinc-200 rounded-xs bg-zinc-50 max-h-60 overflow-y-auto divide-y divide-zinc-200/70">
                {visibleChatMessages.length > 0 ? (
                  visibleChatMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-white transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {msg.isHost && (
                            <span className="text-[10px] font-bold text-rose-700">Equipe ·</span>
                          )}
                          <span className="font-semibold text-zinc-900 truncate">
                            {msg.userName}
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                        <p className="text-zinc-600 break-words">{msg.message}</p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!msg.isHost && (
                          <button
                            type="button"
                            onClick={() => setHostChatMessage(`@${msg.userName} `)}
                            className="px-2 py-1 bg-zinc-100 hover:bg-zinc-900 hover:text-white text-zinc-700 text-[11px] font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                            title="Responder mencionando cliente"
                          >
                            Responder
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteChat(msg.id)}
                          className="p-1 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xs cursor-pointer"
                          title="Excluir mensagem"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="py-6 text-center text-xs text-zinc-500">
                    Nenhuma mensagem no chat neste filtro.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MODO 2: PREPARAR LIVE */}
      {directorMode === 'PREPARE' && (
        <LivePrepareSection
          liveSession={liveSession}
          products={products}
          authFetch={authFetch}
          canEditAchadinhos={
            user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'EDITOR'
          }
          storeName={storeSettings?.storeName || 'Searchy'}
          onNotify={showNotification}
          onAchadinhosChanged={fetchAchadinhos}
          origin={origin}
          activeDirectLink={activeDirectLink}
          copiedKey={copiedKey}
          onCopyText={copyText}
          titleInput={titleInput}
          setTitleInput={setTitleInput}
          youtubeUrlInput={youtubeUrlInput}
          setYoutubeUrlInput={setYoutubeUrlInput}
          detectedYoutubeId={detectedYoutubeId}
          statusInput={statusInput}
          setStatusInput={setStatusInput}
          flashDiscount={flashDiscount}
          setFlashDiscount={setFlashDiscount}
          pinnedInput={pinnedInput}
          setPinnedInput={setPinnedInput}
          playbackMode={playbackMode}
          savingSettings={savingSettings}
          onSaveSettings={handleSaveSettings}
          onChangePlaybackMode={handleChangePlaybackMode}
          storyboardSectionRef={storyboardSectionRef}
          scenes={scenes}
          setScenes={setScenes}
          showSmartBuilder={showSmartBuilder}
          setShowSmartBuilder={setShowSmartBuilder}
          smartBaseItems={smartBaseItems}
          setSmartBaseItems={setSmartBaseItems}
          monitorSeconds={monitorSeconds}
          monitorDurationSeconds={monitorDurationSeconds}
          savingStoryboard={savingStoryboard}
          onSaveStoryboard={handleSaveStoryboard}
          onApplySmartPlan={async (generatedScenes, switchToVideoAuto, summaryText) => {
            setScenes(generatedScenes);
            const nextMode: LivePlaybackMode = switchToVideoAuto
              ? 'VIDEO_TIME_AUTO'
              : playbackMode;
            if (switchToVideoAuto) {
              setPlaybackMode('VIDEO_TIME_AUTO');
            }
            await handleSaveStoryboard(
              generatedScenes,
              quickReplies,
              `Storyboard inteligente aplicado: ${summaryText}`,
              nextMode
            );
          }}
          onTriggerScene={handleTriggerScene}
          onMoveScene={handleMoveScene}
          onEditScene={handleEditScene}
          onDeleteScene={handleDeleteScene}
          editingSceneId={editingSceneId}
          resetSceneForm={resetSceneForm}
          sceneProductId={sceneProductId}
          setSceneProductId={setSceneProductId}
          sceneTitle={sceneTitle}
          setSceneTitle={setSceneTitle}
          sceneTimeMMSS={sceneTimeMMSS}
          setSceneTimeMMSS={setSceneTimeMMSS}
          sceneDiscount={sceneDiscount}
          setSceneDiscount={setSceneDiscount}
          sceneCustomPriceReais={sceneCustomPriceReais}
          setSceneCustomPriceReais={setSceneCustomPriceReais}
          scenePinnedMessage={scenePinnedMessage}
          setScenePinnedMessage={setScenePinnedMessage}
          sceneHostNote={sceneHostNote}
          setSceneHostNote={setSceneHostNote}
          onAddOrUpdateScene={handleAddOrUpdateScene}
          catalogSearch={catalogSearch}
          setCatalogSearch={setCatalogSearch}
          onToggleProductInSmartStoryboard={handleToggleProductInSmartStoryboard}
          onAddVisibleToSmartStoryboard={handleAddVisibleToSmartStoryboard}
          onClearSmartSelection={() => {
            setSmartBaseItems([]);
            showNotification('Seleção do storyboard limpa.');
          }}
          onHighlightOverride={(pid) => handleHighlightOverride(pid)}
          onClearHighlight={() => handleClearHighlight()}
        />
      )}

      {/* MODO 3: RESULTADOS */}
      {directorMode === 'RESULTS' && (
        <LiveResultsSection
          sales={sales}
          achadinhos={achadinhos}
          activeAchadinhoId={
            liveSession?.activeHighlight?.type === 'ACHADINHO'
              ? liveSession.activeHighlight.achadinho.id
              : null
          }
          storeName={storeSettings?.storeName || 'Searchy'}
          activeReservationsCount={activeReservationsCount}
          viewerCount={liveSession?.viewerCount ?? 0}
          likeCount={liveSession?.likeCount ?? 0}
          loadingSales={loadingSales}
          appManifest={appManifest}
          activeDirectLink={activeDirectLink}
          storeWaDigits={storeWaDigits}
          origin={origin}
          copiedKey={copiedKey}
          onCopyText={copyText}
          onHighlightAchadinho={(id) => handleHighlightAchadinho(id)}
          onRefreshResults={async () => {
            await Promise.all([onRefreshLive(), fetchSales(), fetchAchadinhos()]);
          }}
          onLoadManifest={fetchManifest}
        />
      )}
    </div>
  );
};
