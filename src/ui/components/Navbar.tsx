import React from 'react';
import { ShoppingBag, Search, Package, ShieldCheck } from 'lucide-react';

interface NavbarProps {
  cartCount: number;
  onOpenCart: () => void;
  onOpenOrders: () => void;
  onToggleAdmin: () => void;
  isAdminOpen: boolean;
  canAccessAdmin?: boolean;
  selectedCategory: string | null;
  onSelectCategory: (slug: string | null) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  cartCount,
  onOpenCart,
  onOpenOrders,
  onToggleAdmin,
  isAdminOpen,
  canAccessAdmin = false,
  selectedCategory,
  onSelectCategory,
  searchQuery,
  onSearchChange,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-zinc-200">
      <div className="bg-zinc-950 text-white text-[11px] tracking-widest uppercase font-medium py-1.5 px-4 text-center flex items-center justify-center gap-3">
        <span>Frete Grátis nas compras acima de R$ 299</span>
        <span className="hidden sm:inline text-zinc-500">•</span>
        <span className="hidden sm:inline">10% OFF na 1ª compra com cupom <strong className="text-amber-200">PRIMEIRACOMPRA</strong></span>
        <span className="hidden md:inline text-zinc-500">•</span>
        <span className="hidden md:inline">1ª Troca de Tamanho Grátis</span>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-18 gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => onSelectCategory(null)}
              className="text-left group cursor-pointer"
            >
              <div className="flex items-baseline gap-2">
                <span className="font-serif text-2xl sm:text-3xl tracking-[0.2em] text-zinc-950 font-bold">
                  SEARCHY
                </span>
                <span className="text-xs sm:text-sm text-amber-900/90 font-serif italic tracking-wider font-semibold">
                  by Edson Grubert
                </span>
              </div>
              <span className="block text-[9px] uppercase tracking-widest text-zinc-500 font-sans">
                Alta Costura & Alfaiataria Autoral
              </span>
            </button>
          </div>

          <div className="hidden md:flex flex-1 max-w-md mx-6 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Buscar vestidos, camisetas, linho, alfaiataria..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs border border-zinc-300 focus:outline-none focus:border-zinc-900 transition-colors bg-zinc-50/50"
            />
            {searchQuery && (
              <button
                onClick={() => onSearchChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-zinc-700"
              >
                Limpar
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-4">
            {canAccessAdmin && (
              <button
                onClick={onToggleAdmin}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium uppercase tracking-wider transition-colors border ${
                  isAdminOpen
                    ? 'bg-zinc-900 text-white border-zinc-900'
                    : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-zinc-200'
                }`}
                title="Alternar visão do Painel Administrativo de Moda"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </button>
            )}

            <button
              onClick={onOpenOrders}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-zinc-700 hover:text-zinc-950 transition-colors"
              title="Meus Pedidos e Trocas"
            >
              <Package className="w-4 h-4" />
              <span className="hidden sm:inline">Meus Pedidos</span>
            </button>

            <button
              onClick={onOpenCart}
              className="relative p-2 text-zinc-900 hover:text-zinc-600 transition-colors cursor-pointer"
              aria-label="Abrir Sacola de Compras"
            >
              <ShoppingBag className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-zinc-950 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-in zoom-in">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-6 overflow-x-auto py-2.5 text-xs font-medium uppercase tracking-wider text-zinc-600 border-t border-zinc-100 no-scrollbar">
          <button
            onClick={() => onSelectCategory(null)}
            className={`whitespace-nowrap transition-colors pb-0.5 ${
              selectedCategory === null
                ? 'text-zinc-950 border-b-2 border-zinc-950 font-bold'
                : 'hover:text-zinc-900'
            }`}
          >
            Ver Todas as Peças
          </button>
          <button
            onClick={() => onSelectCategory('vestidos-macacoes')}
            className={`whitespace-nowrap transition-colors pb-0.5 ${
              selectedCategory === 'vestidos-macacoes'
                ? 'text-zinc-950 border-b-2 border-zinc-950 font-bold'
                : 'hover:text-zinc-900'
            }`}
          >
            Vestidos & Linho
          </button>
          <button
            onClick={() => onSelectCategory('blusas-camisas')}
            className={`whitespace-nowrap transition-colors pb-0.5 ${
              selectedCategory === 'blusas-camisas'
                ? 'text-zinc-950 border-b-2 border-zinc-950 font-bold'
                : 'hover:text-zinc-900'
            }`}
          >
            Camisetas & Tops
          </button>
          <button
            onClick={() => onSelectCategory('calcas-alfaiataria')}
            className={`whitespace-nowrap transition-colors pb-0.5 ${
              selectedCategory === 'calcas-alfaiataria'
                ? 'text-zinc-950 border-b-2 border-zinc-950 font-bold'
                : 'hover:text-zinc-900'
            }`}
          >
            Calças & Alfaiataria
          </button>
          <button
            onClick={() => onSelectCategory('casacos-blazers')}
            className={`whitespace-nowrap transition-colors pb-0.5 ${
              selectedCategory === 'casacos-blazers'
                ? 'text-zinc-950 border-b-2 border-zinc-950 font-bold'
                : 'hover:text-zinc-900'
            }`}
          >
            Casacos & Blazers
          </button>
          <button
            onClick={() => onSelectCategory('saias-shorts')}
            className={`whitespace-nowrap transition-colors pb-0.5 ${
              selectedCategory === 'saias-shorts'
                ? 'text-zinc-950 border-b-2 border-zinc-950 font-bold'
                : 'hover:text-zinc-900'
            }`}
          >
            Saias & Shorts
          </button>
        </div>
      </div>
    </header>
  );
};
