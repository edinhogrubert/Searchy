import React, { useState } from 'react';
import { X, ArrowLeftRight, CheckCircle2 } from 'lucide-react';

interface SizeExchangeModalProps {
  order: any | null;
  onClose: () => void;
  onSuccess: () => void;
}

export const SizeExchangeModal: React.FC<SizeExchangeModalProps> = ({ order, onClose, onSuccess }) => {
  const [desiredSize, setDesiredSize] = useState('M');
  const [reason, setReason] = useState('A peça ficou um pouco justa na cintura/busto.');
  const [loading, setLoading] = useState(false);
  const [successData, setSuccessData] = useState<any | null>(null);

  if (!order) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch('/api/v1/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: order.id,
          type: 'SIZE_EXCHANGE',
          reason: `${reason} - Tamanho desejado: ${desiredSize}`,
          requestedItems: [{ currentSize: 'Atual', desiredSize, quantity: 1 }],
        }),
      });

      const data = await res.json();
      if (data.success) {
        setSuccessData(data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div className="bg-white text-zinc-900 w-full max-w-lg p-6 sm:p-8 relative shadow-2xl border border-zinc-200 animate-in fade-in zoom-in-95">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-zinc-400 hover:text-zinc-900 p-1"
          aria-label="Fechar"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-2">
          <ArrowLeftRight className="w-5 h-5 text-zinc-950" />
          <h3 className="text-lg font-serif text-zinc-950">Troca de Tamanho Facilitada</h3>
        </div>
        <p className="text-xs text-zinc-500 mb-6">
          Pedido: <strong className="font-mono">{order.displayId}</strong> • 1ª Troca é 100% gratuita.
        </p>

        {successData ? (
          <div className="text-center py-4 space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <h4 className="text-base font-semibold text-zinc-950">Solicitação Aprovada Automaticamente</h4>
            <p className="text-xs text-zinc-600">
              Seu código de autorização de postagem reversa nos Correios é:
            </p>
            <div className="p-3 bg-zinc-100 border border-zinc-300 font-mono text-base font-bold text-zinc-950 inline-block">
              {successData.trackingCode}
            </div>
            <p className="text-[11px] text-zinc-500">
              Basta levar a peça embalada a qualquer agência dos Correios com este código. Assim que postada, enviaremos seu novo tamanho.
            </p>
            <button
              onClick={onSuccess}
              className="mt-4 px-6 py-2 bg-zinc-950 text-white text-xs font-semibold uppercase tracking-wider"
            >
              Concluir
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            <div>
              <label className="block text-zinc-700 font-semibold mb-1">Qual tamanho você deseja receber?</label>
              <select
                value={desiredSize}
                onChange={(e) => setDesiredSize(e.target.value)}
                className="w-full p-2 border border-zinc-300 bg-white"
              >
                <option value="PP (36)">PP (36)</option>
                <option value="P (38)">P (38)</option>
                <option value="M (40)">M (40)</option>
                <option value="G (42)">G (42)</option>
                <option value="GG (44)">GG (44)</option>
              </select>
            </div>

            <div>
              <label className="block text-zinc-700 font-semibold mb-1">Motivo do ajuste</label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full p-2 border border-zinc-300 bg-white"
              />
            </div>

            <div className="pt-2 border-t border-zinc-200">
              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors"
              >
                {loading ? 'Gerando Etiqueta Reversa...' : 'Confirmar Troca Gratuita'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
