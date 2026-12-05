import React, { useState } from 'react';
import { Search, ShoppingBag, ShieldCheck, X } from 'lucide-react';
import { StoreSettings, CategoryItem } from '../types.ts';

interface MobileAppHeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: string | null;
  onSelectCategory: (slug: string | null) => void;
  onOpenWishlist: () => void;
  onToggleAdmin: () => void;
  isAdminOpen: boolean;
  storeSettings?: StoreSettings | null;
  categories?: CategoryItem[];
  onOpenLive?: () => void;
  onOpenCart?: () => void;
  cartCount?: number;
}

export const MobileAppHeader: React.FC<MobileAppHeaderProps> = ({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  onOpenWishlist,
  onToggleAdmin,
  isAdminOpen,
  storeSettings,
  categories = [],
  onOpenLive,
  onOpenCart,
  cartCount = 0,
}) => {
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);

  const storeName = storeSettings?.storeName || 'SEARCHY';
  const announcement = storeSettings?.announcementBar;

  const navLinks = [
    { label: 'Coleção', action: () => onSelectCategory(null), active: selectedCategory === null },
    ...(categories && categories.length > 0
      ? categories
          .filter(c => c.isActive)
          .slice(0, 3)
          .map(c => ({
            label: c.name.split('&')[0].trim(),
            action: () => onSelectCategory(c.slug),
            active: selectedCategory === c.slug,
          }))
      : [
          { label: 'Alfaiataria', action: () => onSelectCategory('calcas-alfaiataria'), active: selectedCategory === 'calcas-alfaiataria' },
          { label: 'Vestidos', action: () => onSelectCategory('vestidos-macacoes'), active: selectedCategory === 'vestidos-macacoes' },
          { label: 'Essenciais', action: () => onSelectCategory('blusas-camisas'), active: selectedCategory === 'blusas-camisas' },
        ]),
    { label: 'Lookbook', action: onOpenWishlist, active: false },
  ];

  return (
    <>
      {/* Slim non-sticky top editorial announcement bar */}
      {announcement?.enabled !== false && (
        <div className="bg-[#171717] text-[#F8F6F1] text-[11px] py-1.5 px-4 text-center tracking-wide">
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-3 truncate">
            <span className="text-[#D8CBBB] font-medium truncate">
              {announcement?.messageText || 'Cupom PRIMEIRACOMPRA (R$ 40 OFF)'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#A58B64]">·</span>
            <span className="hidden sm:inline text-[#F8F6F1]/80">
              {announcement?.secondaryText || 'Frete Grátis acima de R$ 299'}
            </span>
          </div>
        </div>
      )}

      {/* Sticky 3-Zone Top Bar (<= 56px desktop, <= 48px mobile) */}
      <header className="sticky top-0 z-30 bg-[#F8F6F1]/95 backdrop-blur-md border-b border-[var(--searchy-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 md:h-14 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            onClick={() => onSelectCategory(null)}
            className="font-serif text-lg md:text-2xl font-semibold tracking-[0.22em] text-[#171717] uppercase whitespace-nowrap shrink-0 cursor-pointer hover:text-[#652D3C] transition-colors"
            title={storeName}
          >
            {storeName}
          </button>

          {/* Zone 2: Clean Single-Line Nav Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium tracking-wider uppercase text-[#5C574F]">
            {navLinks.map((item) => (
              <button
                key={item.label}
                onClick={item.action}
                className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
                  item.active
                    ? 'text-[#171717] border-[#171717] font-semibold'
                    : 'border-transparent hover:text-[#171717] hover:border-[#A58B64]'
                }`}
              >
                {item.label}
              </button>
            ))}
            {onOpenLive && (
              <button
                onClick={onOpenLive}
                className="whitespace-nowrap shrink-0 py-1 border-b border-transparent text-[#652D3C] hover:border-[#652D3C] font-semibold transition-colors cursor-pointer"
              >
                Live
              </button>
            )}
          </nav>

          {/* Zone 3: Compact Utility & Primary Action */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {onOpenLive && (
              <button
                onClick={onOpenLive}
                className="md:hidden px-2.5 py-1 text-[11px] font-semibold tracking-wider uppercase text-[#652D3C] border border-[#652D3C]/30 rounded-sm whitespace-nowrap shrink-0 cursor-pointer"
              >
                Live
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsSearchExpanded(!isSearchExpanded)}
              className="p-2 text-[#171717] hover:text-[#652D3C] transition-colors cursor-pointer"
              aria-label={isSearchExpanded ? 'Fechar busca' : 'Buscar peças'}
            >
              {isSearchExpanded ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>

            {onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="relative p-2 text-[#171717] hover:text-[#652D3C] transition-colors cursor-pointer"
                aria-label="Abrir sacola"
              >
                <ShoppingBag className="w-4 h-4" />
                {cartCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 bg-[#652D3C] text-[#F8F6F1] text-[10px] font-semibold tabular-nums rounded-full flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onToggleAdmin}
              className={`px-3 py-1.5 text-xs font-medium tracking-wide rounded-sm border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isAdminOpen
                  ? 'bg-[#171717] text-[#F8F6F1] border-[#171717]'
                  : 'bg-[#FFFDF9] text-[#171717] border-[var(--searchy-border-strong)] hover:bg-[#EDE6DB]'
              }`}
              title="Abrir Painel Searchy Management"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#A58B64]" />
              <span className="hidden sm:inline">Gestão</span>
            </button>
          </div>
        </div>

        {/* Expandable Search Drawer Row */}
        {isSearchExpanded && (
          <div className="border-t border-[var(--searchy-border)] bg-[#FFFDF9] px-4 sm:px-6 lg:px-8 py-2.5">
            <div className="max-w-2xl mx-auto relative flex items-center">
              <Search className="w-4 h-4 absolute left-3 text-[#5C574F] pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Buscar por vestidos em linho, alfaiataria, seda..."
                className="w-full bg-[#F8F6F1] text-[#171717] text-xs pl-9 pr-20 py-2 rounded-sm border border-[var(--searchy-border-strong)] focus:outline-none focus:border-[#171717] placeholder:text-[#5C574F]/70"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="absolute right-3 text-[11px] font-medium text-[#5C574F] hover:text-[#171717] cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
};
