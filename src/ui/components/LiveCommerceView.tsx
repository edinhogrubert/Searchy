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
} from 'lucide-react';
import { LiveSessionData, CartItem, StoreSettings } from '../types.ts';

interface LiveCommerceViewProps {
  onClose: () => void;
  onAddToCart: (item: CartItem) => void;
  onBuyNow: (item: CartItem) => void;
  onOpenProduct: (slug: string) => void;
  storeSettings?: StoreSettings | null;
  cartCount: number;
  onOpenCart: () => void;
}

interface FloatingHeart {
  id: number;
  icon: string;
  left: number;
}

function parseYoutubeIdClient(urlOrId?: string): string {
  if (!urlOrId) return 'dQw4w9WgXcQ';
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
  cartCount,
  onOpenCart,
}) => {
  const [liveData, setLiveData] = useState<LiveSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [chatMessage, setChatMessage] = useState('');
  const [userName, setUserName] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [floatingIcons, setFloatingIcons] = useState<FloatingHeart[]>([]);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sseConnected, setSseConnected] = useState(true);

  // Estados do Player Proprietário Searchy (YouTube IFrame API via postMessage)
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [shieldActive, setShieldActive] = useState(true);
  const [playerReady, setPlayerReady] = useState(false);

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
        } else if (data.event === 'infoDelivery' && data.info) {
          if (typeof data.info.playerState === 'number') {
            // 1 = playing, 2 = paused, 3 = buffering
            if (data.info.playerState === 1 || data.info.playerState === 3) {
              setIsPlaying(true);
            } else if (data.info.playerState === 2) {
              setIsPlaying(false);
            }
          }
          if (typeof data.info.muted === 'boolean') {
            setIsMuted(data.info.muted);
          }
          if (typeof data.info.volume === 'number') {
            setVolume(data.info.volume);
          }
        }
      } catch {
        // Ignora mensagens de outros scripts
      }
    };

    window.addEventListener('message', handleYoutubeMessage);
    return () => window.removeEventListener('message', handleYoutubeMessage);
  }, []);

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
      sendPlayerCommand('playVideo');
    }
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      sendPlayerCommand('pauseVideo');
      setIsPlaying(false);
    } else {
      sendPlayerCommand('playVideo');
      setIsPlaying(true);
    }
  };

  const handleUnmuteAndPlay = () => {
    sendPlayerCommand('unMute');
    sendPlayerCommand('setVolume', [volume > 0 ? volume : 100]);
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

  const handleSyncToLiveEdge = () => {
    // Em lives ou vídeos, avança para a borda ao vivo e garante reprodução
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

  const handleToggleFullscreen = async () => {
    const container = playerContainerRef.current;
    if (!container) return;

    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
      setCssFullscreen(false);
      return;
    }

    if (cssFullscreen) {
      setCssFullscreen(false);
      setIsFullscreen(false);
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

  const activeProduct = liveData?.activeProduct;
  const selectedVariant =
    activeProduct?.variants.find((v) => v.id === selectedVariantId) ||
    activeProduct?.variants[0];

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
    };

    onAddToCart(item);
    setAddedSuccess(true);
    setTimeout(() => setAddedSuccess(false), 2500);
  };

  const handleBuyNowLive = () => {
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
    };

    onBuyNow(item);
  };

  const isLive = liveData?.status === 'LIVE';
  const resolvedVideoId = parseYoutubeIdClient(
    liveData?.youtubeVideoId || liveData?.youtubeUrl
  );
  const originParam =
    typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col selection:bg-rose-500 selection:text-white">
      <header className="sticky top-0 z-40 bg-zinc-900/90 backdrop-blur-md border-b border-zinc-800 px-3 sm:px-6 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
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

            <span className="text-xs font-bold text-zinc-200 truncate max-w-[140px] sm:max-w-md">
              {liveData?.title || 'Live Commerce • Searchy by Edson Grubert'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div
            className="hidden sm:flex items-center gap-1.5 px-2 py-1 rounded-xs text-[11px] font-mono border border-zinc-800 bg-zinc-900/80"
            title={
              sseConnected
                ? 'Sincronização em tempo real ativa'
                : 'Reconectando sincronização em tempo real...'
            }
          >
            {sseConnected ? (
              <>
                <Wifi className="w-3 h-3 text-emerald-400" />
                <span className="text-zinc-400">Ao Vivo Sync</span>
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
            onClick={onOpenCart}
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

      {liveData?.pinnedMessage && (
        <div className="bg-gradient-to-r from-rose-950 via-zinc-900 to-rose-950 border-b border-rose-900/50 px-4 py-1.5 text-center text-xs font-medium text-rose-200 flex items-center justify-center gap-2 shadow-xs">
          <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">{liveData.pinnedMessage}</span>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 pb-12">
        <div className="lg:col-span-7 flex flex-col gap-3">
          {/* Janela do Player Controlada pelo Searchy */}
          <div
            ref={playerContainerRef}
            className={`relative bg-black rounded-xs overflow-hidden border border-zinc-800 shadow-xl flex flex-col justify-between select-none ${
              cssFullscreen
                ? 'fixed inset-0 z-50 w-screen h-screen rounded-none border-0'
                : 'aspect-video w-full'
            }`}
          >
            <iframe
              key={resolvedVideoId}
              ref={iframeRef}
              onLoad={handleIframeLoad}
              src={`https://www.youtube-nocookie.com/embed/${resolvedVideoId}?autoplay=1&mute=1&playsinline=1&controls=0&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&enablejsapi=1&origin=${originParam}`}
              title="Transmissão ao Vivo Searchy"
              className="w-full h-full border-0 pointer-events-auto"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            />

            {/* Escudo Superior Permanente: Bloqueia cliques no título, avatar do canal e links superiores do YouTube */}
            <div
              className="absolute top-0 left-0 right-0 h-16 z-10 cursor-default"
              onClick={(e) => {
                e.stopPropagation();
                handleTogglePlay();
              }}
              onContextMenu={(e) => e.preventDefault()}
            />

            {/* Escudo Inferior Direito Permanente: Bloqueia clique na marca d'água "Watch on YouTube" */}
            <div
              className="absolute bottom-11 right-0 w-44 h-14 z-10 cursor-default"
              onClick={(e) => {
                e.stopPropagation();
                handleTogglePlay();
              }}
              onContextMenu={(e) => e.preventDefault()}
            />

            {/* Escudo Central Interativo: Mantém o usuário 100% dentro do Searchy e controla Play/Pause */}
            {shieldActive && (
              <div
                className="absolute inset-0 bottom-11 z-10 cursor-pointer"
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

            {/* Botão Central para Ativar o Áudio (resolve bloqueio de autoplay com som em mobile e desktop) */}
            {isMuted && playerReady && (
              <div className="absolute inset-0 bottom-11 z-20 flex items-center justify-center pointer-events-none">
                <button
                  type="button"
                  onClick={handleUnmuteAndPlay}
                  className="pointer-events-auto px-4 py-2.5 bg-rose-600/95 hover:bg-rose-500 text-white text-xs sm:text-sm font-black uppercase tracking-wider rounded-xs shadow-2xl border border-rose-400/50 flex items-center gap-2 transition-transform active:scale-95 cursor-pointer animate-bounce"
                >
                  <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>Toque para Ativar o Som da Live</span>
                </button>
              </div>
            )}

            {/* Indicador Central quando Pausado */}
            {!isPlaying && !isMuted && (
              <div className="absolute inset-0 bottom-11 z-20 flex items-center justify-center pointer-events-none bg-black/40 backdrop-blur-[1px]">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="pointer-events-auto px-5 py-3 bg-zinc-900/95 hover:bg-rose-600 text-white text-xs sm:text-sm font-black uppercase tracking-wider rounded-xs shadow-2xl border border-zinc-700 flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>Continuar Assistindo</span>
                </button>
              </div>
            )}

            {/* Reações Flutuantes sobre o Vídeo */}
            <div className="absolute inset-0 bottom-12 pointer-events-none overflow-hidden z-20">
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

            {/* Barra de Controles Proprietários Searchy */}
            <div className="relative z-30 bg-gradient-to-t from-black/95 via-zinc-950/90 to-transparent px-3 py-2 flex items-center justify-between gap-2 border-t border-zinc-800/80">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="p-1.5 bg-zinc-800/90 hover:bg-rose-600 text-white rounded-xs transition-colors cursor-pointer"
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
                  className={`px-2 py-1.5 rounded-xs text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                    isMuted
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200'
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
                  className="px-2 py-1 bg-zinc-800/90 hover:bg-zinc-700 text-[10px] font-bold uppercase tracking-wider text-rose-400 rounded-xs border border-zinc-700 flex items-center gap-1 cursor-pointer"
                  title="Sincronizar com o tempo real da transmissão"
                >
                  <Radio className="w-3 h-3 text-rose-500" />
                  <span>Sincronizar Ao Vivo</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShieldActive((prev) => !prev)}
                  className={`px-2 py-1 rounded-xs text-[10px] font-mono border flex items-center gap-1 cursor-pointer transition-colors ${
                    shieldActive
                      ? 'bg-zinc-900/90 border-zinc-700 text-emerald-400'
                      : 'bg-amber-950/80 border-amber-700 text-amber-300'
                  }`}
                  title={
                    shieldActive
                      ? 'Proteção ativa: cliques no vídeo não abrem o YouTube. Clique se precisar liberar toque nativo no player.'
                      : 'Toque nativo liberado no centro do player.'
                  }
                >
                  {shieldActive ? (
                    <>
                      <Lock className="w-3 h-3" />
                      <span className="hidden md:inline">Player Blindado</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3" />
                      <span className="hidden md:inline">Toque Nativo</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleToggleFullscreen}
                  className="p-1.5 bg-zinc-800/90 hover:bg-zinc-700 text-zinc-200 rounded-xs transition-colors cursor-pointer"
                  title={isFullscreen ? 'Sair da Tela Cheia' : 'Expandir para Tela Cheia'}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4" />
                  ) : (
                    <Maximize2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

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

          <div className="bg-zinc-900/60 border border-zinc-800 p-3.5 rounded-xs text-xs text-zinc-300">
            <h2 className="font-bold text-sm text-zinc-100 mb-1">
              {liveData?.title || 'Live Commerce Exclusiva Searchy'}
            </h2>
            <p className="text-zinc-400 leading-relaxed">
              {liveData?.description ||
                'Apresentação autoral by Edson Grubert com tecidos premium em linho e alfaiataria. Compras realizadas durante a transmissão contam com condições especiais em tempo real.'}
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 flex flex-col gap-4">
          {loading ? (
            <div className="bg-zinc-900/80 border border-zinc-800 p-6 text-center rounded-xs text-zinc-400">
              <div className="w-6 h-6 border-2 border-rose-500 border-t-transparent animate-spin rounded-full mx-auto mb-2" />
              <p className="text-xs font-mono">Sincronizando transmissão...</p>
            </div>
          ) : activeProduct ? (
            <div className="bg-zinc-900 border-2 border-rose-500 rounded-xs p-4 shadow-2xl relative overflow-hidden transition-all duration-300">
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
                  className="w-24 h-32 sm:w-28 sm:h-36 object-cover rounded-xs border border-zinc-700 bg-zinc-800 shrink-0 cursor-pointer"
                  onClick={() => onOpenProduct(activeProduct.slug)}
                />
                <div className="flex-1 flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] text-zinc-400 uppercase tracking-widest font-mono">
                      {activeProduct.categoryName}
                    </span>
                    <h3
                      className="font-bold text-sm sm:text-base text-zinc-100 leading-tight cursor-pointer hover:text-rose-400 transition-colors"
                      onClick={() => onOpenProduct(activeProduct.slug)}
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
                    onClick={() => onOpenProduct(activeProduct.slug)}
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

              <div className="mt-2.5 flex items-center justify-center gap-2 text-[10px] text-zinc-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Compra protegida • Estoque sincronizado em tempo real</span>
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

          <div className="bg-zinc-900 border border-zinc-800 rounded-xs flex flex-col h-72 sm:h-80 shadow-md">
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
