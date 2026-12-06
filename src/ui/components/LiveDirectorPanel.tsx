import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Radio,
  Tv,
  Zap,
  Send,
  Trash2,
  X,
  Search,
  Clock,
  Play,
  Pause,
  SkipForward,
  Rocket,
  Plus,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  MessageCircle,
  Smartphone,
  ShoppingBag,
  Users,
  Heart,
  RefreshCw,
  Edit3,
  ExternalLink,
  Sliders,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { formatBRL } from '../../shared/domain/money.ts';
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
import { LiveSaleRecord, LiveSessionData, StoreSettings } from '../types.ts';
import { SmartStoryboardBuilder } from './SmartStoryboardBuilder.tsx';
import { LiveVoiceHostControl } from './LiveVoiceHostControl.tsx';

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

  // Monitor de Vídeo do Diretor (rastreia tempo em MM:SS e duração do player YouTube)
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

  // Vendas & App Manifest
  const [sales, setSales] = useState<LiveSaleRecord[]>([]);
  const [activeReservationsCount, setActiveReservationsCount] = useState(0);
  const [loadingSales, setLoadingSales] = useState(false);
  const [appManifest, setAppManifest] = useState<any | null>(null);
  const [showAppIntegration, setShowAppIntegration] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Sincroniza campos quando liveSession recarrega do servidor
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

  // Inicializa peças-base do Distribuidor Inteligente a partir do storyboard salvo (ou primeiras 4 peças)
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
      showNotification(`${toAdd.length} peça(s) adicionada(s) às peças para rodar no Storyboard!`);
      return [...prev, ...toAdd];
    });
  };

  // Contador local de estreia quando SERVER_PREMIERE_AUTO está ativo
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

  // Zera duração/tempo detectado quando o administrador troca o vídeo do YouTube
  useEffect(() => {
    setMonitorDurationSeconds(0);
    setMonitorSeconds(0);
    setMonitorPlaying(false);
  }, [detectedYoutubeId]);

  // Escuta tempo atual e duração total do player YouTube do Monitor do Diretor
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

  const fetchSalesAndManifest = useCallback(async () => {
    setLoadingSales(true);
    try {
      const [resSales, resManifest] = await Promise.all([
        authFetch('/api/v1/admin/live/sales').then((r) => r.json()),
        authFetch('/api/v1/app/live/manifest').then((r) => r.json()),
      ]);
      if (resSales.success && resSales.data) {
        setSales(resSales.data.sales || []);
        setActiveReservationsCount(resSales.data.activeReservationsCount || 0);
      }
      if (resManifest.success && resManifest.data) {
        setAppManifest(resManifest.data);
      }
    } catch {
      // Silencioso
    } finally {
      setLoadingSales(false);
    }
  }, [authFetch]);

  useEffect(() => {
    fetchSalesAndManifest();
    const poll = setInterval(() => {
      onRefreshLive();
      fetchSalesAndManifest();
    }, 8000);
    return () => clearInterval(poll);
  }, [fetchSalesAndManifest, onRefreshLive]);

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
        const negCount = data.data?.preAudit?.summary?.negativeCount || 0;
        if (negCount > 0) {
          showNotification(
            `Live salva, mas Pré-Auditoria alertou ${negCount} item(ns) NEGATIVO(S)! Confira em Gestão > Auditoria de Preços.`,
            'error'
          );
        } else {
          showNotification('Sala da Live atualizada para todos os espectadores!');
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
        showNotification(`Modo alterado para: ${
          nextMode === 'LIVE_MANUAL'
            ? 'Ao Vivo Manual (OBS)'
            : nextMode === 'VIDEO_TIME_AUTO'
            ? 'Sincronia pelo Tempo do Vídeo'
            : 'Estreia Sincronizada (Relógio Central)'
        }`);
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
        showNotification('Estreia Sincronizada iniciada do 00:00 para toda a audiência!');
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
        showNotification('Avançou para a próxima cena do Storyboard!');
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
        showNotification('Cena colocada NO AR para todos os espectadores!');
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
    toastMsg = 'Storyboard e Respostas Rápidas salvos no servidor!',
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
            `Storyboard salvo, mas Pré-Auditoria alertou ${negCount} cenário(s) NEGATIVO(S)! Confira em Gestão > Auditoria de Preços.`,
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
      editingSceneId ? 'Cena atualizada no Storyboard!' : 'Nova cena adicionada ao Storyboard!'
    );
  };

  const handleDeleteScene = async (id: string) => {
    const next = scenes.filter((s) => s.id !== id);
    setScenes(next);
    await handleSaveStoryboard(next, quickReplies, 'Cena removida do Storyboard.');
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

  const handleHighlightOverride = async (productId: string) => {
    try {
      const res = await authFetch('/api/v1/admin/live/highlight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          flashDiscountPercent: flashDiscount,
          pinnedMessage: `OFERTA NO AR: ${flashDiscount}% OFF exclusivo nesta live!`,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        showNotification('Oferta disparada imediatamente para todos os espectadores!');
      } else {
        showNotification(json.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao destacar produto.', 'error');
    }
  };

  const handleClearHighlight = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/clear-highlight', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        setLiveSession(json.data);
        showNotification('Destaque removido da tela da live.');
      }
    } catch {
      showNotification('Erro ao remover destaque.', 'error');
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
      showNotification('Mensagem enviada no chat da live!');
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
        showNotification('Chat limpo e contadores zerados para iniciar live real!');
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
    await handleSaveStoryboard(scenes, next, 'Resposta rápida salva!');
  };

  const handleDeleteQuickReply = async (id: string) => {
    const next = quickReplies.filter((q) => q.id !== id);
    setQuickReplies(next);
    await handleSaveStoryboard(scenes, next, 'Resposta rápida removida.');
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const storeWaDigits = sanitizeWhatsappDigits(storeSettings?.contact?.whatsapp);

  const visibleChatMessages = (liveSession?.chatMessages || []).filter((m) =>
    chatFilter === 'CUSTOMERS' ? !m.isHost : true
  );

  const activeDirectLink = liveSession?.activeProduct
    ? buildLiveDirectLink({
        origin,
        productSlug: liveSession.activeProduct.slug,
        sceneId: liveSession.activeSceneId || undefined,
      })
    : buildLiveDirectLink({ origin });

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Cabeçalho Cockpit Sala de Direção */}
      <div className="bg-gradient-to-r from-zinc-950 via-rose-950 to-zinc-950 text-white p-5 rounded-xs shadow-md border border-rose-900/50 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  liveSession?.status === 'LIVE' ? 'bg-rose-500 animate-ping' : 'bg-zinc-400'
                }`}
              />
              <span className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                Sala de Direção Searchy Live • R$ 0,00 Infraestrutura Própria
              </span>
              {playbackMode === 'SERVER_PREMIERE_AUTO' && (
                <span className="px-2 py-0.5 bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-mono rounded-xs">
                  Relógio da Estreia: {formatSecondsToMMSS(premiereClockSec)}
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold text-white mt-1">
              Controle Total da Transmissão, Storyboard de Preços, Chat & Vendas Direct
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleNextScene}
              className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 rounded-xs text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              title="Pular para a próxima cena do storyboard agora"
            >
              <SkipForward className="w-3.5 h-3.5 text-amber-400" />
              <span>Próxima Cena</span>
            </button>

            <button
              type="button"
              onClick={handleStartPremiere}
              className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xs text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              title="Inicia o vídeo gravado como Estreia Sincronizada do 00:00 para todos"
            >
              <Rocket className="w-3.5 h-3.5" />
              <span>Iniciar Estreia 00:00</span>
            </button>

            <button
              type="button"
              onClick={() =>
                handleSaveSettings({
                  status: liveSession?.status === 'LIVE' ? 'ENDED' : 'LIVE',
                })
              }
              className={`px-4 py-2 rounded-xs text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-md ${
                liveSession?.status === 'LIVE'
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-emerald-600 hover:bg-emerald-700 text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>{liveSession?.status === 'LIVE' ? 'Encerrar Live' : 'Colocar Ao Vivo'}</span>
            </button>
          </div>
        </div>

        {/* Telemetria em Tempo Real */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-white/10 text-xs">
          <div className="bg-black/30 px-3 py-2 rounded-xs flex items-center justify-between">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-rose-400" /> Espectadores
            </span>
            <strong className="font-mono text-sm">{liveSession?.viewerCount ?? 0}</strong>
          </div>
          <div className="bg-black/30 px-3 py-2 rounded-xs flex items-center justify-between">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-rose-400" /> Curtidas
            </span>
            <strong className="font-mono text-sm">{liveSession?.likeCount ?? 0}</strong>
          </div>
          <div className="bg-black/30 px-3 py-2 rounded-xs flex items-center justify-between">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-emerald-400" /> Reservas Ativas
            </span>
            <strong className="font-mono text-sm">{activeReservationsCount}</strong>
          </div>
          <div className="bg-black/30 px-3 py-2 rounded-xs flex items-center justify-between">
            <span className="text-zinc-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" /> Cenas no Roteiro
            </span>
            <strong className="font-mono text-sm">{scenes.length}</strong>
          </div>
        </div>
      </div>

      {/* Seletor de Modo de Operação */}
      <div className="bg-white border border-zinc-200 p-4 rounded-xs shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-xs uppercase tracking-wider font-black text-zinc-900 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-rose-600" />
              Modo de Operação da Live (Escolha conforme sua estratégia)
            </h3>
            <p className="text-[11px] text-zinc-500">
              Você pode alternar entre Ao Vivo Manual, Automático pelo Tempo do Vídeo ou Estreia Sincronizada sem alterar código.
            </p>
          </div>
          <button
            type="button"
            onClick={() => copyText('live-link', activeDirectLink, 'Link direto da Live copiado!')}
            className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-bold rounded-xs flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            {copiedKey === 'live-link' ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>Copiar Link Direct da Live</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                mode: 'LIVE_MANUAL' as LivePlaybackMode,
                title: 'Ao Vivo Manual (OBS / Câmera)',
                badge: 'Apresentação Real',
                desc: 'Você controla quando trocar cada peça e preço durante a live ou clica nas cenas do Storyboard.',
              },
              {
                mode: 'VIDEO_TIME_AUTO' as LivePlaybackMode,
                title: 'Automático por Tempo do Vídeo',
                badge: 'Vídeo Gravado 24h',
                desc: 'Cada cliente vê o preço e produto trocarem automaticamente no segundo exato (MM:SS) que assiste no YouTube.',
              },
              {
                mode: 'SERVER_PREMIERE_AUTO' as LivePlaybackMode,
                title: 'Estreia Sincronizada (Relógio)',
                badge: 'Evento Programado',
                desc: 'O servidor dispara as trocas do Storyboard no mesmo instante para todos os celulares e PCs conectados.',
              },
            ] as const
          ).map((item) => {
            const active = playbackMode === item.mode;
            return (
              <button
                key={item.mode}
                type="button"
                onClick={() => handleChangePlaybackMode(item.mode)}
                className={`text-left p-3.5 rounded-xs border-2 transition-all cursor-pointer ${
                  active
                    ? 'border-rose-600 bg-rose-50/60 shadow-xs'
                    : 'border-zinc-200 bg-zinc-50/50 hover:border-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-black text-zinc-900">{item.title}</span>
                  <span
                    className={`px-1.5 py-0.5 text-[9px] font-bold uppercase rounded-xs ${
                      active ? 'bg-rose-600 text-white' : 'bg-zinc-200 text-zinc-700'
                    }`}
                  >
                    {item.badge}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-600 leading-snug">{item.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid Principal: Monitor + Config YouTube | Produto No Ar + Chat/Moderação */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Coluna Esquerda: Mini-Monitor do Diretor + Config Link OBS/YouTube */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xs overflow-hidden shadow-md text-white">
            <div className="px-4 py-2.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between">
              <span className="text-xs font-bold flex items-center gap-2">
                <Tv className="w-4 h-4 text-rose-500" />
                Monitor do Diretor (Prévia & Marcação de Tempo)
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono bg-zinc-800 px-2 py-0.5 rounded-xs text-amber-300">
                  Tempo: {formatSecondsToMMSS(monitorSeconds)}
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
                  className="p-1 bg-rose-600 hover:bg-rose-500 rounded-xs cursor-pointer"
                  title={monitorPlaying ? 'Pausar monitor' : 'Reproduzir monitor'}
                >
                  {monitorPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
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
            <div className="px-3 py-2 bg-zinc-900/90 border-t border-zinc-800 flex items-center justify-between text-[11px] text-zinc-300">
              <span>Use o vídeo para marcar o segundo exato de cada peça no roteiro.</span>
              <button
                type="button"
                onClick={() => {
                  setSceneTimeMMSS(formatSecondsToMMSS(monitorSeconds));
                  showNotification(`Tempo ${formatSecondsToMMSS(monitorSeconds)} capturado para a cena!`);
                }}
                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black rounded-xs cursor-pointer shrink-0"
              >
                ⏱️ Usar {formatSecondsToMMSS(monitorSeconds)} na Cena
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
          />

          <div className="bg-white border border-zinc-200 p-5 rounded-xs shadow-xs space-y-3">
            <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900 pb-2 border-b border-zinc-100">
              Link do YouTube / OBS & Configurações da Sala
            </h3>

            <div>
              <label className="block text-xs font-bold text-zinc-700 mb-1">
                Link ou ID do YouTube (OBS Ao Vivo ou Vídeo Gravado):
              </label>
              <input
                type="text"
                value={youtubeUrlInput}
                onChange={(e) => setYoutubeUrlInput(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs font-mono focus:outline-none focus:border-zinc-900"
                placeholder="https://www.youtube.com/watch?v=... ou https://youtube.com/live/..."
              />
              <span className="text-[11px] text-zinc-500 mt-1 block">
                ID detectado:{' '}
                <strong className="font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-xs border border-emerald-200">
                  {detectedYoutubeId}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-zinc-700 mb-1">Título da Live:</label>
                <input
                  type="text"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Desconto Padrão (%):</label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  value={flashDiscount}
                  onChange={(e) => setFlashDiscount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs font-mono font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Status:</label>
                <select
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value as 'LIVE' | 'UPCOMING' | 'ENDED')}
                  className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs font-bold"
                >
                  <option value="LIVE">🔴 AO VIVO</option>
                  <option value="UPCOMING">🕒 AGENDADA</option>
                  <option value="ENDED">⏹️ REPLAY / ENCERRADA</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-zinc-700 mb-1">
                  Faixa Fixada no Topo da Tela do Cliente:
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
              onClick={() => handleSaveSettings()}
              className="w-full py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold uppercase tracking-wider rounded-xs transition-colors cursor-pointer"
            >
              {savingSettings ? 'Aplicando em tempo real...' : 'Salvar e Aplicar Link / Configurações'}
            </button>
          </div>
        </div>

        {/* Coluna Direita: Produto No Ar + Chat, Moderação e Respostas Rápidas Direct */}
        <div className="lg:col-span-6 space-y-4">
          {/* Produto No Ar Agora */}
          <div className="bg-white border-2 border-rose-500 p-4 rounded-xs shadow-xs space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                <h3 className="text-xs uppercase tracking-wider font-black text-rose-700">
                  Produto em Destaque na Tela do Cliente
                </h3>
              </div>
              {liveSession?.activeProduct && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      copyText('active-direct', activeDirectLink, 'Link direto da peça copiado!')
                    }
                    className="px-2 py-1 bg-zinc-900 hover:bg-zinc-700 text-white text-[10px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Link Direct</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClearHighlight}
                    className="px-2 py-1 bg-zinc-100 hover:bg-red-50 text-zinc-600 hover:text-red-700 border border-zinc-200 text-[10px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    <span>Pausar</span>
                  </button>
                </div>
              )}
            </div>

            {liveSession?.activeProduct ? (
              <div className="flex gap-3 items-center bg-rose-50/50 p-3 rounded-xs border border-rose-100">
                <img
                  src={liveSession.activeProduct.primaryImage}
                  alt={liveSession.activeProduct.name}
                  className="w-16 h-20 object-cover rounded-xs border border-zinc-200 bg-white shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono">
                      {liveSession.activeProduct.categoryName}
                    </span>
                    {liveSession.activeSceneId && (
                      <span className="text-[9px] font-bold bg-zinc-900 text-white px-1.5 py-0.5 rounded-xs">
                        Cena: {liveSession.activeSceneId}
                      </span>
                    )}
                  </div>
                  <h4 className="font-bold text-sm text-zinc-950 truncate">
                    {liveSession.activeProduct.name}
                  </h4>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-base font-black text-rose-600 font-mono">
                      {liveSession.activeProduct.livePriceFormatted}
                    </span>
                    <span className="text-xs text-zinc-400 line-through font-mono">
                      {liveSession.activeProduct.originalPriceFormatted}
                    </span>
                    <span className="text-[10px] font-bold bg-rose-600 text-white px-1.5 py-0.2 rounded-xs">
                      {liveSession.activeProduct.discountPercent}% OFF
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        sendHostMessage(
                          `🔥 Link direto da peça "${liveSession.activeProduct?.name}" (${liveSession.activeProduct?.livePriceFormatted}): toque em "Comprar Agora" ao lado ou acesse ${activeDirectLink}`
                        )
                      }
                      className="text-[10px] font-bold text-rose-700 hover:text-rose-900 underline cursor-pointer"
                    >
                      Enviar anúncio desta peça no chat
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-5 text-center text-zinc-400 text-xs">
                <p className="font-bold text-zinc-600">Nenhum produto em destaque no momento.</p>
                <p className="text-[11px] text-zinc-500">
                  Dispare uma cena do Storyboard ou qualquer peça do catálogo abaixo.
                </p>
              </div>
            )}
          </div>

          {/* Central de Chat, Moderação & Respostas Rápidas */}
          <div className="bg-white border border-zinc-200 p-4 rounded-xs shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-rose-600" />
                Central de Chat, Moderação & Respostas Rápidas
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setChatFilter((f) => (f === 'ALL' ? 'CUSTOMERS' : 'ALL'))}
                  className={`px-2 py-1 text-[10px] font-bold rounded-xs border cursor-pointer ${
                    chatFilter === 'CUSTOMERS'
                      ? 'bg-zinc-900 text-white border-zinc-900'
                      : 'bg-zinc-100 text-zinc-700 border-zinc-200'
                  }`}
                >
                  {chatFilter === 'CUSTOMERS' ? 'Só Clientes' : 'Todas Mensagens'}
                </button>
                <button
                  type="button"
                  onClick={onRefreshLive}
                  className="p-1 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 rounded-xs cursor-pointer"
                  title="Atualizar chat agora"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-zinc-700" />
                </button>
                <button
                  type="button"
                  onClick={handleResetDemo}
                  className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold rounded-xs cursor-pointer"
                >
                  Limpar Chat Demo
                </button>
              </div>
            </div>

            {/* Chips de Resposta Rápida (1 Clique) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  Respostas Rápidas (1 clique envia no chat):
                </span>
                <button
                  type="button"
                  onClick={() => setShowQuickReplyEditor((v) => !v)}
                  className="text-[10px] font-bold text-zinc-600 hover:text-zinc-900 underline cursor-pointer"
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
                      className="px-2.5 py-1 bg-zinc-100 hover:bg-rose-600 hover:text-white text-zinc-800 border border-zinc-200 rounded-xs text-[11px] font-semibold transition-colors cursor-pointer"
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
                    className="sm:col-span-2 px-2 py-1.5 bg-zinc-900 text-white text-xs font-bold rounded-xs cursor-pointer"
                  >
                    + Salvar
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
                placeholder="Responder como apresentadora / equipe (ou clique em @Responder abaixo)..."
                className="flex-1 px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
              />
              <button
                type="submit"
                disabled={sendingChat}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase rounded-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Enviar</span>
              </button>
            </form>

            <div className="border border-zinc-200 rounded-xs bg-zinc-50 max-h-52 overflow-y-auto divide-y divide-zinc-200/70">
              {visibleChatMessages.length > 0 ? (
                visibleChatMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs hover:bg-white transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {msg.isHost && (
                          <span className="px-1.5 py-0.2 bg-rose-600 text-white text-[9px] font-black uppercase rounded-xs">
                            HOST
                          </span>
                        )}
                        <span className="font-bold text-zinc-900 truncate">{msg.userName}</span>
                        <span className="text-[10px] font-mono text-zinc-400">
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
                          className="px-2 py-1 bg-zinc-100 hover:bg-zinc-900 hover:text-white text-zinc-700 text-[10px] font-bold rounded-xs cursor-pointer"
                          title="Responder mencionando cliente"
                        >
                          @Responder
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
                <div className="py-5 text-center text-[11px] text-zinc-400">
                  Nenhuma mensagem no chat neste filtro.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Editor e Controle do Storyboard (Roteiro de Cenas & Preços) */}
      <div
        ref={storyboardSectionRef}
        className="bg-white border border-zinc-200 rounded-xs shadow-xs p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div>
            <h3 className="text-sm font-black text-zinc-950 flex items-center gap-2">
              <Clock className="w-4 h-4 text-rose-600" />
              Storyboard da Live: Roteiro de Peças, Horários (MM:SS) e Preços Dinâmicos
            </h3>
            <p className="text-xs text-zinc-500">
              Planeje cada troca antes da live. Você pode disparar qualquer cena manualmente durante o ao vivo ou deixar no automático pelo tempo do vídeo/estreia.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSmartBuilder((v) => !v)}
              className={`px-3 py-2 text-xs font-bold uppercase rounded-xs border flex items-center gap-1.5 cursor-pointer transition-colors ${
                showSmartBuilder
                  ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                  : 'bg-white text-zinc-800 border-zinc-300 hover:bg-zinc-50'
              }`}
            >
              <Wand2 className="w-3.5 h-3.5" />
              <span>{showSmartBuilder ? 'Ocultar Distribuidor' : 'Distribuidor Inteligente'}</span>
            </button>
            <button
              type="button"
              disabled={savingStoryboard}
              onClick={() => handleSaveStoryboard(scenes, quickReplies)}
              className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold uppercase rounded-xs cursor-pointer"
            >
              {savingStoryboard ? 'Salvando...' : 'Salvar Storyboard'}
            </button>
          </div>
        </div>

        {/* Distribuidor Inteligente por Duração do Vídeo (Números Redondos) */}
        {showSmartBuilder && (
          <SmartStoryboardBuilder
            products={products}
            baseItems={smartBaseItems}
            setBaseItems={setSmartBaseItems}
            detectedDurationSeconds={monitorDurationSeconds}
            defaultDiscount={flashDiscount}
            currentPlaybackMode={playbackMode}
            saving={savingStoryboard}
            onApplyPlan={async (generatedScenes, switchToVideoAuto, summaryText) => {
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
          />
        )}

        {/* Lista de Cenas Cadastradas */}
        <div className="space-y-2">
          {scenes.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-300 rounded-xs">
              Nenhuma cena no roteiro ainda. Use o Distribuidor Inteligente acima ou adicione a primeira peça abaixo.
            </div>
          ) : (
            scenes.map((scene, index) => {
              const prod = products.find((p) => p.id === scene.productId);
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
                  className={`p-3 rounded-xs border flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-all ${
                    isCurrentScene
                      ? 'border-rose-500 bg-rose-50/70 ring-1 ring-rose-500/30'
                      : 'border-zinc-200 bg-zinc-50/40 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="px-2.5 py-1.5 bg-zinc-950 text-white font-mono text-xs font-bold rounded-xs shrink-0">
                      {formatSecondsToMMSS(scene.startSeconds)}
                      {scene.endSeconds ? ` → ${formatSecondsToMMSS(scene.endSeconds)}` : ''}
                    </div>
                    <img
                      src={
                        prod?.coverImage ||
                        prod?.primaryImage ||
                        prod?.images?.[0]?.url ||
                        '/assets/aistudio/image_e205ea13.png'
                      }
                      alt={prod?.name || scene.title}
                      className="w-11 h-14 object-cover rounded-xs border border-zinc-200 shrink-0 bg-white"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-xs text-zinc-950 truncate">
                          {index + 1}. {scene.title}
                        </span>
                        {(scene.cycleNumber || 1) > 1 && (
                          <span className="px-1.5 py-0.5 bg-zinc-200 text-zinc-800 text-[9px] font-black uppercase rounded-xs">
                            Giro {scene.cycleNumber}
                          </span>
                        )}
                        {isCurrentScene && (
                          <span className="px-1.5 py-0.5 bg-rose-600 text-white text-[9px] font-black uppercase rounded-xs animate-pulse">
                            NO AR AGORA
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] mt-0.5">
                        <span className="font-mono font-bold text-rose-600">
                          {formatBRL(effectivePrice)}
                        </span>
                        <span className="text-zinc-400 line-through font-mono">
                          {formatBRL(basePrice)}
                        </span>
                        <span className="text-emerald-700 font-bold bg-emerald-50 px-1.5 rounded-xs">
                          {scene.customLivePriceCents
                            ? 'Preço Fixo'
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
                      onClick={() => handleTriggerScene(scene.id)}
                      className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Zap className="w-3 h-3 fill-white" />
                      <span>Colocar No Ar</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        copyText(`scene-${scene.id}`, sceneLink, 'Link direto da cena copiado!')
                      }
                      className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Link Direct</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleMoveScene(index, -1)}
                      disabled={index === 0}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-600 hover:text-zinc-900 disabled:opacity-40 cursor-pointer"
                      title="Subir cena"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveScene(index, 1)}
                      disabled={index === scenes.length - 1}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-600 hover:text-zinc-900 disabled:opacity-40 cursor-pointer"
                      title="Descer cena"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditScene(scene)}
                      className="p-1.5 bg-white border border-zinc-200 rounded-xs text-zinc-600 hover:text-zinc-900 cursor-pointer"
                      title="Editar cena"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteScene(scene.id)}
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
          onSubmit={handleAddOrUpdateScene}
          className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-zinc-800 flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5 text-rose-600" />
              {editingSceneId ? 'Editar Cena Selecionada' : 'Adicionar Nova Cena ao Storyboard'}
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
              <label className="block font-bold text-zinc-700 mb-1">Produto da Cena:</label>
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
              <label className="block font-bold text-zinc-700 mb-1">Início (MM:SS):</label>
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
                  className="px-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-xs font-bold cursor-pointer"
                  title="Puxar tempo atual do Monitor acima"
                >
                  ⏱️
                </button>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-zinc-700 mb-1">Desconto (%):</label>
              <input
                type="number"
                min={0}
                max={90}
                value={sceneDiscount}
                onChange={(e) => setSceneDiscount(Number(e.target.value))}
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-zinc-700 mb-1">Preço Fixo (Opcional R$):</label>
              <input
                type="text"
                value={sceneCustomPriceReais}
                onChange={(e) => setSceneCustomPriceReais(e.target.value)}
                placeholder="Ex: 299.90"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-zinc-700 mb-1">Título da Cena:</label>
              <input
                type="text"
                value={sceneTitle}
                onChange={(e) => setSceneTitle(e.target.value)}
                placeholder="Look Linho Areia"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block font-bold text-zinc-700 mb-1">
                Nota Secreta para Apresentadora (Fala/Argumento):
              </label>
              <input
                type="text"
                value={sceneHostNote}
                onChange={(e) => setSceneHostNote(e.target.value)}
                placeholder="Ex: Mostrar detalhe da fenda e avisar que o M tem só 2 unidades!"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block font-bold text-zinc-700 mb-1">
                Faixa Fixada desta Cena (Opcional):
              </label>
              <input
                type="text"
                value={scenePinnedMessage}
                onChange={(e) => setScenePinnedMessage(e.target.value)}
                placeholder="Ex: CENA 2 • Blazer Alfaiataria com 25% OFF só até 02:00!"
                className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="sm:col-span-2 flex items-end">
              <button
                type="submit"
                className="w-full py-2 bg-rose-600 hover:bg-rose-700 text-white font-black uppercase rounded-xs cursor-pointer"
              >
                {editingSceneId ? 'Atualizar Cena' : '+ Adicionar Cena'}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Vendas da Live, Atendimento Direct (WhatsApp/Instagram) & API App */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-xs shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
            <div>
              <h3 className="text-xs uppercase tracking-wider font-black text-zinc-950 flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-600" />
                Vendas Recentes & Atendimento Direct (WhatsApp / Instagram)
              </h3>
              <p className="text-[11px] text-zinc-500">
                Acompanhe pedidos entrando durante a live e abra conversa direta com 1 clique.
              </p>
            </div>
            <button
              type="button"
              onClick={fetchSalesAndManifest}
              className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loadingSales ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100">
            {sales.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-400">
                Nenhum pedido registrado ainda. Assim que um cliente finalizar no checkout, aparecerá aqui.
              </p>
            ) : (
              sales.map((sale) => {
                const targetPhone = sanitizeWhatsappDigits(sale.customerPhone || storeWaDigits);
                const firstItem = sale.items[0]?.productName || 'seu pedido Searchy';
                const directText = `Olá ${sale.customerName}! Aqui é da equipe Searchy Live. Vimos seu pedido ${sale.displayId} (${firstItem} • ${sale.totalFormatted}). Podemos te ajudar com tamanho ou envio? Link da nossa Live: ${activeDirectLink}`;
                const waUrl = targetPhone
                  ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(directText)}`
                  : '';

                return (
                  <div
                    key={sale.orderId}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-zinc-900">{sale.displayId}</span>
                        <span className="font-semibold text-zinc-800 truncate">
                          {sale.customerName}
                        </span>
                        <span className="px-1.5 py-0.2 bg-zinc-100 text-zinc-700 text-[10px] font-mono rounded-xs">
                          {sale.paymentMethod} · {sale.paymentStatus}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                        {sale.items.map((it) => `${it.quantity}x ${it.productName} (${it.size})`).join(', ')} —{' '}
                        <strong className="text-emerald-700 font-mono">{sale.totalFormatted}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {waUrl && (
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold rounded-xs flex items-center gap-1"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>WhatsApp</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          copyText(`dm-${sale.orderId}`, directText, 'Texto para Direct copiado!')
                        }
                        className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white text-[10px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Direct IG</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Painel Preparado para Vínculo com App Mobile */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-xs shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
            <h3 className="text-xs uppercase tracking-wider font-black text-zinc-950 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-rose-600" />
              Integração & Deep Links (App Mobile / Direct)
            </h3>
            <button
              type="button"
              onClick={() => setShowAppIntegration((v) => !v)}
              className="text-[11px] font-bold text-rose-600 hover:text-rose-800 cursor-pointer"
            >
              {showAppIntegration ? 'Recolher detalhes' : 'Ver endpoints'}
            </button>
          </div>

          <p className="text-[11px] text-zinc-600 leading-relaxed">
            A API e os Deep Links da Live já estão prontos para conectar um futuro aplicativo iOS/Android ou disparos via Instagram Direct e WhatsApp:
          </p>

          <div className="space-y-2 text-[11px]">
            <div className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-bold text-zinc-700 block">Link Direto Web / Mobile:</span>
                <code className="text-[10px] text-zinc-600 font-mono truncate block">
                  {activeDirectLink}
                </code>
              </div>
              <button
                type="button"
                onClick={() => copyText('manifest-web', activeDirectLink, 'Link copiado!')}
                className="px-2 py-1 bg-zinc-900 text-white rounded-xs text-[10px] font-bold cursor-pointer shrink-0"
              >
                Copiar
              </button>
            </div>

            <div className="p-2.5 bg-zinc-50 border border-zinc-200 rounded-xs flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-bold text-zinc-700 block">Manifesto JSON para o App:</span>
                <code className="text-[10px] text-zinc-600 font-mono truncate block">
                  /api/v1/app/live/manifest
                </code>
              </div>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    'manifest-url',
                    `${origin}/api/v1/app/live/manifest`,
                    'Endpoint do Manifesto copiado!'
                  )
                }
                className="px-2 py-1 bg-zinc-900 text-white rounded-xs text-[10px] font-bold cursor-pointer shrink-0"
              >
                Copiar
              </button>
            </div>
          </div>

          {showAppIntegration && appManifest && (
            <div className="p-3 bg-zinc-950 text-zinc-200 rounded-xs font-mono text-[10px] space-y-1 overflow-x-auto">
              <div>Scheme App: {appManifest.appSchemePattern}</div>
              <div>Sessão Atual: GET {appManifest.endpoints?.currentSession}</div>
              <div>Stream Tempo Real: SSE {appManifest.endpoints?.realtimeStreamSse}</div>
              <div>Chat: POST {appManifest.endpoints?.sendChat}</div>
              <div>Reação: POST {appManifest.endpoints?.sendReaction}</div>
              <div>Checkout: POST {appManifest.endpoints?.createOrder}</div>
            </div>
          )}
        </div>
      </div>

      {/* Disparo Rápido Fora do Roteiro & Seleção Visual para o Storyboard (Catálogo Completo) */}
      {(() => {
        const filteredCatalogProducts = products.filter(
          (p) =>
            !catalogSearch ||
            p.name.toLowerCase().includes(catalogSearch.toLowerCase()) ||
            p.slug.toLowerCase().includes(catalogSearch.toLowerCase())
        );
        const notYetSelectedCount = filteredCatalogProducts.filter(
          (p) => !smartBaseItems.some((b) => b.productId === p.id)
        ).length;

        return (
          <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
                  <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                  Catálogo Completo: Selecionar para o Storyboard ou Disparar Agora
                </h3>
                <p className="text-xs text-zinc-500">
                  Marque <strong>"Rodar no Storyboard"</strong> nas fotos que deseja incluir na distribuição automática acima, ou clique em <strong>Disparar Agora</strong> ({flashDiscount}% OFF).
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {notYetSelectedCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleAddVisibleToSmartStoryboard(filteredCatalogProducts)}
                    className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 border border-zinc-300 text-[11px] font-bold rounded-xs cursor-pointer whitespace-nowrap"
                  >
                    + Selecionar visíveis ({notYetSelectedCount})
                  </button>
                )}
                {smartBaseItems.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSmartBaseItems([]);
                        showNotification('Todas as peças foram removidas da fila do Storyboard.');
                      }}
                      className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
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
                      className="px-2.5 py-1.5 bg-zinc-950 hover:bg-black text-white text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowUp className="w-3 h-3 text-amber-400" />
                      <span>Ver no Storyboard ({smartBaseItems.length})</span>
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
                const isCurrentlyActive = liveSession?.activeProductId === product.id;
                const storyboardIndex = smartBaseItems.findIndex(
                  (item) => item.productId === product.id
                );
                const isInStoryboard = storyboardIndex !== -1;
                const basePrice = product.variants?.[0]?.priceCents || 29900;
                const liveDiscountedPrice = Math.round(basePrice * (1 - flashDiscount / 100));

                return (
                  <div
                    key={product.id}
                    className={`border rounded-xs p-3.5 flex flex-col justify-between transition-all ${
                      isCurrentlyActive
                        ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-500/20 shadow-md'
                        : isInStoryboard
                          ? 'border-emerald-500 bg-emerald-50/25 ring-1 ring-emerald-500/20 shadow-xs'
                          : 'border-zinc-200 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <div>
                      <div className="relative aspect-3/4 w-full bg-zinc-100 rounded-xs overflow-hidden mb-2.5 border border-zinc-200">
                        <img
                          src={
                            product.coverImage ||
                            product.primaryImage ||
                            product.images?.[0]?.url ||
                            '/assets/aistudio/image_e205ea13.png'
                          }
                          alt={product.name}
                          className="w-full h-full object-cover"
                        />
                        {isCurrentlyActive && (
                          <span className="absolute top-2 left-2 bg-rose-600 text-white font-black text-[9px] uppercase tracking-widest px-2 py-0.5 rounded-xs shadow-md animate-pulse">
                            NO AR AGORA
                          </span>
                        )}
                        {isInStoryboard && (
                          <span className="absolute top-2 right-2 bg-emerald-600 text-white font-black text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-xs shadow-md flex items-center gap-1">
                            <Check className="w-3 h-3" />#{storyboardIndex + 1} Storyboard
                          </span>
                        )}
                      </div>

                      <span className="text-[10px] text-zinc-400 font-mono uppercase tracking-wider block">
                        {product.categoryName || product.category?.name || 'Coleção'}
                      </span>
                      <h4 className="font-bold text-xs text-zinc-950 line-clamp-2 leading-tight mt-0.5">
                        {product.name}
                      </h4>

                      <div className="mt-2 flex items-baseline justify-between">
                        <div>
                          <span className="text-xs font-bold text-rose-600 font-mono">
                            {formatBRL(liveDiscountedPrice)}
                          </span>
                          <span className="text-[10px] text-zinc-400 line-through font-mono ml-1.5">
                            {formatBRL(basePrice)}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.2 rounded-xs">
                          {flashDiscount}% OFF
                        </span>
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-zinc-100 space-y-2">
                      <label
                        className={`w-full px-2.5 py-1.5 rounded-xs border text-[11px] font-bold flex items-center justify-between gap-2 cursor-pointer transition-colors select-none ${
                          isInStoryboard
                            ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                            : 'bg-zinc-50 hover:bg-zinc-100 border-zinc-200 text-zinc-700'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={isInStoryboard}
                            onChange={() => handleToggleProductInSmartStoryboard(product)}
                            className="accent-emerald-600 w-3.5 h-3.5 cursor-pointer"
                          />
                          <span>Rodar no Storyboard</span>
                        </span>
                        {isInStoryboard && (
                          <span className="text-[10px] font-mono font-black text-emerald-700">
                            #{storyboardIndex + 1}
                          </span>
                        )}
                      </label>

                      {isCurrentlyActive ? (
                        <button
                          type="button"
                          onClick={handleClearHighlight}
                          className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-bold uppercase rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Pausar Oferta</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleHighlightOverride(product.id)}
                          className="w-full py-2 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black uppercase tracking-wider rounded-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5 fill-white" />
                          <span>Disparar Agora</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}
    </div>
  );
};
