import React, { useState, useEffect } from 'react';
import {
  Store,
  Package,
  Tags,
  Ticket,
  ShoppingBag,
  BarChart3,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  Search,
  RefreshCw,
  AlertTriangle,
  Image as ImageIcon,
  ArrowLeft,
  Phone,
  FileText,
  Sparkles,
  Tv,
  Radio,
  Send,
  Zap,
  Users,
  Shield,
  Lock,
  LogOut,
  KeyRound,
  LayoutTemplate,
  Copy,
  Download,
  ArrowUp,
  ArrowDown,
  Camera,
  Activity,
} from 'lucide-react';
import { formatBRL } from '../../shared/domain/money.ts';
import {
  StoreSettings,
  HeroBanner,
  CategoryItem,
  EmbeddingCoverageStats,
} from '../types.ts';
import { useAuth, AuthRole } from '../context/AuthContext.tsx';
import { SearchyStudioView } from './SearchyStudioView.tsx';
import { MediaLibraryView, MediaPickerModal } from './MediaLibraryView.tsx';
import { LookbookManagerView } from './LookbookManagerView.tsx';
import { EmbeddingAdminPanel } from './EmbeddingAdminPanel.tsx';
import { UsageEstimatorPanel } from './UsageEstimatorPanel.tsx';

interface AdminDashboardProps {
  onClose: () => void;
  onStoreUpdated?: () => void;
}

type AdminTab =
  | 'studio'
  | 'settings'
  | 'products'
  | 'embeddings'
  | 'usage'
  | 'categories'
  | 'coupons'
  | 'orders'
  | 'metrics'
  | 'media'
  | 'lookbook'
  | 'live'
  | 'team';
type AdminSubView = null | 'product_form' | 'category_form' | 'coupon_form' | 'order_details';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onClose, onStoreUpdated }) => {
  const { user, isStaff, ownerClaimed, statusLoading, login, claimOwner, logout, authFetch } =
    useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('settings');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [teamUsers, setTeamUsers] = useState<any[]>([]);
  const [auditLogsList, setAuditLogsList] = useState<any[]>([]);
  const [newMember, setNewMember] = useState<{
    name: string;
    email: string;
    password: string;
    role: AuthRole;
  }>({ name: '', email: '', password: '', role: 'OPERATOR' });
  const [subView, setSubView] = useState<AdminSubView>(null);
  const [loading, setLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [returnRequests, setReturnRequests] = useState<any[]>([]);
  const [ordersSubTab, setOrdersSubTab] = useState<'orders' | 'returns'>('orders');
  const [dashboardMetrics, setDashboardMetrics] = useState<any | null>(null);
  const [liveSession, setLiveSession] = useState<any | null>(null);
  const [hostChatMessage, setHostChatMessage] = useState('');
  const [customLiveDiscount, setCustomLiveDiscount] = useState<number>(20);

  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState<string>('all');
  const [embeddingStats, setEmbeddingStats] = useState<EmbeddingCoverageStats | null>(null);
  const [reindexingEmbeddings, setReindexingEmbeddings] = useState(false);

  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [editingCategory, setEditingCategory] = useState<any | null>(null);
  const [editingCoupon, setEditingCoupon] = useState<any | null>(null);
  const [viewingOrder, setViewingOrder] = useState<any | null>(null);

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [adjustingVariantId, setAdjustingVariantId] = useState<string | null>(null);
  const [newStockQty, setNewStockQty] = useState<number>(10);
  const [inventoryMovements, setInventoryMovements] = useState<any[]>([]);
  const [stockMoveVariantId, setStockMoveVariantId] = useState<string>('');
  const [stockMoveMode, setStockMoveMode] = useState<'ENTRY' | 'EXIT' | 'SET'>('ENTRY');
  const [stockMoveQty, setStockMoveQty] = useState<number>(5);
  const [stockMoveReason, setStockMoveReason] = useState<string>('');
  const [mediaPickerTarget, setMediaPickerTarget] = useState<
    | null
    | { kind: 'product_image'; index?: number }
    | { kind: 'category' }
    | { kind: 'banner'; index: number }
  >(null);

  const showNotification = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedbackMessage({ text, type });
    setTimeout(() => {
      setFeedbackMessage(null);
    }, 3500);
  };

  const loadAllData = async () => {
    if (!user || !isStaff) return;
    setLoading(true);
    try {
      const canEditCatalog = user.role === 'OWNER' || user.role === 'EDITOR';
      const canManageOrders = user.role === 'OWNER' || user.role === 'OPERATOR';
      const isOwner = user.role === 'OWNER';

      const [
        resSettings,
        resProducts,
        resCategories,
        resCoupons,
        resOrders,
        resReturns,
        resMetrics,
        resLive,
        resUsers,
        resAudits,
        resMovements,
        resEmbStatus,
      ] = await Promise.all([
        authFetch('/api/v1/store-settings').then(r => r.json()),
        authFetch('/api/v1/admin/products').then(r => r.json()),
        authFetch('/api/v1/admin/categories').then(r => r.json()),
        canEditCatalog ? authFetch('/api/v1/admin/coupons').then(r => r.json()) : Promise.resolve({ success: false }),
        canManageOrders ? authFetch('/api/v1/admin/orders').then(r => r.json()) : Promise.resolve({ success: false }),
        canManageOrders ? authFetch('/api/v1/admin/returns').then(r => r.json()) : Promise.resolve({ success: false }),
        authFetch('/api/v1/admin/dashboard').then(r => r.json()),
        authFetch('/api/v1/live/current').then(r => r.json()),
        isOwner ? authFetch('/api/v1/admin/users').then(r => r.json()) : Promise.resolve({ success: false }),
        isOwner ? authFetch('/api/v1/admin/audit-logs').then(r => r.json()) : Promise.resolve({ success: false }),
        authFetch('/api/v1/admin/inventory/movements').then(r => r.json()),
        authFetch('/api/v1/admin/embeddings/status').then(r => r.json()),
      ]);

      if (resSettings.success) setSettings(resSettings.data);
      if (resProducts.success) setProducts(resProducts.data);
      if (resCategories.success) setCategories(resCategories.data);
      if (resCoupons.success) setCoupons(resCoupons.data);
      if (resOrders.success) setOrders(resOrders.data);
      if (resReturns.success) setReturnRequests(resReturns.data || []);
      if (resMetrics.success) setDashboardMetrics(resMetrics.data);
      if (resUsers.success) setTeamUsers(resUsers.data);
      if (resAudits.success) setAuditLogsList(resAudits.data);
      if (resMovements.success) setInventoryMovements(resMovements.data || []);
      if (resEmbStatus.success) setEmbeddingStats(resEmbStatus.data);
      if (resLive.success) {
        setLiveSession(resLive.data);
        if (resLive.data.flashDiscountPercent) {
          setCustomLiveDiscount(resLive.data.flashDiscountPercent);
        }
      }
    } catch (err) {
      console.error('Erro ao carregar dados administrativos:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleReindexEmbeddings = async (force = false) => {
    if (reindexingEmbeddings) return;
    setReindexingEmbeddings(true);
    try {
      const res = await authFetch('/api/v1/admin/embeddings/reindex', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ force }),
      });
      const json = await res.json();
      if (json.success && json.data) {
        const d = json.data;
        if (d.stats) setEmbeddingStats(d.stats);
        if (d.disabled) {
          showNotification(
            'Embeddings estão desativados. Reative na aba IA & Embeddings para indexar.',
            'error'
          );
        } else if (d.quotaExceeded) {
          showNotification(
            `Limite diário gratuito atingido (${d.indexedCount} indexadas agora; busca segue usando vetores salvos e catálogo).`,
            'error'
          );
        } else if (d.failedCount > 0 && d.lastError) {
          showNotification(
            `${d.indexedCount} indexadas, ${d.skippedCount} atualizadas, ${d.failedCount} com aviso: ${d.lastError}`,
            'error'
          );
        } else {
          showNotification(
            `Indexação concluída: ${d.indexedCount} nova(s), ${d.skippedCount} já em dia.`
          );
        }
        await loadAllData();
      } else {
        showNotification(json.error?.message || 'Erro ao reindexar catálogo.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao indexar vetores.', 'error');
    } finally {
      setReindexingEmbeddings(false);
    }
  };

  const handleUpdateLiveSettings = async (updates: any) => {
    try {
      const res = await authFetch('/api/v1/admin/live/session', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success) {
        setLiveSession(data.data);
        showNotification('Configurações da Live atualizadas com sucesso!');
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao salvar configurações da live', 'error');
    }
  };

  const handleHighlightProduct = async (productId: string) => {
    try {
      const res = await authFetch('/api/v1/admin/live/highlight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          flashDiscountPercent: customLiveDiscount,
          pinnedMessage: `OFERTA NO AR: ${customLiveDiscount}% OFF exclusivo nesta live!`,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setLiveSession(data.data);
        showNotification('OFERTA DISPARADA EM TEMPO REAL PARA TODOS OS CLIENTES!');
      } else {
        showNotification(data.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao disparar oferta ao vivo', 'error');
    }
  };

  const handleClearHighlight = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/clear-highlight', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setLiveSession(data.data);
        showNotification('Destaque da live pausado com sucesso.');
      }
    } catch {
      showNotification('Erro ao pausar oferta', 'error');
    }
  };

  const handleSendHostChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostChatMessage.trim()) return;
    try {
      await authFetch('/api/v1/live/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName: user?.name || 'Edson Grubert (Apresentador)',
          message: hostChatMessage.trim(),
          isHost: true,
        }),
      });
      setHostChatMessage('');
      const res = await authFetch('/api/v1/live/current').then(r => r.json());
      if (res.success) setLiveSession(res.data);
      showNotification('Mensagem oficial enviada no chat da live!');
    } catch {
      showNotification('Erro ao enviar mensagem', 'error');
    }
  };

  const handleDeleteLiveChatMessage = async (msgId: string) => {
    try {
      const res = await authFetch(`/api/v1/admin/live/chat/${encodeURIComponent(msgId)}`, {
        method: 'DELETE',
      }).then((r) => r.json());
      if (res.success) {
        setLiveSession(res.data);
        showNotification('Mensagem removida do chat da live.');
      } else {
        showNotification(res.error?.message || 'Erro ao remover mensagem.', 'error');
      }
    } catch {
      showNotification('Erro ao remover mensagem do chat.', 'error');
    }
  };

  const handleResetLiveDemoData = async () => {
    try {
      const res = await authFetch('/api/v1/admin/live/reset-demo', {
        method: 'POST',
      }).then((r) => r.json());
      if (res.success) {
        setLiveSession(res.data);
        showNotification('Chat de demonstração limpo e contadores sincronizados para a live real!');
      } else {
        showNotification(res.error?.message || 'Erro ao limpar dados de teste.', 'error');
      }
    } catch {
      showNotification('Erro ao limpar dados de teste da live.', 'error');
    }
  };

  useEffect(() => {
    if (user && isStaff) {
      if (user.role === 'OPERATOR') {
        setActiveTab(prev =>
          prev === 'studio' ||
          prev === 'settings' ||
          prev === 'categories' ||
          prev === 'coupons' ||
          prev === 'media' ||
          prev === 'lookbook' ||
          prev === 'team'
            ? 'orders'
            : prev
        );
      } else if (user.role === 'EDITOR') {
        setActiveTab(prev => (prev === 'orders' || prev === 'team') ? 'studio' : prev);
      }
      loadAllData();
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [user?.id, user?.role]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setLoading(true);

    try {
      const res = await authFetch('/api/v1/admin/store-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (data.success) {
        setSettings(data.data);
        showNotification('Configurações da loja e identidade visual salvas com sucesso!');
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Erro ao salvar configurações.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao salvar configurações.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAddBanner = () => {
    if (!settings) return;
    const newBanner: HeroBanner = {
      id: `banner-${Date.now()}`,
      title: 'Nova Campanha Especial',
      subtitle: 'Design autoral e elegância contemporânea',
      tag: 'NOVA COLEÇÃO',
      img: '/src/assets/images/searchy_hero_collection_1796440651830.jpg',
      linkCategory: '',
      isActive: true,
    };
    setSettings({
      ...settings,
      heroBanners: [...settings.heroBanners, newBanner],
    });
  };

  const handleUpdateBanner = (index: number, field: keyof HeroBanner, value: any) => {
    if (!settings) return;
    const updated = [...settings.heroBanners];
    updated[index] = { ...updated[index], [field]: value };
    setSettings({ ...settings, heroBanners: updated });
  };

  const handleRemoveBanner = (index: number) => {
    if (!settings) return;
    const updated = settings.heroBanners.filter((_, idx) => idx !== index);
    setSettings({ ...settings, heroBanners: updated });
  };

  const handleOpenNewProduct = () => {
    setEditingProduct({
      name: '',
      slug: '',
      categoryId: categories[0]?.id || '',
      description: '',
      fabricDetails: '',
      careInstructions: '',
      isActive: true,
      images: [
        {
          url: '/src/assets/images/product_vestido_linho_1796440652245.jpg',
          isCover: true,
        },
      ],
      variants: [
        {
          size: 'P',
          colorName: 'Preto Clássico',
          colorHex: '#18181b',
          priceCents: 29900,
          promoPriceCents: null,
          stock: 10,
        },
        {
          size: 'M',
          colorName: 'Preto Clássico',
          colorHex: '#18181b',
          priceCents: 29900,
          promoPriceCents: null,
          stock: 15,
        },
        {
          size: 'G',
          colorName: 'Preto Clássico',
          colorHex: '#18181b',
          priceCents: 29900,
          promoPriceCents: null,
          stock: 8,
        },
      ],
    });
    setSubView('product_form');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleOpenEditProduct = (prod: any) => {
    setEditingProduct(JSON.parse(JSON.stringify(prod)));
    setSubView('product_form');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    if (!editingProduct.name.trim()) {
      showNotification('O nome do produto é obrigatório.', 'error');
      return;
    }

    setLoading(true);
    try {
      const isNew = !editingProduct.id;
      const url = isNew ? '/api/v1/admin/products' : `/api/v1/admin/products/${editingProduct.id}`;
      const method = isNew ? 'POST' : 'PUT';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingProduct),
      });
      const data = await res.json();
      if (data.success) {
        showNotification(isNew ? 'Produto criado com sucesso!' : 'Produto atualizado com sucesso!');
        setSubView(null);
        setEditingProduct(null);
        loadAllData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Erro ao salvar produto.', 'error');
      }
    } catch {
      showNotification('Erro de comunicação com o servidor.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleProduct = async (id: string) => {
    try {
      const res = await authFetch(`/api/v1/admin/products/${id}/toggle`, { method: 'PATCH' });
      const data = await res.json();
      if (data.success) {
        setProducts(prev => prev.map(p => p.id === id ? { ...p, isActive: data.data.isActive } : p));
        showNotification('Status do produto alterado!');
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Sem permissão para alterar produto.', 'error');
      }
    } catch {
      showNotification('Erro ao alternar status do produto.', 'error');
    }
  };

  const handleDeleteProduct = async (id: string) => {
    setConfirmDeleteKey(null);
    try {
      const res = await authFetch(`/api/v1/admin/products/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setProducts(prev => prev.filter(p => p.id !== id));
        showNotification('Produto excluído com sucesso!');
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Sem permissão para excluir produto.', 'error');
      }
    } catch {
      showNotification('Erro ao excluir produto.', 'error');
    }
  };

  const handleDuplicateProduct = async (id: string) => {
    try {
      const res = await authFetch(`/api/v1/admin/products/${id}/duplicate`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showNotification('Produto duplicado com estoque zerado (rascunho oculto).');
        await loadAllData();
      } else {
        showNotification(data.error?.message || 'Erro ao duplicar produto.', 'error');
      }
    } catch {
      showNotification('Erro ao duplicar produto.', 'error');
    }
  };

  const handleExportCatalogCsv = async () => {
    try {
      const res = await authFetch('/api/v1/admin/products/export/csv');
      if (!res.ok) {
        showNotification('Não foi possível exportar CSV.', 'error');
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'catalogo-searchy-skus.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotification('Planilha CSV do catálogo exportada!');
    } catch {
      showNotification('Erro ao exportar CSV.', 'error');
    }
  };

  const handleSubmitStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetVariant =
      stockMoveVariantId || products[0]?.variants?.[0]?.id || '';
    if (!targetVariant) {
      showNotification('Selecione uma variante/SKU para movimentar.', 'error');
      return;
    }
    try {
      const res = await authFetch('/api/v1/admin/inventory/adjust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          variantId: targetVariant,
          mode: stockMoveMode,
          quantity: stockMoveQty,
          reason: stockMoveReason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showNotification('Movimentação de estoque registrada!');
        setStockMoveReason('');
        await loadAllData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(json.error?.message || 'Erro ao movimentar estoque.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao movimentar estoque.', 'error');
    }
  };

  const handleOpenNewCategory = () => {
    setEditingCategory({
      name: '',
      slug: '',
      description: '',
      imageUrl: '/src/assets/images/product_vestido_linho_1796440652245.jpg',
      position: categories.length + 1,
      isActive: true,
    });
    setSubView('category_form');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleOpenEditCategory = (cat: any) => {
    setEditingCategory(JSON.parse(JSON.stringify(cat)));
    setSubView('category_form');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCategory) return;

    if (!editingCategory.name.trim()) {
      showNotification('O nome da categoria é obrigatório.', 'error');
      return;
    }

    setLoading(true);
    try {
      const isNew = !editingCategory.id;
      const url = isNew ? '/api/v1/admin/categories' : `/api/v1/admin/categories/${editingCategory.id}`;
      const method = isNew ? 'POST' : 'PUT';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingCategory),
      });
      const data = await res.json();
      if (data.success) {
        showNotification(isNew ? 'Categoria criada com sucesso!' : 'Categoria atualizada!');
        setSubView(null);
        setEditingCategory(null);
        loadAllData();
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Erro ao salvar categoria.', 'error');
      }
    } catch {
      showNotification('Erro ao salvar categoria.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setConfirmDeleteKey(null);
    try {
      const res = await authFetch(`/api/v1/admin/categories/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setCategories(prev => prev.filter(c => c.id !== id));
        showNotification('Categoria removida!');
        if (onStoreUpdated) onStoreUpdated();
      } else {
        showNotification(data.error?.message || 'Não foi possível remover a categoria.', 'error');
      }
    } catch {
      showNotification('Erro ao excluir categoria.', 'error');
    }
  };

  const handleOpenNewCoupon = () => {
    setEditingCoupon({
      code: '',
      discountType: 'PERCENT',
      discountValue: 10,
      minOrderCents: 0,
      maxDiscountCents: null,
      isActive: true,
    });
    setSubView('coupon_form');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleOpenEditCoupon = (coup: any) => {
    setEditingCoupon(JSON.parse(JSON.stringify(coup)));
    setSubView('coupon_form');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCoupon) return;

    if (!editingCoupon.code.trim()) {
      showNotification('Código de cupom obrigatório.', 'error');
      return;
    }

    setLoading(true);
    try {
      const isNew = !editingCoupon.id;
      const url = isNew ? '/api/v1/admin/coupons' : `/api/v1/admin/coupons/${editingCoupon.id}`;
      const method = isNew ? 'POST' : 'PUT';

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingCoupon),
      });
      const data = await res.json();
      if (data.success) {
        showNotification(isNew ? 'Cupom criado!' : 'Cupom atualizado!');
        setSubView(null);
        setEditingCoupon(null);
        loadAllData();
      } else {
        showNotification(data.error?.message || 'Erro ao salvar cupom.', 'error');
      }
    } catch {
      showNotification('Erro ao salvar cupom.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    setConfirmDeleteKey(null);
    try {
      const res = await authFetch(`/api/v1/admin/coupons/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (data.success) {
        setCoupons(prev => prev.filter(c => c.id !== id));
        showNotification('Cupom removido!');
      }
    } catch {
      showNotification('Erro ao excluir cupom.', 'error');
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, updates: { orderStatus?: string; paymentStatus?: string; fulfillmentStatus?: string }) => {
    try {
      const res = await authFetch(`/api/v1/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('Status do pedido atualizado!');
        loadAllData();
        if (viewingOrder && viewingOrder.id === orderId) {
          setViewingOrder({ ...viewingOrder, ...updates });
        }
      } else {
        showNotification(data.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao atualizar status do pedido.', 'error');
    }
  };

  const handleUpdateReturnStatus = async (returnId: string, status: string) => {
    try {
      const res = await authFetch(`/api/v1/admin/returns/${returnId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('Solicitação de troca/devolução atualizada!');
        loadAllData();
      } else {
        showNotification(data.error?.message || 'Sem permissão.', 'error');
      }
    } catch {
      showNotification('Erro ao atualizar solicitação de troca.', 'error');
    }
  };

  const handleAdjustStock = async (variantId: string) => {
    try {
      const res = await authFetch('/api/v1/admin/inventory/adjust', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ variantId, totalQuantity: newStockQty }),
      });
      const resJson = await res.json();
      if (resJson.success) {
        setAdjustingVariantId(null);
        showNotification('Estoque atualizado com sucesso!');
        loadAllData();
      } else {
        showNotification(resJson.error?.message || 'Sem permissão.', 'error');
      }
    } catch (err) {
      console.error(err);
      showNotification('Erro ao atualizar estoque.', 'error');
    }
  };

  const handleCreateTeamMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await authFetch('/api/v1/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newMember),
      });
      const data = await res.json();
      if (data.success) {
        setNewMember({ name: '', email: '', password: '', role: 'OPERATOR' });
        showNotification('Membro da equipe cadastrado com sucesso!');
        loadAllData();
      } else {
        showNotification(data.error?.message || 'Erro ao criar usuário.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao criar usuário.', 'error');
    }
  };

  const handleUpdateUserRole = async (targetUserId: string, role: AuthRole) => {
    try {
      const res = await authFetch(`/api/v1/admin/users/${targetUserId}/role`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role }),
      });
      const data = await res.json();
      if (data.success) {
        showNotification('Permissão atualizada!');
        loadAllData();
      } else {
        showNotification(data.error?.message || 'Não foi possível atualizar papel.', 'error');
      }
    } catch {
      showNotification('Erro ao atualizar papel.', 'error');
    }
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch = productSearch === '' ||
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.description.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.slug.toLowerCase().includes(productSearch.toLowerCase());

    const matchesCategory = productCategoryFilter === 'all' || p.categoryId === productCategoryFilter;
    return matchesSearch && matchesCategory;
  });

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthSubmitting(true);
    setAuthError(null);
    const res = !ownerClaimed
      ? await claimOwner({ name: authName, email: authEmail, password: authPassword })
      : await login(authEmail, authPassword);
    if (!res.ok) {
      setAuthError(res.error || 'Falha na autenticação.');
    } else if (res.user && res.user.role === 'CUSTOMER') {
      setAuthError('Esta conta possui perfil Cliente e não tem acesso ao Painel Searchy Management.');
    } else {
      setAuthPassword('');
    }
    setAuthSubmitting(false);
  };

  if (!user || !isStaff) {
    return (
      <div className="min-h-screen bg-[#F8F6F1] text-[#171717] font-sans flex flex-col">
        <header className="bg-[#171717] text-[#F8F6F1] border-b border-zinc-800">
          <div className="max-w-5xl mx-auto px-4 py-3.5 flex items-center justify-between">
            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 text-xs font-medium text-[#D8CBBB] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar para a Loja</span>
            </button>
            <span className="font-serif tracking-[0.22em] text-sm uppercase">
              SEARCHY MANAGEMENT
            </span>
            <span className="text-[11px] text-[#A58B64] font-mono">RBAC</span>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-6 sm:p-7 space-y-5 shadow-sm">
            {statusLoading ? (
              <div className="py-10 text-center text-xs text-[#5C574F]">
                Verificando acesso administrativo...
              </div>
            ) : user && !isStaff ? (
              <div className="space-y-4 text-center">
                <Lock className="w-8 h-8 text-[#652D3C] mx-auto" />
                <h1 className="font-serif text-xl text-[#171717]">Acesso Restrito à Equipe</h1>
                <p className="text-xs text-[#5C574F] leading-relaxed">
                  Você está conectado como <strong>{user.email}</strong> (perfil{' '}
                  <strong>Cliente</strong>). Entre com uma conta de Proprietário, Editor ou Operador.
                </p>
                <div className="flex flex-col gap-2 pt-2">
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full py-2.5 bg-[#171717] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer hover:bg-[#652D3C]"
                  >
                    Trocar de Conta
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="w-full py-2 border border-[var(--searchy-border-strong)] text-[#171717] text-xs font-medium rounded-sm cursor-pointer"
                  >
                    Voltar para a Loja
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="text-center space-y-1.5">
                  {!ownerClaimed ? (
                    <KeyRound className="w-7 h-7 text-[#A58B64] mx-auto" />
                  ) : (
                    <Shield className="w-7 h-7 text-[#652D3C] mx-auto" />
                  )}
                  <h1 className="font-serif text-2xl text-[#171717]">
                    {!ownerClaimed ? 'Primeiro Acesso • Proprietário' : 'Login Searchy Management'}
                  </h1>
                  <p className="text-xs text-[#5C574F]">
                    {!ownerClaimed
                      ? 'Configure a conta principal de Proprietário da loja. Após criada, apenas usuários autorizados terão acesso.'
                      : 'Entre com seu e-mail e senha de Proprietário, Editor ou Operador.'}
                  </p>
                </div>

                {authError && (
                  <div className="p-3 bg-[#F5ECEE] border border-[#652D3C]/30 text-xs text-[#652D3C] rounded-sm">
                    {authError}
                  </div>
                )}

                <form onSubmit={handleAdminAuthSubmit} className="space-y-3.5 text-xs">
                  {!ownerClaimed && (
                    <div>
                      <label className="block font-medium text-[#171717] mb-1">
                        Nome do Proprietário
                      </label>
                      <input
                        type="text"
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                        placeholder="Ex: Edson Grubert"
                        required
                        className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-medium text-[#171717] mb-1">E-mail</label>
                    <input
                      type="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="contato@searchygrubert.com.br"
                      required
                      className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#171717] mb-1">
                      {!ownerClaimed ? 'Definir Senha Forte (mín. 8 caracteres)' : 'Senha'}
                    </label>
                    <input
                      type="password"
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      required
                      minLength={!ownerClaimed ? 8 : 1}
                      className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={authSubmitting}
                    className="w-full py-2.5 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {authSubmitting
                      ? 'Validando...'
                      : !ownerClaimed
                        ? 'Criar Conta de Proprietário e Entrar'
                        : 'Entrar no Painel'}
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      </div>
    );
  }

  const canEditCatalog = user.role === 'OWNER' || user.role === 'EDITOR';
  const canManageOrders = user.role === 'OWNER' || user.role === 'OPERATOR';
  const isOwner = user.role === 'OWNER';

  return (
    <div className="min-h-screen bg-[#F5F5F4] text-zinc-900 font-sans flex flex-col selection:bg-zinc-900 selection:text-white">
      {feedbackMessage && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xs shadow-xl text-xs font-bold flex items-center gap-2 animate-in fade-in slide-in-from-top-4 ${
            feedbackMessage.type === 'success' ? 'bg-emerald-950 text-emerald-100 border border-emerald-700' : 'bg-red-950 text-red-100 border border-red-700'
          }`}
        >
          {feedbackMessage.type === 'success' ? <Check className="w-4 h-4 text-emerald-400" /> : <AlertTriangle className="w-4 h-4 text-red-400" />}
          <span>{feedbackMessage.text}</span>
        </div>
      )}

      <header className="sticky top-0 z-40 bg-zinc-950 text-white border-b border-zinc-800 shadow-sm">
        <div className="max-w-6xl mx-auto px-4 py-3 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="p-1.5 -ml-1 text-zinc-300 hover:text-white hover:bg-zinc-800 rounded-xs flex items-center gap-1.5 transition-colors cursor-pointer text-xs font-bold"
              title="Voltar para a Loja"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Voltar para a Loja</span>
            </button>

            <div className="h-5 w-[1px] bg-zinc-800 hidden sm:block" />

            <div>
              <div className="flex items-center gap-2">
                <span className="font-serif tracking-widest text-sm sm:text-base font-bold uppercase">
                  {settings?.storeName || 'SEARCHY'}
                </span>
                <span className="text-[10px] text-[#D8CBBB] font-mono bg-zinc-800 px-1.5 py-0.5 rounded-xs">
                  {user.role} • {user.name.split(' ')[0]}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 hidden sm:block">
                Searchy Management • Persistência PostgreSQL & Controle de Acesso
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadAllData}
              className="p-2 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xs transition-colors cursor-pointer"
              title="Atualizar dados"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={logout}
              className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-medium rounded-xs flex items-center gap-1 cursor-pointer"
              title="Encerrar sessão"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sair</span>
            </button>
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xs transition-colors cursor-pointer"
            >
              Loja
            </button>
          </div>
        </div>

        {!subView && (
          <div className="bg-zinc-900 border-t border-zinc-800">
            <div className="max-w-6xl mx-auto px-3 sm:px-6 flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar">
              {canEditCatalog && (
                <button
                  onClick={() => setActiveTab('studio')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'studio'
                      ? 'border-[#A58B64] text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <LayoutTemplate className="w-4 h-4 text-[#A58B64]" />
                  <span>Searchy Studio</span>
                </button>
              )}

              {canEditCatalog && (
                <button
                  onClick={() => setActiveTab('settings')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'settings'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Store className="w-4 h-4 text-amber-400" />
                  <span>Loja & Identidade</span>
                </button>
              )}

              <button
                onClick={() => setActiveTab('products')}
                className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'products'
                    ? 'border-white text-white bg-zinc-800/80 font-black'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Package className="w-4 h-4 text-amber-400" />
                <span>Produtos ({products.length})</span>
              </button>

              {canEditCatalog && (
                <button
                  onClick={() => setActiveTab('categories')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'categories'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Tags className="w-4 h-4 text-amber-400" />
                  <span>Categorias ({categories.length})</span>
                </button>
              )}

              {canEditCatalog && (
                <button
                  onClick={() => setActiveTab('coupons')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'coupons'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Ticket className="w-4 h-4 text-amber-400" />
                  <span>Cupons ({coupons.length})</span>
                </button>
              )}

              {canManageOrders && (
                <button
                  onClick={() => setActiveTab('orders')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'orders'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ShoppingBag className="w-4 h-4 text-amber-400" />
                  <span>Pedidos ({orders.length})</span>
                </button>
              )}

              <button
                onClick={() => setActiveTab('metrics')}
                className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'metrics'
                    ? 'border-white text-white bg-zinc-800/80 font-black'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <BarChart3 className="w-4 h-4 text-amber-400" />
                <span>Estoque & Métricas</span>
              </button>

              <button
                onClick={() => setActiveTab('embeddings')}
                className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'embeddings'
                    ? 'border-[#A58B64] text-white bg-zinc-800/80 font-black'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sparkles className="w-4 h-4 text-[#A58B64]" />
                <span>IA & Embeddings</span>
              </button>

              <button
                onClick={() => setActiveTab('usage')}
                className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'usage'
                    ? 'border-[#A58B64] text-white bg-zinc-800/80 font-black'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Activity className="w-4 h-4 text-[#A58B64]" />
                <span>Consumo & Custos</span>
              </button>

              {canEditCatalog && (
                <button
                  onClick={() => setActiveTab('media')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'media'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <ImageIcon className="w-4 h-4 text-amber-400" />
                  <span>Mídias</span>
                </button>
              )}

              {canEditCatalog && (
                <button
                  onClick={() => setActiveTab('lookbook')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'lookbook'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Camera className="w-4 h-4 text-amber-400" />
                  <span>Lookbook</span>
                </button>
              )}

              <button
                onClick={() => setActiveTab('live')}
                className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === 'live'
                    ? 'border-rose-500 text-white bg-rose-950/50 font-black'
                    : 'border-transparent text-rose-300 hover:text-rose-100'
                }`}
              >
                <div className="relative">
                  <Radio className="w-4 h-4 text-rose-500" />
                  <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-rose-500 animate-ping" />
                </div>
                <span>Live Commerce</span>
              </button>

              {isOwner && (
                <button
                  onClick={() => setActiveTab('team')}
                  className={`py-3 px-3 sm:px-4 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === 'team'
                      ? 'border-white text-white bg-zinc-800/80 font-black'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Users className="w-4 h-4 text-amber-400" />
                  <span>Equipe & Segurança</span>
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto p-4 sm:p-6 pb-24">
        {subView === 'product_form' && editingProduct && (
          <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-6 space-y-6 animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="p-1.5 -ml-1 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs cursor-pointer flex items-center gap-1 text-xs font-bold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Voltar aos Produtos</span>
                </button>
                <span className="text-zinc-300">/</span>
                <h2 className="text-base font-bold text-zinc-900">
                  {editingProduct.id ? `Editar: ${editingProduct.name}` : 'Cadastrar Novo Produto'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSubView(null)}
                className="text-xs text-zinc-500 hover:text-zinc-900"
              >
                Cancelar
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Nome do Produto *</label>
                  <input
                    type="text"
                    value={editingProduct.name}
                    onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                    placeholder="Ex: Vestido Midi Linho Puro Fenda"
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Categoria *</label>
                  <select
                    value={editingProduct.categoryId}
                    onChange={(e) => setEditingProduct({ ...editingProduct, categoryId: e.target.value })}
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs bg-white focus:outline-none focus:border-zinc-900"
                    required
                  >
                    {categories.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Slug na URL (Opcional)</label>
                  <input
                    type="text"
                    value={editingProduct.slug || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, slug: e.target.value })}
                    placeholder="Gerado automaticamente se vazio"
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono text-[11px]"
                  />
                </div>

                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingProduct.isActive ?? true}
                      onChange={(e) => setEditingProduct({ ...editingProduct, isActive: e.target.checked })}
                      className="rounded-xs"
                    />
                    <span>Produto Ativo e Visível na Loja</span>
                  </label>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Descrição Comercial</label>
                  <textarea
                    rows={4}
                    value={editingProduct.description || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                    placeholder="Descreva a modelagem, elegância e ocasiões de uso..."
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Composição & Tecido</label>
                  <input
                    type="text"
                    value={editingProduct.fabricDetails || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, fabricDetails: e.target.value })}
                    placeholder="Ex: 100% Linho Puro Certificado Europeu"
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Instruções de Lavagem / Cuidados</label>
                  <input
                    type="text"
                    value={editingProduct.careInstructions || ''}
                    onChange={(e) => setEditingProduct({ ...editingProduct, careInstructions: e.target.value })}
                    placeholder="Ex: Lavagem suave a frio, secar à sombra"
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                  />
                </div>
              </div>

              <div className="border-t border-zinc-200 pt-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-900">
                      Fotos do Produto ({editingProduct.images?.length || 0})
                    </label>
                    <span className="text-[11px] text-zinc-400">Escolha da Biblioteca Central, ordene a exibição e selecione a foto de capa.</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMediaPickerTarget({ kind: 'product_image' })}
                      className="text-xs bg-zinc-950 hover:bg-black text-white px-3 py-1.5 rounded-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> Escolher da Biblioteca
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const newImages = [...(editingProduct.images || [])];
                        newImages.push({
                          url: '/src/assets/images/product_vestido_linho_1796440652245.jpg',
                          isCover: newImages.length === 0,
                        });
                        setEditingProduct({ ...editingProduct, images: newImages });
                      }}
                      className="text-xs bg-zinc-100 hover:bg-zinc-200 text-zinc-900 px-3 py-1.5 rounded-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> URL Manual
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {editingProduct.images?.map((img: any, idx: number) => (
                    <div key={idx} className="flex items-center gap-2 p-2.5 border border-zinc-200 rounded-xs bg-zinc-50">
                      <img src={img.url} alt="" className="w-12 h-16 object-cover rounded-xs border border-zinc-300 shrink-0 bg-white" />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={img.url}
                            onChange={(e) => {
                              const updated = [...editingProduct.images];
                              updated[idx] = { ...updated[idx], url: e.target.value };
                              setEditingProduct({ ...editingProduct, images: updated });
                            }}
                            placeholder="https://..."
                            className="w-full text-xs p-1.5 border border-zinc-300 rounded-xs bg-white font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => setMediaPickerTarget({ kind: 'product_image', index: idx })}
                            className="px-2 py-1.5 bg-zinc-200 hover:bg-zinc-300 text-zinc-900 rounded-xs text-[10px] font-bold shrink-0 cursor-pointer"
                            title="Substituir pela Biblioteca"
                          >
                            Acervo
                          </button>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1 text-xs cursor-pointer">
                            <input
                              type="radio"
                              name="coverPhoto"
                              checked={Boolean(img.isCover)}
                              onChange={() => {
                                const updated = editingProduct.images.map((im: any, i: number) => ({
                                  ...im,
                                  isCover: i === idx,
                                }));
                                setEditingProduct({ ...editingProduct, images: updated });
                              }}
                            />
                            <span className="text-[10px] font-bold">Capa Principal</span>
                          </label>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => {
                                if (idx === 0) return;
                                const updated = [...editingProduct.images];
                                [updated[idx - 1], updated[idx]] = [updated[idx], updated[idx - 1]];
                                setEditingProduct({ ...editingProduct, images: updated });
                              }}
                              className="p-1 border border-zinc-300 rounded-xs text-zinc-700 hover:bg-zinc-200 disabled:opacity-30 cursor-pointer"
                              title="Mover para cima"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === editingProduct.images.length - 1}
                              onClick={() => {
                                if (idx === editingProduct.images.length - 1) return;
                                const updated = [...editingProduct.images];
                                [updated[idx + 1], updated[idx]] = [updated[idx], updated[idx + 1]];
                                setEditingProduct({ ...editingProduct, images: updated });
                              }}
                              className="p-1 border border-zinc-300 rounded-xs text-zinc-700 hover:bg-zinc-200 disabled:opacity-30 cursor-pointer"
                              title="Mover para baixo"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = editingProduct.images.filter((_: any, i: number) => i !== idx);
                                setEditingProduct({ ...editingProduct, images: updated });
                              }}
                              className="text-red-500 hover:text-red-700 text-xs flex items-center gap-0.5 cursor-pointer ml-1"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-zinc-200 pt-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-zinc-900">
                      Grade de Tamanhos, Cores, SKUs e Estoque
                    </label>
                    <span className="text-[11px] text-zinc-400">Configure cada combinação disponível para venda.</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const newVariants = [...(editingProduct.variants || [])];
                      newVariants.push({
                        sku: '',
                        size: 'M',
                        colorName: 'Terracota',
                        colorHex: '#C86D51',
                        priceCents: 29900,
                        promoPriceCents: null,
                        stock: 10,
                      });
                      setEditingProduct({ ...editingProduct, variants: newVariants });
                    }}
                    className="text-xs bg-zinc-100 hover:bg-zinc-200 text-zinc-900 px-3 py-1.5 rounded-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Variante
                  </button>
                </div>

                <div className="overflow-x-auto border border-zinc-200 rounded-xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-zinc-600 font-bold border-b border-zinc-200">
                        <th className="py-2.5 px-3">SKU</th>
                        <th className="py-2.5 px-3">Tamanho</th>
                        <th className="py-2.5 px-3">Cor (Nome)</th>
                        <th className="py-2.5 px-3">Cor (Hex)</th>
                        <th className="py-2.5 px-3">Preço (R$)</th>
                        <th className="py-2.5 px-3">Preço Promo (R$)</th>
                        <th className="py-2.5 px-3">Estoque (un)</th>
                        <th className="py-2.5 px-3 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {editingProduct.variants?.map((v: any, vIdx: number) => (
                        <tr key={v.id || vIdx} className="hover:bg-zinc-50">
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={v.sku || ''}
                              onChange={(e) => {
                                const updated = [...editingProduct.variants];
                                updated[vIdx] = { ...updated[vIdx], sku: e.target.value.toUpperCase() };
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              placeholder="Auto"
                              className="w-28 p-1.5 border border-zinc-300 font-mono text-[11px] rounded-xs"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={v.size}
                              onChange={(e) => {
                                const updated = [...editingProduct.variants];
                                updated[vIdx] = { ...updated[vIdx], size: e.target.value };
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              className="w-16 p-1.5 border border-zinc-300 font-bold text-center text-xs rounded-xs"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="text"
                              value={v.colorName}
                              onChange={(e) => {
                                const updated = [...editingProduct.variants];
                                updated[vIdx] = { ...updated[vIdx], colorName: e.target.value };
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              className="w-32 p-1.5 border border-zinc-300 text-xs rounded-xs"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="color"
                                value={v.colorHex || '#000000'}
                                onChange={(e) => {
                                  const updated = [...editingProduct.variants];
                                  updated[vIdx] = { ...updated[vIdx], colorHex: e.target.value };
                                  setEditingProduct({ ...editingProduct, variants: updated });
                                }}
                                className="w-7 h-7 border-0 p-0 cursor-pointer rounded-xs"
                              />
                              <input
                                type="text"
                                value={v.colorHex || '#000000'}
                                onChange={(e) => {
                                  const updated = [...editingProduct.variants];
                                  updated[vIdx] = { ...updated[vIdx], colorHex: e.target.value };
                                  setEditingProduct({ ...editingProduct, variants: updated });
                                }}
                                className="w-20 p-1.5 border border-zinc-300 font-mono text-[11px] rounded-xs"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              step="0.01"
                              value={v.priceCents ? (v.priceCents / 100) : 0}
                              onChange={(e) => {
                                const updated = [...editingProduct.variants];
                                updated[vIdx] = { ...updated[vIdx], priceCents: Math.round(Number(e.target.value) * 100) };
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              className="w-24 p-1.5 border border-zinc-300 font-mono font-bold text-xs rounded-xs"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              step="0.01"
                              value={v.promoPriceCents ? (v.promoPriceCents / 100) : ''}
                              placeholder="Opcional"
                              onChange={(e) => {
                                const updated = [...editingProduct.variants];
                                const val = e.target.value ? Math.round(Number(e.target.value) * 100) : null;
                                updated[vIdx] = { ...updated[vIdx], promoPriceCents: val };
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              className="w-24 p-1.5 border border-zinc-300 font-mono text-xs rounded-xs"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={0}
                              value={v.stock !== undefined ? v.stock : 10}
                              onChange={(e) => {
                                const updated = [...editingProduct.variants];
                                updated[vIdx] = { ...updated[vIdx], stock: Number(e.target.value) };
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              className="w-20 p-1.5 border border-zinc-300 font-mono font-bold text-center text-xs rounded-xs"
                            />
                          </td>
                          <td className="py-2 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                const updated = editingProduct.variants.filter((_: any, i: number) => i !== vIdx);
                                setEditingProduct({ ...editingProduct, variants: updated });
                              }}
                              className="p-1.5 text-red-500 hover:text-red-700 cursor-pointer"
                              title="Remover variante"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="px-5 py-2.5 border border-zinc-300 text-zinc-700 text-xs font-bold rounded-xs cursor-pointer hover:bg-zinc-100"
                >
                  Voltar sem Salvar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-7 py-2.5 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black cursor-pointer shadow-md disabled:opacity-50 flex items-center gap-2"
                >
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>{loading ? 'Salvando...' : 'Salvar e Publicar Produto'}</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {subView === 'category_form' && editingCategory && (
          <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-6 space-y-6 max-w-2xl mx-auto animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="p-1.5 -ml-1 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs cursor-pointer flex items-center gap-1 text-xs font-bold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Voltar às Categorias</span>
                </button>
                <span className="text-zinc-300">/</span>
                <h2 className="text-base font-bold text-zinc-900">
                  {editingCategory.id ? `Editar Categoria: ${editingCategory.name}` : 'Cadastrar Nova Categoria'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSubView(null)}
                className="text-xs text-zinc-500 hover:text-zinc-900"
              >
                Cancelar
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Nome da Categoria *</label>
                <input
                  type="text"
                  value={editingCategory.name}
                  onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
                  placeholder="Ex: Alfaiataria & Calças"
                  className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Slug na URL (Opcional)</label>
                <input
                  type="text"
                  value={editingCategory.slug || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, slug: e.target.value })}
                  placeholder="Ex: calcas-alfaiataria"
                  className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">URL da Imagem / Foto do Círculo de Stories</label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={editingCategory.imageUrl || ''}
                    onChange={(e) => setEditingCategory({ ...editingCategory, imageUrl: e.target.value })}
                    placeholder="/src/assets/images/product_vestido_linho_1796440652245.jpg"
                    className="flex-1 text-xs p-2.5 border border-zinc-300 rounded-xs font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => setMediaPickerTarget({ kind: 'category' })}
                    className="px-3 py-2.5 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1 hover:bg-black cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Biblioteca</span>
                  </button>
                </div>
                {editingCategory.imageUrl && (
                  <div className="mt-2 flex items-center gap-2">
                    <img src={editingCategory.imageUrl} alt="" className="w-10 h-10 rounded-full object-cover border border-zinc-200" />
                    <span className="text-[11px] text-zinc-500">Preview do círculo</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Descrição Breve</label>
                <input
                  type="text"
                  value={editingCategory.description || ''}
                  onChange={(e) => setEditingCategory({ ...editingCategory, description: e.target.value })}
                  placeholder="Ex: Cortes refinados com caimento fluido"
                  className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Posição na Loja</label>
                  <input
                    type="number"
                    min={1}
                    value={editingCategory.position || 1}
                    onChange={(e) => setEditingCategory({ ...editingCategory, position: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono font-bold"
                  />
                </div>

                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCategory.isActive ?? true}
                      onChange={(e) => setEditingCategory({ ...editingCategory, isActive: e.target.checked })}
                      className="rounded-xs"
                    />
                    <span>Categoria Ativa</span>
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-zinc-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="px-5 py-2.5 border border-zinc-300 text-zinc-700 text-xs font-bold rounded-xs cursor-pointer hover:bg-zinc-100"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-7 py-2.5 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black cursor-pointer shadow-md disabled:opacity-50"
                >
                  Salvar Categoria
                </button>
              </div>
            </form>
          </div>
        )}

        {subView === 'coupon_form' && editingCoupon && (
          <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-6 space-y-6 max-w-xl mx-auto animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="p-1.5 -ml-1 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs cursor-pointer flex items-center gap-1 text-xs font-bold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Voltar aos Cupons</span>
                </button>
                <span className="text-zinc-300">/</span>
                <h2 className="text-base font-bold text-zinc-900">
                  {editingCoupon.id ? `Editar Cupom: ${editingCoupon.code}` : 'Criar Novo Cupom'}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setSubView(null)}
                className="text-xs text-zinc-500 hover:text-zinc-900"
              >
                Cancelar
              </button>
            </div>

            <form onSubmit={handleSaveCoupon} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Código do Cupom *</label>
                <input
                  type="text"
                  value={editingCoupon.code}
                  onChange={(e) => setEditingCoupon({ ...editingCoupon, code: e.target.value.toUpperCase() })}
                  placeholder="Ex: PRIMEIRACOMPRA"
                  className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono font-bold uppercase tracking-wider"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">Tipo de Desconto</label>
                  <select
                    value={editingCoupon.discountType}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, discountType: e.target.value })}
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs bg-white font-bold"
                  >
                    <option value="PERCENT">Porcentagem (%)</option>
                    <option value="FIXED">Valor Fixo (R$)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    {editingCoupon.discountType === 'PERCENT' ? 'Valor (%)' : 'Valor (centavos)'}
                  </label>
                  <input
                    type="number"
                    step="1"
                    value={editingCoupon.discountValue}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, discountValue: Number(e.target.value) })}
                    className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono font-bold"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-700 mb-1">Pedido Mínimo (em R$)</label>
                <input
                  type="number"
                  step="0.01"
                  value={editingCoupon.minOrderCents ? (editingCoupon.minOrderCents / 100) : 0}
                  onChange={(e) => setEditingCoupon({ ...editingCoupon, minOrderCents: Math.round(Number(e.target.value) * 100) })}
                  className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono"
                />
              </div>

              <div className="flex items-center pt-2">
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingCoupon.isActive ?? true}
                    onChange={(e) => setEditingCoupon({ ...editingCoupon, isActive: e.target.checked })}
                    className="rounded-xs"
                  />
                  <span>Cupom Ativo para Uso</span>
                </label>
              </div>

              <div className="pt-4 border-t border-zinc-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="px-5 py-2.5 border border-zinc-300 text-zinc-700 text-xs font-bold rounded-xs cursor-pointer hover:bg-zinc-100"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-7 py-2.5 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black cursor-pointer shadow-md disabled:opacity-50"
                >
                  Salvar Cupom
                </button>
              </div>
            </form>
          </div>
        )}

        {subView === 'order_details' && viewingOrder && (
          <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-6 space-y-6 max-w-3xl mx-auto animate-in fade-in duration-150">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSubView(null)}
                  className="p-1.5 -ml-1 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs cursor-pointer flex items-center gap-1 text-xs font-bold"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Voltar aos Pedidos</span>
                </button>
                <span className="text-zinc-300">/</span>
                <h2 className="text-base font-bold text-zinc-900">
                  Pedido #{viewingOrder.displayId}
                </h2>
              </div>

              <span className="text-xs text-zinc-500 font-mono">
                {new Date(viewingOrder.createdAt).toLocaleString('pt-BR')}
              </span>
            </div>

            <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs text-xs space-y-1">
              <span className="font-bold text-zinc-900 block text-sm">{viewingOrder.customerName}</span>
              <span className="text-zinc-500 block">{viewingOrder.customerEmail}</span>
              <div className="text-zinc-700 pt-2 font-mono text-[11px] leading-relaxed">
                {viewingOrder.shippingAddress?.street}, {viewingOrder.shippingAddress?.number}
                {viewingOrder.shippingAddress?.complement ? ` (${viewingOrder.shippingAddress?.complement})` : ''} — {viewingOrder.shippingAddress?.neighborhood}, {viewingOrder.shippingAddress?.city}/{viewingOrder.shippingAddress?.state} — CEP: {viewingOrder.shippingAddress?.zipCode}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                Itens Comprados ({viewingOrder.items?.length || 0})
              </h3>
              <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xs bg-white text-xs">
                {viewingOrder.items?.map((it: any, iIdx: number) => (
                  <div key={iIdx} className="p-3 flex items-center justify-between">
                    <div>
                      <span className="font-bold text-zinc-900 block">{it.productName}</span>
                      <span className="text-zinc-500 text-[11px]">
                        Cor: <strong>{it.colorName}</strong> • Tam: <strong>{it.size}</strong> • Qtd: {it.quantity} un.
                      </span>
                    </div>
                    <span className="font-mono font-bold text-zinc-900">{it.totalFormatted}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs text-xs space-y-2">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal dos Produtos:</span>
                <span className="font-mono">{viewingOrder.subtotalFormatted}</span>
              </div>
              {viewingOrder.discountCents > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Desconto de Cupom:</span>
                  <span className="font-mono">-{viewingOrder.discountFormatted}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-600">
                <span>Frete ({viewingOrder.shippingService}):</span>
                <span className="font-mono">{viewingOrder.shippingFormatted || 'GRÁTIS'}</span>
              </div>
              <div className="flex justify-between text-zinc-950 font-bold text-base pt-2 border-t border-zinc-200">
                <span>Total do Pedido:</span>
                <span className="font-mono">{viewingOrder.totalFormatted}</span>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setSubView(null)}
                className="px-6 py-2.5 bg-zinc-900 text-white text-xs font-bold rounded-xs cursor-pointer hover:bg-black"
              >
                Voltar aos Pedidos
              </button>
            </div>
          </div>
        )}

        {!subView && activeTab === 'studio' && canEditCatalog && (
          <SearchyStudioView
            authFetch={authFetch}
            onPublished={onStoreUpdated}
            onNotify={showNotification}
          />
        )}

        {!subView && activeTab === 'media' && canEditCatalog && (
          <MediaLibraryView
            authFetch={authFetch}
            canEdit={canEditCatalog}
            onNotify={showNotification}
          />
        )}

        {!subView && activeTab === 'lookbook' && canEditCatalog && (
          <LookbookManagerView
            authFetch={authFetch}
            products={products}
            canEdit={canEditCatalog}
            onNotify={showNotification}
            onLookbookChanged={onStoreUpdated}
          />
        )}

        {!subView && activeTab === 'settings' && (
          <div className="space-y-6">
            <div className="p-4 bg-white border border-zinc-200 rounded-xs shadow-xs">
              <div className="flex items-center justify-between mb-3 border-b border-zinc-100 pb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Pré-visualização do Cabeçalho Público da Loja
                </span>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-xs">
                  Sincronizado
                </span>
              </div>
              <div className="bg-zinc-950 text-white text-[10px] py-1 px-3 flex items-center justify-between mb-2">
                <span>
                  <strong className="text-amber-300">{settings?.announcementBar?.badgeText || '1ª COMPRA:'}</strong>{' '}
                  {settings?.announcementBar?.messageText || 'Cupom PRIMEIRACOMPRA'}
                </span>
                <span className="text-zinc-400">{settings?.announcementBar?.secondaryText || 'Frete Grátis'}</span>
              </div>
              <div className="flex items-baseline gap-2 py-2">
                <span className="font-serif text-xl sm:text-2xl font-bold tracking-[0.22em] text-zinc-950 uppercase">
                  {settings?.storeName || 'SEARCHY'}
                </span>
                <span className="text-xs text-amber-900/90 font-serif italic tracking-wider font-semibold">
                  {settings?.storeSubtitle || 'by Edson Grubert'}
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-6">
              <div className="bg-white p-5 border border-zinc-200 rounded-xs space-y-4 shadow-xs">
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2 flex items-center gap-2">
                  <Store className="w-4 h-4 text-amber-600" />
                  Nome da Loja & Assinatura
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Nome Principal da Loja *
                    </label>
                    <input
                      type="text"
                      value={settings?.storeName || ''}
                      onChange={(e) => settings && setSettings({ ...settings, storeName: e.target.value })}
                      placeholder="Ex: SEARCHY"
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 font-serif font-bold tracking-wider"
                      required
                    />
                    <span className="text-[10px] text-zinc-400">Exibido na logo, título e meta tags do site.</span>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Subtítulo / Assinatura
                    </label>
                    <input
                      type="text"
                      value={settings?.storeSubtitle || ''}
                      onChange={(e) => settings && setSettings({ ...settings, storeSubtitle: e.target.value })}
                      placeholder="Ex: by Edson Grubert"
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 font-serif italic"
                    />
                    <span className="text-[10px] text-zinc-400">Texto elegante que acompanha o nome.</span>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Slogan / Descrição Institucional
                    </label>
                    <input
                      type="text"
                      value={settings?.storeTagline || ''}
                      onChange={(e) => settings && setSettings({ ...settings, storeTagline: e.target.value })}
                      placeholder="Ex: Design autoral by Edson Grubert em Linho, Alfaiataria & Seda"
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 border border-zinc-200 rounded-xs space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                  <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    Barra Superior de Avisos & Frete Grátis
                  </h3>
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings?.announcementBar?.enabled ?? true}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            announcementBar: {
                              ...settings.announcementBar,
                              enabled: e.target.checked,
                            },
                          });
                        }
                      }}
                      className="rounded-xs"
                    />
                    <span>Barra Ativa na Loja</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Destaque (Badge Amarela)</label>
                    <input
                      type="text"
                      value={settings?.announcementBar?.badgeText || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            announcementBar: { ...settings.announcementBar, badgeText: e.target.value },
                          });
                        }
                      }}
                      placeholder="1ª COMPRA:"
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Mensagem de Destaque</label>
                    <input
                      type="text"
                      value={settings?.announcementBar?.messageText || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            announcementBar: { ...settings.announcementBar, messageText: e.target.value },
                          });
                        }
                      }}
                      placeholder="Cupom PRIMEIRACOMPRA (R$ 40 OFF)"
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Texto de Frete</label>
                    <input
                      type="text"
                      value={settings?.announcementBar?.secondaryText || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            announcementBar: { ...settings.announcementBar, secondaryText: e.target.value },
                          });
                        }
                      }}
                      placeholder="Frete Grátis acima de R$ 299"
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Valor Mínimo para Frete Grátis (em R$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-2.5 top-2.5 text-xs text-zinc-400 font-mono">R$</span>
                      <input
                        type="number"
                        step="1"
                        value={settings ? (settings.freeShippingThresholdCents / 100) : 299}
                        onChange={(e) => {
                          if (settings) {
                            setSettings({
                              ...settings,
                              freeShippingThresholdCents: Math.round(Number(e.target.value) * 100),
                            });
                          }
                        }}
                        className="w-full text-xs pl-8 pr-2.5 py-2.5 border border-zinc-300 rounded-xs font-mono font-bold"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white p-5 border border-zinc-200 rounded-xs space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                  <div>
                    <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-amber-600" />
                      Banners Principais da Home ({settings?.heroBanners?.length || 0})
                    </h3>
                    <p className="text-[11px] text-zinc-400">Fotos de alta resolução e frases que aparecem no topo da loja.</p>
                  </div>

                  <button
                    type="button"
                    onClick={handleAddBanner}
                    className="px-3.5 py-1.5 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1.5 hover:bg-black cursor-pointer shadow-xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Banner</span>
                  </button>
                </div>

                <div className="space-y-4">
                  {settings?.heroBanners?.map((banner, idx) => (
                    <div
                      key={banner.id || idx}
                      className="p-3.5 border border-zinc-200 rounded-xs bg-zinc-50/50 flex flex-col sm:flex-row gap-4 items-start"
                    >
                      <div className="w-full sm:w-44 aspect-16/9 bg-zinc-900 rounded-xs overflow-hidden shrink-0 border border-zinc-300 relative">
                        <img
                          src={banner.img}
                          alt={banner.title}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/src/assets/images/searchy_hero_collection_1796440651830.jpg';
                          }}
                        />
                        <span className="absolute bottom-1 left-1 text-[9px] bg-black/80 text-white px-1.5 py-0.5 font-mono">
                          Banner #{idx + 1}
                        </span>
                      </div>

                      <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-600 uppercase">Título do Banner</label>
                          <input
                            type="text"
                            value={banner.title}
                            onChange={(e) => handleUpdateBanner(idx, 'title', e.target.value)}
                            className="w-full text-xs p-2 border border-zinc-300 rounded-xs bg-white font-bold"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-zinc-600 uppercase">Etiqueta (Badge Vermelha)</label>
                          <input
                            type="text"
                            value={banner.tag}
                            onChange={(e) => handleUpdateBanner(idx, 'tag', e.target.value)}
                            className="w-full text-xs p-2 border border-zinc-300 rounded-xs bg-white font-bold text-red-600"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-zinc-600 uppercase">Subtítulo Explicativo</label>
                          <input
                            type="text"
                            value={banner.subtitle}
                            onChange={(e) => handleUpdateBanner(idx, 'subtitle', e.target.value)}
                            className="w-full text-xs p-2 border border-zinc-300 rounded-xs bg-white"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold text-zinc-600 uppercase">URL da Imagem Editorial</label>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={banner.img}
                              onChange={(e) => handleUpdateBanner(idx, 'img', e.target.value)}
                              className="flex-1 text-xs p-2 border border-zinc-300 rounded-xs bg-white font-mono text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => setMediaPickerTarget({ kind: 'banner', index: idx })}
                              className="px-2.5 py-2 bg-zinc-900 text-white text-[11px] font-bold rounded-xs hover:bg-black cursor-pointer shrink-0 flex items-center gap-1"
                            >
                              <ImageIcon className="w-3 h-3" />
                              <span>Acervo</span>
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex sm:flex-col gap-2 shrink-0 self-end sm:self-center">
                        <label className="flex items-center gap-1.5 text-xs cursor-pointer font-bold">
                          <input
                            type="checkbox"
                            checked={banner.isActive}
                            onChange={(e) => handleUpdateBanner(idx, 'isActive', e.target.checked)}
                            className="rounded-xs"
                          />
                          <span>Ativo</span>
                        </label>
                        <button
                          type="button"
                          onClick={() => handleRemoveBanner(idx)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-xs transition-colors cursor-pointer"
                          title="Remover banner"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white p-5 border border-zinc-200 rounded-xs space-y-4 shadow-xs">
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2 flex items-center gap-2">
                  <Phone className="w-4 h-4 text-amber-600" />
                  Canais de Atendimento & Dados Oficiais
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">WhatsApp de Atendimento</label>
                    <input
                      type="text"
                      value={settings?.contact?.whatsapp || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            contact: { ...settings.contact, whatsapp: e.target.value },
                          });
                        }
                      }}
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">E-mail Oficial</label>
                    <input
                      type="email"
                      value={settings?.contact?.email || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            contact: { ...settings.contact, email: e.target.value },
                          });
                        }
                      }}
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Instagram Oficial (@)</label>
                    <input
                      type="text"
                      value={settings?.contact?.instagram || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            contact: { ...settings.contact, instagram: e.target.value },
                          });
                        }
                      }}
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">CNPJ</label>
                    <input
                      type="text"
                      value={settings?.contact?.cnpj || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            contact: { ...settings.contact, cnpj: e.target.value },
                          });
                        }
                      }}
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs font-mono"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-700 mb-1">Endereço Comercial / Atelier</label>
                    <input
                      type="text"
                      value={settings?.contact?.address || ''}
                      onChange={(e) => {
                        if (settings) {
                          setSettings({
                            ...settings,
                            contact: { ...settings.contact, address: e.target.value },
                          });
                        }
                      }}
                      className="w-full text-xs p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="p-4 bg-white border border-zinc-200 rounded-xs flex items-center justify-between shadow-sm">
                <div>
                  <span className="text-xs font-bold text-zinc-900 block">Salvar todas as alterações da loja</span>
                  <span className="text-[11px] text-zinc-500">Reflete imediatamente na loja pública.</span>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-6 py-2.5 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black transition-all flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
                >
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Salvar Configurações da Loja</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {!subView && activeTab === 'products' && (
          <div className="space-y-4">
            <div className="bg-white p-4 border border-zinc-200 rounded-xs flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-zinc-400" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Buscar por nome, slug..."
                    className="w-full text-xs pl-8 pr-3 py-2 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-950"
                  />
                </div>

                <select
                  value={productCategoryFilter}
                  onChange={(e) => setProductCategoryFilter(e.target.value)}
                  className="text-xs py-2 px-3 border border-zinc-300 rounded-xs bg-white focus:outline-none focus:border-zinc-950"
                >
                  <option value="all">Todas as Categorias</option>
                  {categories.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleExportCatalogCsv}
                  className="px-3.5 py-2 border border-zinc-300 bg-white hover:border-zinc-950 text-zinc-900 text-xs font-bold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Exportar CSV</span>
                </button>
                {canEditCatalog && (
                  <button
                    type="button"
                    onClick={handleOpenNewProduct}
                    className="w-full sm:w-auto px-4 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center justify-center gap-1.5 hover:bg-black transition-all cursor-pointer shadow-xs"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Cadastrar Novo Produto</span>
                  </button>
                )}
              </div>
            </div>

            {embeddingStats && (
              <div className="bg-[#FFFDF9] p-4 border border-[var(--searchy-border-strong)] rounded-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Sparkles className="w-4 h-4 text-[#652D3C]" />
                    <span className="text-xs font-bold text-[#171717] uppercase tracking-wider">
                      Busca Semântica & Visual ({embeddingStats.model})
                    </span>
                    <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 bg-[#EDE6DB] text-[#171717] rounded-xs">
                      {embeddingStats.readyCount}/{embeddingStats.totalActiveProducts} indexadas
                    </span>
                    {!embeddingStats.config?.enabled && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-zinc-200 text-zinc-700 rounded-xs">
                        Desativado
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#5C574F]">
                    {!embeddingStats.config?.enabled
                      ? 'Embeddings desativados no momento. Reative na aba IA & Embeddings para voltar a indexar.'
                      : !embeddingStats.hasApiKeyConfigured
                        ? 'Chave GEMINI_API_KEY ausente no ambiente do servidor; busca opera em modo tradicional até configuração.'
                        : embeddingStats.pendingCount > 0 || embeddingStats.errorCount > 0
                          ? `${embeddingStats.pendingCount} pendente(s) · ${embeddingStats.errorCount} erro(s). Novos produtos são indexados automaticamente ao salvar.`
                          : 'Acervo 100% indexado em banco local PostgreSQL sem consumo extra de cota gratuita.'}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab('embeddings')}
                    className="px-3 py-2 border border-[var(--searchy-border-strong)] bg-white hover:bg-[#EDE6DB] text-[#171717] text-xs font-bold rounded-xs transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Configurar IA
                  </button>
                  {canEditCatalog && (
                    <button
                      type="button"
                      disabled={reindexingEmbeddings || !embeddingStats.config?.enabled}
                      onClick={() => handleReindexEmbeddings(false)}
                      className="px-3.5 py-2 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-bold rounded-xs flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${reindexingEmbeddings ? 'animate-spin' : ''}`}
                      />
                      <span>
                        {reindexingEmbeddings ? 'Indexando...' : 'Reindexar Acervo IA'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="bg-white border border-zinc-200 rounded-xs overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-zinc-100 text-zinc-600 font-bold border-b border-zinc-200">
                      <th className="py-2.5 px-3">Foto</th>
                      <th className="py-2.5 px-3">Nome do Produto</th>
                      <th className="py-2.5 px-3">Categoria</th>
                      <th className="py-2.5 px-3">Preço</th>
                      <th className="py-2.5 px-3">Estoque</th>
                      <th className="py-2.5 px-3">Variantes</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredProducts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-zinc-400">
                          Nenhum produto encontrado.
                        </td>
                      </tr>
                    ) : (
                      filteredProducts.map((prod) => (
                        <tr key={prod.id} className="hover:bg-zinc-50/80 transition-colors">
                          <td className="py-2.5 px-3">
                            <img
                              src={prod.coverImage}
                              alt={prod.name}
                              className="w-10 h-14 object-cover rounded-xs border border-zinc-200 bg-zinc-100"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = '/src/assets/images/product_vestido_linho_1796440652245.jpg';
                              }}
                            />
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-zinc-900 max-w-[200px]">
                            <div className="truncate font-bold">{prod.name}</div>
                            <span className="text-[10px] text-zinc-400 font-mono">/{prod.slug}</span>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-600">
                            <span className="px-2 py-0.5 bg-zinc-100 rounded-xs text-[11px]">
                              {prod.categoryName}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-bold text-zinc-900">
                            {prod.minPriceFormatted}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-xs font-mono font-bold text-[11px] ${
                                prod.totalStock <= 3
                                  ? 'bg-red-100 text-red-800'
                                  : prod.totalStock <= 10
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {prod.totalStock} un.
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-zinc-500 font-mono text-[11px]">
                            {prod.variantCount} tam/cor
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="flex flex-col items-start gap-1">
                              <button
                                onClick={() => handleToggleProduct(prod.id)}
                                className={`px-2 py-0.5 rounded-xs text-[10px] font-bold cursor-pointer transition-colors ${
                                  prod.isActive
                                    ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                    : 'bg-zinc-200 text-zinc-600 hover:bg-zinc-300'
                                }`}
                              >
                                {prod.isActive ? 'PUBLICADO' : 'OCULTO'}
                              </button>
                              <span
                                className={`text-[10px] font-medium ${
                                  prod.embeddingStatus === 'READY'
                                    ? 'text-[#652D3C]'
                                    : prod.embeddingStatus === 'ERROR'
                                      ? 'text-red-600'
                                      : 'text-zinc-400'
                                }`}
                                title={prod.embeddingError || undefined}
                              >
                                {prod.embeddingStatus === 'READY'
                                  ? 'IA Indexada'
                                  : prod.embeddingStatus === 'ERROR'
                                    ? 'Erro IA'
                                    : 'IA Pendente'}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              {canEditCatalog && (
                                <>
                                  <button
                                    onClick={() => handleOpenEditProduct(prod)}
                                    className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-xs text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
                                    title="Editar Produto em tela normal"
                                  >
                                    <Edit3 className="w-3 h-3" />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    onClick={() => handleDuplicateProduct(prod.id)}
                                    className="p-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-xs transition-colors cursor-pointer"
                                    title="Duplicar Produto e Variantes"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </>
                              )}
                              {canEditCatalog && (confirmDeleteKey === `product:${prod.id}` ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => handleDeleteProduct(prod.id)}
                                    className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white rounded-xs text-[10px] font-bold cursor-pointer"
                                  >
                                    Excluir?
                                  </button>
                                  <button
                                    onClick={() => setConfirmDeleteKey(null)}
                                    className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                                    title="Cancelar"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => setConfirmDeleteKey(`product:${prod.id}`)}
                                  className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-xs transition-colors cursor-pointer"
                                  title="Excluir Produto"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {!subView && activeTab === 'embeddings' && (
          <EmbeddingAdminPanel
            stats={embeddingStats}
            canEditCatalog={canEditCatalog}
            authFetch={authFetch}
            onRefreshData={loadAllData}
            onStoreUpdated={onStoreUpdated}
            showNotification={showNotification}
            reindexing={reindexingEmbeddings}
            onReindex={handleReindexEmbeddings}
          />
        )}

        {!subView && activeTab === 'usage' && (
          <UsageEstimatorPanel
            canRunLiveProbe={canEditCatalog}
            authFetch={authFetch}
            showNotification={showNotification}
          />
        )}

        {!subView && activeTab === 'categories' && (
          <div className="space-y-4">
            <div className="bg-white p-4 border border-zinc-200 rounded-xs flex items-center justify-between shadow-xs">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">
                  Tipos de Produtos & Categorias
                </h3>
                <p className="text-xs text-zinc-500">
                  Gerencie seções da loja e a ordem que aparecem no menu e nos círculos de stories.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenNewCategory}
                className="px-4 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1.5 hover:bg-black transition-all cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Nova Categoria</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {categories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-4 bg-white border border-zinc-200 rounded-xs shadow-xs flex items-start gap-3.5 hover:border-zinc-400 transition-colors"
                >
                  <div className="w-14 h-14 rounded-full border border-zinc-200 overflow-hidden shrink-0 bg-zinc-100">
                    <img
                      src={cat.imageUrl || '/assets/aistudio/image_e205ea13.png'}
                      alt={cat.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-sm text-zinc-900 truncate">{cat.name}</h4>
                      <span className="text-[10px] font-mono text-zinc-400 font-bold">Posição #{cat.position}</span>
                    </div>
                    <p className="text-xs text-zinc-500 truncate mt-0.5">{cat.description || 'Sem descrição'}</p>
                    <div className="flex items-center gap-3 mt-2">
                      <span className="text-[11px] font-bold text-zinc-700 bg-zinc-100 px-2 py-0.5 rounded-xs">
                        {cat.productCount ?? 0} produto(s)
                      </span>
                      <span className={`text-[10px] font-bold ${cat.isActive ? 'text-emerald-700' : 'text-zinc-400'}`}>
                        {cat.isActive ? '• Ativa na loja' : '• Oculta'}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      onClick={() => handleOpenEditCategory(cat)}
                      className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs cursor-pointer"
                      title="Editar Categoria"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteKey === `category:${cat.id}` ? (
                      <div className="flex flex-col gap-1">
                        <button
                          onClick={() => handleDeleteCategory(cat.id)}
                          className="px-1.5 py-0.5 bg-red-600 text-white rounded-xs text-[10px] font-bold cursor-pointer"
                        >
                          Sim
                        </button>
                        <button
                          onClick={() => setConfirmDeleteKey(null)}
                          className="px-1.5 py-0.5 bg-zinc-200 text-zinc-700 rounded-xs text-[10px] cursor-pointer"
                        >
                          Não
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteKey(`category:${cat.id}`)}
                        className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-xs cursor-pointer"
                        title="Excluir Categoria"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!subView && activeTab === 'coupons' && (
          <div className="space-y-4">
            <div className="bg-white p-4 border border-zinc-200 rounded-xs flex items-center justify-between shadow-xs">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">
                  Cupons Promocionais & Descontos
                </h3>
                <p className="text-xs text-zinc-500">
                  Crie cupons de porcentagem ou valor em reais para campanhas de vendas.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenNewCoupon}
                className="px-4 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1.5 hover:bg-black transition-all cursor-pointer shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Novo Cupom</span>
              </button>
            </div>

            <div className="bg-white border border-zinc-200 rounded-xs overflow-hidden shadow-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-100 text-zinc-600 font-bold border-b border-zinc-200">
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Desconto</th>
                    <th className="py-2.5 px-3">Pedido Mínimo</th>
                    <th className="py-2.5 px-3">Usos</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {coupons.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-50">
                      <td className="py-3 px-3">
                        <code className="font-mono font-bold bg-amber-100 text-amber-900 px-2 py-1 rounded-xs tracking-wider">
                          {c.code}
                        </code>
                      </td>
                      <td className="py-3 px-3 font-bold text-zinc-900">
                        {c.discountType === 'PERCENT' ? `${c.discountValue}% OFF` : `${formatBRL(c.discountValue)} OFF`}
                      </td>
                      <td className="py-3 px-3 text-zinc-600 font-mono">
                        {c.minOrderCents ? formatBRL(c.minOrderCents) : 'Sem valor mínimo'}
                      </td>
                      <td className="py-3 px-3 font-mono text-zinc-500">
                        {c.usageCount || 0} vezes
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-xs text-[10px] font-bold ${
                            c.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-500'
                          }`}
                        >
                          {c.isActive ? 'ATIVO' : 'DESATIVADO'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleOpenEditCoupon(c)}
                            className="p-1.5 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs cursor-pointer"
                            title="Editar"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteKey === `coupon:${c.id}` ? (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => handleDeleteCoupon(c.id)}
                                className="px-2 py-1 bg-red-600 text-white rounded-xs text-[10px] font-bold cursor-pointer"
                              >
                                Excluir?
                              </button>
                              <button
                                onClick={() => setConfirmDeleteKey(null)}
                                className="p-1 text-zinc-500 hover:text-zinc-900 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmDeleteKey(`coupon:${c.id}`)}
                              className="p-1.5 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-xs cursor-pointer"
                              title="Excluir"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {!subView && activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="bg-white p-4 border border-zinc-200 rounded-xs flex flex-wrap items-center justify-between gap-3 shadow-xs">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider">
                  Gestão de Pedidos, Logística & Trocas
                </h3>
                <p className="text-xs text-zinc-500">
                  Acompanhe pagamentos PIX/Cartão, expedição e solicitações de troca/devolução.
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-xs text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setOrdersSubTab('orders')}
                  className={`px-3 py-1.5 rounded-xs cursor-pointer transition-colors whitespace-nowrap ${
                    ordersSubTab === 'orders' ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  Pedidos ({orders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOrdersSubTab('returns')}
                  className={`px-3 py-1.5 rounded-xs cursor-pointer transition-colors whitespace-nowrap ${
                    ordersSubTab === 'returns' ? 'bg-zinc-950 text-white' : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  Trocas & Devoluções ({returnRequests.length})
                </button>
              </div>
            </div>

            {ordersSubTab === 'orders' ? (
              <div className="bg-white border border-zinc-200 rounded-xs overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-zinc-600 font-bold border-b border-zinc-200">
                        <th className="py-2.5 px-3">Pedido</th>
                        <th className="py-2.5 px-3">Data</th>
                        <th className="py-2.5 px-3">Cliente</th>
                        <th className="py-2.5 px-3">Total</th>
                        <th className="py-2.5 px-3">Pagamento</th>
                        <th className="py-2.5 px-3">Status do Pedido</th>
                        <th className="py-2.5 px-3">Fulfillment</th>
                        <th className="py-2.5 px-3 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {orders.map((order) => (
                        <tr key={order.id} className="hover:bg-zinc-50">
                          <td className="py-3 px-3 font-mono font-bold text-zinc-900">
                            {order.displayId}
                          </td>
                          <td className="py-3 px-3 text-zinc-500 font-mono">
                            {new Date(order.createdAt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="py-3 px-3">
                            <span className="font-semibold text-zinc-900 block">{order.customerName}</span>
                            <span className="text-[10px] text-zinc-400">{order.shippingAddress?.city}/{order.shippingAddress?.state}</span>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-zinc-950">
                            {order.totalFormatted}
                          </td>
                          <td className="py-3 px-3">
                            <select
                              value={order.paymentStatus}
                              onChange={(e) => handleUpdateOrderStatus(order.id, { paymentStatus: e.target.value })}
                              className={`text-[10px] font-bold p-1 rounded-xs border cursor-pointer ${
                                order.paymentStatus === 'PAID'
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                  : 'bg-amber-50 text-amber-800 border-amber-300'
                              }`}
                            >
                              <option value="PENDING">PENDENTE</option>
                              <option value="PAID">PAGO</option>
                              <option value="FAILED">FALHOU</option>
                              <option value="REFUNDED">REEMBOLSADO</option>
                            </select>
                          </td>
                          <td className="py-3 px-3">
                            <select
                              value={order.orderStatus}
                              onChange={(e) => handleUpdateOrderStatus(order.id, { orderStatus: e.target.value })}
                              className="text-[10px] font-bold p-1 rounded-xs border border-zinc-300 bg-white cursor-pointer"
                            >
                              <option value="PENDING_PAYMENT">AGUARDANDO PAGTO</option>
                              <option value="CONFIRMED">CONFIRMADO</option>
                              <option value="PROCESSING">EM PREPARAÇÃO</option>
                              <option value="COMPLETED">CONCLUÍDO</option>
                              <option value="CANCELLED">CANCELADO</option>
                            </select>
                          </td>
                          <td className="py-3 px-3">
                            <select
                              value={order.fulfillmentStatus}
                              onChange={(e) => handleUpdateOrderStatus(order.id, { fulfillmentStatus: e.target.value })}
                              className="text-[10px] font-bold p-1 rounded-xs border border-zinc-300 bg-white cursor-pointer"
                            >
                              <option value="PENDING">PENDENTE</option>
                              <option value="PACKING">EMBALANDO</option>
                              <option value="SHIPPED">ENVIADO</option>
                              <option value="DELIVERED">ENTREGUE</option>
                            </select>
                          </td>
                          <td className="py-3 px-3 text-right">
                            <button
                              onClick={() => {
                                setViewingOrder(order);
                                setSubView('order_details');
                                window.scrollTo({ top: 0, behavior: 'instant' });
                              }}
                              className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-xs text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              Detalhes ({order.itemsCount || 0})
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-zinc-200 rounded-xs overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse tabular-nums">
                    <thead>
                      <tr className="bg-zinc-100 text-zinc-600 font-bold border-b border-zinc-200">
                        <th className="py-2.5 px-3">Pedido</th>
                        <th className="py-2.5 px-3">Cliente</th>
                        <th className="py-2.5 px-3">Tipo</th>
                        <th className="py-2.5 px-3">Motivo</th>
                        <th className="py-2.5 px-3">Logística Reversa</th>
                        <th className="py-2.5 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {returnRequests.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-zinc-400">
                            Nenhuma solicitação de troca ou devolução registrada até o momento.
                          </td>
                        </tr>
                      ) : (
                        returnRequests.map((ret) => (
                          <tr key={ret.id} className="hover:bg-zinc-50">
                            <td className="py-3 px-3 font-mono font-bold text-zinc-900">
                              #{ret.displayId}
                            </td>
                            <td className="py-3 px-3">
                              <span className="font-semibold text-zinc-900 block">{ret.customerName}</span>
                              <span className="text-[10px] text-zinc-400">{ret.customerEmail}</span>
                            </td>
                            <td className="py-3 px-3 font-medium text-zinc-700">
                              {ret.type === 'SIZE_EXCHANGE'
                                ? 'Troca de Tamanho'
                                : ret.type === 'COLOR_EXCHANGE'
                                  ? 'Troca de Cor'
                                  : 'Devolução Completa'}
                            </td>
                            <td className="py-3 px-3 text-zinc-600 max-w-xs">{ret.reason}</td>
                            <td className="py-3 px-3 font-mono font-bold text-zinc-900">
                              {ret.trackingCode}
                            </td>
                            <td className="py-3 px-3">
                              <select
                                value={ret.status}
                                onChange={(e) => handleUpdateReturnStatus(ret.id, e.target.value)}
                                className={`text-[10px] font-bold p-1.5 rounded-xs border cursor-pointer ${
                                  ret.status === 'EXCHANGED' || ret.status === 'REFUNDED' || ret.status === 'APPROVED'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                    : ret.status === 'REJECTED'
                                      ? 'bg-red-50 text-red-800 border-red-300'
                                      : 'bg-amber-50 text-amber-800 border-amber-300'
                                }`}
                              >
                                <option value="REQUESTED">SOLICITADA</option>
                                <option value="APPROVED">APROVADA</option>
                                <option value="RECEIVED">RECEBIDA NO ATELIER</option>
                                <option value="EXCHANGED">NOVA PEÇA ENVIADA</option>
                                <option value="REFUNDED">REEMBOLSADA</option>
                                <option value="REJECTED">RECUSADA</option>
                              </select>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {!subView && activeTab === 'metrics' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 bg-white border border-zinc-200 rounded-xs shadow-xs">
                <span className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                  Faturamento Pago
                </span>
                <span className="text-xl font-bold font-mono text-zinc-950">
                  {dashboardMetrics?.metrics?.totalRevenueFormatted}
                </span>
              </div>

              <div className="p-4 bg-white border border-zinc-200 rounded-xs shadow-xs">
                <span className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                  Pedidos Pagos / Total
                </span>
                <span className="text-xl font-bold font-mono text-zinc-950">
                  {dashboardMetrics?.metrics?.paidOrders} <span className="text-xs font-normal text-zinc-400">/ {dashboardMetrics?.metrics?.totalOrders}</span>
                </span>
              </div>

              <div className="p-4 bg-white border border-zinc-200 rounded-xs shadow-xs">
                <span className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                  Ticket Médio
                </span>
                <span className="text-xl font-bold font-mono text-zinc-950">
                  {dashboardMetrics?.metrics?.averageTicketFormatted}
                </span>
              </div>

              <div className="p-4 bg-white border border-zinc-200 rounded-xs shadow-xs">
                <span className="block text-[11px] uppercase tracking-wider text-zinc-500 mb-1">
                  Taxa de Conversão
                </span>
                <span className="text-xl font-bold font-mono text-emerald-700">
                  {dashboardMetrics?.metrics?.conversionRate}
                </span>
              </div>
            </div>

            <div className="border border-zinc-200 p-5 bg-white rounded-xs shadow-xs">
              <div className="flex items-center gap-2 mb-3 text-amber-800">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <h3 className="text-xs uppercase tracking-wider font-bold">
                  Alertas de Ruptura de Estoque ({dashboardMetrics?.lowStockAlerts?.length || 0})
                </h3>
              </div>

              {dashboardMetrics?.lowStockAlerts?.length === 0 ? (
                <p className="text-xs text-zinc-400">Nenhuma peça com estoque crítico no momento.</p>
              ) : (
                <div className="divide-y divide-zinc-100 text-xs">
                  {dashboardMetrics?.lowStockAlerts?.map((item: any) => (
                    <div key={item.variantId} className="py-2.5 flex items-center justify-between">
                      <div>
                        <span className="font-semibold text-zinc-900">{item.productName}</span>
                        <span className="text-zinc-500 ml-2">
                          {item.color} • Tam: <strong>{item.size}</strong> • SKU: <code className="font-mono text-[10px]">{item.sku}</code>
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="px-2 py-0.5 bg-red-100 text-red-800 font-bold font-mono text-[11px] rounded-xs">
                          {item.available} un.
                        </span>

                        {adjustingVariantId === item.variantId ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              value={newStockQty}
                              onChange={(e) => setNewStockQty(Number(e.target.value))}
                              className="w-16 p-1 border border-zinc-300 font-mono text-xs rounded-xs"
                            />
                            <button
                              onClick={() => handleAdjustStock(item.variantId)}
                              className="px-2 py-1 bg-zinc-900 text-white text-[11px] font-semibold rounded-xs cursor-pointer"
                            >
                              Salvar
                            </button>
                            <button
                              onClick={() => setAdjustingVariantId(null)}
                              className="px-2 py-1 bg-zinc-200 text-zinc-700 text-[11px] rounded-xs cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              setAdjustingVariantId(item.variantId);
                              setNewStockQty(item.available + 10);
                            }}
                            className="px-2.5 py-1 border border-zinc-300 text-zinc-800 hover:border-zinc-900 text-[11px] font-medium transition-colors rounded-xs cursor-pointer"
                          >
                            Repor Estoque (+10 un)
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canManageOrders && (
              <div className="border border-zinc-200 p-5 bg-white rounded-xs shadow-xs space-y-3">
                <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900">
                  Registrar Movimentação de Estoque (Entrada / Saída / Balanço)
                </h3>
                <form onSubmit={handleSubmitStockMovement} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs">
                  <select
                    value={stockMoveVariantId || products[0]?.variants?.[0]?.id || ''}
                    onChange={(e) => setStockMoveVariantId(e.target.value)}
                    className="sm:col-span-2 p-2 border border-zinc-300 rounded-xs bg-white font-semibold"
                  >
                    {products.flatMap((p) =>
                      (p.variants || []).map((v: any) => (
                        <option key={v.id} value={v.id}>
                          {p.name} · {v.colorName} ({v.size}) — Atual: {v.stock} un.
                        </option>
                      ))
                    )}
                  </select>

                  <select
                    value={stockMoveMode}
                    onChange={(e) => setStockMoveMode(e.target.value as 'ENTRY' | 'EXIT' | 'SET')}
                    className="p-2 border border-zinc-300 rounded-xs bg-white font-bold"
                  >
                    <option value="ENTRY">Entrada (+)</option>
                    <option value="EXIT">Saída (-)</option>
                    <option value="SET">Definir Saldo Exacto</option>
                  </select>

                  <input
                    type="number"
                    min={0}
                    value={stockMoveQty}
                    onChange={(e) => setStockMoveQty(Math.max(0, Number(e.target.value)))}
                    className="p-2 border border-zinc-300 rounded-xs font-mono font-bold"
                    placeholder="Qtd"
                  />

                  <button
                    type="submit"
                    className="px-4 py-2 bg-zinc-950 hover:bg-black text-white font-bold rounded-xs cursor-pointer"
                  >
                    Registrar
                  </button>

                  <input
                    type="text"
                    value={stockMoveReason}
                    onChange={(e) => setStockMoveReason(e.target.value)}
                    placeholder="Motivo (Ex: Reposição lote atelier, Devolução avaria, Balanço físico)"
                    className="sm:col-span-5 p-2 border border-zinc-300 rounded-xs"
                  />
                </form>
              </div>
            )}

            <div className="border border-zinc-200 p-5 bg-white rounded-xs shadow-xs">
              <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900 mb-3">
                Histórico de Movimentações de Estoque ({inventoryMovements.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse tabular-nums">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500">
                      <th className="py-2 px-2">Data/Hora</th>
                      <th className="py-2 px-2">Produto / SKU</th>
                      <th className="py-2 px-2">Tipo</th>
                      <th className="py-2 px-2">Variação</th>
                      <th className="py-2 px-2">Saldo Final</th>
                      <th className="py-2 px-2">Motivo</th>
                      <th className="py-2 px-2">Responsável</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {inventoryMovements.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-zinc-400">
                          Nenhuma movimentação registrada ainda.
                        </td>
                      </tr>
                    ) : (
                      inventoryMovements.map((mov: any) => (
                        <tr key={mov.id} className="hover:bg-zinc-50">
                          <td className="py-2 px-2 text-zinc-400 font-mono">
                            {new Date(mov.createdAt).toLocaleString('pt-BR')}
                          </td>
                          <td className="py-2 px-2">
                            <span className="font-semibold text-zinc-900 block">{mov.productName}</span>
                            <span className="font-mono text-[10px] text-zinc-500">
                              {mov.sku} · {mov.colorName} {mov.size}
                            </span>
                          </td>
                          <td className="py-2 px-2 font-mono font-bold text-zinc-700">{mov.type}</td>
                          <td
                            className={`py-2 px-2 font-mono font-bold ${
                              mov.quantityDelta > 0
                                ? 'text-emerald-700'
                                : mov.quantityDelta < 0
                                  ? 'text-red-700'
                                  : 'text-zinc-600'
                            }`}
                          >
                            {mov.quantityDelta > 0 ? `+${mov.quantityDelta}` : mov.quantityDelta}
                          </td>
                          <td className="py-2 px-2 font-mono font-bold text-zinc-900">{mov.newTotal} un.</td>
                          <td className="py-2 px-2 text-zinc-600">{mov.reason}</td>
                          <td className="py-2 px-2 text-zinc-500">{mov.actorName}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border border-zinc-200 p-5 bg-white rounded-xs shadow-xs">
              <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-zinc-500" />
                Trilha de Auditoria (Últimas Ações do Sistema)
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse font-mono">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500">
                      <th className="py-2 px-2">Data/Hora</th>
                      <th className="py-2 px-2">Ação</th>
                      <th className="py-2 px-2">Entidade</th>
                      <th className="py-2 px-2">Ator</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {dashboardMetrics?.recentAudits?.map((log: any) => (
                      <tr key={log.id} className="hover:bg-zinc-50">
                        <td className="py-2 px-2 text-zinc-400">
                          {new Date(log.createdAt).toLocaleTimeString('pt-BR')}
                        </td>
                        <td className="py-2 px-2 font-bold text-zinc-900">{log.action}</td>
                        <td className="py-2 px-2 text-zinc-600">{log.entityType}</td>
                        <td className="py-2 px-2 text-zinc-500">{log.actorId || 'SYSTEM'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {!subView && activeTab === 'live' && (
          <div className="space-y-6 animate-in fade-in duration-150">
            <div className="bg-gradient-to-r from-zinc-900 via-rose-950 to-zinc-900 text-white p-6 rounded-xs shadow-md border border-rose-900/50 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
                  <span className="text-xs font-black uppercase tracking-widest text-rose-400">
                    Sincronização em Tempo Real via PostgreSQL
                  </span>
                </div>
                <h2 className="text-xl font-bold text-white mt-1">
                  Painel de Controle do Live Commerce (Vendedor & Apresentadora)
                </h2>
                <p className="text-xs text-zinc-300 mt-1 max-w-2xl leading-relaxed">
                  Controle a transmissão do YouTube e dispare ofertas instantaneamente para a tela de todos os clientes sem precisar recarregar a página.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleUpdateLiveSettings({ status: liveSession?.status === 'LIVE' ? 'ENDED' : 'LIVE' })}
                  className={`px-4 py-2.5 rounded-xs text-xs font-bold uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer shadow-md ${
                    liveSession?.status === 'LIVE'
                      ? 'bg-rose-600 hover:bg-rose-700 text-white animate-pulse'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  <Radio className="w-4 h-4" />
                  <span>{liveSession?.status === 'LIVE' ? 'Encerrar Transmissão' : 'Iniciar Live Ao Vivo'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white border border-zinc-200 p-5 rounded-xs shadow-xs space-y-4">
                <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900 flex items-center gap-2 pb-2 border-b border-zinc-100">
                  <Tv className="w-4 h-4 text-rose-600" />
                  Configurações da Live & YouTube
                </h3>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Título da Transmissão:
                  </label>
                  <input
                    type="text"
                    value={liveSession?.title || ''}
                    onChange={(e) => setLiveSession({ ...liveSession, title: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
                    placeholder="Ex: Live Especial • Coleção Searchy em Linho"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Link ou ID do Vídeo do YouTube (OBS / Live Não Listada / Vídeo):
                  </label>
                  <input
                    type="text"
                    value={liveSession?.youtubeUrl || ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const clean = raw.trim();
                      let parsedId = clean;
                      const match =
                        clean.match(
                          /(?:youtube\.com\/live\/|youtube\.com\/shorts\/|youtube\.com\/embed\/|youtube-nocookie\.com\/embed\/|youtu\.be\/|studio\.youtube\.com\/video\/)([a-zA-Z0-9_-]{11})/
                        ) ||
                        clean.match(/[?&]v=([a-zA-Z0-9_-]{11})/) ||
                        clean.match(/(?:\/v\/|\/u\/\w\/)([a-zA-Z0-9_-]{11})/);
                      if (match && match[1]) {
                        parsedId = match[1];
                      }
                      setLiveSession({
                        ...liveSession,
                        youtubeUrl: raw,
                        youtubeVideoId: parsedId || liveSession?.youtubeVideoId,
                      });
                    }}
                    className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 font-mono"
                    placeholder="Ex: https://youtube.com/live/SEU_ID ou https://www.youtube.com/watch?v=SEU_ID"
                  />
                  <span className="text-[11px] text-zinc-500 mt-1 block">
                    ID detectado para o player:{' '}
                    <strong className="font-mono text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded-xs border border-emerald-200">
                      {liveSession?.youtubeVideoId || 'dQw4w9WgXcQ'}
                    </strong>{' '}
                    (aceita links `youtube.com/live/...`, `watch?v=...`, `youtu.be/...` ou ID de 11 caracteres)
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Desconto Relâmpago Padrão (%):
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={customLiveDiscount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setCustomLiveDiscount(val);
                        setLiveSession({ ...liveSession, flashDiscountPercent: val });
                      }}
                      className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-700 mb-1">
                      Status da Transmissão:
                    </label>
                    <select
                      value={liveSession?.status || 'LIVE'}
                      onChange={(e) => setLiveSession({ ...liveSession, status: e.target.value })}
                      className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 font-bold"
                    >
                      <option value="LIVE">🔴 AO VIVO (Transmissão Ativa)</option>
                      <option value="UPCOMING">🕒 AGENDADA (Em Breve)</option>
                      <option value="ENDED">⏹️ ENCERRADA</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-700 mb-1">
                    Mensagem Fixada no Topo do Chat / Anúncio da Live:
                  </label>
                  <input
                    type="text"
                    value={liveSession?.pinnedMessage || ''}
                    onChange={(e) => setLiveSession({ ...liveSession, pinnedMessage: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
                    placeholder="Ex: 🔥 Use o cupom LIVE20 para 20% OFF extra + Frete Grátis!"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => handleUpdateLiveSettings({
                    title: liveSession.title,
                    youtubeUrl: liveSession.youtubeUrl,
                    status: liveSession.status,
                    flashDiscountPercent: customLiveDiscount,
                    pinnedMessage: liveSession.pinnedMessage,
                  })}
                  className="w-full py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-bold uppercase tracking-wider rounded-xs transition-colors cursor-pointer"
                >
                  Salvar Configurações da Live
                </button>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border-2 border-rose-500 p-5 rounded-xs shadow-xs space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-zinc-100">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
                      <h3 className="text-xs uppercase tracking-wider font-black text-rose-700">
                        Produto Atualmente em Destaque na Tela do Cliente
                      </h3>
                    </div>

                    {liveSession?.activeProduct && (
                      <button
                        type="button"
                        onClick={handleClearHighlight}
                        className="px-2 py-1 bg-zinc-100 hover:bg-red-50 text-zinc-600 hover:text-red-700 border border-zinc-200 text-[11px] font-bold rounded-xs transition-colors cursor-pointer flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Remover Destaque</span>
                      </button>
                    )}
                  </div>

                  {liveSession?.activeProduct ? (
                    <div className="flex gap-4 items-center bg-rose-50/50 p-3 rounded-xs border border-rose-100">
                      <img
                        src={liveSession.activeProduct.primaryImage}
                        alt={liveSession.activeProduct.name}
                        className="w-16 h-20 object-cover rounded-xs border border-zinc-200 bg-white shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <span className="text-[10px] text-zinc-500 uppercase tracking-widest font-mono">
                          {liveSession.activeProduct.categoryName}
                        </span>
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
                        <p className="text-[11px] text-emerald-700 font-medium mt-0.5">
                          ✓ Exibindo instantaneamente para todos os espectadores
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="py-6 text-center text-zinc-400 text-xs">
                      <p className="font-bold text-zinc-600">Nenhum produto em destaque no momento.</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Escolha um produto no catálogo abaixo e clique em "🔥 Disparar Oferta".
                      </p>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-zinc-200 p-4 rounded-xs shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs uppercase tracking-wider font-bold text-zinc-900 flex items-center gap-2">
                      <Send className="w-4 h-4 text-rose-600" />
                      Chat Ao Vivo & Moderação (Apresentadora)
                    </h3>

                    <button
                      type="button"
                      onClick={handleResetLiveDemoData}
                      className="px-2.5 py-1 bg-zinc-100 hover:bg-amber-50 text-zinc-700 hover:text-amber-800 border border-zinc-200 hover:border-amber-300 text-[11px] font-bold rounded-xs transition-colors cursor-pointer"
                      title="Remove mensagens de exemplo/antigas e zera curtidas para iniciar uma transmissão limpa"
                    >
                      Limpar Chat / Dados de Teste
                    </button>
                  </div>

                  <form onSubmit={handleSendHostChatMessage} className="flex gap-2">
                    <input
                      type="text"
                      value={hostChatMessage}
                      onChange={(e) => setHostChatMessage(e.target.value)}
                      placeholder="Ex: Meninas, o vestido veste super bem! Últimas 5 unidades no M!"
                      className="flex-1 px-3 py-2 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900"
                    />
                    <button
                      type="submit"
                      className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase rounded-xs transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Enviar</span>
                    </button>
                  </form>

                  <div className="border border-zinc-200 rounded-xs bg-zinc-50 max-h-44 overflow-y-auto divide-y divide-zinc-200/70">
                    {liveSession?.chatMessages && liveSession.chatMessages.length > 0 ? (
                      liveSession.chatMessages.map((msg: any) => (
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
                              <span className="font-bold text-zinc-900 truncate">
                                {msg.userName}
                              </span>
                            </div>
                            <p className="text-zinc-600 truncate">{msg.message}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteLiveChatMessage(msg.id)}
                            className="p-1 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-xs transition-colors cursor-pointer shrink-0"
                            title="Excluir mensagem do chat"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))
                    ) : (
                      <div className="py-4 text-center text-[11px] text-zinc-400">
                        Chat limpo — nenhuma mensagem no momento.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-xs shadow-xs p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950 flex items-center gap-2">
                    <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
                    Painel do Vendedor: Disparo Rápido de Ofertas Instantâneas
                  </h3>
                  <p className="text-xs text-zinc-500">
                    Clique em "🔥 Disparar Oferta" para exibir o produto e o botão de compra na tela de todos os espectadores instantaneamente.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Buscar produto para a live..."
                      className="pl-8 pr-3 py-1.5 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-900 w-52 sm:w-64"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {products
                  .filter((p) =>
                    !productSearch ||
                    p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
                    p.slug.toLowerCase().includes(productSearch.toLowerCase())
                  )
                  .map((product) => {
                    const isCurrentlyActive = liveSession?.activeProductId === product.id;
                    const basePrice = product.variants?.[0]?.priceCents || 29900;
                    const liveDiscountedPrice = Math.round(basePrice * (1 - customLiveDiscount / 100));

                    return (
                      <div
                        key={product.id}
                        className={`border rounded-xs p-3.5 flex flex-col justify-between transition-all ${
                          isCurrentlyActive
                            ? 'border-rose-500 bg-rose-50/40 ring-2 ring-rose-500/20 shadow-md'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                        }`}
                      >
                        <div>
                          <div className="relative aspect-3/4 w-full bg-zinc-100 rounded-xs overflow-hidden mb-2.5 border border-zinc-200">
                            <img
                              src={product.coverImage || product.primaryImage || product.images?.[0]?.url || '/assets/aistudio/image_e205ea13.png'}
                              alt={product.name}
                              className="w-full h-full object-cover"
                            />
                            {isCurrentlyActive && (
                              <span className="absolute top-2 left-2 bg-rose-600 text-white font-black text-[9px] uppercase tracking-widest px-2 py-0.5 rounded-xs shadow-md animate-pulse">
                                NO AR AGORA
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
                              {customLiveDiscount}% OFF
                            </span>
                          </div>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-zinc-100">
                          {isCurrentlyActive ? (
                            <button
                              type="button"
                              onClick={handleClearHighlight}
                              className="w-full py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-bold uppercase rounded-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Pausar Oferta</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleHighlightProduct(product.id)}
                              className="w-full py-2 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-black uppercase tracking-wider rounded-xs transition-colors flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-95"
                            >
                              <Zap className="w-3.5 h-3.5 fill-white" />
                              <span>🔥 Disparar Oferta</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        )}

        {!subView && activeTab === 'team' && isOwner && (
          <div className="space-y-6">
            <div className="bg-white border border-zinc-200 rounded-xs p-5 shadow-xs space-y-4">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-600" />
                  <span>Adicionar Membro da Equipe (RBAC)</span>
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Defina papéis reais validados no servidor PostgreSQL: Proprietário, Editor, Operador ou Cliente.
                </p>
              </div>

              <form onSubmit={handleCreateTeamMember} className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
                <input
                  type="text"
                  required
                  value={newMember.name}
                  onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  placeholder="Nome completo"
                  className="p-2 border border-zinc-300 rounded-xs"
                />
                <input
                  type="email"
                  required
                  value={newMember.email}
                  onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                  placeholder="email@searchygrubert.com.br"
                  className="p-2 border border-zinc-300 rounded-xs"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newMember.password}
                  onChange={(e) => setNewMember({ ...newMember, password: e.target.value })}
                  placeholder="Senha (mín. 6)"
                  className="p-2 border border-zinc-300 rounded-xs"
                />
                <select
                  value={newMember.role}
                  onChange={(e) => setNewMember({ ...newMember, role: e.target.value as AuthRole })}
                  className="p-2 border border-zinc-300 rounded-xs bg-white font-bold"
                >
                  <option value="EDITOR">EDITOR (Catálogo & Loja)</option>
                  <option value="OPERATOR">OPERATOR (Pedidos & Estoque)</option>
                  <option value="OWNER">OWNER (Proprietário)</option>
                  <option value="CUSTOMER">CUSTOMER (Cliente)</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 bg-zinc-950 hover:bg-black text-white font-bold rounded-xs cursor-pointer"
                >
                  + Criar Usuário
                </button>
              </form>
            </div>

            <div className="bg-white border border-zinc-200 rounded-xs overflow-hidden shadow-xs">
              <div className="p-4 border-b border-zinc-200 flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                  Usuários e Permissões ({teamUsers.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-zinc-100 text-zinc-600 font-bold border-b border-zinc-200">
                      <th className="py-2.5 px-3">Nome</th>
                      <th className="py-2.5 px-3">E-mail</th>
                      <th className="py-2.5 px-3">Papel Atual</th>
                      <th className="py-2.5 px-3">Alterar Papel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {teamUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-zinc-50">
                        <td className="py-2.5 px-3 font-semibold text-zinc-900">{u.name}</td>
                        <td className="py-2.5 px-3 font-mono text-zinc-600">{u.email}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 bg-zinc-100 border border-zinc-200 rounded-xs font-mono font-bold text-[10px]">
                            {u.role}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            value={u.role}
                            onChange={(e) => handleUpdateUserRole(u.id, e.target.value as AuthRole)}
                            className="p-1.5 border border-zinc-300 rounded-xs bg-white text-xs font-medium cursor-pointer"
                          >
                            <option value="OWNER">OWNER (Proprietário)</option>
                            <option value="EDITOR">EDITOR</option>
                            <option value="OPERATOR">OPERATOR</option>
                            <option value="CUSTOMER">CUSTOMER</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-xs p-5 shadow-xs space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-zinc-600" />
                <span>Trilha de Auditoria Completa (PostgreSQL)</span>
              </h3>
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse font-mono">
                  <thead>
                    <tr className="border-b border-zinc-200 text-zinc-500">
                      <th className="py-2 px-2">Data/Hora</th>
                      <th className="py-2 px-2">Ação</th>
                      <th className="py-2 px-2">Entidade</th>
                      <th className="py-2 px-2">ID</th>
                      <th className="py-2 px-2">Ator</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {auditLogsList.map((log: any) => (
                      <tr key={log.id} className="hover:bg-zinc-50">
                        <td className="py-2 px-2 text-zinc-400">
                          {new Date(log.createdAt).toLocaleString('pt-BR')}
                        </td>
                        <td className="py-2 px-2 font-bold text-zinc-900">{log.action}</td>
                        <td className="py-2 px-2 text-zinc-600">{log.entityType}</td>
                        <td className="py-2 px-2 text-zinc-500">{log.entityId}</td>
                        <td className="py-2 px-2 text-zinc-500">{log.actorId || 'SYSTEM'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      <MediaPickerModal
        isOpen={Boolean(mediaPickerTarget)}
        onClose={() => setMediaPickerTarget(null)}
        authFetch={authFetch}
        onSelect={(asset) => {
          if (!mediaPickerTarget) return;
          if (mediaPickerTarget.kind === 'product_image' && editingProduct) {
            const currentImgs = [...(editingProduct.images || [])];
            if (mediaPickerTarget.index !== undefined && currentImgs[mediaPickerTarget.index]) {
              currentImgs[mediaPickerTarget.index] = {
                ...currentImgs[mediaPickerTarget.index],
                url: asset.url,
                altText: asset.altText || editingProduct.name,
              };
            } else {
              currentImgs.push({
                url: asset.url,
                altText: asset.altText || editingProduct.name,
                isCover: currentImgs.length === 0,
              });
            }
            setEditingProduct({ ...editingProduct, images: currentImgs });
          } else if (mediaPickerTarget.kind === 'category' && editingCategory) {
            setEditingCategory({ ...editingCategory, imageUrl: asset.url });
          } else if (mediaPickerTarget.kind === 'banner' && settings) {
            handleUpdateBanner(mediaPickerTarget.index, 'img', asset.url);
          }
          setMediaPickerTarget(null);
        }}
      />
    </div>
  );
};
