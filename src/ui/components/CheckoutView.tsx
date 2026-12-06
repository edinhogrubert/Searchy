import React, { useState, useEffect } from 'react';
import { ArrowLeft, QrCode, CreditCard, ShieldCheck, CheckCircle2, Copy, Check, ArrowRight, MapPin } from 'lucide-react';
import { CartItem, CustomerAddress } from '../types.ts';
import { formatBRL } from '../../shared/domain/money.ts';
import { useAuth } from '../context/AuthContext.tsx';

interface CheckoutViewProps {
  onClose: () => void;
  items: CartItem[];
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  couponCode: string;
  shippingService: string;
  onOrderSuccess: (orderId: string) => void;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  onClose,
  items,
  subtotalCents,
  discountCents,
  shippingCents,
  couponCode,
  shippingService,
  onOrderSuccess,
}) => {
  const { user, authFetch } = useAuth();
  const [step, setStep] = useState<'ADDRESS' | 'PAYMENT' | 'CONFIRMATION'>('ADDRESS');
  const [paymentMethod, setPaymentMethod] = useState<'PIX' | 'CREDIT_CARD'>('PIX');
  const [installments, setInstallments] = useState<number>(1);
  const [copiedPix, setCopiedPix] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [confirmedOrder, setConfirmedOrder] = useState<{
    orderId: string;
    displayId: string;
    guestOrderToken?: string;
    totalFormatted: string;
    pixCode?: string;
    pixQrCode?: string;
    paymentStatus: string;
  } | null>(null);

  const [savedAddresses, setSavedAddresses] = useState<CustomerAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('new');
  const [saveAddressToAccount, setSaveAddressToAccount] = useState<boolean>(true);

  const [form, setForm] = useState({
    recipientName: user?.name || '',
    email: user?.email || '',
    cpf: user?.cpf || '',
    phone: user?.phone || '',
    zipCode: '',
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
  });

  const applySavedAddress = (addr: CustomerAddress) => {
    setSelectedAddressId(addr.id);
    setForm((prev) => ({
      ...prev,
      recipientName: addr.recipientName || prev.recipientName,
      zipCode: addr.zipCode,
      street: addr.street,
      number: addr.number,
      complement: addr.complement || '',
      neighborhood: addr.neighborhood,
      city: addr.city,
      state: addr.state,
    }));
  };

  useEffect(() => {
    if (!user) {
      setSavedAddresses([]);
      return;
    }

    setForm((prev) => ({
      ...prev,
      recipientName: prev.recipientName || user.name,
      email: prev.email || user.email,
      cpf: prev.cpf || user.cpf || '',
      phone: prev.phone || user.phone || '',
    }));

    authFetch('/api/v1/customer/addresses')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.data) && d.data.length > 0) {
          setSavedAddresses(d.data);
          const def = d.data.find((a: CustomerAddress) => a.isDefault) || d.data[0];
          applySavedAddress(def);
        }
      })
      .catch(() => {});
  }, [user, authFetch]);

  const handleCepAutoFill = async (rawCep: string) => {
    const clean = rawCep.replace(/\D/g, '');
    if (clean.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
      const data = await r.json();
      if (data && !data.erro) {
        setForm((prev) => ({
          ...prev,
          street: data.logradouro || prev.street,
          neighborhood: data.bairro || prev.neighborhood,
          city: data.localidade || prev.city,
          state: data.uf || prev.state,
        }));
      }
    } catch {
      // fallback silencioso se rede externa estiver bloqueada
    }
  };

  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);

  const handleNextToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.recipientName || !form.zipCode || !form.street || !form.number) {
      setErrorMsg('Por favor, preencha todos os campos obrigatórios do endereço.');
      return;
    }
    setErrorMsg(null);
    setStep('PAYMENT');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleFinalizeOrder = async () => {
    setLoading(true);
    setErrorMsg(null);

    try {
      const orderPayload = {
        items: items.map(it => ({
          variantId: it.variantId,
          quantity: it.quantity,
          fromLive: Boolean(it.fromLive),
          liveSceneId: it.liveSceneId ?? null,
        })),
        shippingAddress: {
          recipientName: form.recipientName,
          email: form.email,
          zipCode: form.zipCode,
          street: form.street,
          number: form.number,
          complement: form.complement,
          neighborhood: form.neighborhood,
          city: form.city,
          state: form.state,
        },
        shippingService,
        couponCode: couponCode || null,
        paymentMethod,
        installments,
      };

      const res = await authFetch('/api/v1/checkout/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(orderPayload),
      });

      const data = await res.json();

      if (!data.success) {
        setErrorMsg(data.error?.message || 'Falha ao processar o pedido.');
        setLoading(false);
        return;
      }

      if (user && selectedAddressId === 'new' && saveAddressToAccount) {
        authFetch('/api/v1/customer/addresses', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            label: 'Checkout Searchy',
            recipientName: form.recipientName,
            zipCode: form.zipCode,
            street: form.street,
            number: form.number,
            complement: form.complement,
            neighborhood: form.neighborhood,
            city: form.city,
            state: form.state,
            isDefault: savedAddresses.length === 0,
          }),
        }).catch(() => {});
      }

      setConfirmedOrder({
        orderId: data.data.orderId,
        displayId: data.data.displayId,
        guestOrderToken: data.data.guestOrderToken,
        totalFormatted: data.data.totalFormatted,
        pixCode: data.data.payment?.pixCode,
        pixQrCode: data.data.payment?.pixQrCode,
        paymentStatus: 'PENDING',
      });

      setStep('CONFIRMATION');
      onOrderSuccess(data.data.orderId);
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch {
      setErrorMsg('Erro de conexão ao processar pagamento. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyPix = () => {
    if (confirmedOrder?.pixCode) {
      navigator.clipboard.writeText(confirmedOrder.pixCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 3000);
    }
  };

  const handleSimulatePayment = async () => {
    if (!confirmedOrder) return;
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/payments/simulate-confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: confirmedOrder.orderId,
          guestToken: confirmedOrder.guestOrderToken,
        }),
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
    <div className="min-h-screen bg-[#F5F5F4] text-zinc-900 font-sans flex flex-col selection:bg-zinc-900 selection:text-white">
      <header className="sticky top-0 z-40 bg-white border-b border-zinc-200">
        <div className="max-w-5xl mx-auto px-4 py-3 sm:px-6 flex items-center justify-between">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 text-xs font-bold text-zinc-700 hover:text-zinc-950 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar para a Loja</span>
          </button>

          <span className="font-serif tracking-widest text-sm font-bold uppercase">
            SEARCHY • CHECKOUT SEGURO
          </span>

          <div className="flex items-center gap-1 text-[11px] text-emerald-700 font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span className="hidden sm:inline">Ambiente Criptografado</span>
          </div>
        </div>

        <div className="bg-zinc-50 border-t border-zinc-200 py-2.5 px-4">
          <div className="max-w-5xl mx-auto flex items-center justify-center gap-4 text-xs font-bold">
            <span className={`flex items-center gap-1.5 ${step === 'ADDRESS' ? 'text-zinc-950 font-black' : 'text-zinc-400'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 'ADDRESS' ? 'bg-zinc-950 text-white' : 'bg-zinc-200 text-zinc-600'}`}>1</span>
              <span>Entrega</span>
            </span>
            <span className="text-zinc-300">───</span>
            <span className={`flex items-center gap-1.5 ${step === 'PAYMENT' ? 'text-zinc-950 font-black' : 'text-zinc-400'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 'PAYMENT' ? 'bg-zinc-950 text-white' : 'bg-zinc-200 text-zinc-600'}`}>2</span>
              <span>Pagamento</span>
            </span>
            <span className="text-zinc-300">───</span>
            <span className={`flex items-center gap-1.5 ${step === 'CONFIRMATION' ? 'text-emerald-700 font-black' : 'text-zinc-400'}`}>
              <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${step === 'CONFIRMATION' ? 'bg-emerald-700 text-white' : 'bg-zinc-200 text-zinc-600'}`}>3</span>
              <span>Confirmação</span>
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 pb-20">
        {errorMsg && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 text-xs text-red-700 rounded-xs">
            {errorMsg}
          </div>
        )}

        {step === 'ADDRESS' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white p-5 sm:p-6 border border-zinc-200 rounded-xs shadow-xs space-y-4">
              <h2 className="text-base font-serif font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2">
                Endereço de Entrega
              </h2>

              {user && savedAddresses.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-bold text-zinc-600 uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#652D3C]" />
                    Seus Endereços Salvos
                  </span>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {savedAddresses.map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => applySavedAddress(addr)}
                        className={`px-3 py-2 border rounded-xs text-left cursor-pointer transition-colors ${
                          selectedAddressId === addr.id
                            ? 'border-zinc-950 bg-zinc-950 text-white'
                            : 'border-zinc-300 bg-zinc-50 text-zinc-800 hover:border-zinc-500'
                        }`}
                      >
                        <span className="font-bold block">{addr.label}</span>
                        <span className="text-[11px] opacity-80">
                          {addr.street}, {addr.number} · {addr.city}
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAddressId('new');
                        setForm((prev) => ({
                          ...prev,
                          zipCode: '',
                          street: '',
                          number: '',
                          complement: '',
                          neighborhood: '',
                          city: '',
                          state: '',
                        }));
                      }}
                      className={`px-3 py-2 border rounded-xs text-xs font-semibold cursor-pointer transition-colors ${
                        selectedAddressId === 'new'
                          ? 'border-zinc-950 bg-zinc-950 text-white'
                          : 'border-dashed border-zinc-300 text-zinc-600 hover:border-zinc-500'
                      }`}
                    >
                      + Outro endereço
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleNextToPayment} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Nome Completo do Destinatário *</label>
                    <input
                      type="text"
                      value={form.recipientName}
                      onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-950 font-medium"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">E-mail para Envio da Nota Fiscal *</label>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-950"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">CPF (Obrigatório para NF-e) *</label>
                    <input
                      type="text"
                      value={form.cpf}
                      onChange={(e) => setForm({ ...form, cpf: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs font-mono"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Telefone Celular com DDD *</label>
                    <input
                      type="text"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">CEP de Entrega *</label>
                    <input
                      type="text"
                      value={form.zipCode}
                      onChange={(e) => {
                        setForm({ ...form, zipCode: e.target.value });
                        handleCepAutoFill(e.target.value);
                      }}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs font-mono font-bold"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Logradouro / Rua / Avenida *</label>
                    <input
                      type="text"
                      value={form.street}
                      onChange={(e) => setForm({ ...form, street: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Número *</label>
                    <input
                      type="text"
                      value={form.number}
                      onChange={(e) => setForm({ ...form, number: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Complemento (Apto, Bloco)</label>
                    <input
                      type="text"
                      value={form.complement}
                      onChange={(e) => setForm({ ...form, complement: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Bairro *</label>
                    <input
                      type="text"
                      value={form.neighborhood}
                      onChange={(e) => setForm({ ...form, neighborhood: e.target.value })}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-zinc-700 font-bold mb-1">Cidade *</label>
                      <input
                        type="text"
                        value={form.city}
                        onChange={(e) => setForm({ ...form, city: e.target.value })}
                        className="w-full p-2.5 border border-zinc-300 rounded-xs"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-zinc-700 font-bold mb-1">UF *</label>
                      <input
                        type="text"
                        value={form.state}
                        onChange={(e) => setForm({ ...form, state: e.target.value })}
                        className="w-full p-2.5 border border-zinc-300 rounded-xs uppercase font-bold"
                        required
                      />
                    </div>
                  </div>
                </div>

                {user && selectedAddressId === 'new' && (
                  <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={saveAddressToAccount}
                      onChange={(e) => setSaveAddressToAccount(e.target.checked)}
                    />
                    <span>Salvar este endereço na minha conta para próximas compras</span>
                  </label>
                )}

                <div className="pt-4 border-t border-zinc-100 flex justify-end">
                  <button
                    type="submit"
                    className="w-full sm:w-auto px-8 py-3 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
                  >
                    <span>Ir para o Pagamento</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </form>
            </div>

            <div className="bg-white p-5 border border-zinc-200 rounded-xs shadow-xs h-fit space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 border-b border-zinc-100 pb-2">
                Resumo do Pedido ({items.length} itens)
              </h3>

              <div className="divide-y divide-zinc-100 max-h-60 overflow-y-auto pr-1">
                {items.map((it) => (
                  <div key={it.variantId} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-bold text-zinc-900 block truncate max-w-[180px]">{it.productName}</span>
                      <span className="text-[11px] text-zinc-500">Tam: {it.size} • Qtd: {it.quantity}</span>
                    </div>
                    <span className="font-mono font-bold text-zinc-900">{formatBRL(it.unitPriceCents * it.quantity)}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-zinc-200 pt-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal:</span>
                  <span className="font-mono">{formatBRL(subtotalCents)}</span>
                </div>
                {discountCents > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Desconto ({couponCode}):</span>
                    <span className="font-mono">-{formatBRL(discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-600">
                  <span>Frete ({shippingService}):</span>
                  <span className="font-mono">{shippingCents === 0 ? 'GRÁTIS' : formatBRL(shippingCents)}</span>
                </div>
                <div className="flex justify-between text-zinc-950 font-bold text-base pt-2 border-t border-zinc-200">
                  <span>Total:</span>
                  <span className="font-mono">{formatBRL(totalCents)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 'PAYMENT' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white p-5 sm:p-6 border border-zinc-200 rounded-xs shadow-xs space-y-6">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                <h2 className="text-base font-serif font-bold text-zinc-950 uppercase tracking-wider">
                  Forma de Pagamento
                </h2>
                <button
                  type="button"
                  onClick={() => setStep('ADDRESS')}
                  className="text-xs text-zinc-500 hover:text-zinc-900 flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Editar Endereço
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setPaymentMethod('PIX')}
                  className={`p-4 border rounded-xs flex flex-col items-center gap-2 transition-all cursor-pointer ${
                    paymentMethod === 'PIX'
                      ? 'border-zinc-950 bg-zinc-950 text-white shadow-xs'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50'
                  }`}
                >
                  <QrCode className="w-6 h-6" />
                  <span className="text-xs font-bold uppercase tracking-wider">PIX (Aprovação Imediata)</span>
                  <span className={`text-[10px] ${paymentMethod === 'PIX' ? 'text-amber-300' : 'text-emerald-700'} font-bold`}>
                    Processamento Instantâneo
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setPaymentMethod('CREDIT_CARD')}
                  className={`p-4 border rounded-xs flex flex-col items-center gap-2 transition-all cursor-pointer ${
                    paymentMethod === 'CREDIT_CARD'
                      ? 'border-zinc-950 bg-zinc-950 text-white shadow-xs'
                      : 'border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50'
                  }`}
                >
                  <CreditCard className="w-6 h-6" />
                  <span className="text-xs font-bold uppercase tracking-wider">Cartão de Crédito</span>
                  <span className={`text-[10px] ${paymentMethod === 'CREDIT_CARD' ? 'text-zinc-300' : 'text-zinc-500'}`}>
                    Até 6x Sem Juros
                  </span>
                </button>
              </div>

              {paymentMethod === 'PIX' ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xs text-xs space-y-2">
                  <div className="flex items-center gap-2 text-emerald-900 font-bold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                    <span>Como funciona o PIX:</span>
                  </div>
                  <p className="text-zinc-700 leading-relaxed">
                    Ao clicar em <strong>Confirmar Pedido</strong>, geramos um QR Code e o código Pix Copia e Cola dinâmico. O estoque fica reservado exclusivamente para você por 15 minutos até a confirmação bancária.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-zinc-700 font-bold mb-1">Parcelamento</label>
                    <select
                      value={installments}
                      onChange={(e) => setInstallments(Number(e.target.value))}
                      className="w-full p-2.5 border border-zinc-300 rounded-xs bg-white font-mono font-bold"
                    >
                      <option value={1}>1x de {formatBRL(totalCents)} (À vista)</option>
                      <option value={2}>2x de {formatBRL(Math.round(totalCents / 2))} sem juros</option>
                      <option value={3}>3x de {formatBRL(Math.round(totalCents / 3))} sem juros</option>
                      <option value={6}>6x de {formatBRL(Math.round(totalCents / 6))} sem juros</option>
                    </select>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    O pagamento com cartão utiliza autenticação 3D Secure e processamento seguro em conformidade com as normas bancárias.
                  </p>
                </div>
              )}

              <div className="pt-4 border-t border-zinc-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStep('ADDRESS')}
                  className="px-4 py-2 border border-zinc-300 text-zinc-700 text-xs font-bold rounded-xs cursor-pointer hover:bg-zinc-50"
                >
                  Voltar ao Endereço
                </button>

                <button
                  type="button"
                  onClick={handleFinalizeOrder}
                  disabled={loading}
                  className="px-8 py-3 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black transition-all flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>{loading ? 'Processando Pedido...' : `Confirmar Pedido • ${formatBRL(totalCents)}`}</span>
                </button>
              </div>
            </div>

            <div className="bg-white p-5 border border-zinc-200 rounded-xs shadow-xs h-fit space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 border-b border-zinc-100 pb-2">
                Resumo Financeiro
              </h3>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal:</span>
                  <span className="font-mono">{formatBRL(subtotalCents)}</span>
                </div>
                {discountCents > 0 && (
                  <div className="flex justify-between text-emerald-700 font-semibold">
                    <span>Desconto ({couponCode}):</span>
                    <span className="font-mono">-{formatBRL(discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-zinc-600">
                  <span>Frete ({shippingService}):</span>
                  <span className="font-mono">{shippingCents === 0 ? 'GRÁTIS' : formatBRL(shippingCents)}</span>
                </div>
                <div className="flex justify-between text-zinc-950 font-bold text-base pt-2 border-t border-zinc-200">
                  <span>Total:</span>
                  <span className="font-mono">{formatBRL(totalCents)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 'CONFIRMATION' && confirmedOrder && (
          <div className="bg-white p-6 sm:p-8 border border-zinc-200 rounded-xs shadow-xs max-w-2xl mx-auto space-y-6 text-center">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-800 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div>
              <h2 className="text-xl font-serif font-bold text-zinc-950">Pedido Gerado com Sucesso!</h2>
              <p className="text-xs text-zinc-500 font-mono mt-1">Identificador: #{confirmedOrder.displayId}</p>
            </div>

            {confirmedOrder.paymentStatus === 'PAID' ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xs text-xs text-emerald-900 space-y-1">
                <span className="font-bold text-sm block">Pagamento Confirmado!</span>
                <p>Seu pedido já foi encaminhado para a equipe de alfaiataria e expedição.</p>
              </div>
            ) : confirmedOrder.pixCode ? (
              <div className="space-y-4 text-left p-5 bg-zinc-50 border border-zinc-200 rounded-xs">
                <div className="text-center space-y-1">
                  <span className="text-xs font-bold text-zinc-900 uppercase tracking-wider block">
                    Pague via PIX para Confirmar Imediatamente
                  </span>
                  <span className="text-xl font-bold font-mono text-zinc-950 block">
                    {confirmedOrder.totalFormatted}
                  </span>
                </div>

                {confirmedOrder.pixQrCode && (
                  <div className="flex justify-center py-2">
                    <img
                      src={confirmedOrder.pixQrCode}
                      alt="QR Code PIX"
                      className="w-48 h-48 border border-zinc-300 p-2 bg-white rounded-xs shadow-xs"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 uppercase mb-1">
                    Código Pix Copia e Cola
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={confirmedOrder.pixCode}
                      className="w-full text-[11px] p-2 border border-zinc-300 rounded-xs bg-white font-mono select-all"
                    />
                    <button
                      onClick={handleCopyPix}
                      className="px-4 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1 shrink-0 hover:bg-black cursor-pointer"
                    >
                      {copiedPix ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedPix ? 'Copiado!' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                <div className="pt-2 text-center">
                  <button
                    onClick={handleSimulatePayment}
                    disabled={loading}
                    className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xs transition-colors cursor-pointer shadow-xs"
                  >
                    {loading ? 'Confirmando...' : '⚡ Simular Confirmação Bancária Imediata'}
                  </button>
                </div>
              </div>
            ) : null}

            <div className="pt-4 border-t border-zinc-100 flex justify-center">
              <button
                onClick={onClose}
                className="px-8 py-3 bg-zinc-950 text-white text-xs font-bold uppercase tracking-wider rounded-xs hover:bg-black transition-all cursor-pointer shadow-md"
              >
                Voltar à Loja
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
