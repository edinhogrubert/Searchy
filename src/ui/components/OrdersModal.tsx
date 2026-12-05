import React, { useState, useEffect } from 'react';
import { X, Package, ArrowLeftRight, CheckCircle2, Clock } from 'lucide-react';
import { SizeExchangeModal } from './SizeExchangeModal.tsx';

interface OrdersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const OrdersModal: React.FC<OrdersModalProps> = ({ isOpen, onClose }) => {
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrderForExchange, setSelectedOrderForExchange] = useState<any | null>(null);

  const fetchOrders = () => {
    setLoading(true);
    fetch('/api/v1/customer/orders')
      .then(res => res.json())
      .then(data => {
        if (data.success) {
          setOrders(data.data);
        }
      })
      .catch(err => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (isOpen) {
      fetchOrders();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const getStatusBadge = (order: any) => {
    if (order.paymentStatus === 'PAID') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800">
          <CheckCircle2 className="w-3 h-3" />
          <span>Pago • {order.fulfillmentStatus === 'PACKING' ? 'Embalando' : 'Despachado'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-semibold bg-amber-100 text-amber-800">
        <Clock className="w-3 h-3" />
        <span>Aguardando Pagamento</span>
      </span>
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white text-zinc-900 w-full max-w-2xl max-h-[90vh] overflow-y-auto relative shadow-2xl border border-zinc-200 p-6 sm:p-8 animate-in fade-in zoom-in-95">
          <button
            onClick={onClose}
            className="absolute top-5 right-5 text-zinc-400 hover:text-zinc-900 p-1"
            aria-label="Fechar meus pedidos"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 mb-2">
            <Package className="w-5 h-5 text-zinc-900" />
            <h2 className="text-xl font-serif text-zinc-950">Meus Pedidos</h2>
          </div>
          <p className="text-xs text-zinc-500 mb-6">
            Acompanhe o status de envio ou solicite troca de tamanho facilitada.
          </p>

          {loading ? (
            <div className="p-12 text-center text-xs text-zinc-400">Carregando seus pedidos...</div>
          ) : orders.length === 0 ? (
            <div className="p-8 text-center text-zinc-500 text-xs">
              Você ainda não realizou compras com esta conta.
            </div>
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <div key={order.id} className="p-4 border border-zinc-200 bg-zinc-50/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-mono font-bold text-zinc-900">{order.displayId}</span>
                      <span className="block text-[11px] text-zinc-400">
                        {new Date(order.createdAt).toLocaleDateString('pt-BR')}
                      </span>
                    </div>
                    {getStatusBadge(order)}
                  </div>

                  <div className="text-xs text-zinc-700">
                    <p className="font-medium text-zinc-900">Peças:</p>
                    <p className="text-zinc-500 italic">{order.itemsPreview}</p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-zinc-200 text-xs">
                    <span className="font-semibold text-zinc-950">Total: {order.totalFormatted}</span>

                    <button
                      onClick={() => setSelectedOrderForExchange(order)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-200 hover:bg-zinc-300 text-zinc-900 text-xs font-medium transition-colors"
                    >
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>Troca de Tamanho</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <SizeExchangeModal
        order={selectedOrderForExchange}
        onClose={() => setSelectedOrderForExchange(null)}
        onSuccess={() => {
          setSelectedOrderForExchange(null);
          fetchOrders();
        }}
      />
    </>
  );
};
