import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ArrowLeft,
  Tv,
  Heart,
  Flame,
  ShoppingBag,
  Sparkles,
  Send,
  Users,
  ShieldCheck,
  Check,
  Zap,
  Share2,
  ChevronRight,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Radio,
  Lock,
  Unlock,
  Wifi,
  RefreshCw,
  Settings,
  X,
  Trash2,
  MessageCircle,
  Clock,
  Copy,
} from 'lucide-react';
import { LiveActiveProduct, LiveSessionData, CartItem, StoreSettings } from '../types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { formatBRL } from '../../shared/domain/money.ts';
import {
  buildLiveDirectLink,
  formatSecondsToMMSS,
  resolveSceneForElapsedSeconds,
} from '../../shared/domain/liveStoryboard.ts';
import { LiveVoiceListenerBar } from './LiveVoiceListenerBar.tsx';

interface LiveCommerceViewProps {
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
  onBuyNow: (item: CartItem) => void;
  onOpenProduct: (slug: string) => void;
  storeSettings?: StoreSettings | null;
  cartCount: number;
  onOpenCart: () => void;
  deepLinkedProductSlug?: string | null;
  deepLinkedSceneId?: string | null;
}

interface FloatingHeart {
  id: number;
  icon: string;
  left: number;
}

function parseYoutubeIdClient(urlOrId?: string): string {
  if (!urlOrId) return '5D0i7mtlqLs';
  const clean = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(clean)) return clean;
  const patterns = [
    /(?:youtube\.com\/live\/|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtube-nocookie\.com\/embed\/|youtu\.be\/|studio\.youtube\.com\/video\/)([a-zA-Z0-9_-]{11})/,
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /(?:\/v\/|\/u\/\w\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern);
    if (match && match[1]) return match[1];
  }
  return clean;
}

export const LiveCommerceView: React.FC<LiveCommerceViewProps> = ({
  onClose,
  onAddToCart,
  onBuyNow,
  onOpenProduct,
  storeSettings,
  cartCount,
  onOpenCart,
  deepLinkedProductSlug,
  deepLinkedSceneId,
}) => {
  const { isStaff, authFetch, login } = useAuth();

  const [liveData, setLiveData] = useState<LiveSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [chatMessage, setChatMessage] = useState('');
  const [userName, setUserName] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [floatingIcons, setFloatingIcons] = useState<FloatingHeart[]>([]);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedProductLink, setCopiedProductLink] = useState(false);
  const [sseConnected, setSseConnected] = useState(true);

  // Estados do Player Proprietário Searchy (YouTube IFrame API via postMessage)
  const [playerActivated, setPlayerActivated] = useState(false);
  const [playbackConfirmed, setPlaybackConfirmed] = useState(false);
  const [playerUnlocked, setPlayerUnlocked] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [playerReady, setPlayerReady] = useState(false);
  const [videoCurrentTime, setVideoCurrentTime] = useState(0);
  const appliedDeepLinkSeekRef = useRef(false);
  const pendingVoiceSeekRef = useRef<number | null>(null);
  const preDuckVolumeRef = useRef<number>(100);
  const isDuckedRef = useRef<boolean>(false);
  const volumeRef = useRef<number>(100);
  const isMutedRef = useRef<boolean>(false);

  // Painel Rápido de Configuração do Link Ao Vivo (para o Admin direto na tela da Live)
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminAuthError, setAdminAuthError] = useState('');
  const [configUrlInput, setConfigUrlInput] = useState('');
  const [configTitleInput, setConfigTitleInput] = useState('');
  const [configPinnedInput, setConfigPinnedInput] = useState('');
  const [configDiscountInput, setConfigDiscountInput] = useState(20);
  const [configStatusInput, setConfigStatusInput] = useState<'LIVE' | 'UPCOMING' | 'ENDED'>('LIVE');
  const [configFeedback, setConfigFeedback] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const playerContainerRef = useRef<HTMLDivElement>(null);

  const syncSelectedVariant = useCallback((data: LiveSessionData) => {
    if (data.activeProduct && data.activeProduct.variants.length > 0) {
      setSelectedVariantId((prev) => {
        if (prev && data.activeProduct!.variants.some((v) => v.id === prev && v.isAvailable)) {
          return prev;
        }
        const firstAvailable =
          data.activeProduct!.variants.find((v) => v.isAvailable) ||
          data.activeProduct!.variants[0];
        return firstAvailable ? firstAvailable.id : null;
      });
    }
  }, []);

  const fetchCurrentSession = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/live/current');
      const json = await res.json();
      if (json.success && json.data) {
        setLiveData(json.data);
        syncSelectedVariant(json.data);
      }
    } catch (err) {
      console.error('Erro ao buscar live atual:', err);
    } finally {
      setLoading(false);
    }
  }, [syncSelectedVariant]);

  useEffect(() => {
    if (liveData && !showConfigModal) {
      setConfigUrlInput(liveData.youtubeUrl || liveData.youtubeVideoId || '');
      setConfigTitleInput(liveData.title || '');
      setConfigPinnedInput(liveData.pinnedMessage || '');
      setConfigDiscountInput(liveData.flashDiscountPercent ?? 20);
      setConfigStatusInput(liveData.status || 'LIVE');
    }
  }, [liveData, showConfigModal]);

  // Conexão SSE com reconexão automática exponencial e ressincronização ao voltar para a aba
  useEffect(() => {
    fetchCurrentSession();

    let es: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;
    let retryDelay = 2000;

    const connectSse = () => {
      if (unmounted) return;
      if (es) {
        es.close();
      }

      es = new EventSource('/api/v1/live/stream');

      es.onopen = () => {
        if (unmounted) return;
        setSseConnected(true);
        retryDelay = 2000;
      };

      es.onmessage = (event) => {
        if (unmounted) return;
        try {
          const data: LiveSessionData = JSON.parse(event.data);
          setLiveData(data);
          setSseConnected(true);
          syncSelectedVariant(data);
        } catch (err) {
          console.error('Erro ao processar stream da live:', err);
        }
      };

      es.onerror = () => {
        if (unmounted) return;
        setSseConnected(false);
        es?.close();
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          fetchCurrentSession();
          connectSse();
        }, retryDelay);
        retryDelay = Math.min(15000, retryDelay * 1.5);
      };
    };

    connectSse();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchCurrentSession();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (es) es.close();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [fetchCurrentSession, syncSelectedVariant]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [liveData?.chatMessages]);

  // Envio de comandos para a YouTube IFrame Player API
  const sendPlayerCommand = useCallback((func: string, args: unknown[] = []) => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({
        event: 'command',
        func,
        args,
      }),
      '*'
    );
  }, []);

  // Escuta eventos do YouTube IFrame API (estado de play/pause/mute)
  useEffect(() => {
    const handleYoutubeMessage = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      try {
        const data = JSON.parse(event.data);
        if (data.event === 'onReady') {
          setPlayerReady(true);
          if (pendingVoiceSeekRef.current !== null) {
            const target = pendingVoiceSeekRef.current;
            pendingVoiceSeekRef.current = null;
            sendPlayerCommand('seekTo', [target, true]);
            sendPlayerCommand('playVideo');
          }
        } else if (data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.playerState === 'number') {
            if (data.info.playerState === 1) {
              setIsPlaying(true);
              setPlaybackConfirmed(true);
            } else if (data.info.playerState === 3) {
              setIsPlaying(true);
            } else if (data.info.playerState === 2 || data.info.playerState === 0) {
              setIsPlaying(false);
            }
          }
          if (typeof data.info.muted === 'boolean') {
            setIsMuted(data.info.muted);
          }
          if (typeof data.info.volume === 'number') {
            setVolume(data.info.volume);
          }
          if (typeof data.info.currentTime === 'number') {
            setVideoCurrentTime(Math.floor(data.info.currentTime));
            if (data.info.currentTime > 0) {
              setPlaybackConfirmed(true);
            }
          }
        }
      } catch {
        // Ignora mensagens de outros scripts
      }
    };

    window.addEventListener('message', handleYoutubeMessage);
    return () => window.removeEventListener('message', handleYoutubeMessage);
  }, [sendPlayerCommand]);

  // Ticker local suave de 1s quando em reprodução para sincronizar VIDEO_TIME_AUTO mesmo entre eventos infoDelivery
  useEffect(() => {
    if (!isPlaying || !playerReady) return;
    const timer = setInterval(() => {
      setVideoCurrentTime((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isPlaying, playerReady]);

  const handleIframeLoad = () => {
    setPlayerReady(true);
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.postMessage(
        JSON.stringify({
          event: 'listening',
          id: 'searchy-live-player',
          channel: 'widget',
        }),
        '*'
      );
      if (pendingVoiceSeekRef.current !== null) {
        const target = pendingVoiceSeekRef.current;
        pendingVoiceSeekRef.current = null;
        sendPlayerCommand('seekTo', [target, true]);
      }
      sendPlayerCommand('playVideo');
    }
  };

  const handleActivatePlayer = () => {
    setPlayerActivated(true);
    setIsPlaying(true);
    setIsMuted(false);
  };

  // Se cliente abriu via Deep Link com cena específica em modo VIDEO_TIME_AUTO, posiciona o vídeo nessa cena
  useEffect(() => {
    if (
      !playerReady ||
      appliedDeepLinkSeekRef.current ||
      !liveData?.enrichedStoryboard?.length ||
      (!deepLinkedSceneId && !deepLinkedProductSlug)
    ) {
      return;
    }
    const targetScene = deepLinkedSceneId
      ? liveData.enrichedStoryboard.find((s) => s.id === deepLinkedSceneId)
      : liveData.enrichedStoryboard.find((s) => s.productSlug === deepLinkedProductSlug);
    if (targetScene && liveData.playbackMode === 'VIDEO_TIME_AUTO') {
      appliedDeepLinkSeekRef.current = true;
      setVideoCurrentTime(targetScene.startSeconds);
      sendPlayerCommand('seekTo', [targetScene.startSeconds, true]);
    }
  }, [playerReady, liveData, deepLinkedSceneId, deepLinkedProductSlug, sendPlayerCommand]);

  const handleTogglePlay = () => {
    if (!playerActivated) {
      handleActivatePlayer();
      return;
    }
    if (isPlaying) {
      sendPlayerCommand('pauseVideo');
      setIsPlaying(false);
    } else {
      sendPlayerCommand('playVideo');
      setIsPlaying(true);
    }
  };

  const handleUnmuteAndPlay = () => {
    if (!playerActivated) {
      handleActivatePlayer();
      return;
    }
    sendPlayerCommand('unMute');
    const targetVol = isDuckedRef.current ? 18 : volume > 0 ? volume : 100;
    sendPlayerCommand('setVolume', [targetVol]);
    sendPlayerCommand('playVideo');
    setIsMuted(false);
    setIsPlaying(true);
    if (volume === 0) setVolume(100);
  };

  const handleToggleMute = () => {
    if (isMuted) {
      handleUnmuteAndPlay();
    } else {
      sendPlayerCommand('mute');
      setIsMuted(true);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const nextVol = Number(e.target.value);
    setVolume(nextVol);
    sendPlayerCommand('setVolume', [nextVol]);
    if (nextVol > 0 && isMuted) {
      sendPlayerCommand('unMute');
      setIsMuted(false);
    } else if (nextVol === 0 && !isMuted) {
      sendPlayerCommand('mute');
      setIsMuted(true);
    }
  };

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const handleVoiceAutoDuck = useCallback(
    (duckActive: boolean) => {
      if (duckActive === isDuckedRef.current) return;
      if (duckActive) {
        isDuckedRef.current = true;
        preDuckVolumeRef.current = volumeRef.current > 20 ? volumeRef.current : 100;
        if (!isMutedRef.current) {
          sendPlayerCommand('setVolume', [18]);
        }
      } else {
        isDuckedRef.current = false;
        if (!isMutedRef.current) {
          sendPlayerCommand('setVolume', [preDuckVolumeRef.current || 100]);
        }
      }
    },
    [sendPlayerCommand]
  );

  const handleVoiceSyncVideo = useCallback(
    (targetSeconds: number, shouldPlay: boolean) => {
      const safeSec = Math.max(0, Math.floor(targetSeconds));
      setVideoCurrentTime(safeSec);
      if (!playerActivated) {
        pendingVoiceSeekRef.current = safeSec;
        if (shouldPlay) {
          setPlayerActivated(true);
          setIsPlaying(true);
        }
        return;
      }
      sendPlayerCommand('seekTo', [safeSec, true]);
      if (shouldPlay) {
        sendPlayerCommand('playVideo');
        setIsPlaying(true);
      }
    },
    [playerActivated, sendPlayerCommand]
  );

  const handleSyncToLiveEdge = () => {
    if (!playerActivated) {
      handleActivatePlayer();
      return;
    }
    sendPlayerCommand('seekTo', [999999, true]);
    sendPlayerCommand('playVideo');
    setIsPlaying(true);
  };

  // Controle de Tela Cheia (suporta Fullscreen API nativa + fallback CSS para iOS Safari)
  useEffect(() => {
    const onFsChange = () => {
      const active = Boolean(document.fullscreenElement);
      setIsFullscreen(active);
      if (!active) setCssFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const exitFullscreenIfActive = useCallback(async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
    }
    setIsFullscreen(false);
    setCssFullscreen(false);
  }, []);

  const handleToggleFullscreen = async () => {
    const container = playerContainerRef.current;
    if (!container) return;

    if (document.fullscreenElement || cssFullscreen) {
      await exitFullscreenIfActive();
      return;
    }

    if (container.requestFullscreen) {
      try {
        await container.requestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {
        // Fallback CSS caso o navegador mobile bloqueie requestFullscreen em containers div
      }
    }
    setCssFullscreen(true);
    setIsFullscreen(true);
  };

  const handleQuickAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAuthError('');
    const res = await login(adminEmail, adminPassword);
    if (!res.ok) {
      setAdminAuthError(res.error || 'Credenciais inválidas.');
    }
  };

  const handleSaveQuickLiveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigFeedback('');
    try {
      const res = await authFetch('/api/v1/admin/live/session', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: configTitleInput,
          youtubeUrl: configUrlInput,
          status: configStatusInput,
          flashDiscountPercent: configDiscountInput,
          pinnedMessage: configPinnedInput,
        }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        setLiveData(json.data);
        setConfigFeedback('Transmissão atualizada em tempo real para todos os espectadores!');
        setTimeout(() => {
          setShowConfigModal(false);
          setConfigFeedback('');
        }, 1200);
      } else {
        setConfigFeedback(json.error?.message || 'Erro ao salvar configurações.');
      }
    } catch {
      setConfigFeedback('Erro de conexão ao salvar configurações.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleQuickResetDemo = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/reset-demo', {
        method: 'POST',
      });
      const json = await res.json();
      if (json.success && json.data) {
        setLiveData(json.data);
        setConfigFeedback('Chat de demonstração limpo e contadores zerados!');
      }
    } catch {
      setConfigFeedback('Erro ao limpar chat.');
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim()) return;

    const author = userName.trim() || 'Cliente Searchy';
    const text = chatMessage.trim();
    setChatMessage('');
    setIsSendingChat(true);

    try {
      await fetch('/api/v1/live/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userName: author, message: text, isHost: false }),
      });
    } catch (err) {
      console.error('Erro ao enviar mensagem:', err);
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleSendReaction = async (icon: string = '❤️') => {
    const id = Date.now() + Math.random();
    const left = 20 + Math.random() * 60;
    setFloatingIcons((prev) => [...prev, { id, icon, left }]);

    setTimeout(() => {
      setFloatingIcons((prev) => prev.filter((item) => item.id !== id));
    }, 2000);

    try {
      fetch('/api/v1/live/react', { method: 'POST' });
    } catch {
      // Silencioso
    }
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const storyboardScenes = liveData?.enrichedStoryboard || [];
  const isVideoTimeAuto =
    liveData?.playbackMode === 'VIDEO_TIME_AUTO' && storyboardScenes.length > 0;

  const matchedVideoScene = isVideoTimeAuto
    ? resolveSceneForElapsedSeconds(storyboardScenes, videoCurrentTime)
    : storyboardScenes.find((s) => s.id === liveData?.activeSceneId) || null;

  const activeProduct: LiveActiveProduct | null = (() => {
    if (isVideoTimeAuto) {
      if (!matchedVideoScene) return null;
      const savingsCents = Math.max(
        0,
        matchedVideoScene.originalPriceCents - matchedVideoScene.livePriceCents
      );
      return {
        id: matchedVideoScene.productId,
        name: matchedVideoScene.productName,
        slug: matchedVideoScene.productSlug,
        categoryName: matchedVideoScene.categoryName,
        categorySlug: '',
        description: '',
        originalPriceCents: matchedVideoScene.originalPriceCents,
        originalPriceFormatted: matchedVideoScene.originalPriceFormatted,
        livePriceCents: matchedVideoScene.livePriceCents,
        livePriceFormatted: matchedVideoScene.livePriceFormatted,
        discountPercent: matchedVideoScene.discountPercent,
        savingsCents,
        savingsFormatted: formatBRL(savingsCents),
        primaryImage: matchedVideoScene.primaryImage,
        images: [matchedVideoScene.primaryImage],
        variants: matchedVideoScene.variants,
      };
    }
    return liveData?.activeProduct || null;
  })();

  const effectivePinnedMessage =
    (isVideoTimeAuto && matchedVideoScene?.pinnedMessage) || liveData?.pinnedMessage || '';

  useEffect(() => {
    if (!activeProduct || activeProduct.variants.length === 0) return;
    setSelectedVariantId((prev) => {
      if (prev && activeProduct.variants.some((v) => v.id === prev && v.isAvailable)) {
        return prev;
      }
      const firstAvail =
        activeProduct.variants.find((v) => v.isAvailable) || activeProduct.variants[0];
      return firstAvail ? firstAvail.id : null;
    });
  }, [activeProduct?.id]);

  const selectedVariant =
    activeProduct?.variants.find((v) => v.id === selectedVariantId) ||
    activeProduct?.variants[0];

  const handleCopyProductDirectLink = () => {
    if (!activeProduct) return;
    const url = buildLiveDirectLink({
      origin: typeof window !== 'undefined' ? window.location.origin : '',
      productSlug: activeProduct.slug,
      sceneId: matchedVideoScene?.id,
    });
    navigator.clipboard.writeText(url).catch(() => {});
    setCopiedProductLink(true);
    setTimeout(() => setCopiedProductLink(false), 2500);
  };

  const whatsappDigits = String(storeSettings?.contact?.whatsapp || '').replace(/\D/g, '');
  const formattedWaNumber = whatsappDigits
    ? whatsappDigits.startsWith('55')
      ? whatsappDigits
      : `55${whatsappDigits}`
    : '';
  const whatsappDirectHref =
    formattedWaNumber && activeProduct
      ? `https://wa.me/${formattedWaNumber}?text=${encodeURIComponent(
          `Olá equipe Searchy! Estou assistindo à Live e quero saber mais sobre "${activeProduct.name}" (${activeProduct.livePriceFormatted}).`
        )}`
      : formattedWaNumber
      ? `https://wa.me/${formattedWaNumber}?text=${encodeURIComponent(
          'Olá equipe Searchy! Estou assistindo à Live e gostaria de atendimento.'
        )}`
      : '';

  const handleAddToCartLive = () => {
    if (!activeProduct || !selectedVariant) return;

    const item: CartItem = {
      variantId: selectedVariant.id,
      productName: activeProduct.name,
      variantSku: selectedVariant.sku,
      colorName: selectedVariant.colorName,
      colorHex: selectedVariant.colorHex,
      size: selectedVariant.size,
      imageUrl: activeProduct.primaryImage,
      unitPriceCents: activeProduct.livePriceCents,
      quantity: 1,
      maxStock: selectedVariant.availableStock || 10,
      fromLive: true,
      liveSceneId: matchedVideoScene?.id || liveData?.activeSceneId || null,
    };

    onAddToCart(item);
    setAddedSuccess(true);
    setTimeout(() => setAddedSuccess(false), 2500);
  };

  const handleBuyNowLive = async () => {
    if (!activeProduct || !selectedVariant) return;

    const item: CartItem = {
      variantId: selectedVariant.id,
      productName: activeProduct.name,
      variantSku: selectedVariant.sku,
      colorName: selectedVariant.colorName,
      colorHex: selectedVariant.colorHex,
      size: selectedVariant.size,
      imageUrl: activeProduct.primaryImage,
      unitPriceCents: activeProduct.livePriceCents,
      quantity: 1,
      maxStock: selectedVariant.availableStock || 10,
      fromLive: true,
      liveSceneId: matchedVideoScene?.id || liveData?.activeSceneId || null,
    };

    await exitFullscreenIfActive();
    onBuyNow(item);
  };

  const handleOpenProductFromLive = async (slug: string) => {
    await exitFullscreenIfActive();
    onOpenProduct(slug);
  };

  const handleOpenCartFromLive = async () => {
    await exitFullscreenIfActive();
    onOpenCart();
  };

  const handleCloseLive = async () => {
    await exitFullscreenIfActive();
    onClose();
  };

  const isLive = liveData?.status === 'LIVE';
  const resolvedVideoId = parseYoutubeIdClient(
    liveData?.youtubeVideoId || liveData?.youtubeUrl
  );
  const originParam =
    typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';

  return (
    <div
      ref={playerContainerRef}
      className={`bg-zinc-950 text-white flex flex-col selection:bg-rose-500 selection:text-white ${
        cssFullscreen
          ? 'fixed inset-0 z-50 w-screen h-screen overflow-hidden'
          : isFullscreen
          ? 'w-screen h-screen overflow-hidden'
          : 'min-h-screen'
      }`}
    >
      <header className="sticky top-0 z-40 bg-zinc-900/95 backdrop-blur-md border-b border-zinc-800 px-3 sm:px-6 py-2 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={handleCloseLive}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors flex items-center gap-1 text-xs font-bold uppercase tracking-wider cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Voltar à Loja</span>
          </button>

          <div className="h-4 w-px bg-zinc-700" />

          <div className="flex items-center gap-2">
            {isLive ? (
              <span className="flex items-center gap-1.5 px-2 py-0.5 bg-rose-600 text-white font-black text-[10px] uppercase tracking-widest rounded-xs animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                AO VIVO
              </span>
            ) : (
              <span className="px-2 py-0.5 bg-zinc-800 text-zinc-400 font-bold text-[10px] uppercase tracking-widest rounded-xs">
                {liveData?.status === 'UPCOMING' ? 'EM BREVE' : 'GRAVAÇÃO / REPLAY'}
              </span>
            )}

            <span className="text-xs font-bold text-zinc-200 truncate max-w-[120px] sm:max-w-md">
              {liveData?.title || 'Live Commerce • Searchy by Edson Grubert'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setShowConfigModal((prev) => !prev)}
            className="px-2.5 py-1 bg-zinc-800 hover:bg-rose-600 text-zinc-200 hover:text-white border border-zinc-700 rounded-xs text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Configurar link do YouTube / OBS da transmissão"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Configurar Link Ao Vivo</span>
          </button>

          <div
            className="hidden md:flex items-center gap-1.5 px-2 py-1 rounded-xs text-[11px] font-mono border border-zinc-800 bg-zinc-900/80"
            title={
              sseConnected
                ? 'Sincronização em tempo real ativa'
                : 'Reconectando sincronização em tempo real...'
            }
          >
            {sseConnected ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-400" />
                <span className="text-zinc-400">Sync Ativo</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3 h-3 text-amber-400 animate-spin" />
                <span className="text-amber-400">Reconectando...</span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 bg-zinc-800/80 px-2.5 py-1 rounded-xs text-xs font-mono text-zinc-300 border border-zinc-700/60">
            <Users className="w-3.5 h-3.5 text-rose-400" />
            <span>{liveData?.viewerCount ?? 1}</span>
          </div>

          <button
            onClick={handleShare}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors relative cursor-pointer"
            title="Compartilhar Link da Live"
          >
            <Share2 className="w-4 h-4" />
            {copiedLink && (
              <span className="absolute -bottom-7 right-0 bg-zinc-800 text-[10px] text-emerald-400 font-mono px-2 py-0.5 rounded-xs whitespace-nowrap border border-zinc-700">
                Link Copiado!
              </span>
            )}
          </button>

          <button
            onClick={handleOpenCartFromLive}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors relative flex items-center gap-1 cursor-pointer"
            title="Abrir Sacola"
          >
            <ShoppingBag className="w-4 h-4" />
            {cartCount > 0 && (
              <span className="w-4 h-4 bg-rose-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Gaveta Rápida para o Administrador Colar o Link do OBS / YouTube Direto na Live */}
      {showConfigModal && (
        <div className="bg-zinc-900 border-b-2 border-rose-600 px-4 py-4 shadow-2xl">
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-500 animate-pulse" />
                <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                  Configuração Rápida da Transmissão (YouTube / OBS Studio)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!isStaff ? (
              <form
                onSubmit={handleQuickAdminLogin}
                className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
              >
                <div className="flex-1">
                  <label className="block text-[11px] text-zinc-400 mb-1">
                    E-mail do Administrador (para liberar edição do link):
                  </label>
                  <input
                    type="email"
                    required
                    value={adminEmail}
                    onChange={(e) => setAdminEmail(e.target.value)}
                    placeholder="Seu e-mail de proprietário/admin"
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-700 rounded-xs text-white"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-[11px] text-zinc-400 mb-1">Senha:</label>
                  <input
                    type="password"
                    required
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Sua senha"
                    className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-700 rounded-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold uppercase rounded-xs cursor-pointer"
                >
                  Entrar como Admin
                </button>
                {adminAuthError && (
                  <p className="text-xs text-rose-400 font-bold">{adminAuthError}</p>
                )}
              </form>
            ) : (
              <form onSubmit={handleSaveQuickLiveConfig} className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6">
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      Cole aqui o Link ou ID do YouTube (OBS / Live Não Listada / Vídeo):
                    </label>
                    <input
                      type="text"
                      value={configUrlInput}
                      onChange={(e) => setConfigUrlInput(e.target.value)}
                      placeholder="Ex: https://youtube.com/live/SEU_ID ou https://youtu.be/SEU_ID"
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-rose-500/70 rounded-xs text-white font-mono focus:outline-none focus:border-rose-400"
                    />
                    <span className="text-[11px] text-zinc-400 mt-1 block">
                      ID extraído automaticamente:{' '}
                      <strong className="text-emerald-400 font-mono">
                        {parseYoutubeIdClient(configUrlInput)}
                      </strong>
                    </span>
                  </div>

                  <div className="md:col-span-4">
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      Título da Live:
                    </label>
                    <input
                      type="text"
                      value={configTitleInput}
                      onChange={(e) => setConfigTitleInput(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-zinc-950 border border-zinc-700 rounded-xs text-white"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      Status:
                    </label>
                    <select
                      value={configStatusInput}
                      onChange={(e) =>
                        setConfigStatusInput(e.target.value as 'LIVE' | 'UPCOMING' | 'ENDED')
                      }
                      className="w-full px-2.5 py-2 text-xs bg-zinc-950 border border-zinc-700 rounded-xs text-white font-bold"
                    >
                      <option value="LIVE">🔴 AO VIVO</option>
                      <option value="UPCOMING">🕒 EM BREVE</option>
                      <option value="ENDED">⏹️ ENCERRADA</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleQuickResetDemo}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-amber-300 border border-zinc-700 text-[11px] font-bold rounded-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Limpar Chat de Demonstração</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {configFeedback && (
                      <span className="text-xs text-emerald-400 font-bold">
                        {configFeedback}
                      </span>
                    )}
                    <button
                      type="submit"
                      disabled={savingConfig}
                      className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider rounded-xs shadow-lg cursor-pointer"
                    >
                      {savingConfig ? 'Salvando...' : 'Salvar e Atualizar Live Agora'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {effectivePinnedMessage && (
        <div className="bg-gradient-to-r from-rose-950 via-zinc-900 to-rose-950 border-b border-rose-900/50 px-4 py-1.5 text-center text-xs font-medium text-rose-200 flex items-center justify-center gap-2 shadow-xs">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">{effectivePinnedMessage}</span>
        </div>
      )}

      <main
        className={
          isFullscreen
            ? 'flex-1 w-full min-h-0 p-2 sm:p-3 flex flex-col lg:flex-row gap-3 overflow-hidden'
            : 'flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 pb-12'
        }
      >
        <div
          className={
            isFullscreen
              ? 'lg:flex-1 flex flex-col gap-2 shrink-0 lg:shrink lg:min-h-0'
              : 'lg:col-span-7 flex flex-col gap-3'
          }
        >
          {/* Janela do Player 100% Blindada e Controlada pelo Searchy */}
          <div
            className={`relative bg-black rounded-xs overflow-hidden border border-zinc-800 shadow-xl flex flex-col justify-between select-none ${
              isFullscreen
                ? 'aspect-video w-full lg:aspect-auto lg:flex-1 lg:min-h-0'
                : 'aspect-video w-full'
            }`}
          >
            {/* Player YouTube com capa sob clique (evita bloqueio anti-bot por autoplay em loop) e opção de destravar */}
            <div className="relative flex-1 w-full h-full overflow-hidden">
              {!playerActivated ? (
                <div className="relative w-full h-full bg-zinc-950 flex items-center justify-center">
                  <img
                    src={`https://i.ytimg.com/vi/${resolvedVideoId}/hqdefault.jpg`}
                    alt={liveData?.title || 'Capa da Live Searchy'}
                    className="w-full h-full object-cover opacity-65"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/50" />
                  <button
                    type="button"
                    onClick={handleActivatePlayer}
                    className="relative z-20 px-5 py-3 bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-black uppercase tracking-wider rounded-xs shadow-2xl border border-rose-400/50 flex items-center gap-2.5 transition-transform active:scale-95 cursor-pointer"
                  >
                    <Play className="w-5 h-5 fill-white" />
                    <span>Assistir Live</span>
                  </button>
                </div>
              ) : (
                <>
                  <iframe
                    key={`${resolvedVideoId}-${playerUnlocked ? 'open' : 'shield'}`}
                    ref={iframeRef}
                    onLoad={handleIframeLoad}
                    src={`https://www.youtube.com/embed/${resolvedVideoId}?autoplay=1&mute=0&playsinline=1&controls=${playerUnlocked ? 1 : 0}&rel=0&modestbranding=1&iv_load_policy=3&disablekb=${playerUnlocked ? 0 : 1}&fs=0&enablejsapi=1&origin=${originParam}`}
                    title="Transmissão ao Vivo Searchy"
                    className={`w-full h-full border-0 ${playerUnlocked ? '' : 'pointer-events-none select-none'}`}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    tabIndex={playerUnlocked ? 0 : -1}
                  />

                  {/* Camada de Interação Proprietária Searchy (removida quando usuário clica em Destravar Player) */}
                  {!playerUnlocked && (
                    <div
                      className="absolute inset-0 z-10 cursor-pointer"
                      onClick={() => {
                        if (isMuted) {
                          handleUnmuteAndPlay();
                        } else {
                          handleTogglePlay();
                        }
                      }}
                      onContextMenu={(e) => e.preventDefault()}
                      title={isPlaying ? 'Clique para pausar' : 'Clique para reproduzir'}
                    />
                  )}

                  {/* Botão Central para Ativar o Áudio — só aparece quando o vídeo já confirmou reprodução e está mudo */}
                  {isMuted && playbackConfirmed && !playerUnlocked && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
                      <button
                        type="button"
                        onClick={handleUnmuteAndPlay}
                        className="pointer-events-auto px-4 py-2.5 bg-rose-600/95 hover:bg-rose-500 text-white text-xs sm:text-sm font-black uppercase tracking-wider rounded-xs shadow-2xl border border-rose-400/50 flex items-center gap-2 transition-transform active:scale-95 cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                        <span>Toque para Ativar o Som</span>
                      </button>
                    </div>
                  )}

                  {/* Indicador Central quando Pausado (somente após reprodução confirmada e no modo blindado) */}
                  {!isPlaying && playbackConfirmed && !isMuted && !playerUnlocked && (
                    <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-auto bg-zinc-950/90 backdrop-blur-md">
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        className="px-5 py-3 bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-black uppercase tracking-wider rounded-xs shadow-2xl border border-rose-400/40 flex items-center gap-2 transition-all cursor-pointer"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        <span>Continuar Assistindo à Live</span>
                      </button>
                    </div>
                  )}
                </>
              )}

              {/* Reações Flutuantes sobre o Vídeo */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden z-20">
                {floatingIcons.map((item) => (
                  <div
                    key={item.id}
                    className="absolute bottom-4 text-2xl transition-all duration-1000 ease-out animate-bounce"
                    style={{ left: `${item.left}%` }}
                  >
                    {item.icon}
                  </div>
                ))}
              </div>

              {/* Badge Superior de Oferta Ativa */}
              {activeProduct && (
                <div className="absolute top-3 left-3 z-20 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xs border border-rose-500/50 flex items-center gap-1.5 text-[11px] font-bold text-rose-400 pointer-events-none">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  <span>OFERTA ATIVA: {activeProduct.name}</span>
                </div>
              )}
            </div>

            {/* Barra de Controles Proprietários Searchy (100% Nossa Interface) */}
            <div className="relative z-30 bg-zinc-950 px-3 py-2 flex items-center justify-between gap-2 border-t border-zinc-800">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="p-1.5 bg-zinc-800 hover:bg-rose-600 text-white rounded-xs transition-colors cursor-pointer"
                  title={isPlaying ? 'Pausar transmissão' : 'Reproduzir transmissão'}
                >
                  {isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4 fill-white" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleMute}
                  className={`px-2.5 py-1.5 rounded-xs text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isMuted
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                  }`}
                  title={isMuted ? 'Ativar som' : 'Silenciar'}
                >
                  {isMuted ? (
                    <>
                      <VolumeX className="w-4 h-4" />
                      <span>Ativar Som</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4 text-emerald-400" />
                      <span className="hidden sm:inline">Som Ativo</span>
                    </>
                  )}
                </button>

                <input
                  type="range"
                  min={0}
                  max={100}
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="hidden sm:block w-20 accent-rose-500 cursor-pointer h-1 bg-zinc-700 rounded-lg"
                  title={`Volume: ${isMuted ? 0 : volume}%`}
                />

                <button
                  type="button"
                  onClick={handleSyncToLiveEdge}
                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-[10px] font-bold uppercase tracking-wider text-rose-400 rounded-xs border border-zinc-700 flex items-center gap-1 cursor-pointer"
                  title="Sincronizar com o tempo real da transmissão"
                >
                  <Radio className="w-3 h-3 text-rose-500" />
                  <span>Ao Vivo</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!playerActivated) setPlayerActivated(true);
                    setPlayerUnlocked((prev) => !prev);
                  }}
                  className={`flex items-center gap-1 px-2 py-1 rounded-xs text-[10px] font-mono border transition-colors cursor-pointer ${
                    playerUnlocked
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 hover:bg-amber-500/30'
                      : 'bg-zinc-900 border-zinc-800 text-emerald-400 hover:bg-zinc-800'
                  }`}
                  title={
                    playerUnlocked
                      ? 'Voltar para o modo protegido do player'
                      : 'Destravar player caso o YouTube peça confirmação ou controles nativos'
                  }
                >
                  {playerUnlocked ? (
                    <>
                      <Unlock className="w-3 h-3" />
                      <span className="hidden sm:inline">Player Destravado</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3 h-3" />
                      <span className="hidden sm:inline">Destravar Player</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="px-2.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xs text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                  title={
                    isFullscreen
                      ? 'Sair da Tela Cheia da Loja'
                      : 'Expandir Janela Searchy (sem abrir YouTube)'
                  }
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-4 h-4" />
                      <span className="hidden sm:inline">Reduzir</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-4 h-4" />
                      <span className="hidden sm:inline">Tela Cheia</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          <LiveVoiceListenerBar
            voiceNarration={liveData?.voiceNarration}
            viewerName={userName}
            currentVideoSeconds={videoCurrentTime}
            onSyncVideoSeconds={handleVoiceSyncVideo}
            onAutoDuckChange={handleVoiceAutoDuck}
          />

          <div className="bg-zinc-900 border border-zinc-800 p-2.5 rounded-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 hidden sm:inline">Reações da Live:</span>
              <button
                onClick={() => handleSendReaction('❤️')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-rose-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90 cursor-pointer"
              >
                <Heart className="w-4 h-4 fill-rose-500" />
                <span className="hidden sm:inline">Amei</span>
              </button>
              <button
                onClick={() => handleSendReaction('🔥')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-amber-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90 cursor-pointer"
              >
                <Flame className="w-4 h-4 fill-amber-500" />
                <span className="hidden sm:inline">Fogo</span>
              </button>
              <button
                onClick={() => handleSendReaction('👗')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-purple-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90 cursor-pointer"
              >
                <span>👗</span>
                <span className="hidden sm:inline">Quero</span>
              </button>
              <button
                onClick={() => handleSendReaction('👏')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-emerald-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90 cursor-pointer"
              >
                <span>👏</span>
                <span className="hidden sm:inline">Perfeito</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-zinc-400 font-mono">
              <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
              <span>{liveData?.likeCount ?? 0} curtidas</span>
            </div>
          </div>

          {!isFullscreen && isVideoTimeAuto && storyboardScenes.length > 0 && (
            <div className="bg-zinc-900 border border-zinc-800 p-3 rounded-xs space-y-2">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  Capítulos & Ofertas desta Apresentação (toque para pular)
                </span>
                <span className="font-mono text-amber-300">
                  {formatSecondsToMMSS(videoCurrentTime)}
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {storyboardScenes.map((scene) => {
                  const isCurrent = matchedVideoScene?.id === scene.id;
                  return (
                    <button
                      key={scene.id}
                      type="button"
                      onClick={() => {
                        setVideoCurrentTime(scene.startSeconds);
                        sendPlayerCommand('seekTo', [scene.startSeconds, true]);
                        sendPlayerCommand('playVideo');
                        setIsPlaying(true);
                      }}
                      className={`px-2.5 py-1.5 rounded-xs border text-left shrink-0 transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-rose-600/20 border-rose-500 text-white'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      <span className="text-[10px] font-mono text-amber-400 block">
                        {formatSecondsToMMSS(scene.startSeconds)}
                        {scene.endSeconds ? `–${formatSecondsToMMSS(scene.endSeconds)}` : ''}
                      </span>
                      <span className="text-[11px] font-bold whitespace-nowrap block">
                        {scene.productName.slice(0, 22)}
                      </span>
                      <span className="text-[10px] font-mono text-rose-400">
                        {scene.livePriceFormatted}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!isFullscreen && (
            <div className="bg-zinc-900/60 border border-zinc-800 p-3.5 rounded-xs text-xs text-zinc-300">
              <h2 className="font-bold text-sm text-zinc-100 mb-1">
                {liveData?.title || 'Live Commerce Exclusiva Searchy'}
              </h2>
              <p className="text-zinc-400 leading-relaxed">
                {liveData?.description ||
                  'Apresentação autoral by Edson Grubert com tecidos premium em linho e alfaiataria. Compras realizadas durante a transmissão contam com condições especiais em tempo real.'}
              </p>
            </div>
          )}
        </div>

        <div
          className={
            isFullscreen
              ? 'flex-1 lg:flex-none lg:w-[400px] xl:w-[430px] shrink-0 flex flex-col gap-3 min-h-0 overflow-y-auto pr-0.5'
              : 'lg:col-span-5 flex flex-col gap-4'
          }
        >
          {loading ? (
            <div className="bg-zinc-900/80 border border-zinc-800 p-6 text-center rounded-xs text-zinc-400">
              <div className="w-6 h-6 border-2 border-rose-500 border-t-transparent animate-spin rounded-full mx-auto mb-2" />
              <p className="text-xs font-mono">Sincronizando transmissão...</p>
            </div>
          ) : activeProduct ? (
            <div className="bg-zinc-900 border-2 border-rose-500 rounded-xs p-3.5 sm:p-4 shadow-2xl relative overflow-hidden transition-all duration-300 shrink-0">
              <div className="flex items-center justify-between mb-3 border-b border-zinc-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                  <span className="text-xs font-black uppercase tracking-wider text-rose-400">
                    OFERTA NO AR AGORA
                  </span>
                </div>
                {activeProduct.discountPercent > 0 && (
                  <span className="px-2 py-0.5 bg-rose-600 text-white text-[11px] font-black uppercase rounded-xs">
                    {activeProduct.discountPercent}% OFF NA LIVE
                  </span>
                )}
              </div>

              <div className="flex gap-3 sm:gap-4">
                <img
                  src={activeProduct.primaryImage}
                  alt={activeProduct.name}
                  className="w-20 h-28 sm:w-28 sm:h-36 object-cover rounded-xs border border-zinc-700 bg-zinc-800 shrink-0 cursor-pointer"
                  onClick={() => handleOpenProductFromLive(activeProduct.slug)}
                />
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-mono">
                      {activeProduct.categoryName}
                    </span>
                    <h3
                      className="font-bold text-sm sm:text-base text-zinc-100 leading-tight cursor-pointer hover:text-rose-400 transition-colors"
                      onClick={() => handleOpenProductFromLive(activeProduct.slug)}
                    >
                      {activeProduct.name}
                    </h3>

                    <div className="mt-2 flex items-baseline gap-2">
                      <span className="text-lg sm:text-xl font-black text-rose-400 font-mono">
                        {activeProduct.livePriceFormatted}
                      </span>
                      {activeProduct.originalPriceCents > activeProduct.livePriceCents && (
                        <span className="text-xs text-zinc-500 line-through font-mono">
                          {activeProduct.originalPriceFormatted}
                        </span>
                      )}
                    </div>
                    {activeProduct.savingsCents > 0 && (
                      <span className="text-[11px] text-emerald-400 font-medium block mt-0.5">
                        Você economiza {activeProduct.savingsFormatted} nesta live!
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => handleOpenProductFromLive(activeProduct.slug)}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200 underline mt-1 flex items-center gap-1 cursor-pointer"
                  >
                    <span>Ver fotos e tabela de medidas</span>
                    <ChevronRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {activeProduct.variants.length > 0 && (
                <div className="mt-3.5 pt-3 border-t border-zinc-800">
                  <div className="flex justify-between items-center text-xs mb-1.5">
                    <span className="text-zinc-300 font-medium">Selecione seu Tamanho:</span>
                    {selectedVariant && (
                      <span className="text-zinc-400 text-[11px] font-mono">
                        Estoque:{' '}
                        <strong className="text-emerald-400">
                          {selectedVariant.availableStock} un.
                        </strong>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeProduct.variants.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setSelectedVariantId(v.id)}
                        disabled={!v.isAvailable}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xs border transition-all cursor-pointer ${
                          selectedVariantId === v.id
                            ? 'bg-rose-600 border-rose-500 text-white shadow-md'
                            : v.isAvailable
                            ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-600 line-through cursor-not-allowed'
                        }`}
                      >
                        {v.size} {v.colorName ? `(${v.colorName.slice(0, 10)})` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  onClick={handleAddToCartLive}
                  className="py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 text-xs font-bold uppercase tracking-wider rounded-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {addedSuccess ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span className="text-emerald-400">Adicionado!</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>+ Sacola</span>
                    </>
                  )}
                </button>

                <button
                  onClick={handleBuyNowLive}
                  className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider rounded-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-rose-900/30 cursor-pointer"
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>Comprar Agora</span>
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Compra protegida • Estoque real</span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyProductDirectLink}
                    className="px-2 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-xs flex items-center gap-1 cursor-pointer"
                    title="Copiar link direto desta peça na live"
                  >
                    {copiedProductLink ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedProductLink ? 'Copiado!' : 'Link Direct'}</span>
                  </button>
                  {whatsappDirectHref && (
                    <a
                      href={whatsappDirectHref}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-xs flex items-center gap-1 font-bold"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-zinc-900/80 border border-zinc-800 p-6 text-center rounded-xs text-zinc-400">
              <Tv className="w-10 h-10 mx-auto mb-2 text-zinc-600 animate-pulse" />
              <p className="text-xs font-bold text-zinc-200">
                Aguardando próximo produto no ar...
              </p>
              <p className="text-[11px] text-zinc-500 mt-1">
                A apresentadora exibirá as peças e ofertas relâmpago a qualquer momento!
              </p>
            </div>
          )}

          <div
            className={`bg-zinc-900 border border-zinc-800 rounded-xs flex flex-col shadow-md ${
              isFullscreen ? 'min-h-[220px] lg:flex-1' : 'h-72 sm:h-80'
            }`}
          >
            <div className="p-2.5 bg-zinc-800/80 border-b border-zinc-700/60 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-bold text-zinc-200">
                <span
                  className={`w-2 h-2 rounded-full ${
                    sseConnected ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'
                  }`}
                />
                <span>Chat com a Apresentadora</span>
              </div>
              <span className="text-[10px] font-mono text-zinc-400">
                {sseConnected ? 'Tempo Real' : 'Reconectando...'}
              </span>
            </div>

            <div
              ref={chatScrollRef}
              className="flex-1 p-3 overflow-y-auto space-y-2.5 text-xs divide-y divide-zinc-800/40"
            >
              {liveData?.chatMessages && liveData.chatMessages.length > 0 ? (
                liveData.chatMessages.map((msg) => (
                  <div key={msg.id} className="pt-1.5 first:pt-0 flex flex-col gap-0.5">
                    <div className="flex items-center gap-1.5">
                      {msg.isHost ? (
                        <span className="px-1.5 py-0.2 bg-rose-600 text-white text-[9px] font-black uppercase rounded-xs">
                          APRESENTADORA
                        </span>
                      ) : null}
                      <span
                        className={`font-bold text-[11px] ${
                          msg.isHost ? 'text-rose-300' : 'text-zinc-300'
                        }`}
                      >
                        {msg.userName}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {new Date(msg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-zinc-300 text-xs pl-0.5 leading-snug">{msg.message}</p>
                  </div>
                ))
              ) : (
                <div className="text-center text-zinc-500 py-10 text-xs">
                  Seja a primeira a mandar uma pergunta no chat!
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-2 bg-zinc-950/80 border-t border-zinc-800 space-y-1.5"
            >
              {!userName && (
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Seu nome (ex: Ana Paula)"
                  className="w-full px-2.5 py-1 text-xs bg-zinc-900 border border-zinc-700 rounded-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
              )}
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  placeholder="Pergunte sobre caimento, tamanhos ou tecidos..."
                  className="flex-1 px-3 py-1.5 text-xs bg-zinc-900 border border-zinc-700 rounded-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  disabled={isSendingChat || !chatMessage.trim()}
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xs text-xs font-bold transition-colors disabled:opacity-50 flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
};
