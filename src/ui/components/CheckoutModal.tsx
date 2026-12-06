import React, { useState } from 'react';
import { X, QrCode, CreditCard, CheckCircle2, Copy, Check, ArrowRight } from 'lucide-react';
import { CartItem } from '../types.ts';
import { formatBRL } from '../../shared/domain/money.ts';

interface CheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  couponCode: string;
  shippingService: string;
  onOrderSuccess: (orderId: string) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  isOpen,
  onClose,
  items,
  subtotalCents,
  discountCents,
  shippingCents,
  couponCode,
  shippingService,
  onOrderSuccess,
}) => {
  const [step, setStep] = useState<'ADDRESS' | 'PAYMENT' | 'CONFIRMATION'>('ADDRESS');
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CREDIT_CARD'>('PIX');
  const [installments, setInstallments] = useState<number>(1);
  const [copiedPix, setCopiedPix] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderId: string;
    displayId: string;
    totalFormatted: string;
    pixCode?: string;
    pixQrCode?: string;
    paymentStatus: string;
  } | null>(null);

  const [form, setForm] = useState({
    recipientName: 'Camila Ferreira',
    email: 'camila@exemplo.com.br',
    cpf: '123.456.789-00',
    phone: '(11) 99123-4567',
    zipCode: '01310-100',
    street: 'Avenida Paulista',
    number: '1000',
    complement: 'Apto 82',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
  });

  if (!isOpen) return null;

  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);

  const handleCreateOrder = async () => {
    setLoading(true);
    setErrorMsg(null);

    try {
      const reserveRes = await fetch('/api/v1/checkout/reserve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map(i => ({ variantId: i.variantId, quantity: i.quantity })),
        }),
      });
      const reserveData = await reserveRes.json();

      if (!reserveData.success) {
        throw new Error(reserveData.error?.message || 'Estoque insuficiente no momento.');
      }

      const orderRes = await fetch('/api/v1/checkout/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `idemp-${Date.now()}-${Math.random()}`,
        },
        body: JSON.stringify({
          items: items.map(i => ({
            variantId: i.variantId,
            quantity: i.quantity,
            fromLive: Boolean(i.fromLive),
            liveSceneId: i.liveSceneId ?? null,
          })),
          shippingAddress: form,
          shippingService,
          couponCode: couponCode || null,
          paymentMethod,
          installments,
          reservationIds: reserveData.data?.reservationIds || [],
        }),
      });

      const orderData = await orderRes.json();
      if (!orderData.success) {
        throw new Error(orderData.error?.message || 'Falha ao processar pedido.');
      }

      setConfirmedOrder({
        orderId: orderData.data.orderId,
        displayId: orderData.data.displayId,
        totalFormatted: orderData.data.totalFormatted,
        pixCode: orderData.data.payment.pixCode,
        pixQrCode: orderData.data.payment.pixQrCode,
        paymentStatus: 'PENDING',
      });

      setStep('CONFIRMATION');
      onOrderSuccess(orderData.data.orderId);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao finalizar pedido.');
    } finally {
      setLoading(false);
    }
  };

  const handleSimulateWebhook = async () => {
    if (!confirmedOrder) return;
    setLoading(true);

    try {
      const res = await fetch('/api/v1/payments/simulate-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: confirmedOrder.orderId }),
      });
      const data = await res.json();
      if (data.success) {
        setConfirmedOrder(prev => prev ? { ...prev, paymentStatus: 'PAID' } : null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white text-zinc-900 w-full max-w-2xl max-h-[92vh] overflow-y-auto relative shadow-2xl border border-zinc-200 p-6 sm:p-8 animate-in fade-in zoom-in-95">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-zinc-400 hover:text-zinc-900 p-1"
          aria-label="Fechar checkout"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-6 border-b border-zinc-200 pb-3">
          <span className={`text-xs uppercase font-semibold ${step === 'ADDRESS' ? 'text-zinc-950 font-bold underline' : 'text-zinc-400'}`}>
            1. Entrega
          </span>
          <span className="text-zinc-300">/</span>
          <span className={`text-xs uppercase font-semibold ${step === 'PAYMENT' ? 'text-zinc-950 font-bold underline' : 'text-zinc-400'}`}>
            2. Pagamento
          </span>
          <span className="text-zinc-300">/</span>
          <span className={`text-xs uppercase font-semibold ${step === 'CONFIRMATION' ? 'text-emerald-700 font-bold underline' : 'text-zinc-400'}`}>
            3. Confirmação
          </span>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {step === 'ADDRESS' && (
          <div>
            <h3 className="text-lg font-serif font-normal text-zinc-950 mb-4">
              Endereço de Entrega
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs mb-6">
              <div>
                <label className="block text-zinc-600 mb-1">Nome Completo</label>
                <input
                  type="text"
                  value={form.recipientName}
                  onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
                  className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div>
                <label className="block text-zinc-600 mb-1">E-mail</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div>
                <label className="block text-zinc-600 mb-1">CPF (Obrigatório para NFe)</label>
                <input
                  type="text"
                  value={form.cpf}
                  onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                  className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-zinc-600 mb-1">Telefone Celular</label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-zinc-600 mb-1">CEP</label>
                <input
                  type="text"
                  value={form.zipCode}
                  onChange={(e) => setForm({ ...form, zipCode: e.target.value })}
                  className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950 font-mono"
                />
              </div>

              <div>
                <label className="block text-zinc-600 mb-1">Logradouro / Rua</label>
                <input
                  type="text"
                  value={form.street}
                  onChange={(e) => setForm({ ...form, street: e.target.value })}
                  className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-zinc-600 mb-1">Número</label>
                  <input
                    type="text"
                    value={form.number}
                    onChange={(e) => setForm({ ...form, number: e.target.value })}
                    className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950"
                  />
                </div>
                <div>
                  <label className="block text-zinc-600 mb-1">Complemento</label>
                  <input
                    type="text"
                    value={form.complement}
                    onChange={(e) => setForm({ ...form, complement: e.target.value })}
                    className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-zinc-600 mb-1">Bairro</label>
                  <input
                    type="text"
                    value={form.neighborhood}
                    onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                    className="w-full p-2 border border-zinc-300 focus:outline-none focus:border-zinc-950"
                  />
                </div>
                <div>
                  <label className="block text-zinc-600 mb-1">Cidade / UF</label>
                  <input
                    type="text"
                    value={`${form.city} - ${form.state}`}
                    disabled
                    className="w-full p-2 border border-zinc-200 bg-zinc-50 text-zinc-500"
                  />
                </div>
              </div>
            </div>

            <button
              onClick={() => setStep('PAYMENT')}
              className="w-full py-3.5 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2"
            >
              <span>Continuar para Pagamento</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {step === 'PAYMENT' && (
          <div>
            <h3 className="text-lg font-serif font-normal text-zinc-950 mb-3">
              Forma de Pagamento
            </h3>

            <div className="grid grid-cols-2 gap-3 mb-6">
              <button
                type="button"
                onClick={() => setPaymentMethod('PIX')}
                className={`p-4 border text-left flex flex-col justify-between transition-all cursor-pointer ${
                  paymentMethod === 'PIX'
                    ? 'border-zinc-950 bg-zinc-50 ring-1 ring-zinc-950'
                    : 'border-zinc-200 hover:border-zinc-400 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-xs text-zinc-900">PIX Instantâneo</span>
                  <QrCode className="w-4 h-4 text-emerald-700" />
                </div>
                <span className="text-[11px] text-zinc-500">Aprovação imediata e envio no mesmo dia útil</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMethod('CREDIT_CARD')}
                className={`p-4 border text-left flex flex-col justify-between transition-all cursor-pointer ${
                  paymentMethod === 'CREDIT_CARD'
                    ? 'border-zinc-950 bg-zinc-50 ring-1 ring-zinc-950'
                    : 'border-zinc-200 hover:border-zinc-400 bg-white'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="font-semibold text-xs text-zinc-900">Cartão de Crédito</span>
                  <CreditCard className="w-4 h-4 text-zinc-700" />
                </div>
                <span className="text-[11px] text-zinc-500">Até 6x sem juros com tokenização segura</span>
              </button>
            </div>

            {paymentMethod === 'CREDIT_CARD' && (
              <div className="p-4 bg-zinc-50 border border-zinc-200 mb-6 text-xs">
                <label className="block text-zinc-700 font-semibold mb-2">Número de Parcelas</label>
                <select
                  value={installments}
                  onChange={(e) => setInstallments(Number(e.target.value))}
                  className="w-full p-2 border border-zinc-300 bg-white"
                >
                  <option value={1}>1x de {formatBRL(totalCents)} à vista sem juros</option>
                  <option value={2}>2x de {formatBRL(Math.round(totalCents / 2))} sem juros</option>
                  <option value={3}>3x de {formatBRL(Math.round(totalCents / 3))} sem juros</option>
                  <option value={6}>6x de {formatBRL(Math.round(totalCents / 6))} sem juros</option>
                </select>
              </div>
            )}

            <div className="p-4 bg-zinc-100 border border-zinc-200 mb-6 text-xs space-y-1">
              <div className="flex justify-between text-zinc-600">
                <span>Subtotal ({items.length} itens)</span>
                <span>{formatBRL(subtotalCents)}</span>
              </div>
              {discountCents > 0 && (
                <div className="flex justify-between text-emerald-700 font-medium">
                  <span>Desconto ({couponCode})</span>
                  <span>-{formatBRL(discountCents)}</span>
                </div>
              )}
              <div className="flex justify-between text-zinc-600">
                <span>Frete</span>
                <span>{shippingCents === 0 ? 'Grátis' : formatBRL(shippingCents)}</span>
              </div>
              <div className="flex justify-between text-sm font-bold text-zinc-950 pt-2 border-t border-zinc-200">
                <span>Total a Pagar</span>
                <span>{formatBRL(totalCents)}</span>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep('ADDRESS')}
                className="py-3 px-4 border border-zinc-300 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={handleCreateOrder}
                className="flex-1 py-3.5 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2"
              >
                {loading ? 'Processando Reserva & Pedido...' : 'Gerar Pedido e Efetuar Pagamento'}
              </button>
            </div>
          </div>
        )}

        {step === 'CONFIRMATION' && confirmedOrder && (
          <div className="text-center py-4">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto mb-3" />
            <span className="text-[11px] uppercase tracking-widest font-semibold text-zinc-500">
              Pedido Registrado com Sucesso
            </span>
            <h3 className="text-2xl font-serif text-zinc-950 font-normal mt-1 mb-2">
              Código do Pedido: <strong className="font-mono text-zinc-900">{confirmedOrder.displayId}</strong>
            </h3>
            <p className="text-xs text-zinc-600 mb-6">
              Total: <strong>{confirmedOrder.totalFormatted}</strong> • Enviamos os detalhes para {form.email}
            </p>

            {confirmedOrder.paymentStatus === 'PENDING' ? (
              <div className="bg-zinc-50 border border-zinc-200 p-6 text-left mb-6 max-w-md mx-auto">
                <div className="flex items-center gap-2 mb-3">
                  <QrCode className="w-5 h-5 text-emerald-700" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-900">
                    Pague com PIX para Liberação Imediata
                  </span>
                </div>

                {confirmedOrder.pixQrCode && (
                  <div className="flex justify-center mb-4 bg-white p-3 border border-zinc-200">
                    <img src={confirmedOrder.pixQrCode} alt="QR Code PIX" className="w-48 h-48" />
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-[11px] text-zinc-500 font-semibold uppercase">
                    Código Copia e Cola:
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={confirmedOrder.pixCode || ''}
                      className="w-full text-xs p-2 border border-zinc-300 bg-white font-mono text-zinc-600 truncate"
                    />
                    <button
                      onClick={() => {
                        if (confirmedOrder.pixCode) {
                          navigator.clipboard.writeText(confirmedOrder.pixCode);
                          setCopiedPix(true);
                          setTimeout(() => setCopiedPix(false), 2000);
                        }
                      }}
                      className="px-3 py-2 bg-zinc-900 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                    >
                      {copiedPix ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPix ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-zinc-200">
                  <button
                    onClick={handleSimulateWebhook}
                    disabled={loading}
                    className="w-full py-2 bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-800 transition-colors cursor-pointer"
                  >
                    Simular Aprovação Automática de Pagamento (Webhook Gateway)
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs mb-6 font-medium">
                Pagamento confirmado e compensado com sucesso! A peça está sendo separada e embalada para despacho.
              </div>
            )}

            <button
              onClick={onClose}
              className="px-6 py-2.5 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors"
            >
              Continuar Navegando
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
