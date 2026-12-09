import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  Share2,
  ShoppingBag,
  Star,
  Ruler,
  Truck,
  RotateCcw,
  ShieldCheck,
  Heart,
  ChevronRight,
  Check,
  Zap,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { ProductDetail, CartItem } from '../types.ts';
import { formatBRL } from '../../shared/domain/money.ts';
import { SizeChartModal } from './SizeChartModal.tsx';
import { useAuth } from '../context/AuthContext.tsx';

interface ProductDetailPageProps {
  slug: string;
  onBack: () => void;
  onAddToCart: (item: CartItem) => void;
  onBuyNow?: (item: CartItem) => void;
  onOpenCart?: () => void;
  cartCount?: number;
  onSelectProduct?: (slug: string) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  slug,
  onBack,
  onAddToCart,
  onBuyNow,
  onOpenCart,
  cartCount = 0,
  onSelectProduct,
}) => {
  const { user, authFetch } = useAuth();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [completeLook, setCompleteLook] = useState<any[]>([]);
  const [similarProducts, setSimilarProducts] = useState<any[]>([]);
  const [poweredByEmbeddings, setPoweredByEmbeddings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isSizeChartOpen, setIsSizeChartOpen] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [cepInput, setCepInput] = useState('');
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingResults, setShippingResults] = useState<any[] | null>(null);

  const [activeTab, setActiveTab] = useState<'details' | 'measurements' | 'reviews'>('details');

  const [canReviewInfo, setCanReviewInfo] = useState<{
    canReview: boolean;
    reason: string;
    purchasedSize?: string;
  } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewFit, setReviewFit] = useState<'SMALLER' | 'TRUE_TO_SIZE' | 'LARGER'>('TRUE_TO_SIZE');
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewFeedbackMsg, setReviewFeedbackMsg] = useState<{ text: string; error: boolean } | null>(null);

  const loadProductData = (preserveSelection = false) => {
    fetch(`/api/v1/products/${slug}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          const prod: ProductDetail = data.data;
          setProduct(prod);
          if (!preserveSelection && prod.variants.length > 0) {
            setSelectedColor(prod.variants[0].colorName);
            setSelectedSize(prod.variants[0].size);
          }

          fetch(`/api/v1/products/${prod.slug}/recommendations`)
            .then((r) => r.json())
            .then((recData) => {
              if (recData.success && recData.data) {
                setCompleteLook(recData.data.completeLook || []);
                setSimilarProducts(recData.data.similar || []);
                setPoweredByEmbeddings(Boolean(recData.data.poweredByEmbeddings));
              }
            })
            .catch(() => {
              if (prod.categoryId) {
                fetch(`/api/v1/products?category=${prod.categoryId}&limit=4`)
                  .then((r) => r.json())
                  .then((d) => {
                    if (d.success && d.data) {
                      setSimilarProducts(d.data.filter((p: any) => p.slug !== prod.slug).slice(0, 4));
                    }
                  })
                  .catch(() => {});
              }
            });
        }
      })
      .catch((err) => console.error('Erro ao carregar produto:', err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    setLoading(true);
    setValidationError(null);
    setAddedSuccess(false);
    setQuantity(1);
    setActiveImageIndex(0);
    setShippingResults(null);
    setReviewFeedbackMsg(null);
    loadProductData(false);
  }, [slug]);

  useEffect(() => {
    if (!product) return;
    if (user) {
      authFetch('/api/v1/customer/wishlist')
        .then((r) => r.json())
        .then((d) => {
          if (d.success && Array.isArray(d.data)) {
            setIsFavorited(d.data.some((item: any) => item.productId === product.id));
          }
        })
        .catch(() => {});

      authFetch(`/api/v1/products/${product.id}/can-review`)
        .then((r) => r.json())
        .then((d) => {
          if (d.success && d.data) {
            setCanReviewInfo({
              canReview: Boolean(d.data.canReview),
              reason: d.data.reason,
              purchasedSize: d.data.eligibleItem?.purchasedSize,
            });
          }
        })
        .catch(() => {});
    } else {
      setCanReviewInfo(null);
      try {
        const saved = JSON.parse(localStorage.getItem('searchy_wishlist') || '[]');
        setIsFavorited(Array.isArray(saved) && saved.includes(product.id));
      } catch {
        setIsFavorited(false);
      }
    }
  }, [product?.id, user?.id, authFetch]);

  const handleToggleWishlist = async () => {
    if (!product || wishlistBusy) return;
    const nextState = !isFavorited;
    setIsFavorited(nextState);

    if (!user) {
      try {
        const current = JSON.parse(localStorage.getItem('searchy_wishlist') || '[]');
        const list = Array.isArray(current) ? current : [];
        const updated = nextState
          ? Array.from(new Set([...list, product.id]))
          : list.filter((id: string) => id !== product.id);
        localStorage.setItem('searchy_wishlist', JSON.stringify(updated));
      } catch {
        // ignore storage errors
      }
      return;
    }

    setWishlistBusy(true);
    try {
      const res = await authFetch(`/api/v1/customer/wishlist/${product.id}`, {
        method: nextState ? 'POST' : 'DELETE',
      });
      const json = await res.json();
      if (!json.success) {
        setIsFavorited(!nextState);
      }
    } catch {
      setIsFavorited(!nextState);
    } finally {
      setWishlistBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product || reviewSubmitting) return;
    setReviewSubmitting(true);
    setReviewFeedbackMsg(null);
    try {
      const res = await authFetch(`/api/v1/products/${product.id}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: reviewRating,
          fitFeedback: reviewFit,
          title: reviewTitle.trim(),
          comment: reviewComment.trim(),
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setReviewFeedbackMsg({
          text: data.error?.message || 'Não foi possível enviar sua avaliação.',
          error: true,
        });
      } else {
        setReviewTitle('');
        setReviewComment('');
        setCanReviewInfo({ canReview: false, reason: 'ALREADY_REVIEWED' });
        setReviewFeedbackMsg({
          text: 'Avaliação verificada publicada com sucesso!',
          error: false,
        });
        loadProductData(true);
      }
    } catch {
      setReviewFeedbackMsg({ text: 'Erro ao conectar com o servidor.', error: true });
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!product) return;
    try {
      const res = await authFetch(`/api/v1/admin/reviews/${reviewId}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        loadProductData(true);
      }
    } catch {
      // ignore
    }
  };

  const availableVariantsForColor = product?.variants.filter((v) => v.colorName === selectedColor) || [];
  const currentVariant = availableVariantsForColor.find((v) => v.size === selectedSize);

  const uniqueColors: { name: string; hex: string }[] = product
    ? Array.from(
        new Set(product.variants.map((v) => JSON.stringify({ name: v.colorName, hex: v.colorHex })))
      ).map((str) => JSON.parse(str))
    : [];

  const handleSimulateShipping = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCep = cepInput.replace(/\D/g, '');
    if (cleanCep.length !== 8) {
      setValidationError('Digite um CEP válido com 8 dígitos.');
      return;
    }
    setValidationError(null);
    setShippingLoading(true);

    try {
      const price = currentVariant ? (currentVariant.promoPriceCents || currentVariant.priceCents) : 25000;
      const res = await fetch('/api/v1/shipping/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipCode: cleanCep, itemsSubtotalCents: price * quantity }),
      });
      const data = await res.json();
      if (data.success && data.data?.options) {
        setShippingResults(data.data.options);
      }
    } catch {
      setValidationError('Não foi possível calcular o frete para este CEP.');
    } finally {
      setShippingLoading(false);
    }
  };

  const createCartItem = (): CartItem | null => {
    if (!selectedSize) {
      setValidationError('Por favor, selecione seu tamanho antes de continuar.');
      return null;
    }

    if (!currentVariant || currentVariant.availableStock <= 0) {
      setValidationError('Esta combinação de cor e tamanho está temporariamente esgotada.');
      return null;
    }

    setValidationError(null);
    const coverImg = product?.images[0]?.url || '';
    return {
      variantId: currentVariant.id,
      productName: product!.name,
      variantSku: currentVariant.sku,
      colorName: currentVariant.colorName,
      colorHex: currentVariant.colorHex,
      size: currentVariant.size,
      imageUrl: coverImg,
      unitPriceCents: currentVariant.promoPriceCents || currentVariant.priceCents,
      quantity,
      maxStock: currentVariant.availableStock,
    };
  };

  const handleAddToCart = () => {
    const item = createCartItem();
    if (!item) return;

    onAddToCart(item);
    setAddedSuccess(true);
    setTimeout(() => setAddedSuccess(false), 2200);
  };

  const handleBuyNow = () => {
    const item = createCartItem();
    if (!item) return;

    if (onBuyNow) {
      onBuyNow(item);
    } else {
      onAddToCart(item);
      if (onOpenCart) onOpenCart();
    }
  };

  const hasPromo = currentVariant?.promoPriceCents && currentVariant.promoPriceCents < currentVariant.priceCents;
  const promoPercent =
    hasPromo && currentVariant
      ? Math.round(((currentVariant.priceCents - currentVariant.promoPriceCents!) / currentVariant.priceCents) * 100)
      : null;

  const currentPriceCents = currentVariant
    ? currentVariant.promoPriceCents || currentVariant.priceCents
    : product?.variants[0]?.priceCents || 0;

  const installmentCount = 6;
  const installmentValueCents = Math.floor(currentPriceCents / installmentCount);
  const pixDiscountCents = Math.round(currentPriceCents * 0.05);
  const pixPriceCents = currentPriceCents - pixDiscountCents;

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 bg-[#F5F5F4]">
        <div className="w-10 h-10 border-3 border-zinc-900 border-t-transparent animate-spin rounded-full mb-4" />
        <p className="text-xs font-mono uppercase tracking-widest text-zinc-500">
          Carregando detalhes da peça...
        </p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-8 bg-[#F5F5F4] text-center">
        <h2 className="text-lg font-bold text-zinc-900 mb-2">Produto não encontrado</h2>
        <p className="text-xs text-zinc-500 mb-6">A peça que você está procurando pode ter esgotado ou sido descontinuada.</p>
        <button
          onClick={onBack}
          className="px-5 py-2.5 bg-zinc-950 text-white text-xs font-bold rounded-xs uppercase tracking-wider hover:bg-zinc-800 transition-colors"
        >
          Voltar ao Catálogo
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900 font-sans pb-24 lg:pb-16 animate-in fade-in duration-200">
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-zinc-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={onBack}
              className="flex items-center gap-1.5 py-1.5 px-2.5 -ml-1 text-zinc-800 hover:text-black hover:bg-zinc-100 rounded-xs transition-colors font-medium text-xs cursor-pointer"
              aria-label="Voltar para catálogo"
            >
              <ChevronLeft className="w-5 h-5 stroke-[2]" />
              <span className="hidden sm:inline font-bold">Voltar para Loja</span>
            </button>

            <nav className="hidden md:flex items-center text-xs text-zinc-500 space-x-1.5 pl-3 border-l border-zinc-200">
              <button onClick={onBack} className="hover:text-zinc-900 transition-colors">
                Início
              </button>
              <span>/</span>
              <span className="hover:text-zinc-900 transition-colors">{product.category?.name || 'Vestuário'}</span>
              <span>/</span>
              <span className="text-zinc-900 font-bold truncate max-w-[240px]">{product.name}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2 relative">
            <button
              onClick={() => {
                if (navigator.share) {
                  navigator.share({ title: product.name, url: window.location.href }).catch(() => {});
                } else {
                  navigator.clipboard.writeText(window.location.href).catch(() => {});
                  setShareCopied(true);
                  setTimeout(() => setShareCopied(false), 2500);
                }
              }}
              className="p-2 text-zinc-700 hover:text-black hover:bg-zinc-100 rounded-full transition-colors"
              title="Compartilhar peça"
            >
              <Share2 className="w-4 h-4 stroke-[2]" />
            </button>
            {shareCopied && (
              <span className="absolute right-12 top-9 bg-zinc-950 text-white text-[10px] font-bold px-2.5 py-1 rounded-xs whitespace-nowrap shadow-md">
                Link copiado!
              </span>
            )}

            <button
              onClick={handleToggleWishlist}
              className="p-2 text-zinc-700 hover:text-red-600 hover:bg-zinc-100 rounded-full transition-colors cursor-pointer"
              title={isFavorited ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
            >
              <Heart className={`w-4 h-4 ${isFavorited ? 'fill-red-600 text-red-600' : 'stroke-[2]'}`} />
            </button>

            {onOpenCart && (
              <button
                onClick={onOpenCart}
                className="relative p-2 text-zinc-700 hover:text-black hover:bg-zinc-100 rounded-full transition-colors"
                title="Abrir sacola de compras"
              >
                <ShoppingBag className="w-4 h-4 stroke-[2]" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-zinc-950 text-white text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="relative aspect-3/4 w-full bg-zinc-100 overflow-hidden rounded-xs border border-zinc-200 group">
              <img
                src={product.images[activeImageIndex]?.url || product.images[0]?.url}
                alt={product.name}
                className="w-full h-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
              />

              <div className="absolute top-3 left-3 flex flex-col gap-1.5 pointer-events-none">
                <span className="bg-emerald-700 text-white text-[11px] font-bold px-2.5 py-1 rounded-xs flex items-center gap-1 shadow-sm">
                  <span>🇧🇷</span> Envio Nacional Imediato
                </span>
                <span className="bg-zinc-950/85 backdrop-blur-xs text-white text-[10px] font-medium px-2 py-0.5 rounded-xs w-max">
                  Searchy • by Edson Grubert
                </span>
              </div>

              {hasPromo && (
                <div className="absolute top-3 right-3 bg-red-600 text-white text-xs font-black px-2 py-1 rounded-xs tracking-tight shadow-sm">
                  -{promoPercent}% OFF
                </div>
              )}

              <div className="absolute bottom-3 right-3 bg-black/70 text-white text-xs font-mono px-3 py-1 rounded-full backdrop-blur-xs">
                {activeImageIndex + 1} de {product.images.length || 1}
              </div>
            </div>

            {product.images.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar py-1">
                {product.images.map((img, idx) => (
                  <button
                    key={idx}
                    onClick={() => setActiveImageIndex(idx)}
                    className={`relative w-16 sm:w-20 aspect-3/4 rounded-xs overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                      activeImageIndex === idx
                        ? 'border-zinc-950 ring-1 ring-zinc-950 opacity-100 shadow-xs'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={img.url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="uppercase tracking-widest font-bold text-zinc-500 text-[10px]">
                  {product.category?.name || 'Coleção Searchy'}
                </span>

                <div className="flex items-center text-amber-500 font-bold gap-1 bg-amber-50 px-2 py-0.5 rounded-xs border border-amber-200/60">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span className="text-zinc-900">{product.reviews.averageRating}</span>
                  <span className="text-zinc-500 font-normal">({product.reviews.total} avaliações)</span>
                </div>
              </div>

              <h1 className="text-xl sm:text-2xl font-black text-zinc-900 leading-tight">
                {product.name}
              </h1>

              <div className="flex items-center gap-2 pt-0.5 text-xs text-zinc-500">
                <span>SKU: {currentVariant?.sku || 'AUD-MODA'}</span>
                <span>•</span>
                <span className="text-amber-900 font-serif italic text-xs font-semibold">
                  Searchy, by Edson Grubert
                </span>
                <span>•</span>
                <span className="text-emerald-700 font-semibold flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" /> Estoque Próprio Verificado
                </span>
              </div>
            </div>

            <div className="bg-zinc-50 p-4 rounded-xs border border-zinc-200/80 space-y-2">
              <div className="flex items-baseline gap-2.5">
                <span className="text-2xl sm:text-3xl font-black text-zinc-950 tracking-tight font-sans">
                  {formatBRL(currentPriceCents)}
                </span>
                {hasPromo && (
                  <span className="text-sm text-zinc-400 line-through">
                    {currentVariant?.priceFormatted}
                  </span>
                )}
                {hasPromo && (
                  <span className="bg-red-100 text-red-700 text-xs font-black px-2 py-0.5 rounded-xs">
                    Economize {promoPercent}%
                  </span>
                )}
              </div>

              <div className="text-xs text-zinc-600 space-y-1 pt-1 border-t border-zinc-200/60">
                <p>
                  💳 ou até <strong>{installmentCount}x de {formatBRL(installmentValueCents)}</strong> sem juros no cartão
                </p>
                <p className="text-emerald-800 font-semibold flex items-center gap-1">
                  ⚡ <strong>{formatBRL(pixPriceCents)}</strong> no PIX (5% de desconto imediato)
                </p>
              </div>

              <div className="mt-2 bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-xs text-xs flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-medium">
                  <Zap className="w-4 h-4 fill-red-600 shrink-0" />
                  <span>Use o cupom <strong className="font-bold underline">PRIMEIRACOMPRA</strong> para R$ 40 OFF</span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-900">
                  Cor: <span className="font-normal text-zinc-600">{selectedColor}</span>
                </span>
                <span className="text-zinc-400 text-[11px]">{uniqueColors.length} opções</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {uniqueColors.map((c, i) => (
                  <button
                    key={i}
                    onClick={() => {
                      setSelectedColor(c.name);
                      const match = product.variants.find((v) => v.colorName === c.name && v.size === selectedSize);
                      if (!match) {
                        const first = product.variants.find((v) => v.colorName === c.name);
                        if (first) setSelectedSize(first.size);
                      }
                    }}
                    className={`flex items-center gap-2 px-3 py-1.5 text-xs rounded-xs border transition-all cursor-pointer ${
                      selectedColor === c.name
                        ? 'border-zinc-950 bg-white font-bold text-zinc-950 shadow-xs ring-2 ring-zinc-950'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-zinc-900">
                  Tamanho: <span className="font-normal text-zinc-600">{selectedSize || 'Selecione'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsSizeChartOpen(true)}
                  className="text-xs font-semibold text-zinc-900 underline flex items-center gap-1 hover:text-black cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  <span>Guia de medidas em cm</span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {availableVariantsForColor.map((v) => {
                  const inStock = v.availableStock > 0;
                  const isSelected = selectedSize === v.size;
                  const isLowStock = inStock && v.availableStock <= 3;

                  return (
                    <button
                      key={v.id}
                      disabled={!inStock}
                      onClick={() => setSelectedSize(v.size)}
                      className={`relative min-w-[50px] h-10 px-3.5 rounded-xs border text-xs font-bold uppercase transition-all flex flex-col items-center justify-center cursor-pointer ${
                        !inStock
                          ? 'border-zinc-200 text-zinc-300 bg-zinc-50 line-through cursor-not-allowed'
                          : isSelected
                          ? 'border-zinc-950 bg-zinc-950 text-white shadow-xs'
                          : 'border-zinc-300 bg-white text-zinc-800 hover:border-zinc-900'
                      }`}
                    >
                      <span>{v.size}</span>
                      {isLowStock && (
                        <span className={`text-[8px] font-normal leading-none ${isSelected ? 'text-amber-300' : 'text-amber-600'}`}>
                          Últimas {v.availableStock}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {validationError && (
                <p className="text-xs text-red-600 font-medium pt-1">{validationError}</p>
              )}
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-zinc-100 text-xs">
              <span className="font-medium text-zinc-700">Quantidade</span>
              <div className="flex items-center border border-zinc-300 rounded-xs bg-white">
                <button
                  onClick={() => setQuantity(Math.max(1, quantity - 1))}
                  className="w-9 h-9 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer text-base font-bold"
                >
                  -
                </button>
                <span className="w-10 text-center font-mono font-bold text-zinc-950">
                  {quantity}
                </span>
                <button
                  onClick={() => setQuantity(quantity + 1)}
                  disabled={currentVariant ? quantity >= currentVariant.availableStock : false}
                  className="w-9 h-9 flex items-center justify-center text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer text-base font-bold disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  +
                </button>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                onClick={handleAddToCart}
                disabled={addedSuccess}
                className={`w-full h-12 px-6 text-xs uppercase tracking-widest font-black rounded-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
                  addedSuccess
                    ? 'bg-emerald-700 text-white'
                    : 'bg-zinc-950 text-white hover:bg-zinc-800 active:scale-[0.99]'
                }`}
              >
                {addedSuccess ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Adicionado à Sacola com Sucesso!</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    <span>ADICIONAR À SACOLA</span>
                  </>
                )}
              </button>

              <button
                onClick={handleBuyNow}
                className="w-full h-12 px-6 text-xs uppercase tracking-widest font-black rounded-xs border-2 border-zinc-950 text-zinc-950 bg-white hover:bg-zinc-950 hover:text-white transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>COMPRAR AGORA (CHECKOUT RÁPIDO)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-zinc-50 border border-zinc-200 p-3.5 rounded-xs space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-zinc-900">
                <Truck className="w-4 h-4 text-zinc-800" />
                <span>Calcular Frete e Prazo de Entrega</span>
              </div>
              <form onSubmit={handleSimulateShipping} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Digite seu CEP (Ex: 01310-100)"
                  value={cepInput}
                  onChange={(e) => setCepInput(e.target.value)}
                  maxLength={9}
                  className="flex-1 bg-white border border-zinc-300 rounded-xs px-3 py-2 text-xs text-zinc-900 focus:outline-none focus:border-zinc-900"
                />
                <button
                  type="submit"
                  disabled={shippingLoading}
                  className="px-4 py-2 bg-zinc-900 text-white text-xs font-bold rounded-xs hover:bg-zinc-800 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {shippingLoading ? 'Calculando...' : 'Calcular'}
                </button>
              </form>

              {shippingResults && (
                <div className="pt-2 space-y-1.5 border-t border-zinc-200 mt-2">
                  {shippingResults.map((opt: any) => (
                    <div key={opt.serviceId} className="flex items-center justify-between text-xs bg-white p-2 border border-zinc-200 rounded-xs">
                      <div>
                        <span className="font-bold text-zinc-900">{opt.name}</span>
                        <p className="text-[11px] text-zinc-500">Entrega em até {opt.estimatedDays} dias úteis</p>
                      </div>
                      <span className={`font-mono font-bold ${opt.priceCents === 0 ? 'text-emerald-700' : 'text-zinc-900'}`}>
                        {opt.priceFormatted}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-zinc-200 divide-y divide-zinc-200 rounded-xs text-xs text-zinc-700">
              <div className="p-3 flex items-start gap-2.5">
                <RotateCcw className="w-4 h-4 text-zinc-900 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-zinc-900 block font-semibold">1ª Troca Grátis em até 20 dias</strong>
                  <span className="text-[11px] text-zinc-500">
                    Não serviu o caimento? Trocamos sem complicações com código de postagem reversa.
                  </span>
                </div>
              </div>

              <div className="p-3 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-zinc-900 shrink-0 mt-0.5" />
                <div>
                  <strong className="text-zinc-900 block font-semibold">Garantia Searchy • by Edson Grubert</strong>
                  <span className="text-[11px] text-zinc-500">
                    Acabamentos nobres de alfaiataria fina, tecidos de alto padrão e costura reforçada.
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 sm:mt-16 pt-8 border-t border-zinc-200">
          <div className="flex border-b border-zinc-200 gap-6 text-sm font-semibold">
            <button
              onClick={() => setActiveTab('details')}
              className={`pb-3 border-b-2 transition-colors cursor-pointer ${
                activeTab === 'details'
                  ? 'border-zinc-950 text-zinc-950 font-bold'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              Descrição & Composição
            </button>
            <button
              onClick={() => setActiveTab('measurements')}
              className={`pb-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'measurements'
                  ? 'border-zinc-950 text-zinc-950 font-bold'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Ruler className="w-4 h-4" />
              <span>Tabela de Medidas (cm)</span>
            </button>
            <button
              onClick={() => setActiveTab('reviews')}
              className={`pb-3 border-b-2 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'reviews'
                  ? 'border-zinc-950 text-zinc-950 font-bold'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <Star className="w-4 h-4" />
              <span>Avaliações & Caimento ({product.reviews.total})</span>
            </button>
          </div>

          <div className="py-6">
            {activeTab === 'details' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-xs sm:text-sm text-zinc-700 leading-relaxed">
                <div className="space-y-4">
                  <h3 className="font-bold text-zinc-900 text-base">Sobre a Peça</h3>
                  <p>{product.description}</p>
                  <p>
                    Desenvolvida exclusivamente by Edson Grubert para a Searchy, com modelagem autoral que
                    valoriza as formas femininas, garantindo liberdade de movimento, caimento perfeito e elegância
                    atemporal para qualquer ocasião.
                  </p>
                </div>

                <div className="bg-zinc-50 p-5 rounded-xs border border-zinc-200 space-y-3">
                  <h4 className="font-bold text-zinc-900 text-sm">Ficha Técnica & Cuidados</h4>
                  <div className="space-y-2 text-xs">
                    <p>
                      <strong className="text-zinc-900 font-semibold">Composição do Tecido:</strong>{' '}
                      {product.fabricDetails}
                    </p>
                    <p>
                      <strong className="text-zinc-900 font-semibold">Instruções de Lavagem:</strong>{' '}
                      {product.careInstructions}
                    </p>
                    <p>
                      <strong className="text-zinc-900 font-semibold">Origem:</strong> Peça autoral assinada by Edson Grubert, fabricada no Brasil sob padrões éticos e rigoroso controle de acabamento.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'measurements' && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-zinc-900 text-base">
                      {product.sizeChart?.title || 'Tabela de Medidas Corporais'}
                    </h3>
                    <p className="text-xs text-zinc-500">
                      {product.sizeChart?.instructions ||
                        'Medidas expressas em centímetros (cm). Meça com fita métrica justa ao corpo sem apertar.'}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-600 bg-zinc-100 px-2.5 py-1 rounded-xs w-max">
                    Medidas em Centímetros (cm)
                  </span>
                </div>

                {product.sizeChart?.rows && (
                  <div className="overflow-x-auto border border-zinc-200 rounded-xs">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-zinc-900 text-white uppercase text-[10px] tracking-wider font-mono">
                        <tr>
                          {product.sizeChart.columns.map((col, idx) => (
                            <th key={idx} className="p-3 font-bold">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200 font-sans">
                        {product.sizeChart.rows.map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className={`hover:bg-zinc-50 transition-colors ${
                              selectedSize === row.size ? 'bg-amber-50/70 font-bold' : ''
                            }`}
                          >
                            <td className="p-3 font-mono font-bold text-zinc-950 flex items-center gap-1.5">
                              <span>{row.size}</span>
                              {selectedSize === row.size && (
                                <span className="text-[10px] text-amber-700 bg-amber-100 px-1 py-0.2 rounded-xs">
                                  Selecionado
                                </span>
                              )}
                            </td>
                            {product.sizeChart!.columns.slice(1).map((col, cIdx) => (
                              <td key={cIdx} className="p-3 text-zinc-700">
                                {row[col] || '-'}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'reviews' && (() => {
              const totalRev = product.reviews.total;
              const smallerPct =
                product.reviews.fitPercentages?.smaller ??
                (totalRev > 0
                  ? Math.round((product.reviews.fitDistribution.SMALLER / totalRev) * 100)
                  : 0);
              const truePct =
                product.reviews.fitPercentages?.trueToSize ??
                (totalRev > 0
                  ? Math.round((product.reviews.fitDistribution.TRUE_TO_SIZE / totalRev) * 100)
                  : 0);
              const largerPct =
                product.reviews.fitPercentages?.larger ??
                (totalRev > 0
                  ? Math.round((product.reviews.fitDistribution.LARGER / totalRev) * 100)
                  : 0);
              const canModerateReviews =
                user?.role === 'OWNER' || user?.role === 'MANAGER' || user?.role === 'EDITOR';

              return (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-7 bg-zinc-50 border border-zinc-200 p-4 sm:p-6 rounded-xs">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs sm:text-sm font-bold text-zinc-900">
                          Caimento Real Relatado por Clientes
                        </span>
                        <span className="text-xs text-zinc-500 font-medium tabular-nums">
                          {totalRev > 0
                            ? `Baseado em ${totalRev} ${totalRev === 1 ? 'compra verificada' : 'compras verificadas'}`
                            : 'Ainda sem avaliações registradas'}
                        </span>
                      </div>

                      {totalRev > 0 ? (
                        <>
                          <div className="flex justify-between text-xs text-zinc-600 mb-1.5 font-medium tabular-nums">
                            <span>Menor ({smallerPct}%)</span>
                            <span className="font-bold text-zinc-950">Fiel ao tamanho ({truePct}%)</span>
                            <span>Maior ({largerPct}%)</span>
                          </div>

                          <div className="w-full h-2.5 bg-zinc-200 rounded-full overflow-hidden flex">
                            {smallerPct > 0 && (
                              <div
                                style={{ width: `${smallerPct}%` }}
                                className="bg-zinc-400"
                                title={`${smallerPct}% Menor`}
                              />
                            )}
                            {truePct > 0 && (
                              <div
                                style={{ width: `${truePct}%` }}
                                className="bg-zinc-950"
                                title={`${truePct}% Fiel ao tamanho`}
                              />
                            )}
                            {largerPct > 0 && (
                              <div
                                style={{ width: `${largerPct}%` }}
                                className="bg-zinc-500"
                                title={`${largerPct}% Maior`}
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 mt-2">
                            <strong>Dica de Caimento:</strong>{' '}
                            {truePct >= smallerPct && truePct >= largerPct
                              ? 'A maioria das clientes recomenda comprar o seu tamanho habitual.'
                              : smallerPct > largerPct
                                ? 'Clientes relatam modelagem levemente justa; considere um tamanho acima se preferir caimento solto.'
                                : 'Clientes relatam modelagem ampla; considere seu tamanho exato ou menor para ajuste rente.'}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs text-zinc-500 py-2">
                          Seja a primeira cliente com compra confirmada a avaliar o caimento desta peça.
                        </p>
                      )}
                    </div>

                    <div className="lg:col-span-5 bg-white border border-zinc-200 p-4 sm:p-5 rounded-xs space-y-3 text-xs">
                      <h4 className="font-bold text-zinc-950 uppercase tracking-wider text-xs">
                        Avaliação Verificada de Compra
                      </h4>

                      {reviewFeedbackMsg && (
                        <div
                          className={`p-2.5 rounded-xs border text-xs ${
                            reviewFeedbackMsg.error
                              ? 'bg-red-50 border-red-200 text-red-700'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          }`}
                        >
                          {reviewFeedbackMsg.text}
                        </div>
                      )}

                      {!user ? (
                        <p className="text-zinc-500 leading-relaxed">
                          Entre na sua conta na aba <strong>Perfil</strong> para avaliar peças compradas por você.
                        </p>
                      ) : canReviewInfo?.canReview ? (
                        <form onSubmit={handleSubmitReview} className="space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-zinc-600">
                              Tamanho adquirido: <strong>{canReviewInfo.purchasedSize}</strong>
                            </span>
                            <div className="flex items-center gap-1">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => setReviewRating(star)}
                                  className="p-0.5 cursor-pointer"
                                  aria-label={`${star} estrelas`}
                                >
                                  <Star
                                    className={`w-4 h-4 ${
                                      star <= reviewRating
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-zinc-300'
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            {[
                              { id: 'SMALLER', label: 'Ficou menor' },
                              { id: 'TRUE_TO_SIZE', label: 'Fiel ao tamanho' },
                              { id: 'LARGER', label: 'Ficou maior' },
                            ].map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setReviewFit(opt.id as any)}
                                className={`py-1.5 px-2 border rounded-xs text-[11px] font-medium cursor-pointer transition-colors ${
                                  reviewFit === opt.id
                                    ? 'bg-zinc-950 text-white border-zinc-950'
                                    : 'bg-zinc-50 text-zinc-700 border-zinc-300 hover:border-zinc-500'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={120}
                            value={reviewTitle}
                            onChange={(e) => setReviewTitle(e.target.value)}
                            placeholder="Título breve (ex: Tecido impecável)"
                            className="w-full px-3 py-2 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-950"
                          />

                          <textarea
                            required
                            minLength={10}
                            maxLength={800}
                            rows={2}
                            value={reviewComment}
                            onChange={(e) => setReviewComment(e.target.value)}
                            placeholder="Conte como ficou o caimento e acabamento..."
                            className="w-full px-3 py-2 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-950 resize-none"
                          />

                          <button
                            type="submit"
                            disabled={reviewSubmitting}
                            className="w-full py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold uppercase tracking-wider rounded-xs cursor-pointer disabled:opacity-50"
                          >
                            {reviewSubmitting ? 'Publicando...' : 'Publicar Avaliação'}
                          </button>
                        </form>
                      ) : canReviewInfo?.reason === 'ALREADY_REVIEWED' ? (
                        <p className="text-emerald-700 font-medium">
                          Obrigado! Você já avaliou a sua compra desta peça.
                        </p>
                      ) : (
                        <p className="text-zinc-500 leading-relaxed">
                          Avaliações são liberadas automaticamente após a confirmação de um pedido contendo esta peça.
                        </p>
                      )}
                    </div>
                  </div>

                  {product.reviews.items.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {product.reviews.items.map((rev) => (
                        <div key={rev.id} className="p-4 bg-white border border-zinc-200 rounded-xs space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-zinc-900">{rev.userName}</span>
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] text-zinc-400 font-mono">
                                Tamanho: <strong>{rev.purchasedSize}</strong>
                              </span>
                              {canModerateReviews && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteReview(rev.id)}
                                  className="text-[10px] text-red-600 hover:underline cursor-pointer"
                                >
                                  Remover
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1 text-amber-400">
                              {Array.from({ length: rev.rating }).map((_, i) => (
                                <Star key={i} className="w-3.5 h-3.5 fill-current" />
                              ))}
                            </div>
                            <span className="text-[10px] text-zinc-500">
                              {rev.fitFeedback === 'TRUE_TO_SIZE'
                                ? 'Caimento fiel'
                                : rev.fitFeedback === 'SMALLER'
                                  ? 'Modelagem justa'
                                  : 'Modelagem ampla'}
                            </span>
                          </div>
                          <h5 className="text-xs font-bold text-zinc-900">{rev.title}</h5>
                          <p className="text-xs text-zinc-600 leading-relaxed">{rev.comment}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>

        {completeLook.length > 0 && (
          <div className="mt-12 pt-8 border-t border-zinc-200">
            <div className="flex items-end justify-between gap-4 mb-5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#A58B64] font-semibold">
                  Styling Searchy {poweredByEmbeddings ? '· Afinidade Vetorial' : ''}
                </p>
                <h2 className="font-serif text-xl sm:text-2xl text-[#171717] mt-0.5">
                  Complete o Look
                </h2>
                <p className="text-xs text-[#5C574F] mt-0.5">
                  Peças complementares selecionadas para combinar em textura, silhueta e ocasião.
                </p>
              </div>
              <button
                onClick={onBack}
                className="text-xs font-semibold text-[#171717] hover:text-[#652D3C] flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>Ver coleção</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5">
              {completeLook.map((rel: any) => (
                <div
                  key={rel.id}
                  onClick={() => {
                    if (onSelectProduct) onSelectProduct(rel.slug);
                  }}
                  className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm overflow-hidden cursor-pointer group hover:border-[var(--searchy-border-strong)] transition-all"
                >
                  <div className="aspect-3/4 w-full bg-[#EDE6DB] overflow-hidden relative">
                    <img
                      src={rel.coverImage}
                      alt={rel.name}
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#5C574F] truncate">
                      {rel.categoryName || 'Curadoria Searchy'}
                    </p>
                    <h3 className="font-serif text-sm text-[#171717] line-clamp-1 group-hover:text-[#652D3C]">
                      {rel.name}
                    </h3>
                    <div className="flex items-baseline gap-2 pt-0.5 tabular-nums">
                      <span className="text-xs font-semibold text-[#171717]">
                        {rel.minPriceFormatted}
                      </span>
                      {rel.pixPriceFormatted && (
                        <span className="text-[11px] text-[#652D3C]">
                          {rel.pixPriceFormatted} PIX
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {similarProducts.length > 0 && (
          <div className="mt-10 pt-8 border-t border-zinc-200">
            <div className="flex items-end justify-between gap-4 mb-5">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#5C574F] font-medium">
                  Alternativas no Acervo
                </p>
                <h2 className="font-serif text-xl sm:text-2xl text-[#171717] mt-0.5">
                  Peças Similares
                </h2>
                <p className="text-xs text-[#5C574F] mt-0.5">
                  Modelagens com caimento, composição ou proposta próximos a esta criação.
                </p>
              </div>
              <button
                onClick={onBack}
                className="text-xs font-semibold text-[#171717] hover:text-[#652D3C] flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <span>Ver toda a coleção</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-5">
              {similarProducts.map((rel: any) => (
                <div
                  key={rel.id}
                  onClick={() => {
                    if (onSelectProduct) onSelectProduct(rel.slug);
                  }}
                  className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm overflow-hidden cursor-pointer group hover:border-[var(--searchy-border-strong)] transition-all"
                >
                  <div className="aspect-3/4 w-full bg-[#EDE6DB] overflow-hidden relative">
                    <img
                      src={rel.coverImage}
                      alt={rel.name}
                      className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3 space-y-1">
                    <p className="text-[10px] uppercase tracking-wider text-[#5C574F] truncate">
                      {rel.fabricDetails ? rel.fabricDetails.split(',')[0] : 'Coleção Autoral'}
                    </p>
                    <h3 className="font-serif text-sm text-[#171717] line-clamp-1 group-hover:text-[#652D3C]">
                      {rel.name}
                    </h3>
                    <div className="flex items-baseline gap-2 pt-0.5 tabular-nums">
                      <span className="text-xs font-semibold text-[#171717]">
                        {rel.minPriceFormatted}
                      </span>
                      {rel.pixPriceFormatted && (
                        <span className="text-[11px] text-[#652D3C]">
                          {rel.pixPriceFormatted} PIX
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-zinc-200 p-2.5 px-4 flex items-center gap-3 shadow-lg">
        <button
          onClick={handleToggleWishlist}
          className="p-2 text-zinc-600 hover:text-red-600 transition-colors flex flex-col items-center justify-center shrink-0 cursor-pointer"
          aria-label="Favoritar"
        >
          <Heart className={`w-5 h-5 ${isFavorited ? 'fill-red-600 text-red-600' : ''}`} />
          <span className="text-[9px] mt-0.5 font-medium">Salvar</span>
        </button>

        <button
          onClick={handleAddToCart}
          disabled={addedSuccess}
          className={`flex-1 h-11 px-4 text-xs uppercase tracking-widest font-black rounded-xs transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
            addedSuccess
              ? 'bg-emerald-700 text-white'
              : 'bg-zinc-950 text-white hover:bg-zinc-800 active:scale-[0.98]'
          }`}
        >
          {addedSuccess ? (
            <>
              <Check className="w-4 h-4" />
              <span>Adicionado à Sacola!</span>
            </>
          ) : (
            <span>ADICIONAR À SACOLA</span>
          )}
        </button>

        <button
          onClick={handleBuyNow}
          className="h-11 px-3 bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase rounded-xs transition-colors cursor-pointer shrink-0"
        >
          COMPRAR
        </button>
      </div>

      <SizeChartModal
        isOpen={isSizeChartOpen}
        onClose={() => setIsSizeChartOpen(false)}
        sizeChart={product.sizeChart || null}
      />
    </div>
  );
};
