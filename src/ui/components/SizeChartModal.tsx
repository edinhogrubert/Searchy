import React from 'react';
import { X, Ruler, Info } from 'lucide-react';

interface SizeChartModalProps {
  isOpen: boolean;
  onClose: () => void;
  sizeChart: {
    title: string;
    instructions: string;
    columns: string[];
    rows: { size: string; [key: string]: string }[];
  } | null;
}

export const SizeChartModal: React.FC<SizeChartModalProps> = ({ isOpen, onClose, sizeChart }) => {
  if (!isOpen || !sizeChart) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="bg-white text-zinc-900 rounded-none max-w-2xl w-full p-6 md:p-8 relative shadow-2xl border border-zinc-200 animate-in fade-in zoom-in-95 duration-200">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-zinc-400 hover:text-zinc-900 transition-colors p-1"
          aria-label="Fechar guia de medidas"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 mb-2 text-zinc-500 text-xs uppercase tracking-widest font-medium">
          <Ruler className="w-4 h-4 text-zinc-700" />
          <span>Guia Oficial de Medidas</span>
        </div>

        <h3 className="text-xl md:text-2xl font-serif font-normal text-zinc-950 mb-3">
          {sizeChart.title}
        </h3>

        <div className="flex items-start gap-2.5 bg-zinc-50 border border-zinc-200 p-3.5 mb-6 text-xs text-zinc-600">
          <Info className="w-4 h-4 text-zinc-800 shrink-0 mt-0.5" />
          <p>{sizeChart.instructions}</p>
        </div>

        <div className="overflow-x-auto mb-6">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="border-b border-zinc-900 bg-zinc-100">
                {sizeChart.columns.map((col, idx) => (
                  <th key={idx} className="py-3 px-4 text-xs font-semibold uppercase tracking-wider text-zinc-800">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {sizeChart.rows.map((row, idx) => (
                <tr key={idx} className="hover:bg-zinc-50 transition-colors">
                  <td className="py-3 px-4 font-semibold text-zinc-950">{row.size}</td>
                  {sizeChart.columns.slice(1).map((col, cIdx) => (
                    <td key={cIdx} className="py-3 px-4 text-zinc-700">
                      {row[col] || '-'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-t border-zinc-200 pt-4 flex justify-between items-center text-xs text-zinc-500">
          <span>* Todas as medidas corporais são em centímetros (cm).</span>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-zinc-950 text-white text-xs uppercase tracking-widest font-semibold hover:bg-zinc-800 transition-colors"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
