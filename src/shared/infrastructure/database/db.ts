/**
 * Camada de Persistência Modular
 * Provê armazenamento transacional com atomicidade para desenvolvimento e testes,
 * mantendo compatibilidade direta 1:1 com o schema PostgreSQL 16.
 */

export interface DbUser {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  cpf: string;
  phone: string;
  role: 'CUSTOMER' | 'ADMIN' | 'OPERATOR';
  createdAt: string;
  updatedAt: string;
}

export interface DbHeroBanner {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  img: string;
  linkCategory?: string;
  isActive: boolean;
}

export interface DbStoreSettings {
  storeName: string;
  storeSubtitle: string;
  storeTagline: string;
  announcementBar: {
    enabled: boolean;
    badgeText: string;
    messageText: string;
    secondaryText: string;
  };
  contact: {
    whatsapp: string;
    email: string;
    instagram: string;
    address: string;
    cnpj: string;
  };
  freeShippingThresholdCents: number;
  heroBanners: DbHeroBanner[];
}

export interface DbCategory {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  description: string;
  imageUrl?: string;
  sizeChartTemplate: {
    title: string;
    instructions: string;
    columns: string[];
    rows: { size: string; [measure: string]: string }[];
  };
  position: number;
  isActive: boolean;
  createdAt: string;
}

export interface DbProductVariant {
  id: string;
  productId: string;
  sku: string;
  colorName: string;
  colorHex: string;
  size: string;
  priceCents: number;
  promoPriceCents: number | null;
  barcode: string;
  weightGrams: number;
  heightCm: number;
  widthCm: number;
  depthCm: number;
  isActive: boolean;
  createdAt: string;
}

export interface DbProductImage {
  id: string;
  productId: string;
  variantId: string | null;
  url: string;
  altText: string;
  position: number;
  isCover: boolean;
  isModelPhoto: boolean;
}

export interface DbProduct {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  fabricDetails: string;
  careInstructions: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DbInventory {
  id: string;
  variantId: string;
  totalQuantity: number;
  reservedQuantity: number;
  updatedAt: string;
}

export interface DbInventoryReservation {
  id: string;
  variantId: string;
  orderId: string | null;
  quantity: number;
  status: 'ACTIVE' | 'CONVERTED' | 'EXPIRED';
  expiresAt: string;
  createdAt: string;
}

export interface DbCoupon {
  id: string;
  code: string;
  discountType: 'PERCENT' | 'FIXED';
  discountValue: number;
  minOrderCents: number;
  maxDiscountCents: number | null;
  totalUsageLimit: number | null;
  usageCount: number;
  perUserLimit: number;
  startsAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface DbOrderItem {
  id: string;
  orderId: string;
  variantId: string;
  productName: string;
  variantSku: string;
  colorName: string;
  size: string;
  unitPriceCents: number;
  quantity: number;
  totalCents: number;
}

export interface DbOrder {
  id: string;
  displayId: string;
  userId: string;
  orderStatus: 'PENDING_PAYMENT' | 'CONFIRMED' | 'PROCESSING' | 'COMPLETED' | 'CANCELLED';
  paymentStatus: 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
  fulfillmentStatus: 'PENDING' | 'PACKING' | 'SHIPPED' | 'DELIVERED';
  returnStatus: 'NONE' | 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'REFUNDED' | 'REJECTED';
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  totalCents: number;
  couponId: string | null;
  shippingService: string;
  shippingAddress: {
    recipientName: string;
    zipCode: string;
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
  };
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DbPayment {
  id: string;
  orderId: string;
  paymentMethod: 'PIX' | 'CREDIT_CARD';
  status: 'PENDING' | 'AUTHORIZED' | 'PAID' | 'FAILED' | 'EXPIRED' | 'CANCELLED' | 'REFUNDED';
  amountCents: number;
  installments: number;
  gatewayName: string;
  gatewayTransactionId: string;
  pixQrCode?: string;
  pixCode?: string;
  paidAt?: string;
  createdAt: string;
}

export interface DbReview {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  orderItemId: string;
  rating: number;
  fitFeedback: 'SMALLER' | 'TRUE_TO_SIZE' | 'LARGER';
  title: string;
  comment: string;
  purchasedSize: string;
  isVerifiedPurchase: boolean;
  createdAt: string;
}

export interface DbReturnRequest {
  id: string;
  orderId: string;
  userId: string;
  type: 'SIZE_EXCHANGE' | 'COLOR_EXCHANGE' | 'FULL_RETURN';
  status: 'REQUESTED' | 'APPROVED' | 'RECEIVED' | 'EXCHANGED' | 'REFUNDED' | 'REJECTED';
  reason: string;
  requestedItems: {
    variantId: string;
    currentSize: string;
    desiredSize?: string;
    quantity: number;
  }[];
  trackingCode?: string;
  createdAt: string;
}

export interface DbAuditLog {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  oldValue: unknown;
  newValue: unknown;
  ipAddress?: string;
  createdAt: string;
}

export interface DbLiveChatMessage {
  id: string;
  userName: string;
  message: string;
  isHost?: boolean;
  createdAt: string;
}

export interface DbLiveSession {
  id: string;
  title: string;
  description: string;
  youtubeVideoId: string;
  youtubeUrl: string;
  status: 'LIVE' | 'UPCOMING' | 'ENDED';
  activeProductId: string | null;
  activeVariantId?: string | null;
  flashDiscountPercent: number;
  pinnedMessage: string;
  viewerCount: number;
  likeCount: number;
  highlightedAt: string | null;
  startedAt: string | null;
  updatedAt: string;
}

class InMemoryDatabase {
  public users: DbUser[] = [];
  public categories: DbCategory[] = [];
  public products: DbProduct[] = [];
  public productVariants: DbProductVariant[] = [];
  public productImages: DbProductImage[] = [];
  public inventory: DbInventory[] = [];
  public reservations: DbInventoryReservation[] = [];
  public coupons: DbCoupon[] = [];
  public orders: DbOrder[] = [];
  public orderItems: DbOrderItem[] = [];
  public payments: DbPayment[] = [];
  public reviews: DbReview[] = [];
  public returnRequests: DbReturnRequest[] = [];
  public auditLogs: DbAuditLog[] = [];
  public storeSettings!: DbStoreSettings;
  public liveSession!: DbLiveSession;
  public liveChatMessages: DbLiveChatMessage[] = [];

  constructor() {
    this.seedInitialData();
  }

  /**
   * Reserva atômica de estoque (concorrência e consistência financeira)
   */
  public reserveStock(variantId: string, quantity: number, orderId: string | null = null, ttlMinutes = 15): {
    success: boolean;
    reservationId?: string;
    availableStock?: number;
    error?: string;
  } {
    const inv = this.inventory.find(i => i.variantId === variantId);
    if (!inv) {
      return { success: false, error: 'Item não encontrado no inventário.' };
    }

    // Limpar reservas expiradas antes de checar saldo
    this.cleanupExpiredReservations();

    const available = inv.totalQuantity - inv.reservedQuantity;
    if (available < quantity) {
      return {
        success: false,
        availableStock: available,
        error: `Estoque insuficiente. Disponível: ${available} un., Solicitado: ${quantity} un.`
      };
    }

    // Atomic update
    inv.reservedQuantity += quantity;
    inv.updatedAt = new Date().toISOString();

    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000).toISOString();
    const reservation: DbInventoryReservation = {
      id: crypto.randomUUID(),
      variantId,
      orderId,
      quantity,
      status: 'ACTIVE',
      expiresAt,
      createdAt: new Date().toISOString(),
    };

    this.reservations.push(reservation);

    return {
      success: true,
      reservationId: reservation.id,
      availableStock: inv.totalQuantity - inv.reservedQuantity
    };
  }

  /**
   * Converte reserva ativa em venda confirmada pós-pagamento
   */
  public convertReservation(reservationId: string): boolean {
    const res = this.reservations.find(r => r.id === reservationId && r.status === 'ACTIVE');
    if (!res) return false;

    const inv = this.inventory.find(i => i.variantId === res.variantId);
    if (!inv) return false;

    inv.totalQuantity = Math.max(0, inv.totalQuantity - res.quantity);
    inv.reservedQuantity = Math.max(0, inv.reservedQuantity - res.quantity);
    inv.updatedAt = new Date().toISOString();

    res.status = 'CONVERTED';
    return true;
  }

  /**
   * Libera reserva de estoque expirada ou cancelada
   */
  public releaseReservation(reservationId: string): boolean {
    const res = this.reservations.find(r => r.id === reservationId && r.status === 'ACTIVE');
    if (!res) return false;

    const inv = this.inventory.find(i => i.variantId === res.variantId);
    if (inv) {
      inv.reservedQuantity = Math.max(0, inv.reservedQuantity - res.quantity);
      inv.updatedAt = new Date().toISOString();
    }

    res.status = 'EXPIRED';
    return true;
  }

  /**
   * Libera automaticamente reservas com TTL estourado
   */
  public cleanupExpiredReservations(): void {
    const now = new Date().toISOString();
    for (const res of this.reservations) {
      if (res.status === 'ACTIVE' && res.expiresAt < now) {
        this.releaseReservation(res.id);
      }
    }
  }

  /**
   * Registra log de auditoria imutável
   */
  public recordAudit(actorId: string | null, action: string, entityType: string, entityId: string, oldValue: unknown, newValue: unknown, ipAddress?: string): void {
    this.auditLogs.push({
      id: crypto.randomUUID(),
      actorId,
      action,
      entityType,
      entityId,
      oldValue,
      newValue,
      ipAddress,
      createdAt: new Date().toISOString(),
    });
  }

  private seedInitialData() {
    // 0. Configurações da Loja & Identidade Visual
    this.storeSettings = {
      storeName: 'SEARCHY',
      storeSubtitle: 'by Edson Grubert',
      storeTagline: 'Design autoral by Edson Grubert em Linho, Alfaiataria & Seda',
      announcementBar: {
        enabled: true,
        badgeText: '1ª COMPRA:',
        messageText: 'Cupom PRIMEIRACOMPRA (R$ 40 OFF)',
        secondaryText: 'Frete Grátis acima de R$ 299',
      },
      contact: {
        whatsapp: '+55 (11) 98765-4321',
        email: 'contato@searchygrubert.com.br',
        instagram: '@searchy.edsongrubert',
        address: 'Jardins, São Paulo - SP',
        cnpj: '48.912.345/0001-88',
      },
      freeShippingThresholdCents: 29900,
      heroBanners: [
        {
          id: 'banner-1',
          title: 'Searchy • Nova Coleção',
          subtitle: 'Design autoral by Edson Grubert em Linho, Alfaiataria & Seda',
          tag: 'BY EDSON GRUBERT',
          img: 'https://images.unsplash.com/photo-1490481651871-ab68de25d43d?auto=format&fit=crop&w=1200&q=85',
          linkCategory: 'vestidos-macacoes',
          isActive: true,
        },
        {
          id: 'banner-2',
          title: 'Alta Alfaiataria Brasileira',
          subtitle: 'Modelagem sofisticada e tecidos nobres com caimento impecável',
          tag: 'CUPOM PRIMEIRACOMPRA',
          img: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1200&q=85',
          linkCategory: 'calcas-alfaiataria',
          isActive: true,
        },
        {
          id: 'banner-3',
          title: 'Elegância Minimalista',
          subtitle: 'Cortes atemporais e tecidos naturais para mulheres autênticas',
          tag: 'EDIÇÃO LIMITADA',
          img: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1200&q=85',
          linkCategory: 'casacos-blazers',
          isActive: true,
        },
      ],
    };

    // 0.1 Sessão de Live Commerce Inteligente em Tempo Real
    this.liveSession = {
      id: 'live-main-1',
      title: 'Live Especial • Coleção Searchy em Linho & Alfaiataria',
      description: 'Apresentação exclusiva by Edson Grubert. Descontos relâmpago ao vivo com frete grátis!',
      youtubeVideoId: '5D0i7mtlqLs',
      youtubeUrl: 'https://www.youtube.com/watch?v=5D0i7mtlqLs',
      status: 'LIVE',
      activeProductId: 'prod-1',
      activeVariantId: 'var-1-p-cru',
      flashDiscountPercent: 20,
      pinnedMessage: '🔥 OFERTA NO AR: Use o cupom LIVE20 para 20% OFF extra + Frete Grátis!',
      viewerCount: 148,
      likeCount: 842,
      highlightedAt: new Date().toISOString(),
      startedAt: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.liveChatMessages = [
      {
        id: 'msg-1',
        userName: 'Edson Grubert',
        message: 'Bem-vindas à nossa Live Commerce exclusiva! Meninas, esse vestido em linho veste do 36 ao 44 com caimento perfeito!',
        isHost: true,
        createdAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      },
      {
        id: 'msg-2',
        userName: 'Mariana Silva',
        message: 'O caimento desse linho cru é maravilhoso! Qual tamanho você recomenda pra quem usa 38?',
        isHost: false,
        createdAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
      },
      {
        id: 'msg-3',
        userName: 'Edson Grubert',
        message: 'Mari, o tamanho M fica impecável! O tecido é 100% linho europeu pré-encolhido.',
        isHost: true,
        createdAt: new Date(Date.now() - 6 * 60 * 1000).toISOString(),
      },
      {
        id: 'msg-4',
        userName: 'Juliana Costa',
        message: 'Acabei de garantir o meu com o cupom da live! Chegou no carrinho certinho!',
        isHost: false,
        createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
      },
    ];

    // 1. Usuário Administrador e Cliente padrão
    this.users.push(
      {
        id: 'u-admin-1',
        name: 'Edson Grubert (Fundador & Diretor Criativo)',
        email: 'edson@searchygrubert.com.br',
        passwordHash: '$2b$12$admin_hash_placeholder',
        cpf: '000.000.000-00',
        phone: '(11) 98765-4321',
        role: 'ADMIN',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'u-customer-1',
        name: 'Camila Ferreira',
        email: 'camila@exemplo.com.br',
        passwordHash: '$2b$12$customer_hash_placeholder',
        cpf: '123.456.789-00',
        phone: '(11) 99123-4567',
        role: 'CUSTOMER',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
    );

    // 2. Categorias com Guia de Medidas específico de Moda em CM
    this.categories.push(
      {
        id: 'cat-1',
        parentId: null,
        name: 'Vestidos & Macacões',
        slug: 'vestidos-macacoes',
        description: 'Peças únicas fluidas e de alfaiataria em linho e seda.',
        imageUrl: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?auto=format&fit=crop&w=300&q=80',
        position: 1,
        isActive: true,
        createdAt: new Date().toISOString(),
        sizeChartTemplate: {
          title: 'Guia de Medidas — Vestidos e Peças Únicas',
          instructions: 'Meça com fita métrica rente ao corpo sem apertar. Todas as medidas estão em centímetros (cm).',
          columns: ['Tamanho', 'Busto (cm)', 'Cintura (cm)', 'Quadril (cm)', 'Comprimento (cm)'],
          rows: [
            { size: 'PP (36)', 'Busto (cm)': '82 - 86', 'Cintura (cm)': '62 - 66', 'Quadril (cm)': '90 - 94', 'Comprimento (cm)': '118' },
            { size: 'P (38)', 'Busto (cm)': '86 - 90', 'Cintura (cm)': '66 - 70', 'Quadril (cm)': '94 - 98', 'Comprimento (cm)': '120' },
            { size: 'M (40)', 'Busto (cm)': '90 - 96', 'Cintura (cm)': '70 - 76', 'Quadril (cm)': '98 - 104', 'Comprimento (cm)': '122' },
            { size: 'G (42)', 'Busto (cm)': '96 - 102', 'Cintura (cm)': '76 - 82', 'Quadril (cm)': '104 - 110', 'Comprimento (cm)': '124' },
            { size: 'GG (44)', 'Busto (cm)': '102 - 108', 'Cintura (cm)': '82 - 88', 'Quadril (cm)': '110 - 116', 'Comprimento (cm)': '125' },
          ],
        },
      },
      {
        id: 'cat-2',
        parentId: null,
        name: 'Blusas, Camisas & Tops',
        slug: 'blusas-camisas',
        description: 'Algodão egípcio puro, viscose encorpada e camisas de botão.',
        imageUrl: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=300&q=80',
        position: 2,
        isActive: true,
        createdAt: new Date().toISOString(),
        sizeChartTemplate: {
          title: 'Guia de Medidas — Blusas e Camisas',
          instructions: 'Medidas corporais recomendadas em centímetros (cm).',
          columns: ['Tamanho', 'Busto (cm)', 'Cintura (cm)', 'Ombro a Ombro (cm)', 'Comprimento Manga (cm)'],
          rows: [
            { size: 'PP', 'Busto (cm)': '80 - 84', 'Cintura (cm)': '60 - 64', 'Ombro a Ombro (cm)': '37', 'Comprimento Manga (cm)': '59' },
            { size: 'P', 'Busto (cm)': '84 - 88', 'Cintura (cm)': '64 - 68', 'Ombro a Ombro (cm)': '38.5', 'Comprimento Manga (cm)': '60' },
            { size: 'M', 'Busto (cm)': '88 - 94', 'Cintura (cm)': '68 - 74', 'Ombro a Ombro (cm)': '40', 'Comprimento Manga (cm)': '61' },
            { size: 'G', 'Busto (cm)': '94 - 100', 'Cintura (cm)': '74 - 80', 'Ombro a Ombro (cm)': '41.5', 'Comprimento Manga (cm)': '62' },
            { size: 'GG', 'Busto (cm)': '100 - 108', 'Cintura (cm)': '80 - 88', 'Ombro a Ombro (cm)': '43', 'Comprimento Manga (cm)': '63' },
          ],
        },
      },
      {
        id: 'cat-3',
        parentId: null,
        name: 'Calças & Alfaiataria',
        slug: 'calcas-alfaiataria',
        description: 'Wide leg estruturada, pantalonas e cortes retos com caimento impecável.',
        imageUrl: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=300&q=80',
        position: 3,
        isActive: true,
        createdAt: new Date().toISOString(),
        sizeChartTemplate: {
          title: 'Guia de Medidas — Calças e Alfaiataria',
          instructions: 'Meça a cintura na altura do umbigo e o quadril na parte mais larga.',
          columns: ['Tamanho', 'Cintura (cm)', 'Quadril (cm)', 'Gancho (cm)', 'Comprimento Perna (cm)'],
          rows: [
            { size: '36', 'Cintura (cm)': '64 - 68', 'Quadril (cm)': '92 - 96', 'Gancho (cm)': '29', 'Comprimento Perna (cm)': '106' },
            { size: '38', 'Cintura (cm)': '68 - 72', 'Quadril (cm)': '96 - 100', 'Gancho (cm)': '30', 'Comprimento Perna (cm)': '107' },
            { size: '40', 'Cintura (cm)': '72 - 76', 'Quadril (cm)': '100 - 104', 'Gancho (cm)': '31', 'Comprimento Perna (cm)': '108' },
            { size: '42', 'Cintura (cm)': '76 - 80', 'Quadril (cm)': '104 - 108', 'Gancho (cm)': '32', 'Comprimento Perna (cm)': '109' },
            { size: '44', 'Cintura (cm)': '80 - 86', 'Quadril (cm)': '108 - 114', 'Gancho (cm)': '33', 'Comprimento Perna (cm)': '110' },
          ],
        },
      },
      {
        id: 'cat-4',
        parentId: null,
        name: 'Casacos & Blazers',
        slug: 'casacos-blazers',
        description: 'Blazers de corte impecável, trench coats e alfaiataria invernal.',
        imageUrl: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=300&q=80',
        position: 4,
        isActive: true,
        createdAt: new Date().toISOString(),
        sizeChartTemplate: {
          title: 'Guia de Medidas — Casacos e Blazers',
          instructions: 'Meça sobre uma camisa leve para garantir conforto e caimento nos ombros.',
          columns: ['Tamanho', 'Ombro (cm)', 'Busto (cm)', 'Cintura (cm)', 'Manga (cm)', 'Comprimento (cm)'],
          rows: [
            { size: '36', 'Ombro (cm)': '39', 'Busto (cm)': '88 - 92', 'Cintura (cm)': '70 - 74', 'Manga (cm)': '60', 'Comprimento (cm)': '72' },
            { size: '38', 'Ombro (cm)': '40.5', 'Busto (cm)': '92 - 96', 'Cintura (cm)': '74 - 78', 'Manga (cm)': '61', 'Comprimento (cm)': '73' },
            { size: '40', 'Ombro (cm)': '42', 'Busto (cm)': '96 - 102', 'Cintura (cm)': '78 - 84', 'Manga (cm)': '62', 'Comprimento (cm)': '74' },
            { size: '42', 'Ombro (cm)': '43.5', 'Busto (cm)': '102 - 108', 'Cintura (cm)': '84 - 90', 'Manga (cm)': '63', 'Comprimento (cm)': '75' },
          ],
        },
      },
      {
        id: 'cat-5',
        parentId: null,
        name: 'Saias & Shorts',
        slug: 'saias-shorts',
        description: 'Saias midi plissadas, evasê e shorts com cinto faixa em tecidos naturais.',
        imageUrl: 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=300&q=80',
        position: 5,
        isActive: true,
        createdAt: new Date().toISOString(),
        sizeChartTemplate: {
          title: 'Guia de Medidas — Saias e Shorts',
          instructions: 'Medidas corporais recomendadas em centímetros.',
          columns: ['Tamanho', 'Cintura (cm)', 'Quadril (cm)', 'Comprimento Saia (cm)'],
          rows: [
            { size: '36', 'Cintura (cm)': '64 - 68', 'Quadril (cm)': '92 - 96', 'Comprimento Saia (cm)': '82' },
            { size: '38', 'Cintura (cm)': '68 - 72', 'Quadril (cm)': '96 - 100', 'Comprimento Saia (cm)': '83' },
            { size: '40', 'Cintura (cm)': '72 - 76', 'Quadril (cm)': '100 - 104', 'Comprimento Saia (cm)': '84' },
            { size: '42', 'Cintura (cm)': '76 - 82', 'Quadril (cm)': '104 - 110', 'Comprimento Saia (cm)': '85' },
          ],
        },
      }
    );

    // 3. Produtos Expandidos (10 Peças Icônicas de Moda D2C)
    const p1: DbProduct = {
      id: 'prod-1',
      categoryId: 'cat-1',
      name: 'Vestido Midi Linho Puro com Fenda Lateral',
      slug: 'vestido-midi-linho-puro-fenda-lateral',
      description: 'Confeccionado em 100% linho premium com toque macio e caimento fluido. Possui decote sutil em V, fenda lateral elegante e forro em algodão suave. Ideal para dias solares com elegância despojada.',
      fabricDetails: '100% Linho Puro Certificado Europeu. Forro: 100% Algodão Cambraia.',
      careInstructions: 'Lavar à mão ou ciclo delicado com água fria. Não centrifugar. Secar à sombra no cabide. Passar a ferro morno com vapor.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p2: DbProduct = {
      id: 'prod-2',
      categoryId: 'cat-2',
      name: 'Camiseta Oversized Algodão Egípcio Penteado',
      slug: 'camiseta-oversized-algodao-egipcio',
      description: 'A peça essencial definitiva. Malha encorpada de 240g/m² em algodão egípcio de fibra longa. Gola canelada de 2.5cm que não laceia após as lavagens.',
      fabricDetails: '100% Algodão Egípcio Penteado Gramatura 240g.',
      careInstructions: 'Lavar em água fria. Não usar alvejante. Não secar em secadora.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p3: DbProduct = {
      id: 'prod-3',
      categoryId: 'cat-3',
      name: 'Calça Alfaiataria Wide Leg Pregas Duplas',
      slug: 'calca-alfaiataria-wide-leg-pregas',
      description: 'Corte sofisticado de alfaiataria com pregas frontais bem marcadas, cós anatômico e bolsos faca. Tecido encorpado que não amassa com facilidade.',
      fabricDetails: 'Crepe de Alfaiataria Premium (95% Poliéster de Alta Densidade, 5% Elastano).',
      careInstructions: 'Lavagem suave a 30°C. Passar a ferro em temperatura média com tecido de proteção.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p4: DbProduct = {
      id: 'prod-4',
      categoryId: 'cat-4',
      name: 'Blazer Estruturado em Linho Misto Abotoamento Duplo',
      slug: 'blazer-estruturado-linho-misto-abotoamento-duplo',
      description: 'Blazer de alfaiataria clássica com forro interno acetinado, ombreiras sutis para postura impecável e botões rajados em madrepérola natural.',
      fabricDetails: '60% Linho Nobre, 40% Viscose Especial. Forro: 100% Acetato Respirável.',
      careInstructions: 'Lavagem especializada a seco. Passar com vaporizador vertical.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p5: DbProduct = {
      id: 'prod-5',
      categoryId: 'cat-4',
      name: 'Trench Coat Clássico Sarjado com Cinto Fivela',
      slug: 'trench-coat-classico-sarjado-cinto-fivela',
      description: 'Modelagem alongada com acabamento repelente a garoas leves, gola pontuda de alfaiataria e cinto removível com fivela forrada no mesmo tecido.',
      fabricDetails: '100% Algodão Sarjado Fio Penteado com Acabamento Water-Repellent.',
      careInstructions: 'Lavagem suave à mão. Não alvejar. Secagem na horizontal.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p6: DbProduct = {
      id: 'prod-6',
      categoryId: 'cat-2',
      name: 'Camisa Manga Longa Seda Pura Carcela Oculta',
      slug: 'camisa-manga-longa-seda-pura-carcela-oculta',
      description: 'Camisa refinada com carcela francesa que esconde os botões frontais, punhos chanfrados e caimento líquido sobre o corpo. Elegância minimalista pura.',
      fabricDetails: '100% Seda Pura Mulberry 19 Momme.',
      careInstructions: 'Lavar à mão com sabão neutro para seda ou lavagem a seco profissional.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p7: DbProduct = {
      id: 'prod-7',
      categoryId: 'cat-5',
      name: 'Saia Midi Evasê Linho Puro com Botões Tartaruga',
      slug: 'saia-midi-evase-linho-puro-botoes-tartaruga',
      description: 'Corte evasê com bolsos laterais invisíveis e abotoamento frontal com botões estilo tartaruga. Peça fresca e versátil para usar do dia à noite.',
      fabricDetails: '100% Linho Puro Amaciado em Lavanderia Ecológica.',
      careInstructions: 'Lavar em água fria. Secar à sombra.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p8: DbProduct = {
      id: 'prod-8',
      categoryId: 'cat-1',
      name: 'Macacão Pantalona Decote V Costas Abertas',
      slug: 'macacao-pantalona-decote-v-costas-abertas',
      description: 'Peça de impacto com costas abertas geométricas, faixa para amarração na cintura e pernas amplas pantalona com caimento escultural.',
      fabricDetails: '70% Modal Tencel, 30% Linho Europeu.',
      careInstructions: 'Ciclo delicado. Não usar secadora. Passar pelo avesso.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p9: DbProduct = {
      id: 'prod-9',
      categoryId: 'cat-5',
      name: 'Shorts Alfaiataria Pregas com Faixa Linho',
      slug: 'shorts-alfaiataria-pregas-faixa-linho',
      description: 'Comprimento bermudinha elegante com pregas duplas, bolsos faca e passantes largos acompanhados de cinto de amarrar.',
      fabricDetails: '55% Linho, 45% Algodão Orgânico.',
      careInstructions: 'Lavar à máquina em modo suave até 30°C.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const p10: DbProduct = {
      id: 'prod-10',
      categoryId: 'cat-2',
      name: 'Regata Canelada Tricot Fio Nobre Pima',
      slug: 'regata-canelada-tricot-fio-nobre-pima',
      description: 'Gola redonda anatômica com cavas que cobrem a alça do sutiã. Tecido encorpado canelado que modela sem marcar.',
      fabricDetails: '90% Algodão Pima Peruano, 10% Elastano Nobre.',
      careInstructions: 'Lavar à mão ou em saquinho protetor. Secar na horizontal.',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.products.push(p1, p2, p3, p4, p5, p6, p7, p8, p9, p10);

    // 4. Variantes de Produto, Cores e Estoque
    let vCounter = 1;

    const createProductVariants = (
      prod: DbProduct,
      colors: { name: string; hex: string }[],
      sizes: string[],
      basePriceCents: number,
      promoPriceCents: number | null = null,
      stockFn: (size: string, color: string) => number = () => 12
    ) => {
      for (const color of colors) {
        for (const size of sizes) {
          const variantId = `var-${prod.id}-${vCounter++}`;
          const sku = `${prod.slug.slice(0, 3).toUpperCase()}-${color.name.slice(0, 3).toUpperCase()}-${size}`;
          const totalQty = stockFn(size, color.name);
          const isLowStock = totalQty <= 2;

          const variant: DbProductVariant = {
            id: variantId,
            productId: prod.id,
            sku,
            colorName: color.name,
            colorHex: color.hex,
            size,
            priceCents: basePriceCents,
            promoPriceCents: size === '36' || size === 'PP' ? promoPriceCents : null,
            barcode: `78900011${vCounter}9`,
            weightGrams: 350,
            heightCm: 4,
            widthCm: 25,
            depthCm: 32,
            isActive: true,
            createdAt: new Date().toISOString(),
          };

          this.productVariants.push(variant);

          this.inventory.push({
            id: `inv-${variantId}`,
            variantId,
            totalQuantity: totalQty,
            reservedQuantity: isLowStock ? 0 : Math.floor(Math.random() * 2),
            updatedAt: new Date().toISOString(),
          });
        }
      }
    };

    // P1: Vestido Midi Linho
    createProductVariants(
      p1,
      [
        { name: 'Areia Natural', hex: '#E6D7C3' },
        { name: 'Preto Noir', hex: '#111111' },
        { name: 'Terracota Solar', hex: '#C2593F' },
      ],
      ['36', '38', '40', '42'],
      45900,
      39900,
      (size) => (size === '36' ? 2 : 10)
    );

    // P2: Camiseta Oversized
    createProductVariants(
      p2,
      [
        { name: 'Branco Giz', hex: '#FAF9F6' },
        { name: 'Preto Profundo', hex: '#0A0A0A' },
        { name: 'Verde Sálvia', hex: '#879F84' },
      ],
      ['P', 'M', 'G', 'GG'],
      18900,
      null,
      () => 20
    );

    // P3: Calça Alfaiataria Wide Leg
    createProductVariants(
      p3,
      [
        { name: 'Preto Clássico', hex: '#0D0D0D' },
        { name: 'Cru Alfaiataria', hex: '#ECE7DE' },
      ],
      ['36', '38', '40', '42', '44'],
      38900,
      34900,
      (size) => (size === '42' ? 1 : 8)
    );

    // P4: Blazer Linho Misto
    createProductVariants(
      p4,
      [
        { name: 'Bege Camel', hex: '#C19A6B' },
        { name: 'Off-White Puro', hex: '#FDFBF7' },
        { name: 'Azul Marinho Real', hex: '#1D2A44' },
      ],
      ['36', '38', '40', '42'],
      68900,
      null,
      () => 7
    );

    // P5: Trench Coat Sarjado
    createProductVariants(
      p5,
      [
        { name: 'Cáqui Clássico', hex: '#C3B091' },
        { name: 'Preto Grafite', hex: '#1C1C1C' },
      ],
      ['36', '38', '40', '42'],
      79900,
      72900,
      () => 6
    );

    // P6: Camisa Seda Pura
    createProductVariants(
      p6,
      [
        { name: 'Pérola Natural', hex: '#EAE6DF' },
        { name: 'Champagne Dourado', hex: '#F7E7CE' },
      ],
      ['PP', 'P', 'M', 'G'],
      54900,
      null,
      () => 9
    );

    // P7: Saia Midi Evasê
    createProductVariants(
      p7,
      [
        { name: 'Linho Cru', hex: '#E8DCC4' },
        { name: 'Verde Oliva', hex: '#556B2F' },
      ],
      ['36', '38', '40', '42'],
      36900,
      null,
      () => 12
    );

    // P8: Macacão Pantalona
    createProductVariants(
      p8,
      [
        { name: 'Preto Escultural', hex: '#111111' },
        { name: 'Terracota Argila', hex: '#A75D47' },
      ],
      ['36', '38', '40', '42'],
      52900,
      47900,
      () => 8
    );

    // P9: Shorts Alfaiataria
    createProductVariants(
      p9,
      [
        { name: 'Linho Areia', hex: '#DECBB5' },
        { name: 'Azul Petróleo', hex: '#1F3438' },
      ],
      ['36', '38', '40', '42'],
      27900,
      null,
      () => 14
    );

    // P10: Regata Canelada Pima
    createProductVariants(
      p10,
      [
        { name: 'Off-White', hex: '#FDFCF7' },
        { name: 'Preto Básico', hex: '#000000' },
        { name: 'Marrom Canela', hex: '#8B4513' },
      ],
      ['PP', 'P', 'M', 'G'],
      14900,
      null,
      () => 25
    );

    // 5. Imagens de Alta Resolução Editorial de Moda
    const addImages = (prodId: string, urls: { url: string; isModel: boolean; alt: string }[]) => {
      urls.forEach((item, idx) => {
        this.productImages.push({
          id: `img-${prodId}-${idx + 1}`,
          productId: prodId,
          variantId: null,
          url: item.url,
          altText: item.alt,
          position: idx + 1,
          isCover: idx === 0,
          isModelPhoto: item.isModel,
        });
      });
    };

    // P1: Vestido Midi Linho
    addImages(p1.id, [
      {
        url: 'https://images.unsplash.com/photo-1572804013309-59a88b7e92f1?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Vestido Midi Linho Puro Areia Natural em modelo em ambiente externo',
      },
      {
        url: 'https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Detalhe do linho e fenda lateral do vestido midi',
      },
    ]);

    // P2: Camiseta Oversized Egípcio
    addImages(p2.id, [
      {
        url: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Camiseta Oversized Algodão Egípcio em modelo feminina Searchy',
      },
      {
        url: 'https://images.unsplash.com/photo-1503342394128-c104d54dba01?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Camiseta Oversized Preta Gola Alta em modelo feminina Searchy',
      },
    ]);

    // P3: Calça Alfaiataria Wide Leg
    addImages(p3.id, [
      {
        url: 'https://images.unsplash.com/photo-1509631179647-0177331693ae?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Calça Alfaiataria Wide Leg em modelo alta costura',
      },
      {
        url: 'https://images.unsplash.com/photo-1551803091-e20673f15770?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Cós e pregas frontais da calça de alfaiataria',
      },
    ]);

    // P4: Blazer Estruturado Linho Misto
    addImages(p4.id, [
      {
        url: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Blazer Estruturado em Linho Misto Bege Camel em modelo',
      },
      {
        url: 'https://images.unsplash.com/photo-1584273143981-41c073dfe8f8?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Detalhe dos botões madrepérola e lapela do blazer',
      },
    ]);

    // P5: Trench Coat Clássico Sarjado
    addImages(p5.id, [
      {
        url: 'https://images.unsplash.com/photo-1544441893-675973e31985?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Trench Coat Clássico Sarjado Cáqui em modelo urbana',
      },
      {
        url: 'https://images.unsplash.com/photo-1495385794356-15371f348c31?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Trench Coat vista aberta com forro',
      },
    ]);

    // P6: Camisa Seda Pura Carcela
    addImages(p6.id, [
      {
        url: 'https://images.unsplash.com/photo-1564257631407-4deb1f99d992?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Camisa Manga Longa Seda Pura Pérola em modelo feminina Searchy',
      },
    ]);

    // P7: Saia Midi Evasê Linho
    addImages(p7.id, [
      {
        url: 'https://images.unsplash.com/photo-1583496661160-fb5886a0aaaa?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Saia Midi Evasê Linho Puro com Botões Tartaruga',
      },
    ]);

    // P8: Macacão Pantalona
    addImages(p8.id, [
      {
        url: 'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Macacão Pantalona Preto com Costas Abertas em estúdio',
      },
    ]);

    // P9: Shorts Alfaiataria Pregas
    addImages(p9.id, [
      {
        url: 'https://images.unsplash.com/photo-1594633312681-425c7b97ccd1?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Shorts de alfaiataria em linho com pregas e faixa',
      },
    ]);

    // P10: Regata Canelada Pima
    addImages(p10.id, [
      {
        url: 'https://images.unsplash.com/photo-1503342217505-b0a15ec3261c?auto=format&fit=crop&w=1000&q=85',
        isModel: true,
        alt: 'Regata Canelada Tricot Algodão Pima Peruano',
      },
    ]);

    // 6. Cupons de Desconto do Negócio
    this.coupons.push(
      {
        id: 'coup-1',
        code: 'BEMVINDO10',
        discountType: 'PERCENT',
        discountValue: 10,
        minOrderCents: 15000,
        maxDiscountCents: 10000,
        totalUsageLimit: 1000,
        usageCount: 42,
        perUserLimit: 1,
        startsAt: new Date(Date.now() - 30 * 86400000).toISOString(),
        expiresAt: new Date(Date.now() + 60 * 86400000).toISOString(),
        isActive: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'coup-2',
        code: 'PRIMEIRACOMPRA',
        discountType: 'FIXED',
        discountValue: 4000,
        minOrderCents: 25000,
        maxDiscountCents: null,
        totalUsageLimit: 500,
        usageCount: 23,
        perUserLimit: 1,
        startsAt: new Date(Date.now() - 10 * 86400000).toISOString(),
        expiresAt: new Date(Date.now() + 90 * 86400000).toISOString(),
        isActive: true,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'coup-3',
        code: 'LINHO15',
        discountType: 'PERCENT',
        discountValue: 15,
        minOrderCents: 35000,
        maxDiscountCents: 15000,
        totalUsageLimit: 300,
        usageCount: 8,
        perUserLimit: 1,
        startsAt: new Date(Date.now() - 5 * 86400000).toISOString(),
        expiresAt: new Date(Date.now() + 45 * 86400000).toISOString(),
        isActive: true,
        createdAt: new Date().toISOString(),
      }
    );

    // 7. Avaliações com Fit Feedback (Menor, Tamanho Real, Maior)
    this.reviews.push(
      {
        id: 'rev-1',
        productId: p1.id,
        userId: 'u-customer-1',
        userName: 'Camila F.',
        orderItemId: 'item-seed-1',
        rating: 5,
        fitFeedback: 'TRUE_TO_SIZE',
        title: 'Caimento impecável e linho de altíssimo padrão',
        comment: 'Comprei o tamanho 38 guiando-me exatamente pela tabela de medidas da cintura e busto. Ficou perfeito no corpo, sem sobras na fenda. O linho tem peso e não é transparente.',
        purchasedSize: '38 (Areia Natural)',
        isVerifiedPurchase: true,
        createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      },
      {
        id: 'rev-2',
        productId: p2.id,
        userId: 'u-customer-1',
        userName: 'Juliana M.',
        orderItemId: 'item-seed-2',
        rating: 5,
        fitFeedback: 'TRUE_TO_SIZE',
        title: 'Gola perfeita e tecido encorpado',
        comment: 'A melhor camiseta oversized nacional. A gola de 2,5cm sustenta a peça estruturada sem parecer desleixada. Vale cada centavo.',
        purchasedSize: 'M (Branco Giz)',
        isVerifiedPurchase: true,
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: 'rev-3',
        productId: p3.id,
        userId: 'u-customer-1',
        userName: 'Beatriz L.',
        orderItemId: 'item-seed-3',
        rating: 5,
        fitFeedback: 'TRUE_TO_SIZE',
        title: 'Corte de alfaiataria impecável',
        comment: 'Tenho 1,70m e o comprimento ficou exato para usar tanto com salto quanto rasteira. O tecido não amarrota na mala.',
        purchasedSize: '38 (Cru Alfaiataria)',
        isVerifiedPurchase: true,
        createdAt: new Date(Date.now() - 8 * 86400000).toISOString(),
      },
      {
        id: 'rev-4',
        productId: p4.id,
        userId: 'u-customer-1',
        userName: 'Mariana S.',
        orderItemId: 'item-seed-4',
        rating: 5,
        fitFeedback: 'TRUE_TO_SIZE',
        title: 'Ombreira na medida certa, muito chique',
        comment: 'O linho misto com viscose dá um toque macio sem ficar pinicando. Uso para reuniões e jantares, compõe qualquer look.',
        purchasedSize: '38 (Bege Camel)',
        isVerifiedPurchase: true,
        createdAt: new Date(Date.now() - 12 * 86400000).toISOString(),
      },
      {
        id: 'rev-5',
        productId: p5.id,
        userId: 'u-customer-1',
        userName: 'Renata C.',
        orderItemId: 'item-seed-5',
        rating: 5,
        fitFeedback: 'LARGER',
        title: 'Modelagem bem ampla e elegante',
        comment: 'Como é oversized, o 36 vestiu com folga elegante para sobrepor tricot grosso. O acabamento impermeável é surpreendente.',
        purchasedSize: '36 (Cáqui Clássico)',
        isVerifiedPurchase: true,
        createdAt: new Date(Date.now() - 15 * 86400000).toISOString(),
      },
      {
        id: 'rev-6',
        productId: p1.id,
        userId: 'u-customer-1',
        userName: 'Fernanda K.',
        orderItemId: 'item-seed-6',
        rating: 4,
        fitFeedback: 'SMALLER',
        title: 'Linho lindo, mas fenda requer atenção',
        comment: 'O vestido é deslumbrante, mas recomendo conferir a medida da cintura certinha no guia de medidas se tiver quadril mais largo.',
        purchasedSize: '36 (Preto Noir)',
        isVerifiedPurchase: true,
        createdAt: new Date(Date.now() - 20 * 86400000).toISOString(),
      }
    );

    // 8. Pedidos Prévios com Histórico para Dashboards e Testes
    const o1Id = 'ord-seed-1';
    const o2Id = 'ord-seed-2';
    const o3Id = 'ord-seed-3';

    this.orders.push(
      {
        id: o1Id,
        displayId: 'SRC-918234',
        userId: 'u-customer-1',
        orderStatus: 'COMPLETED',
        paymentStatus: 'PAID',
        fulfillmentStatus: 'DELIVERED',
        returnStatus: 'NONE',
        subtotalCents: 45900,
        discountCents: 4000,
        shippingCents: 0,
        totalCents: 41900,
        couponId: 'coup-2',
        shippingService: 'standard',
        shippingAddress: {
          recipientName: 'Camila Ferreira',
          zipCode: '01310-100',
          street: 'Avenida Paulista',
          number: '1000',
          complement: 'Apto 82',
          neighborhood: 'Bela Vista',
          city: 'São Paulo',
          state: 'SP',
        },
        createdAt: new Date(Date.now() - 14 * 86400000).toISOString(),
        updatedAt: new Date(Date.now() - 10 * 86400000).toISOString(),
      },
      {
        id: o2Id,
        displayId: 'SRC-837190',
        userId: 'u-customer-1',
        orderStatus: 'CONFIRMED',
        paymentStatus: 'PAID',
        fulfillmentStatus: 'SHIPPED',
        returnStatus: 'NONE',
        subtotalCents: 57800,
        discountCents: 0,
        shippingCents: 0,
        totalCents: 57800,
        couponId: null,
        shippingService: 'express',
        shippingAddress: {
          recipientName: 'Camila Ferreira',
          zipCode: '01310-100',
          street: 'Avenida Paulista',
          number: '1000',
          complement: 'Apto 82',
          neighborhood: 'Bela Vista',
          city: 'São Paulo',
          state: 'SP',
        },
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
        updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
      },
      {
        id: o3Id,
        displayId: 'SRC-542109',
        userId: 'u-customer-1',
        orderStatus: 'PENDING_PAYMENT',
        paymentStatus: 'PENDING',
        fulfillmentStatus: 'PENDING',
        returnStatus: 'NONE',
        subtotalCents: 68900,
        discountCents: 6890,
        shippingCents: 0,
        totalCents: 62010,
        couponId: 'coup-1',
        shippingService: 'standard',
        shippingAddress: {
          recipientName: 'Camila Ferreira',
          zipCode: '01310-100',
          street: 'Avenida Paulista',
          number: '1000',
          neighborhood: 'Bela Vista',
          city: 'São Paulo',
          state: 'SP',
        },
        createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
        updatedAt: new Date().toISOString(),
      }
    );

    this.orderItems.push(
      {
        id: 'item-seed-1',
        orderId: o1Id,
        variantId: 'var-vestido-1',
        productName: 'Vestido Midi Linho Puro com Fenda Lateral',
        variantSku: 'VES-LIN-ARE-38',
        colorName: 'Areia Natural',
        size: '38',
        unitPriceCents: 45900,
        quantity: 1,
        totalCents: 45900,
      },
      {
        id: 'item-seed-2',
        orderId: o2Id,
        variantId: 'var-tshirt-2',
        productName: 'Camiseta Oversized Algodão Egípcio Penteado',
        variantSku: 'TSH-EGI-BRA-M',
        colorName: 'Branco Giz',
        size: 'M',
        unitPriceCents: 18900,
        quantity: 1,
        totalCents: 18900,
      },
      {
        id: 'item-seed-3',
        orderId: o2Id,
        variantId: 'var-calca-1',
        productName: 'Calça Alfaiataria Wide Leg Pregas Duplas',
        variantSku: 'CAL-WID-PRE-38',
        colorName: 'Preto Clássico',
        size: '38',
        unitPriceCents: 38900,
        quantity: 1,
        totalCents: 38900,
      }
    );

    this.payments.push(
      {
        id: 'pay-seed-1',
        orderId: o1Id,
        paymentMethod: 'PIX',
        status: 'PAID',
        amountCents: 41900,
        installments: 1,
        gatewayName: 'MercadoPago Adapter',
        gatewayTransactionId: 'mp-tx-99881122',
        paidAt: new Date(Date.now() - 14 * 86400000).toISOString(),
        createdAt: new Date(Date.now() - 14 * 86400000).toISOString(),
      },
      {
        id: 'pay-seed-2',
        orderId: o2Id,
        paymentMethod: 'CREDIT_CARD',
        status: 'PAID',
        amountCents: 57800,
        installments: 3,
        gatewayName: 'MercadoPago Adapter',
        gatewayTransactionId: 'mp-tx-33445566',
        paidAt: new Date(Date.now() - 3 * 86400000).toISOString(),
        createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
      },
      {
        id: 'pay-seed-3',
        orderId: o3Id,
        paymentMethod: 'PIX',
        status: 'PENDING',
        amountCents: 62010,
        installments: 1,
        gatewayName: 'MercadoPago Adapter',
        gatewayTransactionId: 'mp-tx-77889900',
        pixCode: '00020126580014br.gov.bcb.pix0136searchy-pix-seed-preview520400005303986540620.105802BR5926SEARCHY BY EDSON GRUBERT6009SAO PAULO62070503***6304D11B',
        pixQrCode: 'https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=00020126580014br.gov.bcb.pix0136searchy-pix-seed-preview520400005303986540620.105802BR5926SEARCHY BY EDSON GRUBERT6009SAO PAULO62070503***6304D11B',
        createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
      }
    );

    // 9. Logs de Auditoria Iniciais
    this.recordAudit('u-admin-1', 'CATALOG_PUBLISHED', 'Catalog', 'cat-all', null, { itemsCount: 10 });
    this.recordAudit('u-admin-1', 'COUPON_CREATED', 'Coupon', 'coup-1', null, { code: 'BEMVINDO10', discount: '10%' });
    this.recordAudit('u-admin-1', 'INVENTORY_RESTOCK', 'Inventory', 'inv-var-prod-1-1', { oldTotal: 0 }, { newTotal: 10 });
  }
}

export const db = new InMemoryDatabase();
