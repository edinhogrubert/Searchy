import React from 'react';
import { Store, LayoutGrid, Sparkles, ShoppingBag, User } from 'lucide-react';

export type MobileTab =
  | 'store'
  | 'categories'
  | 'live'
  | 'trends'
  | 'achadinhos'
  | 'cart'
  | 'profile';

interface MobileBottomNavProps {
  activeTab: MobileTab;
  onTabChange: (tab: MobileTab) => void;
  cartCount: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onTabChange,
  cartCount,
}) => {
  const tabs = [
    { id: 'store' as MobileTab, label: 'Loja', icon: Store },
    { id: 'categories' as MobileTab, label: 'Categorias', icon: LayoutGrid },
    { id: 'trends' as MobileTab, label: 'Tendências', icon: Sparkles },
    { id: 'cart' as MobileTab, label: 'Sacola', icon: ShoppingBag, badge: cartCount },
    { id: 'profile' as MobileTab, label: 'Perfil', icon: User },
  ];

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-[#F8F6F1]/95 backdrop-blur-md border-t border-[var(--searchy-border)]"
    >
      <div className="max-w-lg mx-auto grid grid-cols-5 h-12 items-center px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center h-full relative cursor-pointer transition-colors ${
                isActive
                  ? 'text-[#171717] font-semibold'
                  : 'text-[#5C574F] hover:text-[#171717]'
              }`}
            >
              <div className="relative">
                <Icon className={`w-4 h-4 transition-transform duration-150 ${isActive ? 'scale-105 stroke-[2]' : 'stroke-[1.6]'}`} />
                {Boolean(tab.badge && tab.badge > 0) && (
                  <span className="absolute -top-1.5 -right-2 bg-[#652D3C] text-[#F8F6F1] text-[9px] font-semibold tabular-nums px-1 min-w-[14px] h-[14px] rounded-full flex items-center justify-center">
                    {tab.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
