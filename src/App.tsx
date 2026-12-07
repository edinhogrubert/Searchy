import React, { useState, useEffect, Suspense, lazy } from 'react';
import { ArrowRight, Tv, Camera, Sparkles, X, ExternalLink, ImageOff } from 'lucide-react';
import { MobileAppHeader, VisualSearchRequestPayload } from './ui/components/MobileAppHeader.tsx';
import { MobileBottomNav, MobileTab } from './ui/components/MobileBottomNav.tsx';
import { CategoryStories } from './ui/components/CategoryStories.tsx';
import { FlashSaleSection } from './ui/components/FlashSaleSection.tsx';
import { SuperOfertasBanner, QuickDiscoveryFilter } from './ui/components/SuperOfertasBanner.tsx';
import { MobileProductCard } from './ui/components/MobileProductCard.tsx';
import { ProductDetailPage } from './ui/components/ProductDetailPage.tsx';
import { CartView } from './ui/components/CartView.tsx';
import { CheckoutView } from './ui/components/CheckoutView.tsx';
import { OrdersView } from './ui/components/OrdersView.tsx';
import { LiveCommerceView } from './ui/components/LiveCommerceView.tsx';
import { CategoryBrowserView } from './ui/components/CategoryBrowserView.tsx';
import { TrendsLookbookView } from './ui/components/TrendsLookbookView.tsx';
import { UserProfileView } from './ui/components/UserProfileView.tsx';
import { AchadinhosPageView } from './ui/components/AchadinhosPageView.tsx';
import { BoutiqueImage } from './ui/components/BoutiqueImage.tsx';
import { useAuth } from './ui/context/AuthContext.tsx';
import { AchadinhoRecord, CartItem, StoreSettings, CategoryItem } from './ui/types.ts';
import {
  createDefaultStudioLayout,
  hexToRgba,
  StudioComponentConfig,
  StudioLayoutState,
} from './shared/domain/studio.ts';
import { buildAchadinhoGoUrl } from './shared/domain/liveHighlight.ts';

// Lazy loading administrativo (RNF-002: carregar módulo administrativo somente quando solicitado)
const AdminDashboard = lazy(() =>
  import('./ui/components/AdminDashboard.tsx').then(m => ({ default: m.AdminDashboard }))
);

export default function App() {
  const { user, isStaff, statusLoading } = useAuth();
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettings | null>(null);
  const [studioLayout, setStudioLayout] = useState<StudioLayoutState>(() =>
    createDefaultStudioLayout()
  );
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickDiscoveryFilter>('para-voce');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMode, setSearchMode] = useState<
    'catalog' | 'semantic' | 'keyword_fallback' | 'visual' | 'fallback'
  >('catalog');
  const [searchFallbackReason, setSearchFallbackReason] = useState<string | null>(null);
  const [visualSearchPreview, setVisualSearchPreview] = useState<{
    previewUrl: string;
    refinementText: string;
  } | null>(null);
  const [visualSearchLoading, setVisualSearchLoading] = useState(false);

  // Controle de Navegação Principal (5 Abas Mobile: Loja, Categorias, Tendências, Sacola, Perfil)
  const [activeTab, setActiveTab] = useState<MobileTab>('store');

  // Views Dedicadas
  const [selectedProductSlug, setSelectedProductSlug] = useState<string | null>(null);
  const [deepLinkedLiveProductSlug, setDeepLinkedLiveProductSlug] = useState<string | null>(null);
  const [deepLinkedLiveSceneId, setDeepLinkedLiveSceneId] = useState<string | null>(null);
  const [deepLinkedAchadinhoCode, setDeepLinkedAchadinhoCode] = useState<string | null>(null);
  const [publicAchadinhos, setPublicAchadinhos] = useState<AchadinhoRecord[]>([]);
  const [brokenAchadinhoImgs, setBrokenAchadinhoImgs] = useState<Record<string, boolean>>({});
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);

  // Banner Carousel Index
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);

  // Estado do Carrinho (Persistência Local do Usuário)
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('searchy_cart') || localStorage.getItem('aura_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Cupons e Frete
  const [couponCode, setCouponCode] = useState('');
  const [discountCents, setDiscountCents] = useState(0);
  const [shippingCents, setShippingCents] = useState(0);
  const [shippingService, setShippingService] = useState('standard');
  const [shippingOptions, setShippingOptions] = useState<any[]>([]);

  useEffect(() => {
    try {
      localStorage.setItem('searchy_cart', JSON.stringify(cartItems));
    } catch (e) {
      console.error(e);
    }
  }, [cartItems]);

  // Sincronizar URL para Produto, Rota Direta (/gestao) e Deep Links da Live (?tab=live&produto=...&cena=...&cupom=...)
  useEffect(() => {
    const syncFromUrl = (popStateData?: any) => {
      const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
      if (normalizedPath === '/gestao' || normalizedPath === '/admin') {
        setIsAdminOpen(true);
        return;
      }

      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      const prodParam = params.get('produto');
      const cenaParam = params.get('cena');
      const cupomParam = params.get('cupom');
      const achadinhoParam = params.get('achadinho');

      if (cupomParam && cupomParam.trim()) {
        setCouponCode(cupomParam.trim().toUpperCase());
      }

      if (normalizedPath === '/achadinhos' || tabParam === 'achadinhos' || Boolean(achadinhoParam)) {
        setActiveTab('achadinhos');
        setSelectedProductSlug(null);
        setDeepLinkedAchadinhoCode(achadinhoParam ? achadinhoParam.trim() : null);
        return;
      }

      if (tabParam === 'live') {
        setActiveTab('live');
        setSelectedProductSlug(null);
        setDeepLinkedLiveProductSlug(prodParam);
        setDeepLinkedLiveSceneId(cenaParam);
        return;
      }

      setDeepLinkedAchadinhoCode(null);
      if (popStateData && popStateData.productSlug) {
        setSelectedProductSlug(popStateData.productSlug);
      } else {
        setSelectedProductSlug(prodParam);
      }
    };

    const handlePopState = (e: PopStateEvent) => {
      syncFromUrl(e.state);
    };

    window.addEventListener('popstate', handlePopState);
    syncFromUrl();

    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Fecha o painel automaticamente caso a sessão de equipe seja encerrada fora da rota direta /gestao
  useEffect(() => {
    if (statusLoading) return;
    const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    const isDirectAdminUrl = normalizedPath === '/gestao' || normalizedPath === '/admin';
    if (isAdminOpen && !isStaff && !isDirectAdminUrl) {
      setIsAdminOpen(false);
    }
  }, [isAdminOpen, isStaff, statusLoading]);

  const handleOpenProduct = (slug: string) => {
    setSelectedProductSlug(slug);
    window.history.pushState({ productSlug: slug }, '', `?produto=${slug}`);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleCloseProduct = () => {
    setSelectedProductSlug(null);
    const currentParams = new URLSearchParams(window.location.search);
    if (currentParams.has('produto')) {
      currentParams.delete('produto');
      const newQuery = currentParams.toString() ? `?${currentParams.toString()}` : window.location.pathname;
      window.history.pushState({}, '', newQuery);
    }
  };

  const handleOpenAchadinhos = (code?: string | null) => {
    setSelectedProductSlug(null);
    setIsCartOpen(false);
    setIsCheckoutOpen(false);
    setIsOrdersOpen(false);
    setActiveTab('achadinhos');
    const cleanCode = code ? code.trim() : null;
    setDeepLinkedAchadinhoCode(cleanCode);
    const nextUrl = cleanCode
      ? `/achadinhos?achadinho=${encodeURIComponent(cleanCode)}`
      : '/achadinhos';
    window.history.pushState({ tab: 'achadinhos', code: cleanCode }, '', nextUrl);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleNavigateTab = (tab: MobileTab) => {
    if (tab === 'achadinhos') {
      handleOpenAchadinhos();
      return;
    }
    setActiveTab(tab);
    setDeepLinkedAchadinhoCode(null);
    const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
    if (normalizedPath === '/achadinhos') {
      window.history.pushState({}, '', '/');
    }
  };

  const handleBuyNow = (item: CartItem) => {
    handleAddToCart(item);
    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  // Carregar produtos da API (Catálogo padrão ou Busca Semântica)
  const fetchProducts = () => {
    setLoading(true);
    setFetchError(null);
    let url = '/api/v1/products';
    const params = new URLSearchParams();
    if (selectedCategory && selectedCategory !== 'envio-nacional') {
      params.append('category', selectedCategory);
    }

    if (params.toString()) {
      url += `?${params.toString()}`;
    }

    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error('Falha ao carregar coleção');
        return res.json();
      })
      .then((data) => {
        if (data.success) {
          setProducts(data.data);
          setSearchMode('catalog');
          setSearchFallbackReason(null);
        } else {
          setFetchError('Não foi possível carregar os produtos no momento.');
        }
      })
      .catch(() => {
        setFetchError('Erro de conexão ao carregar o catálogo.');
      })
      .finally(() => setLoading(false));
  };

  const runSemanticSearch = (queryText: string) => {
    setLoading(true);
    setFetchError(null);
    fetch('/api/v1/search/semantic', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: queryText,
        category: selectedCategory && selectedCategory !== 'envio-nacional' ? selectedCategory : null,
      }),
    })
      .then((res) => {
        if (!res.ok) throw new Error('Falha na busca semântica');
        return res.json();
      })
      .then((data) => {
        if (data.success && data.data) {
          setProducts(data.data.items || []);
          setSearchMode(data.data.mode || 'semantic');
          setSearchFallbackReason(data.data.fallbackReason || null);
        } else {
          fetchProducts();
        }
      })
      .catch(() => {
        setFetchError('Erro de conexão ao realizar a busca.');
      })
      .finally(() => setLoading(false));
  };

  const handleVisualSearch = async (payload: VisualSearchRequestPayload) => {
    setActiveTab('store');
    setSelectedProductSlug(null);
    setSearchQuery('');
    setVisualSearchPreview({
      previewUrl: payload.previewUrl,
      refinementText: payload.refinementText,
    });
    setVisualSearchLoading(true);
    setLoading(true);
    setFetchError(null);

    try {
      const res = await fetch('/api/v1/search/visual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: payload.imageBase64,
          mimeType: payload.mimeType,
          refinementText: payload.refinementText,
          category: selectedCategory && selectedCategory !== 'envio-nacional' ? selectedCategory : null,
        }),
      });
      const data = await res.json();
      if (data.success && data.data) {
        setProducts(data.data.items || []);
        setSearchMode(data.data.mode || 'visual');
        setSearchFallbackReason(data.data.fallbackReason || null);
      } else {
        setFetchError(data.error?.message || 'Não foi possível analisar a imagem enviada.');
      }
    } catch {
      setFetchError('Erro de conexão ao analisar a foto enviada.');
    } finally {
      setVisualSearchLoading(false);
      setLoading(false);
      setTimeout(() => scrollToCatalog(), 80);
    }
  };

  const clearAllSearch = () => {
    setSearchQuery('');
    setVisualSearchPreview(null);
    setSearchMode('catalog');
    setSearchFallbackReason(null);
  };

  const fetchStoreSettings = () => {
    fetch('/api/v1/store-settings')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setStoreSettings(data.data);
        }
      })
      .catch(err => console.error(err));
  };

  const fetchCategories = () => {
    fetch('/api/v1/categories')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setCategories(data.data);
        }
      })
      .catch(err => console.error(err));
  };

  const fetchStorefrontLayout = () => {
    fetch('/api/v1/storefront/layout')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.data?.layout) {
          setStudioLayout(data.data.layout);
        }
      })
      .catch(err => console.error(err));
  };

  const fetchPublicAchadinhos = () => {
    fetch('/api/v1/achadinhos')
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.data)) {
          setPublicAchadinhos(data.data);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchStoreSettings();
    fetchCategories();
    fetchStorefrontLayout();
    fetchPublicAchadinhos();
  }, []);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length > 0) {
      setVisualSearchPreview(null);
      const timer = setTimeout(() => {
        runSemanticSearch(trimmed);
      }, 340);
      return () => clearTimeout(timer);
    }

    if (!visualSearchPreview) {
      fetchProducts();
    }
  }, [selectedCategory, searchQuery]);

  const handleAddToCart = (item: CartItem) => {
    setCartItems(prev => {
      const existing = prev.find(i => i.variantId === item.variantId);
      if (existing) {
        return prev.map(i =>
          i.variantId === item.variantId
            ? { ...i, quantity: Math.min(i.maxStock, i.quantity + item.quantity) }
            : i
        );
      }
      return [...prev, item];
    });
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (variantId: string, quantity: number) => {
    if (quantity <= 0) {
      handleRemoveItem(variantId);
      return;
    }
    setCartItems(prev =>
      prev.map(i => (i.variantId === variantId ? { ...i, quantity } : i))
    );
  };

  const handleRemoveItem = (variantId: string) => {
    setCartItems(prev => prev.filter(i => i.variantId !== variantId));
  };

  const handleApplyCoupon = async (code: string): Promise<boolean> => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setCouponCode('');
      setDiscountCents(0);
      return false;
    }
    const subtotal = cartItems.reduce((acc, it) => acc + it.unitPriceCents * it.quantity, 0);
    try {
      const res = await fetch('/api/v1/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: clean,
          subtotalCents: subtotal,
          items: cartItems.map(it => ({
            variantId: it.variantId,
            quantity: it.quantity,
            fromLive: Boolean(it.fromLive),
            liveSceneId: it.liveSceneId ?? null,
          })),
        }),
      });
      const data = await res.json();
      if (data.success && data.data?.valid) {
        setCouponCode(data.data.code);
        setDiscountCents(data.data.discountCents);
        return true;
      }
      setDiscountCents(0);
      return false;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!couponCode) {
      if (discountCents !== 0) setDiscountCents(0);
      return;
    }
    if (cartItems.length === 0) {
      setDiscountCents(0);
      return;
    }
    const subtotal = cartItems.reduce((acc, it) => acc + it.unitPriceCents * it.quantity, 0);
    fetch('/api/v1/coupons/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: couponCode,
        subtotalCents: subtotal,
        items: cartItems.map(it => ({
          variantId: it.variantId,
          quantity: it.quantity,
          fromLive: Boolean(it.fromLive),
          liveSceneId: it.liveSceneId ?? null,
        })),
      }),
    })
      .then(r => r.json())
      .then(data => {
        if (data.success && data.data?.valid) {
          setDiscountCents(data.data.discountCents);
        } else {
          setDiscountCents(0);
        }
      })
      .catch(() => {});
  }, [cartItems, couponCode]);

  const handleCalculateShipping = async (zipCode: string) => {
    const subtotal = cartItems.reduce((acc, it) => acc + it.unitPriceCents * it.quantity, 0);
    try {
      const res = await fetch('/api/v1/shipping/calculate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipCode, itemsSubtotalCents: subtotal }),
      });
      const data = await res.json();
      if (data.success && data.data?.options) {
        setShippingOptions(data.data.options);
        const standard = data.data.options.find((o: any) => o.serviceId === 'standard') || data.data.options[0];
        setShippingService(standard.serviceId);
        setShippingCents(standard.priceCents);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const cartTotalItems = cartItems.reduce((acc, it) => acc + it.quantity, 0);
  const cartSubtotalCents = cartItems.reduce((acc, it) => acc + it.unitPriceCents * it.quantity, 0);

  const heroBanners = (storeSettings?.heroBanners && storeSettings.heroBanners.filter(b => b.isActive).length > 0)
    ? storeSettings.heroBanners.filter(b => b.isActive)
    : [
        {
          id: 'banner-1',
          title: 'Searchy • Nova Coleção',
          subtitle: 'Design autoral by Edson Grubert em Linho, Alfaiataria & Seda',
          tag: 'BY EDSON GRUBERT',
          img: '/src/assets/images/searchy_hero_collection_1796440651830.jpg',
          linkCategory: 'vestidos-macacoes',
          isActive: true,
        },
        {
          id: 'banner-2',
          title: 'Alta Alfaiataria Brasileira',
          subtitle: 'Modelagem sofisticada e tecidos nobres com caimento impecável',
          tag: 'COLEÇÃO AUTORAL',
          img: '/src/assets/images/product_alfaiataria_blazer_1796440652241.jpg',
          linkCategory: 'calcas-alfaiataria',
          isActive: true,
        },
      ];

  const currentBanner = heroBanners[Math.min(activeBannerIndex, heroBanners.length - 1)] || heroBanners[0];

  const scrollToCatalog = () => {
    const el = document.getElementById('catalogo-searchy');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const filterTabs = [
    { slug: null, label: 'Todas as peças' },
    ...(categories && categories.length > 0
      ? categories.filter(c => c.isActive).map(c => ({ slug: c.slug, label: c.name }))
      : [
          { slug: 'vestidos-macacoes', label: 'Vestidos & Macacões' },
          { slug: 'calcas-alfaiataria', label: 'Alfaiataria' },
          { slug: 'blusas-camisas', label: 'Camisas & Tops' },
          { slug: 'casacos-blazers', label: 'Casacos & Blazers' },
          { slug: 'saias-shorts', label: 'Saias & Shorts' },
          { slug: 'bolsas-acessorios', label: 'Bolsas & Acessórios' },
        ]),
  ];

  return (
    <div
      className="min-h-screen text-[#171717] font-sans flex flex-col selection:bg-[#652D3C] selection:text-[#F8F6F1]"
      style={{
        backgroundColor: studioLayout.theme.canvasColor,
        fontFamily: `'${studioLayout.theme.bodyFont}', sans-serif`,
      }}
    >
      {isAdminOpen ? (
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#F8F6F1] flex items-center justify-center p-6">
              <div className="text-center space-y-2">
                <p className="font-serif text-2xl tracking-[0.22em] text-[#171717] uppercase">
                  {storeSettings?.storeName || 'SEARCHY'}
                </p>
                <p className="text-xs text-[#5C574F]">Carregando módulo administrativo...</p>
              </div>
            </div>
          }
        >
          <AdminDashboard
            onClose={() => {
              setIsAdminOpen(false);
              const normalizedPath = window.location.pathname.replace(/\/+$/, '').toLowerCase();
              if (normalizedPath === '/gestao' || normalizedPath === '/admin') {
                window.history.replaceState({}, '', '/');
              }
            }}
            onStoreUpdated={() => {
              fetchStoreSettings();
              fetchCategories();
              fetchProducts();
              fetchStorefrontLayout();
              fetchPublicAchadinhos();
            }}
          />
        </Suspense>
      ) : isCheckoutOpen ? (
        <CheckoutView
          onClose={() => setIsCheckoutOpen(false)}
          items={cartItems}
          subtotalCents={cartSubtotalCents}
          discountCents={discountCents}
          shippingCents={shippingCents}
          couponCode={couponCode}
          shippingService={shippingService}
          onOrderSuccess={() => {
            setCartItems([]);
          }}
        />
      ) : isOrdersOpen ? (
        <OrdersView onClose={() => setIsOrdersOpen(false)} />
      ) : activeTab === 'live' ? (
        <LiveCommerceView
          onClose={() => {
            setActiveTab('store');
            setDeepLinkedLiveProductSlug(null);
            setDeepLinkedLiveSceneId(null);
            const params = new URLSearchParams(window.location.search);
            if (params.get('tab') === 'live') {
              params.delete('tab');
              params.delete('cena');
              params.delete('produto');
              const q = params.toString() ? `?${params.toString()}` : window.location.pathname;
              window.history.replaceState({}, '', q);
            }
          }}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
          onOpenProduct={(slug) => handleOpenProduct(slug)}
          storeSettings={storeSettings}
          cartCount={cartTotalItems}
          onOpenCart={() => setIsCartOpen(true)}
          deepLinkedProductSlug={deepLinkedLiveProductSlug}
          deepLinkedSceneId={deepLinkedLiveSceneId}
        />
      ) : isCartOpen || activeTab === 'cart' ? (
        <CartView
          onClose={() => {
            setIsCartOpen(false);
            if (activeTab === 'cart') setActiveTab('store');
          }}
          items={cartItems}
          onUpdateQuantity={handleUpdateQuantity}
          onRemoveItem={handleRemoveItem}
          onProceedToCheckout={() => {
            setIsCartOpen(false);
            setIsCheckoutOpen(true);
          }}
          couponCode={couponCode}
          discountCents={discountCents}
          onApplyCoupon={handleApplyCoupon}
          shippingCents={shippingCents}
          onCalculateShipping={handleCalculateShipping}
          shippingService={shippingService}
          onSelectShippingService={(service, cents) => {
            setShippingService(service);
            setShippingCents(cents);
          }}
          shippingOptions={shippingOptions}
          storeSettings={storeSettings}
        />
      ) : selectedProductSlug ? (
        <ProductDetailPage
          slug={selectedProductSlug}
          onBack={handleCloseProduct}
          onAddToCart={handleAddToCart}
          onBuyNow={handleBuyNow}
          onOpenCart={() => setIsCartOpen(true)}
          cartCount={cartTotalItems}
          onSelectProduct={(slug) => handleOpenProduct(slug)}
        />
      ) : (
        <>
          <MobileAppHeader
            searchQuery={searchQuery}
            onSearchChange={(q) => {
              setSearchQuery(q);
              if (visualSearchPreview) setVisualSearchPreview(null);
            }}
            selectedCategory={selectedCategory}
            onSelectCategory={(slug) => {
              setSelectedCategory(slug);
              handleNavigateTab('store');
            }}
            onOpenWishlist={() => handleNavigateTab('trends')}
            onOpenLive={() => handleNavigateTab('live')}
            showAchadinhosNav={publicAchadinhos.length > 0}
            isAchadinhosActive={activeTab === 'achadinhos'}
            onOpenAchadinhos={() => handleOpenAchadinhos()}
            onToggleAdmin={() => {
              if (isStaff) setIsAdminOpen(!isAdminOpen);
            }}
            isAdminOpen={isAdminOpen}
            canAccessAdmin={isStaff}
            onOpenAccount={() => {
              handleNavigateTab('profile');
              setSelectedProductSlug(null);
              setIsCartOpen(false);
              setIsCheckoutOpen(false);
              setIsOrdersOpen(false);
            }}
            isAccountActive={activeTab === 'profile'}
            userName={user?.name || null}
            storeSettings={storeSettings}
            categories={categories}
            onOpenCart={() => setIsCartOpen(true)}
            cartCount={cartTotalItems}
            onVisualSearch={handleVisualSearch}
            onClearVisualSearch={() => {
              clearAllSearch();
              fetchProducts();
            }}
            visualSearchActive={Boolean(visualSearchPreview)}
            visualSearchLoading={visualSearchLoading}
          />

          <main className="flex-1 pb-16 md:pb-0">
            {activeTab === 'store' && (
              <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
                  {studioLayout.components
                    .filter((comp) => comp.visible)
                    .map((comp: StudioComponentConfig) => {
                      const colSpanClass =
                        comp.width === '50%' ? 'lg:col-span-6' : 'lg:col-span-12';
                      const blockStyle: React.CSSProperties = {
                        backgroundColor: hexToRgba(
                          comp.style.backgroundColor,
                          comp.style.backgroundOpacity
                        ),
                        color: comp.style.textColor,
                        borderRadius: `${comp.style.borderRadius}px`,
                      };
                      const headingFontStyle: React.CSSProperties = {
                        fontFamily: `'${studioLayout.theme.headingFont}', serif`,
                      };

                      if (comp.type === 'hero_banner') {
                        return (
                          <section
                            key={comp.id}
                            aria-label={comp.name}
                            className={`${colSpanClass} overflow-hidden border border-[var(--searchy-border)]`}
                            style={blockStyle}
                          >
                            <div
                              onClick={() => {
                                if (currentBanner?.linkCategory) {
                                  setSelectedCategory(currentBanner.linkCategory);
                                  scrollToCatalog();
                                }
                              }}
                              className="relative aspect-[4/3] sm:aspect-[16/8] w-full bg-[#EDE6DB] overflow-hidden cursor-pointer group"
                            >
                              <BoutiqueImage
                                src={currentBanner.img}
                                alt={currentBanner.title}
                                fallbackLabel={currentBanner.title}
                                priority
                                className="w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.02]"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent pointer-events-none" />

                              {heroBanners.length > 1 && (
                                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 z-10">
                                  {heroBanners.map((_, idx) => (
                                    <button
                                      key={idx}
                                      type="button"
                                      aria-label={`Banner ${idx + 1}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveBannerIndex(idx);
                                      }}
                                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                        activeBannerIndex === idx
                                          ? 'w-6 bg-[#F8F6F1]'
                                          : 'w-1.5 bg-[#F8F6F1]/50'
                                      }`}
                                    />
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="px-4 py-3.5 sm:py-4 text-center">
                              <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.22em] opacity-80 font-medium mb-0.5">
                                {storeSettings?.storeName || 'SEARCHY'} ·{' '}
                                {storeSettings?.storeSubtitle || 'by Edson Grubert'}
                              </p>
                              <h1
                                className="font-medium tracking-tight max-w-2xl mx-auto"
                                style={{
                                  ...headingFontStyle,
                                  fontSize: 'var(--text-hero)',
                                  lineHeight: 1.08,
                                }}
                              >
                                {comp.subtitle || 'Essência em cada detalhe.'}
                              </h1>
                              <p className="text-xs opacity-80 mt-1 max-w-lg mx-auto">
                                {storeSettings?.storeTagline ||
                                  'Design autoral by Edson Grubert. Elegância que permanece.'}
                              </p>
                              <div className="mt-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCategory(null);
                                    scrollToCatalog();
                                  }}
                                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium tracking-wider uppercase border border-current rounded-sm hover:opacity-80 transition-opacity cursor-pointer"
                                >
                                  <span>{comp.ctaLabel || 'Conheça a coleção'}</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </section>
                        );
                      }

                      if (comp.type === 'categories') {
                        return (
                          <div
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] overflow-hidden`}
                            style={blockStyle}
                          >
                            <CategoryStories
                              selectedCategory={selectedCategory}
                              onSelectCategory={(slug) => {
                                setSelectedCategory(slug);
                                scrollToCatalog();
                              }}
                              categories={categories}
                            />
                          </div>
                        );
                      }

                      if (comp.type === 'flash_offers') {
                        return (
                          <div
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] overflow-hidden`}
                            style={blockStyle}
                          >
                            <SuperOfertasBanner
                              products={products}
                              onSelectProduct={(slug) => handleOpenProduct(slug)}
                              onApplyCoupon={handleApplyCoupon}
                              activeQuickFilter={quickFilter}
                              onSelectQuickFilter={(filter) => {
                                setQuickFilter(filter);
                                scrollToCatalog();
                              }}
                              onViewMore={() => {
                                setQuickFilter('desconto');
                                scrollToCatalog();
                              }}
                              ctaLabel={comp.ctaLabel || 'Ver mais'}
                            />
                          </div>
                        );
                      }

                      if (comp.type === 'releases') {
                        return (
                          <div
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] pt-6 overflow-hidden`}
                            style={blockStyle}
                          >
                            <FlashSaleSection
                              products={products}
                              onSelectProduct={(slug) => handleOpenProduct(slug)}
                            />
                          </div>
                        );
                      }

                      if (comp.type === 'lookbook') {
                        return (
                          <section
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] p-6 sm:p-8 flex flex-col justify-between gap-4`}
                            style={blockStyle}
                          >
                            <div className="space-y-2">
                              <p className="text-[11px] uppercase tracking-[0.22em] opacity-75 font-medium">
                                Editorial Searchy
                              </p>
                              <h2
                                className="text-2xl sm:text-3xl font-medium"
                                style={headingFontStyle}
                              >
                                {comp.name}
                              </h2>
                              <p className="text-xs sm:text-sm opacity-85 leading-relaxed max-w-md">
                                {comp.subtitle ||
                                  'Inspirações em linho, alfaiataria e seda para compor produções atemporais.'}
                              </p>
                            </div>
                            <div>
                              <button
                                type="button"
                                onClick={() => setActiveTab('trends')}
                                className="inline-flex items-center gap-2 px-5 py-2.5 border border-current text-xs font-medium uppercase tracking-wider rounded-sm hover:opacity-80 transition-opacity cursor-pointer"
                              >
                                <span>{comp.ctaLabel || 'Explorar Lookbook'}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </section>
                        );
                      }

                      if (comp.type === 'live_commerce') {
                        return (
                          <section
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] p-6 sm:p-8 flex flex-col justify-between gap-5`}
                            style={blockStyle}
                          >
                            <div className="space-y-2 max-w-xl">
                              <div className="flex items-center gap-2.5 text-xs">
                                <span className="px-2 py-0.5 bg-[#652D3C] text-[#F8F6F1] font-semibold uppercase tracking-wider rounded-xs">
                                  Ao Vivo
                                </span>
                                <span className="opacity-80">{comp.subtitle || 'Apresentação da nova coleção'}</span>
                              </div>
                              <h2
                                className="text-2xl sm:text-3xl font-medium"
                                style={headingFontStyle}
                              >
                                {comp.name || 'Searchy Live · Linho & Alfaiataria'}
                              </h2>
                              <p className="text-xs sm:text-sm opacity-85 leading-relaxed">
                                Acompanhe os detalhes de caimento e tecidos nobres apresentados ao vivo, com interação direta no chat e condição especial durante a transmissão.
                              </p>
                            </div>

                            <div>
                              <button
                                type="button"
                                onClick={() => setActiveTab('live')}
                                className="shrink-0 inline-flex items-center gap-2 px-6 py-2.5 border border-current text-xs font-medium uppercase tracking-wider rounded-sm hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap"
                              >
                                <Tv className="w-4 h-4" />
                                <span>{comp.ctaLabel || 'Assistir apresentação'}</span>
                              </button>
                            </div>
                          </section>
                        );
                      }

                      if (comp.type === 'achadinhos_showcase') {
                        if (publicAchadinhos.length === 0) {
                          return null;
                        }
                        const previewItems = publicAchadinhos.slice(
                          0,
                          comp.width === '50%' ? 2 : 3
                        );
                        return (
                          <section
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] p-5 sm:p-7 space-y-5`}
                            style={blockStyle}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                              <div>
                                <p className="text-[11px] uppercase tracking-[0.2em] opacity-75 font-medium">
                                  Curadoria Externa · Parceiros
                                </p>
                                <h2
                                  className="text-2xl sm:text-3xl font-medium mt-0.5"
                                  style={headingFontStyle}
                                >
                                  {comp.name || 'Vitrine de Achadinhos'}
                                </h2>
                                {comp.subtitle && (
                                  <p className="text-xs opacity-80 mt-1 max-w-xl">
                                    {comp.subtitle}
                                  </p>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleOpenAchadinhos()}
                                className="inline-flex items-center gap-1.5 px-4 py-2 border border-current text-xs font-medium uppercase tracking-wider rounded-sm hover:opacity-80 transition-opacity cursor-pointer whitespace-nowrap self-start sm:self-auto"
                              >
                                <span>{comp.ctaLabel || 'Ver todos os achadinhos'}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div
                              className={`grid grid-cols-1 ${
                                comp.width === '50%' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                              } gap-4`}
                            >
                              {previewItems.map((ach) => (
                                <div
                                  key={ach.id}
                                  className="bg-[#FFFDF9] text-[#171717] border border-[var(--searchy-border)] rounded-sm overflow-hidden flex flex-col justify-between"
                                >
                                  <div>
                                    <div className="aspect-[4/3] bg-[#EDE6DB] overflow-hidden border-b border-[var(--searchy-border)]">
                                      {ach.imageUrl && !brokenAchadinhoImgs[ach.id] ? (
                                        <img
                                          src={ach.imageUrl}
                                          alt={ach.title}
                                          loading="lazy"
                                          referrerPolicy="no-referrer"
                                          onError={() =>
                                            setBrokenAchadinhoImgs((prev) => ({
                                              ...prev,
                                              [ach.id]: true,
                                            }))
                                          }
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <div className="w-full h-full flex flex-col items-center justify-center text-[#5C574F] gap-1">
                                          <ImageOff className="w-5 h-5 opacity-50" />
                                          <span className="font-mono text-xs font-semibold text-[#652D3C]">
                                            #{ach.code}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                    <div className="p-3.5 space-y-1">
                                      <p className="text-[11px] text-[#5C574F] truncate">
                                        <span className="font-mono font-bold text-[#652D3C] tabular-nums">
                                          #{ach.code}
                                        </span>
                                        {' · '}Vendido por {ach.sourceLabel}
                                      </p>
                                      <h3 className="font-serif text-base font-medium text-[#171717] line-clamp-2 leading-snug">
                                        {ach.title}
                                      </h3>
                                      {ach.priceLabel && (
                                        <p className="text-xs font-mono font-semibold text-[#171717] tabular-nums">
                                          Ref. {ach.priceLabel}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  <div className="px-3.5 pb-3.5 pt-1 flex items-center gap-2">
                                    <a
                                      href={buildAchadinhoGoUrl(ach.code, 'PAGE')}
                                      target="_blank"
                                      rel="noopener noreferrer sponsored"
                                      className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-[11px] font-medium rounded-sm transition-colors whitespace-nowrap"
                                    >
                                      <span className="truncate">Ver na {ach.sourceLabel}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                    </a>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <p className="text-[11px] opacity-75">
                              Curadoria com links externos de lojas parceiras. Preços referenciais sujeitos a alteração no site de destino.
                            </p>
                          </section>
                        );
                      }

                      if (comp.type === 'editorial_story') {
                        return (
                          <section
                            key={comp.id}
                            className={`${colSpanClass} border border-[var(--searchy-border)] p-6 sm:p-10 text-center space-y-3`}
                            style={blockStyle}
                          >
                            <p className="text-[11px] uppercase tracking-[0.22em] opacity-75 font-medium">
                              Searchy · by Edson Grubert
                            </p>
                            <h2
                              className="text-2xl sm:text-3xl font-medium max-w-2xl mx-auto"
                              style={headingFontStyle}
                            >
                              {comp.name}
                            </h2>
                            <p className="text-xs sm:text-sm opacity-85 max-w-xl mx-auto leading-relaxed">
                              {comp.subtitle}
                            </p>
                          </section>
                        );
                      }

                      // catalog_grid
                      return (
                        <section
                          key={comp.id}
                          id="catalogo-searchy"
                          className={`${colSpanClass} border border-[var(--searchy-border)] p-5 sm:p-7`}
                          style={blockStyle}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
                            <div>
                              <p className="text-[11px] uppercase tracking-[0.2em] opacity-75 font-medium">
                                Curadoria Permanente
                              </p>
                              <h2
                                className="font-medium mt-0.5"
                                style={{
                                  ...headingFontStyle,
                                  fontSize: 'var(--text-section)',
                                }}
                              >
                                {comp.name || 'Acervo Searchy'}
                              </h2>
                            </div>

                            <div className="flex items-center gap-2 text-xs opacity-80 tabular-nums">
                              <span>
                                {products.length} {products.length === 1 ? 'peça' : 'peças'}
                              </span>
                              {(selectedCategory || searchQuery || visualSearchPreview) && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedCategory(null);
                                      clearAllSearch();
                                      fetchProducts();
                                    }}
                                    className="font-medium underline underline-offset-2 cursor-pointer"
                                  >
                                    Limpar filtros
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {(visualSearchPreview || searchQuery.trim().length > 0) && (
                            <div className="mb-5 p-3.5 bg-[#FFFDF9] border border-[var(--searchy-border-strong)] rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {visualSearchPreview ? (
                                  <img
                                    src={visualSearchPreview.previewUrl}
                                    alt="Referência da busca visual"
                                    className="w-11 h-14 object-cover rounded-xs border border-[var(--searchy-border)] shrink-0"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-xs bg-[#EDE6DB] flex items-center justify-center shrink-0 text-[#652D3C]">
                                    <Sparkles className="w-4 h-4" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-[#171717] flex items-center gap-1.5 flex-wrap">
                                    {visualSearchPreview ? (
                                      <>
                                        <Camera className="w-3.5 h-3.5 text-[#652D3C]" />
                                        <span>
                                          {searchMode === 'visual'
                                            ? 'Peças semelhantes à foto enviada'
                                            : 'Sugestões do acervo para sua referência'}
                                        </span>
                                      </>
                                    ) : (
                                      <span>
                                        {searchMode === 'semantic'
                                          ? `Curadoria inteligente para "${searchQuery.trim()}"`
                                          : `Resultados no catálogo para "${searchQuery.trim()}"`}
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-[#5C574F] truncate">
                                      {searchFallbackReason === 'QUOTA_EXCEEDED'
                                        ? 'Exibindo busca tradicional do catálogo.'
                                        : searchFallbackReason === 'EMBEDDING_DISABLED' ||
                                            searchFallbackReason === 'SEMANTIC_DISABLED' ||
                                            searchFallbackReason === 'VISUAL_DISABLED'
                                          ? 'Exibindo busca tradicional do catálogo.'
                                          : searchFallbackReason === 'INDEX_EMPTY' ||
                                              searchFallbackReason === 'NO_API_KEY'
                                            ? 'Exibindo busca tradicional do catálogo.'
                                            : visualSearchPreview?.refinementText
                                              ? `Refinamento: "${visualSearchPreview.refinementText}"`
                                              : 'Ordenação por afinidade de estilo, tecido e ocasião.'}
                                  </p>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => {
                                  clearAllSearch();
                                  fetchProducts();
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#171717] bg-[#F8F6F1] hover:bg-[#EDE6DB] border border-[var(--searchy-border)] rounded-xs shrink-0 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Limpar busca</span>
                              </button>
                            </div>
                          )}

                          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-4 mb-4">
                            {filterTabs.map((tab) => {
                              const isActive = selectedCategory === tab.slug;
                              return (
                                <button
                                  key={tab.slug || 'all'}
                                  type="button"
                                  onClick={() => setSelectedCategory(tab.slug)}
                                  className={`px-3.5 py-2 text-xs font-medium rounded-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                                    isActive
                                      ? 'bg-[#171717] text-[#F8F6F1]'
                                      : 'bg-[#EDE6DB]/80 text-[#5C574F] hover:bg-[#EDE6DB] hover:text-[#171717]'
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              );
                            })}
                          </div>

                          {loading ? (
                            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                              {[1, 2, 3, 4].map((skeleton) => (
                                <div
                                  key={skeleton}
                                  className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm overflow-hidden"
                                >
                                  <div className="aspect-[3/4] w-full skeleton-shimmer" />
                                  <div className="p-4 space-y-2.5">
                                    <div className="h-3 w-2/3 skeleton-shimmer rounded-xs" />
                                    <div className="h-4 w-5/6 skeleton-shimmer rounded-xs" />
                                    <div className="h-4 w-1/3 skeleton-shimmer rounded-xs mt-2" />
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : fetchError ? (
                            <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-10 text-center text-[#171717]">
                              <p className="font-serif text-lg mb-1">{fetchError}</p>
                              <p className="text-xs text-[#5C574F] mb-5">
                                Verifique sua conexão e tente novamente.
                              </p>
                              <button
                                type="button"
                                onClick={fetchProducts}
                                className="px-5 py-2 bg-[#171717] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer hover:bg-[#652D3C] transition-colors"
                              >
                                Tentar novamente
                              </button>
                            </div>
                          ) : products.length === 0 ? (
                            <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-10 text-center text-[#171717]">
                              <p className="font-serif text-lg mb-1">Nenhuma peça encontrada</p>
                              <p className="text-xs text-[#5C574F] mb-5">
                                Explore outras categorias ou limpe sua busca para ver toda a coleção.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedCategory(null);
                                  clearAllSearch();
                                  fetchProducts();
                                }}
                                className="px-5 py-2 bg-[#171717] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer hover:bg-[#652D3C] transition-colors"
                              >
                                Ver toda a coleção
                              </button>
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                              {[...products]
                                .sort((a, b) => {
                                  if (quickFilter === 'desconto') {
                                    const da = (a.maxPriceCents || 0) - (a.minPriceCents || 0);
                                    const db = (b.maxPriceCents || 0) - (b.minPriceCents || 0);
                                    return db - da;
                                  }
                                  if (quickFilter === 'novidades') {
                                    return String(b.createdAt || '').localeCompare(
                                      String(a.createdAt || '')
                                    );
                                  }
                                  if (quickFilter === 'mais-vendidos') {
                                    return (a.minPriceCents || 0) - (b.minPriceCents || 0);
                                  }
                                  return 0;
                                })
                                .map((product) => (
                                  <MobileProductCard
                                    key={product.id}
                                    product={product}
                                    onSelect={(slug) => handleOpenProduct(slug)}
                                  />
                                ))}
                            </div>
                          )}
                        </section>
                      );
                    })}
                </div>
              </div>
            )}

            {activeTab === 'categories' && (
              <CategoryBrowserView
                products={products}
                onSelectProduct={(slug) => handleOpenProduct(slug)}
                categories={categories}
              />
            )}

            {activeTab === 'trends' && (
              <TrendsLookbookView onSelectProduct={(slug) => handleOpenProduct(slug)} />
            )}

            {activeTab === 'achadinhos' && (
              <AchadinhosPageView
                initialCode={deepLinkedAchadinhoCode}
                storeName={storeSettings?.storeName || 'SEARCHY'}
                onBackToStore={() => handleNavigateTab('store')}
                onSyncCodeInUrl={(nextCode) => {
                  setDeepLinkedAchadinhoCode(nextCode);
                  const nextUrl = nextCode
                    ? `/achadinhos?achadinho=${encodeURIComponent(nextCode)}`
                    : '/achadinhos';
                  window.history.replaceState({ tab: 'achadinhos', code: nextCode }, '', nextUrl);
                }}
              />
            )}

            {activeTab === 'profile' && (
              <UserProfileView
                onOpenOrders={() => setIsOrdersOpen(true)}
                onToggleAdmin={() => setIsAdminOpen(!isAdminOpen)}
                isAdminOpen={isAdminOpen}
                onSelectProduct={(slug) => handleOpenProduct(slug)}
              />
            )}
          </main>

          {/* Rodapé Editorial Boutique */}
          <footer className="bg-[#171717] text-[#F8F6F1] border-t border-[var(--searchy-border)] pb-16 md:pb-0">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-8 items-start">
              <div>
                <p className="font-serif text-2xl tracking-[0.24em] uppercase text-[#F8F6F1]">
                  {storeSettings?.storeName || 'SEARCHY'}
                </p>
                <p className="font-serif italic text-sm text-[#D8CBBB] mt-1">
                  {storeSettings?.storeSubtitle || 'by Edson Grubert'}
                </p>
                <div className="w-12 h-px bg-[#A58B64] my-4" />
                <p className="text-xs text-[#D8CBBB]/80">
                  Moda autoral · Identidade · Elegância
                </p>
              </div>

              <div className="space-y-2 text-xs">
                <p className="uppercase tracking-widest text-[#A58B64] font-medium mb-3">
                  Navegação
                </p>
                <div className="flex flex-col items-start gap-2 text-[#F8F6F1]/85">
                  <button onClick={() => handleNavigateTab('store')} className="hover:text-[#D8CBBB] cursor-pointer">
                    Coleção Principal
                  </button>
                  <button onClick={() => handleNavigateTab('trends')} className="hover:text-[#D8CBBB] cursor-pointer">
                    Lookbook &amp; Tendências
                  </button>
                  {publicAchadinhos.length > 0 && (
                    <button onClick={() => handleOpenAchadinhos()} className="hover:text-[#D8CBBB] cursor-pointer">
                      Achadinhos Parceiros
                    </button>
                  )}
                  <button onClick={() => handleNavigateTab('live')} className="hover:text-[#D8CBBB] cursor-pointer">
                    Searchy Live
                  </button>
                  <button onClick={() => setIsOrdersOpen(true)} className="hover:text-[#D8CBBB] cursor-pointer">
                    Meus Pedidos
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-xs text-[#D8CBBB]/90">
                <p className="uppercase tracking-widest text-[#A58B64] font-medium mb-3">
                  Atelier &amp; Contato
                </p>
                <p>{storeSettings?.contact?.address || 'Jardins, São Paulo - SP'}</p>
                <p>{storeSettings?.contact?.email || 'contato@searchygrubert.com.br'}</p>
                <p>{storeSettings?.contact?.instagram || '@searchy.edsongrubert'}</p>
                <p className="text-[11px] text-[#D8CBBB]/60 pt-2">
                  CNPJ {storeSettings?.contact?.cnpj || '48.912.345/0001-88'}
                </p>
              </div>
            </div>
          </footer>

          <MobileBottomNav
            activeTab={activeTab}
            onTabChange={(tab) => {
              if (tab === 'cart') {
                setIsCartOpen(true);
              } else {
                handleNavigateTab(tab);
              }
            }}
            cartCount={cartTotalItems}
          />
        </>
      )}
    </div>
  );
}
