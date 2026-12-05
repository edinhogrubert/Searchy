import React, { useState, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Package,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Lock,
  Search,
  Truck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface OrdersViewProps {
  onClose: () => void;
}

const RETURN_STATUS_LABEL: Record<string, string> = {
  REQUESTED: 'Troca Solicitada',
  APPROVED: 'Aprovada • Etiqueta Liberada',
  RECEIVED: 'Recebida no Atelier',
  EXCHANGED: 'Nova Peça Enviada',
  REFUNDED: 'Valor Reembolsado',
  REJECTED: 'Solicitação Recusada',
};

export const OrdersView: React.FC<OrdersViewProps> = ({ onClose }) => {
  const { user, authFetch, login } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Consulta de pedido para visitante
  const [guestDisplayId, setGuestDisplayId] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestResult, setGuestResult] = useState<any | null>(null);
  const [guestError, setGuestError] = useState<string | null>(null);
  const [guestLoading, setGuestLoading] = useState(false);

  const [exchangingOrderId, setExchangingOrderId] = useState<string | null>(null);
  const [returnType, setReturnType] = useState<'SIZE_EXCHANGE' | 'COLOR_EXCHANGE' | 'FULL_RETURN'>(
    'SIZE_EXCHANGE'
  );
  const [desiredSize, setDesiredSize] = useState('M');
  const [exchangeReason, setExchangeReason] = useState('A peça ficou justa no busto/cintura.');
  const [exchangeSuccess, setExchangeSuccess] = useState<string | null>(null);
  const [submittingExchange, setSubmittingExchange] = useState(false);

  const fetchOrders = useCallback(() => {
    if (!user) {
      setOrders([]);
      return;
    }
    setLoading(true);
    authFetch('/api/v1/customer/orders')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setOrders(data.data);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, [user, authFetch]);

  useEffect(() => {
    fetchOrders();
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [fetchOrders]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setLoginError(null);
    const res = await login(loginEmail, loginPassword);
    if (!res.ok) {
      setLoginError(res.error || 'E-mail ou senha inválidos.');
    }
    setSigningIn(false);
  };

  const handleGuestLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGuestLoading(true);
    setGuestError(null);
    setGuestResult(null);
    try {
      const res = await fetch('/api/v1/orders/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayId: guestDisplayId, email: guestEmail }),
      });
      const data = await res.json();
      if (!data.success) {
        setGuestError(data.error?.message || 'Pedido não encontrado.');
      } else {
        setGuestResult(data.data);
      }
    } catch {
      setGuestError('Erro de conexão ao consultar pedido.');
    } finally {
      setGuestLoading(false);
    }
  };

  const handleRequestExchange = async (orderId: string) => {
    setSubmittingExchange(true);
    try {
      const reasonText =
        returnType === 'SIZE_EXCHANGE'
          ? `${exchangeReason} - Tamanho desejado: ${desiredSize}`
          : exchangeReason;

      const res = await authFetch('/api/v1/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          type: returnType,
          reason: reasonText,
          requestedItems: [
            {
              currentSize: 'Atual',
              desiredSize: returnType === 'SIZE_EXCHANGE' ? desiredSize : undefined,
              quantity: 1,
            },
          ],
        }),
      });

      const data = await res.json();
      if (data.success) {
        setExchangeSuccess(
          `Solicitação gerada com sucesso! Código de logística reversa: ${data.data.trackingCode}`
        );
        setExchangingOrderId(null);
        fetchOrders();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSubmittingExchange(false);
    }
  };

  const getStatusBadge = (order: any) => {
    if (order.paymentStatus === 'PAID') {
      const fulfillmentLabel =
        order.fulfillmentStatus === 'PACKING'
          ? 'Embalando'
          : order.fulfillmentStatus === 'SHIPPED'
            ? 'Enviado'
            : order.fulfillmentStatus === 'DELIVERED'
              ? 'Entregue'
              : 'Em Preparação';
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-emerald-100 text-emerald-800 rounded-xs">
          <CheckCircle2 className="w-3 h-3" />
          <span>Pago • {fulfillmentLabel}</span>
        </span>
      );
    }
    if (order.orderStatus === 'CANCELLED') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-zinc-200 text-zinc-700 rounded-xs">
          Cancelado
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-amber-100 text-amber-800 rounded-xs">
        <Clock className="w-3 h-3" />
        <span>Aguardando Pagamento</span>
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#171717] font-sans flex flex-col">
      <header className="sticky top-0 z-40 bg-[#FFFDF9] border-b border-[var(--searchy-border)]">
        <div className="max-w-4xl mx-auto px-4 py-3 sm:px-6 flex items-center justify-between">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 text-xs font-medium text-[#171717] hover:text-[#652D3C] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para a Loja</span>
          </button>

          <span className="font-serif tracking-widest text-sm font-semibold uppercase">
            MEUS PEDIDOS & HISTÓRICO
          </span>

          <span className="text-xs font-mono text-[#5C574F] tabular-nums">
            {user ? `${orders.length} pedidos` : 'Consulta'}
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 pb-20 space-y-4">
        {!user ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-4 items-start">
            <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-6 space-y-4">
              <div className="text-center space-y-1">
                <Lock className="w-6 h-6 text-[#A58B64] mx-auto mb-1" />
                <h1 className="font-serif text-xl text-[#171717]">Acesse sua conta</h1>
                <p className="text-xs text-[#5C574F]">
                  Entre para acompanhar todos os pedidos, endereços salvos e solicitar trocas.
                </p>
              </div>

              {loginError && (
                <div className="p-3 bg-[#F5ECEE] border border-[#652D3C]/30 text-xs text-[#652D3C] rounded-sm">
                  {loginError}
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-[#171717] mb-1">E-mail</label>
                  <input
                    type="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                    placeholder="voce@exemplo.com.br"
                    className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#171717] mb-1">Senha</label>
                  <input
                    type="password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                    className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full py-2.5 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {signingIn ? 'Entrando...' : 'Entrar e Ver Pedidos'}
                </button>
              </form>
            </div>

            <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-6 space-y-4">
              <div className="text-center space-y-1">
                <Truck className="w-6 h-6 text-[#652D3C] mx-auto mb-1" />
                <h2 className="font-serif text-xl text-[#171717]">Rastrear como Visitante</h2>
                <p className="text-xs text-[#5C574F]">
                  Informe o código do pedido (ex: PED-1042) e o e-mail utilizado na compra.
                </p>
              </div>

              {guestError && (
                <div className="p-3 bg-[#F5ECEE] border border-[#652D3C]/30 text-xs text-[#652D3C] rounded-sm">
                  {guestError}
                </div>
              )}

              <form onSubmit={handleGuestLookup} className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-[#171717] mb-1">Número do Pedido</label>
                  <input
                    type="text"
                    value={guestDisplayId}
                    onChange={(e) => setGuestDisplayId(e.target.value.toUpperCase())}
                    required
                    placeholder="PED-..."
                    className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#171717] mb-1">E-mail da Compra</label>
                  <input
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    required
                    placeholder="voce@exemplo.com.br"
                    className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={guestLoading}
                  className="w-full py-2.5 bg-[#652D3C] hover:bg-[#4F222E] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{guestLoading ? 'Buscando...' : 'Consultar Pedido'}</span>
                </button>
              </form>

              {guestResult && (
                <div className="p-4 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-[#171717]">#{guestResult.displayId}</span>
                    {getStatusBadge(guestResult)}
                  </div>
                  <p className="text-[#171717] font-medium">{guestResult.itemsPreview}</p>
                  <p className="text-[#5C574F]">
                    Destino: {guestResult.cityState} · Total:{' '}
                    <strong className="font-mono">{guestResult.totalFormatted}</strong>
                  </p>
                  {guestResult.latestReturn && (
                    <p className="text-[#652D3C] font-medium">
                      {RETURN_STATUS_LABEL[guestResult.latestReturn.status] || guestResult.latestReturn.status} · Logística Reversa: {guestResult.latestReturn.trackingCode}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            {exchangeSuccess && (
              <div className="p-4 bg-emerald-50 border border-emerald-300 text-xs text-emerald-900 rounded-sm flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{exchangeSuccess}</span>
                </div>
                <button
                  onClick={() => setExchangeSuccess(null)}
                  className="text-xs font-bold text-emerald-800 hover:underline cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            )}

            <div className="bg-[#FFFDF9] p-4 border border-[var(--searchy-border)] rounded-sm flex items-center justify-between">
              <div>
                <h1 className="text-base font-serif font-semibold text-[#171717]">
                  Histórico de {user.name}
                </h1>
                <p className="text-xs text-[#5C574F]">
                  Acompanhe o status, códigos de envio e solicite trocas ou devoluções.
                </p>
              </div>
              <button
                onClick={fetchOrders}
                className="px-3 py-1.5 bg-[#EDE6DB] hover:bg-[#D8CBBB] text-xs font-medium rounded-sm transition-colors cursor-pointer"
              >
                Atualizar
              </button>
            </div>

            {loading ? (
              <div className="p-16 text-center text-xs text-[#5C574F] bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm">
                <div className="w-6 h-6 border-2 border-[#171717] border-t-transparent animate-spin rounded-full mx-auto mb-2" />
                <span>Carregando seus pedidos...</span>
              </div>
            ) : orders.length === 0 ? (
              <div className="p-12 text-center text-xs text-[#5C574F] bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm space-y-3">
                <Package className="w-8 h-8 text-[#A58B64] mx-auto" />
                <p className="font-serif text-base text-[#171717]">
                  Você ainda não realizou nenhum pedido nesta conta.
                </p>
                <p>Suas próximas compras aparecerão aqui com acompanhamento em tempo real.</p>
                <button
                  onClick={onClose}
                  className="px-5 py-2 bg-[#171717] text-[#F8F6F1] text-xs font-medium rounded-sm cursor-pointer hover:bg-[#652D3C]"
                >
                  Ir às Compras
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {orders.map((order) => (
                  <div
                    key={order.id}
                    className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--searchy-border)]">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-bold text-sm text-[#171717]">
                          #{order.displayId}
                        </span>
                        <span className="text-[11px] text-[#5C574F] font-mono">
                          {new Date(order.createdAt).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div>{getStatusBadge(order)}</div>
                    </div>

                    <div className="space-y-1.5 text-xs">
                      {Array.isArray(order.items) && order.items.length > 0 ? (
                        <div className="space-y-1">
                          {order.items.map((it: any) => (
                            <div key={it.id} className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[#171717]">
                                {it.quantity}x {it.productName} ({it.colorName} · {it.size})
                              </span>
                              <span className="font-mono text-[#5C574F] tabular-nums">
                                {it.totalFormatted}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="font-semibold text-[#171717]">{order.itemsPreview}</p>
                      )}
                      <p className="text-[#5C574F] text-[11px]">
                        {order.itemsCount} peça(s) • Envio via <strong>{order.shippingService}</strong>
                      </p>
                    </div>

                    {order.latestReturn && (
                      <div className="p-3 bg-[#F8F6F1] border border-[var(--searchy-border)] rounded-sm text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[#652D3C]">
                            {RETURN_STATUS_LABEL[order.latestReturn.status] || order.latestReturn.status}
                          </span>
                          <span className="text-[#5C574F] block text-[11px]">
                            Motivo: {order.latestReturn.reason}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-bold text-[#171717]">
                          Reversa: {order.latestReturn.trackingCode}
                        </span>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-3 border-t border-[var(--searchy-border)]">
                      <div>
                        <span className="text-[11px] text-[#5C574F] block">Total do Pedido:</span>
                        <span className="font-mono font-bold text-sm text-[#171717] tabular-nums">
                          {order.totalFormatted}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {order.returnStatus !== 'NONE' && order.latestReturn ? (
                          <span className="text-[11px] text-[#652D3C] font-semibold">
                            {RETURN_STATUS_LABEL[order.latestReturn.status] || 'Troca em andamento'}
                          </span>
                        ) : (
                          <button
                            onClick={() => {
                              setExchangingOrderId(exchangingOrderId === order.id ? null : order.id);
                            }}
                            className="px-3 py-1.5 border border-[var(--searchy-border-strong)] text-[#171717] hover:border-[#171717] text-xs font-medium transition-colors rounded-sm flex items-center gap-1 cursor-pointer"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5 text-[#5C574F]" />
                            <span>
                              {exchangingOrderId === order.id ? 'Fechar Troca' : 'Trocar / Devolver'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {exchangingOrderId === order.id && (
                      <div className="p-4 bg-[#F8F6F1] border border-[var(--searchy-border)] rounded-sm text-xs space-y-3">
                        <div className="flex items-center gap-1.5 text-[#171717] font-bold">
                          <ArrowLeftRight className="w-4 h-4 text-[#A58B64]" />
                          <span>Solicitação de Troca ou Devolução</span>
                        </div>
                        <p className="text-[#5C574F] text-[11px]">
                          A 1ª troca na Searchy é gratuita com código de logística reversa dos Correios.
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[#171717] font-medium mb-1">
                              Tipo de Solicitação
                            </label>
                            <select
                              value={returnType}
                              onChange={(e) => setReturnType(e.target.value as any)}
                              className="w-full p-2 border border-[var(--searchy-border-strong)] rounded-sm bg-white font-semibold"
                            >
                              <option value="SIZE_EXCHANGE">Troca de Tamanho</option>
                              <option value="COLOR_EXCHANGE">Troca de Cor</option>
                              <option value="FULL_RETURN">Devolução / Reembolso</option>
                            </select>
                          </div>

                          {returnType === 'SIZE_EXCHANGE' && (
                            <div>
                              <label className="block text-[#171717] font-medium mb-1">
                                Tamanho Desejado
                              </label>
                              <select
                                value={desiredSize}
                                onChange={(e) => setDesiredSize(e.target.value)}
                                className="w-full p-2 border border-[var(--searchy-border-strong)] rounded-sm bg-white font-bold"
                              >
                                <option value="PP">PP (36)</option>
                                <option value="P">P (38)</option>
                                <option value="M">M (40)</option>
                                <option value="G">G (42)</option>
                                <option value="GG">GG (44)</option>
                              </select>
                            </div>
                          )}

                          <div className={returnType === 'SIZE_EXCHANGE' ? '' : 'sm:col-span-2'}>
                            <label className="block text-[#171717] font-medium mb-1">
                              Motivo
                            </label>
                            <input
                              type="text"
                              value={exchangeReason}
                              onChange={(e) => setExchangeReason(e.target.value)}
                              className="w-full p-2 border border-[var(--searchy-border-strong)] rounded-sm bg-white"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() => setExchangingOrderId(null)}
                            className="px-3 py-1.5 border border-[var(--searchy-border-strong)] text-[#5C574F] text-xs font-medium rounded-sm cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRequestExchange(order.id)}
                            disabled={submittingExchange}
                            className="px-5 py-1.5 bg-[#171717] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm hover:bg-[#652D3C] cursor-pointer disabled:opacity-50"
                          >
                            {submittingExchange ? 'Gerando...' : 'Confirmar Solicitação'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
