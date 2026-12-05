import React, { useState, useEffect, useRef } from 'react';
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
  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/v1/live/current')
      .then(res => res.json())
      .then(json => {
        if (json.success && json.data) {
          setLiveData(json.data);
          if (json.data.activeProduct?.variants?.length > 0) {
            setSelectedVariantId(json.data.activeProduct.variants[0].id);
          }
        }
      })
      .catch(err => console.error('Erro ao buscar live atual:', err))
      .finally(() => setLoading(false));

    const eventSource = new EventSource('/api/v1/live/stream');

    eventSource.onmessage = (event) => {
      try {
        const data: LiveSessionData = JSON.parse(event.data);
        setLiveData(data);
        if (data.activeProduct && data.activeProduct.variants.length > 0) {
          setSelectedVariantId(prev => {
            if (prev && data.activeProduct!.variants.some(v => v.id === prev)) {
              return prev;
            }
            const firstAvailable = data.activeProduct!.variants.find(v => v.isAvailable) || data.activeProduct!.variants[0];
            return firstAvailable ? firstAvailable.id : null;
          });
        }
      } catch (err) {
        console.error('Erro ao processar stream da live:', err);
      }
    };

    eventSource.onerror = () => {
      eventSource.close();
    };

    return () => {
      eventSource.close();
    };
  }, []);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [liveData?.chatMessages]);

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
    setFloatingIcons(prev => [...prev, { id, icon, left }]);

    setTimeout(() => {
      setFloatingIcons(prev => prev.filter(item => item.id !== id));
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
  const selectedVariant = activeProduct?.variants.find(v => v.id === selectedVariantId) || activeProduct?.variants[0];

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

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex flex-col selection:bg-rose-500 selection:text-white">
      <header className="sticky top-0 z-40 bg-zinc-900/90 backdrop-blur-md border-b border-zinc-800 px-3 sm:px-6 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors flex items-center gap-1 text-xs font-bold uppercase tracking-wider"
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
                GRAVAÇÃO / PRÉVIA
              </span>
            )}

            <span className="text-xs font-bold text-zinc-200 truncate max-w-[140px] sm:max-w-md">
              {liveData?.title || 'Live Commerce • Searchy by Edson Grubert'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5 bg-zinc-800/80 px-2.5 py-1 rounded-xs text-xs font-mono text-zinc-300 border border-zinc-700/60">
            <Users className="w-3.5 h-3.5 text-rose-400" />
            <span>{liveData?.viewerCount || 148}</span>
          </div>

          <button
            onClick={handleShare}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors relative"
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
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors relative flex items-center gap-1"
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
          <Sparkles className="w-3.5 h-3.5 text-amber-400 animate-spin" />
          <span>{liveData.pinnedMessage}</span>
          <span className="text-[11px] font-mono bg-rose-900/80 px-1.5 py-0.2 rounded-xs border border-rose-700">
            CUPOM: LIVE20
          </span>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto p-2 sm:p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 pb-12">
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="relative aspect-video w-full bg-black rounded-xs overflow-hidden border border-zinc-800 shadow-xl">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${liveData?.youtubeVideoId || 'dQw4w9WgXcQ'}?autoplay=1&playsinline=1&rel=0&modestbranding=1&enablejsapi=1`}
              title="Transmissão ao Vivo Searchy"
              className="w-full h-full border-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />

            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              {floatingIcons.map((item) => (
                <div
                  key={item.id}
                  className="absolute bottom-8 text-2xl transition-all duration-1000 ease-out animate-bounce"
                  style={{ left: `${item.left}%` }}
                >
                  {item.icon}
                </div>
              ))}
            </div>

            {activeProduct && (
              <div className="absolute top-3 left-3 bg-black/80 backdrop-blur-md px-2.5 py-1 rounded-xs border border-rose-500/50 flex items-center gap-1.5 text-[11px] font-bold text-rose-400">
                <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                <span>OFERTA ATIVA NA TELA</span>
              </div>
            )}
          </div>

          <div className="bg-zinc-900 border border-zinc-800 p-2.5 rounded-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-400 hidden sm:inline">Reações da Live:</span>
              <button
                onClick={() => handleSendReaction('❤️')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-rose-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90"
              >
                <Heart className="w-4 h-4 fill-rose-500" />
                <span className="hidden sm:inline">Amei</span>
              </button>
              <button
                onClick={() => handleSendReaction('🔥')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-amber-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90"
              >
                <Flame className="w-4 h-4 fill-amber-500" />
                <span className="hidden sm:inline">Fogo</span>
              </button>
              <button
                onClick={() => handleSendReaction('👗')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-purple-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90"
              >
                <span>👗</span>
                <span className="hidden sm:inline">Quero</span>
              </button>
              <button
                onClick={() => handleSendReaction('👏')}
                className="p-1.5 sm:px-3 sm:py-1 bg-zinc-800 hover:bg-zinc-700 text-emerald-400 rounded-xs text-xs font-bold flex items-center gap-1 transition-transform active:scale-90"
              >
                <span>👏</span>
                <span className="hidden sm:inline">Perfeito</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-xs text-zinc-400 font-mono">
              <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
              <span>{liveData?.likeCount || 842} curtidas</span>
            </div>
          </div>

          <div className="bg-zinc-900/60 border border-zinc-800 p-3.5 rounded-xs text-xs text-zinc-300">
            <h2 className="font-bold text-sm text-zinc-100 mb-1">
              {liveData?.title || 'Live Commerce Exclusiva Searchy'}
            </h2>
            <p className="text-zinc-400 leading-relaxed">
              {liveData?.description || 'Apresentação autoral by Edson Grubert com tecidos premium em linho e alfaiataria. Compras realizadas durante a transmissão contam com cupom de desconto exclusivo e frete grátis nacional.'}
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
                    className="text-[11px] text-zinc-400 hover:text-zinc-200 underline mt-1 flex items-center gap-1"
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
                        Estoque: <strong className="text-emerald-400">{selectedVariant.availableStock} un.</strong>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeProduct.variants.map((v) => (
                      <button
                        key={v.id}
                        onClick={() => setSelectedVariantId(v.id)}
                        disabled={!v.isAvailable}
                        className={`px-3 py-1.5 text-xs font-bold rounded-xs border transition-all ${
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
                  className="py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border border-zinc-700 text-xs font-bold uppercase tracking-wider rounded-xs transition-colors flex items-center justify-center gap-1.5"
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
                  className="py-2.5 bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider rounded-xs transition-all flex items-center justify-center gap-1.5 shadow-lg shadow-rose-900/30"
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>Comprar Agora</span>
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-center gap-2 text-[10px] text-zinc-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Compra protegida • Frete grátis para compras na live</span>
              </div>
            </div>
          ) : (
            <div className="bg-zinc-900/80 border border-zinc-800 p-6 text-center rounded-xs text-zinc-400">
              <Tv className="w-10 h-10 mx-auto mb-2 text-zinc-600 animate-pulse" />
              <p className="text-xs font-bold text-zinc-200">Aguardando próximo produto no ar...</p>
              <p className="text-[11px] text-zinc-500 mt-1">
                A apresentadora exibirá as peças e ofertas relâmpago a qualquer momento!
              </p>
            </div>
          )}

          <div className="bg-zinc-900 border border-zinc-800 rounded-xs flex flex-col h-72 sm:h-80 shadow-md">
            <div className="p-2.5 bg-zinc-800/80 border-b border-zinc-700/60 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-bold text-zinc-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>Chat com a Apresentadora</span>
              </div>
              <span className="text-[10px] font-mono text-zinc-400">Tempo Real</span>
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
                      <span className={`font-bold text-[11px] ${msg.isHost ? 'text-rose-300' : 'text-zinc-300'}`}>
                        {msg.userName}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-zinc-300 text-xs pl-0.5 leading-snug">
                      {msg.message}
                    </p>
                  </div>
                ))
              ) : (
                <div className="text-center text-zinc-500 py-10 text-xs">
                  Seja a primeira a mandar uma pergunta no chat!
                </div>
              )}
            </div>

            <form onSubmit={handleSendChat} className="p-2 bg-zinc-950/80 border-t border-zinc-800 space-y-1.5">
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
                  className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xs text-xs font-bold transition-colors disabled:opacity-50 flex items-center gap-1"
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
