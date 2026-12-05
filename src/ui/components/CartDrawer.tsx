import React, { useState } from 'react';
import { X, Trash2, ShoppingBag, Truck, Tag, ArrowRight } from 'lucide-react';
import { CartItem } from '../types.ts';
import { formatBRL } from '../../shared/domain/money.ts';

interface CartDrawerProps {
  isOpen: boolean;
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
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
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
}) => {
  const [zipInput, setZipInput] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [couponMsg, setCouponMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [calculatingZip, setCalculatingZip] = useState(false);

  if (!isOpen) return null;

  const subtotalCents = items.reduce((acc, it) => acc + it.unitPriceCents * it.quantity, 0);
  const totalCents = Math.max(0, subtotalCents - discountCents + shippingCents);

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!couponInput.trim()) return;
    const ok = await onApplyCoupon(couponInput.trim());
    if (ok) {
      setCouponMsg({ text: 'Cupom aplicado com sucesso!', error: false });
    } else {
      setCouponMsg({ text: 'Cupom inválido ou não atinge o valor mínimo.', error: true });
    }
  };

  const handleZipSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (zipInput.replace(/\D/g, '').length !== 8) return;
    setCalculatingZip(true);
    await onCalculateShipping(zipInput);
    setCalculatingZip(false);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-black/60 backdrop-blur-xs">
      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white text-zinc-900 shadow-2xl flex flex-col">
          <div className="p-5 border-b border-zinc-200 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-zinc-950" />
              <h2 className="text-base font-serif uppercase tracking-wider font-semibold">
                Sua Sacola ({items.reduce((acc, it) => acc + it.quantity, 0)})
              </h2>
            </div>
            <button
              onClick={onClose}
              className="p-1 text-zinc-400 hover:text-zinc-900 transition-colors"
              aria-label="Fechar sacola"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 divide-y divide-zinc-100">
            {items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-8">
                <ShoppingBag className="w-12 h-12 text-zinc-300 mb-3" />
                <p className="font-serif text-lg text-zinc-950 mb-1">Sua sacola está vazia</p>
                <p className="text-xs text-zinc-500 mb-6">Explore as peças autorais da Searchy, desenhadas com exclusividade by Edson Grubert.</p>
                <button
                  onClick={onClose}
                  className="px-6 py-2.5 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors"
                >
                  Ver Catálogo
                </button>
              </div>
            ) : (
              items.map((item) => (
                <div key={item.variantId} className="py-4 flex gap-4">
                  <img
                    src={item.imageUrl}
                    alt={item.productName}
                    className="w-20 h-26 object-cover bg-zinc-100 border border-zinc-200 shrink-0"
                  />
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between items-start">
                        <h4 className="text-xs font-semibold text-zinc-950 line-clamp-1">{item.productName}</h4>
                        <button
                          onClick={() => onRemoveItem(item.variantId)}
                          className="text-zinc-400 hover:text-red-600 transition-colors p-0.5"
                          title="Remover peça"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5 space-x-2">
                        <span>Cor: <strong>{item.colorName}</strong></span>
                        <span>•</span>
                        <span>Tam: <strong>{item.size}</strong></span>
                      </div>
                      <p className="text-xs font-semibold text-zinc-950 mt-1">
                        {formatBRL(item.unitPriceCents)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-2">
                      <div className="flex items-center border border-zinc-200">
                        <button
                          onClick={() => onUpdateQuantity(item.variantId, item.quantity - 1)}
                          className="px-2.5 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100"
                        >
                          -
                        </button>
                        <span className="px-3 py-0.5 text-xs font-mono font-medium text-zinc-900">
                          {item.quantity}
                        </span>
                        <button
                          disabled={item.quantity >= item.maxStock}
                          onClick={() => onUpdateQuantity(item.variantId, item.quantity + 1)}
                          className="px-2.5 py-0.5 text-xs text-zinc-600 hover:bg-zinc-100 disabled:opacity-30"
                        >
                          +
                        </button>
                      </div>
                      <span className="text-xs font-semibold text-zinc-950">
                        {formatBRL(item.unitPriceCents * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {items.length > 0 && (
            <div className="p-5 bg-zinc-50 border-t border-zinc-200 space-y-4">
              <div>
                <form onSubmit={handleApplyCoupon} className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      placeholder="CUPOM (ex: BEMVINDO10)"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-300 focus:outline-none focus:border-zinc-950 uppercase font-mono bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-zinc-900 text-white text-xs font-semibold uppercase hover:bg-zinc-800 transition-colors"
                  >
                    Aplicar
                  </button>
                </form>
                {couponMsg && (
                  <p className={`text-[11px] mt-1 font-medium ${couponMsg.error ? 'text-red-600' : 'text-emerald-700'}`}>
                    {couponMsg.text}
                  </p>
                )}
              </div>

              <div>
                <form onSubmit={handleZipSubmit} className="flex gap-2">
                  <div className="relative flex-1">
                    <Truck className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      placeholder="Calcular CEP (ex: 01310-100)"
                      value={zipInput}
                      onChange={(e) => setZipInput(e.target.value)}
                      maxLength={9}
                      className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-300 focus:outline-none focus:border-zinc-950 font-mono bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={calculatingZip}
                    className="px-4 py-1.5 bg-zinc-200 text-zinc-800 text-xs font-semibold uppercase hover:bg-zinc-300 transition-colors"
                  >
                    {calculatingZip ? '...' : 'Calcular'}
                  </button>
                </form>

                {shippingOptions.length > 0 && (
                  <div className="mt-2 space-y-1.5 bg-white p-2.5 border border-zinc-200">
                    {shippingOptions.map((opt) => (
                      <label
                        key={opt.serviceId}
                        className="flex items-center justify-between text-xs cursor-pointer p-1 hover:bg-zinc-50"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="shipping"
                            checked={shippingService === opt.serviceId}
                            onChange={() => onSelectShippingService(opt.serviceId, opt.priceCents)}
                            className="accent-zinc-950"
                          />
                          <span>{opt.name} ({opt.estimatedDays} dias úteis)</span>
                        </div>
                        <span className="font-semibold text-zinc-950">{opt.priceFormatted}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-zinc-200 space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal</span>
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
                <div className="flex justify-between text-sm font-semibold text-zinc-950 pt-2 border-t border-zinc-200">
                  <span>Total</span>
                  <span>{formatBRL(totalCents)}</span>
                </div>
              </div>

              <button
                onClick={onProceedToCheckout}
                className="w-full py-3.5 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <span>Finalizar Pedido</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
