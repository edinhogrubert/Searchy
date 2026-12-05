import React, { useState } from 'react';
import { ArrowLeft, Trash2, ShoppingBag, Truck, Tag, ArrowRight, ShieldCheck } from 'lucide-react';
import { CartItem, StoreSettings } from '../types.ts';
import { formatBRL } from '../../shared/domain/money.ts';

interface CartViewProps {
  onClose: () => void;
  items: CartItem[];
  onUpdateQuantity: (variantId: string, quantity: number) => void;
  onRemoveItem: (variantId: string) => void;
  onProceedToCheckout: () => void;
  couponCode: string;
  discountCents: number;
  onApplyCoupon: (code: string) => Promise<boolean>;
  shippingCents: number;
  onCalculateShipping: (zipCode: string) => Promise<void>;
  shippingService: string;
  onSelectShippingService: (service: string, cents: number) => void;
  shippingOptions: { serviceId: string; name: string; priceCents: number; priceFormatted: string; estimatedDays: number; isFree: boolean }[];
  storeSettings?: StoreSettings | null;
}

export const CartView: React.FC<CartViewProps> = ({
  onClose,
  items,
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout,
  couponCode,
  discountCents,
  onApplyCoupon,
  shippingCents,
  onCalculateShipping,
  shippingService,
  onSelectShippingService,
  shippingOptions,
  storeSettings,
}) => {
  const [zipInput, setZipInput] = useState('');
  const [zipError, setZipError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponMsg, setCouponMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [calculatingZip, setCalculatingZip] = useState(false);

  const subtotalCents = items.reduce((acc, it) => acc + it.unitPriceCents * it.quantity, 0);
  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);
  const totalItemsCount = items.reduce((acc, it) => acc + it.quantity, 0);

  const freeShippingThreshold = storeSettings?.freeShippingThresholdCents || 29900;
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - subtotalCents);
  const freeShippingProgress = Math.min(100, Math.round((subtotalCents / freeShippingThreshold) * 100));

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    const ok = await onApplyCoupon(couponInput.trim());
    if (ok) {
      setCouponMsg({ text: `Cupom ${couponInput.toUpperCase()} aplicado com sucesso!`, error: false });
    } else {
      setCouponMsg({ text: 'Cupom inválido ou não atinge as regras da promoção.', error: true });
    }
  };

  const handleZipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanZip = zipInput.replace(/\D/g, '');
    if (cleanZip.length !== 8) {
      setZipError('Por favor, informe um CEP válido com 8 dígitos.');
      return;
    }
    setZipError(null);
    setCalculatingZip(true);
    await onCalculateShipping(cleanZip);
    setCalculatingZip(false);
  };

  return (
    <div className="min-h-screen bg-[#F5F5F4] flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-zinc-200 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onClose}
            className="p-1.5 text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs transition-colors flex items-center gap-1 text-xs font-bold uppercase tracking-wider"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Voltar</span>
          </button>
          <div className="h-4 w-px bg-zinc-200" />
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-zinc-900" />
            <h1 className="font-bold text-sm tracking-wide text-zinc-950 uppercase">
              Sacola de Compras ({totalItemsCount})
            </h1>
          </div>
        </div>
        <span className="text-xs text-zinc-500 font-mono">
          {storeSettings?.storeName || 'SEARCHY'}
        </span>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 pb-28">
        {items.length === 0 ? (
          <div className="bg-white border border-zinc-200 p-8 sm:p-12 text-center rounded-xs shadow-xs my-6">
            <div className="w-16 h-16 bg-zinc-100 rounded-full flex items-center justify-center mx-auto mb-4 text-zinc-400">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold text-zinc-950 mb-2">Sua sacola está vazia</h2>
            <p className="text-xs text-zinc-500 max-w-md mx-auto mb-6">
              Descubra as criações exclusivas em linho, alfaiataria e seda pura e adicione suas peças preferidas.
            </p>
            <button
              onClick={onClose}
              className="px-6 py-3 bg-zinc-950 text-white text-xs font-bold uppercase tracking-widest rounded-xs hover:bg-zinc-800 transition-colors"
            >
              Explorar Coleção
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-4">
              <div className="bg-white border border-zinc-200 p-4 rounded-xs">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-zinc-900">
                    <Truck className="w-4 h-4 text-emerald-600" />
                    <span>
                      {remainingForFreeShipping === 0
                        ? '🎉 Parabéns! Você ganhou Frete Grátis!'
                        : `Faltam ${formatBRL(remainingForFreeShipping)} para FRETE GRÁTIS`}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-zinc-500">{freeShippingProgress}%</span>
                </div>
                <div className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-300 rounded-full"
                    style={{ width: `${freeShippingProgress}%` }}
                  />
                </div>
              </div>

              <div className="bg-white border border-zinc-200 divide-y divide-zinc-100 rounded-xs">
                <div className="p-3.5 bg-zinc-50 border-b border-zinc-200 flex justify-between items-center text-xs font-bold text-zinc-700 uppercase tracking-wider">
                  <span>Itens Selecionados ({totalItemsCount})</span>
                  <span className="text-zinc-500 font-normal text-[11px]">Envio Rápido com Seguro</span>
                </div>

                {items.map((item) => (
                  <div key={item.variantId} className="p-4 flex gap-4">
                    <img
                      src={item.imageUrl}
                      alt={item.productName}
                      className="w-20 h-28 object-cover bg-zinc-100 border border-zinc-200 shrink-0 rounded-xs"
                    />
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-start gap-2">
                          <h3 className="text-sm font-bold text-zinc-950 leading-tight">
                            {item.productName}
                          </h3>
                          <button
                            onClick={() => onRemoveItem(item.variantId)}
                            className="text-zinc-400 hover:text-red-600 transition-colors p-1"
                            title="Remover produto"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="text-xs text-zinc-500 mt-1 flex items-center gap-3">
                          <span>Cor: <strong className="text-zinc-800">{item.colorName}</strong></span>
                          <span>•</span>
                          <span>Tamanho: <strong className="text-zinc-800">{item.size}</strong></span>
                        </div>
                        <p className="text-sm font-bold text-zinc-950 mt-1.5">
                          {formatBRL(item.unitPriceCents)}
                        </p>
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-zinc-50">
                        <div className="flex items-center border border-zinc-300 rounded-xs">
                          <button
                            onClick={() => onUpdateQuantity(item.variantId, item.quantity - 1)}
                            className="px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-100 font-bold"
                          >
                            -
                          </button>
                          <span className="px-3 py-1 text-xs font-mono font-bold text-zinc-950">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => onUpdateQuantity(item.variantId, item.quantity + 1)}
                            disabled={item.quantity >= item.maxStock}
                            className="px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-100 font-bold disabled:opacity-30"
                          >
                            +
                          </button>
                        </div>
                        <span className="text-xs font-bold text-zinc-900 font-mono">
                          Total: {formatBRL(item.unitPriceCents * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white border border-zinc-200 p-4 rounded-xs">
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-950 uppercase tracking-wider mb-2.5">
                  <Tag className="w-4 h-4 text-zinc-700" />
                  <span>Cupom de Desconto</span>
                </div>
                <form onSubmit={handleApplyCoupon} className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Ex: PRIMEIRACOMPRA"
                    className="flex-1 px-3 py-2 text-xs border border-zinc-300 uppercase tracking-wider focus:outline-none focus:border-zinc-950 rounded-xs"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-zinc-950 text-white text-xs font-bold uppercase rounded-xs hover:bg-zinc-800 transition-colors"
                  >
                    Aplicar
                  </button>
                </form>
                {couponMsg && (
                  <p className={`text-[11px] mt-2 font-medium ${couponMsg.error ? 'text-red-600' : 'text-emerald-700'}`}>
                    {couponMsg.text}
                  </p>
                )}
              </div>

              <div className="bg-white border border-zinc-200 p-4 rounded-xs">
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-950 uppercase tracking-wider mb-2.5">
                  <Truck className="w-4 h-4 text-zinc-700" />
                  <span>Calcular Frete e Prazo</span>
                </div>
                <form onSubmit={handleZipSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={zipInput}
                    onChange={(e) => {
                      setZipInput(e.target.value);
                      if (zipError) setZipError(null);
                    }}
                    placeholder="00000-000"
                    maxLength={9}
                    className="flex-1 px-3 py-2 text-xs border border-zinc-300 focus:outline-none focus:border-zinc-950 rounded-xs font-mono"
                  />
                  <button
                    type="submit"
                    disabled={calculatingZip}
                    className="px-4 py-2 bg-zinc-100 text-zinc-900 border border-zinc-300 text-xs font-bold uppercase rounded-xs hover:bg-zinc-200 transition-colors"
                  >
                    {calculatingZip ? 'Calculando...' : 'Calcular'}
                  </button>
                </form>
                {zipError && (
                  <p className="text-[11px] mt-1.5 font-medium text-red-600">{zipError}</p>
                )}

                {shippingOptions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {shippingOptions.map((opt) => (
                      <label
                        key={opt.serviceId}
                        className={`flex items-center justify-between p-2.5 border rounded-xs cursor-pointer text-xs transition-colors ${
                          shippingService === opt.serviceId
                            ? 'border-zinc-950 bg-zinc-50'
                            : 'border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="shippingSelect"
                            checked={shippingService === opt.serviceId}
                            onChange={() => onSelectShippingService(opt.serviceId, opt.priceCents)}
                            className="text-zinc-950 focus:ring-0"
                          />
                          <div>
                            <span className="font-bold text-zinc-900">{opt.name}</span>
                            <span className="text-zinc-500 block text-[11px]">
                              Chega em até {opt.estimatedDays} dias úteis
                            </span>
                          </div>
                        </div>
                        <span className="font-bold font-mono">
                          {opt.isFree ? (
                            <span className="text-emerald-700 uppercase">Grátis</span>
                          ) : (
                            opt.priceFormatted
                          )}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-zinc-200 p-4 rounded-xs space-y-2.5">
                <h3 className="text-xs font-bold text-zinc-950 uppercase tracking-wider border-b border-zinc-100 pb-2">
                  Resumo da Compra
                </h3>
                <div className="flex justify-between text-xs text-zinc-600">
                  <span>Subtotal das Peças:</span>
                  <span className="font-mono text-zinc-950">{formatBRL(subtotalCents)}</span>
                </div>
                {discountCents > 0 && (
                  <div className="flex justify-between text-xs text-emerald-700 font-medium">
                    <span>Desconto ({couponCode}):</span>
                    <span className="font-mono">-{formatBRL(discountCents)}</span>
                  </div>
                )}
                <div className="flex justify-between text-xs text-zinc-600">
                  <span>Frete ({shippingService === 'express' ? 'Expresso' : 'Padrão'}):</span>
                  <span className="font-mono text-zinc-950">
                    {shippingCents === 0 ? (
                      <span className="text-emerald-700 font-bold uppercase">Grátis</span>
                    ) : (
                      formatBRL(shippingCents)
                    )}
                  </span>
                </div>
                <div className="pt-2 border-t border-zinc-200 flex justify-between items-baseline">
                  <span className="text-sm font-bold text-zinc-950">Total Final:</span>
                  <div className="text-right">
                    <span className="text-lg font-black text-zinc-950 font-mono block">
                      {formatBRL(totalCents)}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      ou até 6x sem juros de {formatBRL(Math.round(totalCents / 6))}
                    </span>
                  </div>
                </div>

                <button
                  onClick={onProceedToCheckout}
                  className="w-full mt-3 py-3.5 bg-zinc-950 text-white text-xs font-bold uppercase tracking-widest rounded-xs hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 shadow-xs"
                >
                  <span>Avançar para o Pagamento</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="flex items-center justify-center gap-2 text-[11px] text-zinc-500 pt-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Ambiente Seguro • Troca Grátis em até 30 dias</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
