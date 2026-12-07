import React, { useRef, useState } from 'react';
import { Search, ShoppingBag, ShieldCheck, X, Camera, Sparkles, Upload, User } from 'lucide-react';
import { StoreSettings, CategoryItem } from '../types.ts';

export interface VisualSearchRequestPayload {
  imageBase64: string;
  mimeType: string;
  previewUrl: string;
  refinementText: string;
}

interface MobileAppHeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedCategory: string | null;
  onSelectCategory: (slug: string | null) => void;
  onOpenWishlist: () => void;
  onToggleAdmin: () => void;
  isAdminOpen: boolean;
  canAccessAdmin?: boolean;
  onOpenAccount?: () => void;
  isAccountActive?: boolean;
  userName?: string | null;
  storeSettings?: StoreSettings | null;
  categories?: CategoryItem[];
  onOpenLive?: () => void;
  showAchadinhosNav?: boolean;
  isAchadinhosActive?: boolean;
  onOpenAchadinhos?: () => void;
  onOpenCart?: () => void;
  cartCount?: number;
  onVisualSearch?: (payload: VisualSearchRequestPayload) => void;
  onClearVisualSearch?: () => void;
  visualSearchActive?: boolean;
  visualSearchLoading?: boolean;
}

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const SEMANTIC_EXAMPLES = [
  'vestido leve para jantar',
  'look alfaiataria trabalho',
  'seda para noite',
  'linho natural dia',
];

export const MobileAppHeader: React.FC<MobileAppHeaderProps> = ({
  searchQuery,
  onSearchChange,
  selectedCategory,
  onSelectCategory,
  onOpenWishlist,
  onToggleAdmin,
  isAdminOpen,
  canAccessAdmin = false,
  onOpenAccount,
  isAccountActive = false,
  userName = null,
  storeSettings,
  categories = [],
  onOpenLive,
  showAchadinhosNav = false,
  isAchadinhosActive = false,
  onOpenAchadinhos,
  onOpenCart,
  cartCount = 0,
  onVisualSearch,
  onClearVisualSearch,
  visualSearchActive = false,
  visualSearchLoading = false,
}) => {
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [isVisualPanelOpen, setIsVisualPanelOpen] = useState(false);
  const [selectedFileData, setSelectedFileData] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
    fileName: string;
  } | null>(null);
  const [refinementText, setRefinementText] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const storeName = storeSettings?.storeName || 'SEARCHY';
  const announcement = storeSettings?.announcementBar;
  const allowSemantic = storeSettings?.embeddingFeatures?.semanticSearchEnabled !== false;
  const allowVisual = storeSettings?.embeddingFeatures?.visualSearchEnabled !== false;

  const navLinks = [
    { label: 'Coleção', action: () => onSelectCategory(null), active: selectedCategory === null },
    ...(categories && categories.length > 0
      ? categories
          .filter((c) => c.isActive)
          .slice(0, 3)
          .map((c) => ({
            label: c.name.split('&')[0].trim(),
            action: () => onSelectCategory(c.slug),
            active: selectedCategory === c.slug,
          }))
      : [
          {
            label: 'Alfaiataria',
            action: () => onSelectCategory('calcas-alfaiataria'),
            active: selectedCategory === 'calcas-alfaiataria',
          },
          {
            label: 'Vestidos',
            action: () => onSelectCategory('vestidos-macacoes'),
            active: selectedCategory === 'vestidos-macacoes',
          },
          {
            label: 'Essenciais',
            action: () => onSelectCategory('blusas-camisas'),
            active: selectedCategory === 'blusas-camisas',
          },
        ]),
    { label: 'Lookbook', action: onOpenWishlist, active: false },
  ];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setUploadError('Envie uma foto em JPG, PNG ou WEBP.');
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setUploadError('A imagem deve ter no máximo 4 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      setSelectedFileData({
        base64,
        mimeType: file.type,
        previewUrl: dataUrl,
        fileName: file.name,
      });
    };
    reader.onerror = () => {
      setUploadError('Não foi possível ler o arquivo selecionado.');
    };
    reader.readAsDataURL(file);
  };

  const handleRunVisualSearch = () => {
    if (!selectedFileData || !onVisualSearch) return;
    onVisualSearch({
      imageBase64: selectedFileData.base64,
      mimeType: selectedFileData.mimeType,
      previewUrl: selectedFileData.previewUrl,
      refinementText: refinementText.trim(),
    });
    setIsVisualPanelOpen(false);
    setIsSearchExpanded(false);
  };

  const handleResetVisual = () => {
    setSelectedFileData(null);
    setRefinementText('');
    setUploadError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (onClearVisualSearch) onClearVisualSearch();
  };

  return (
    <>
      {announcement?.enabled !== false && (
        <div className="bg-[#171717] text-[#F8F6F1] text-[11px] py-1.5 px-4 text-center tracking-wide">
          <div className="max-w-7xl mx-auto flex items-center justify-center gap-3 truncate">
            <span className="text-[#D8CBBB] font-medium truncate">
              {announcement?.messageText || 'Cupom PRIMEIRACOMPRA (R$ 40 OFF)'}
            </span>
            <span aria-hidden="true" className="hidden sm:inline text-[#A58B64]">
              ·
            </span>
            <span className="hidden sm:inline text-[#F8F6F1]/80">
              {announcement?.secondaryText || 'Frete Grátis acima de R$ 299'}
            </span>
          </div>
        </div>
      )}

      <header className="sticky top-0 z-30 bg-[#F8F6F1]/95 backdrop-blur-md border-b border-[var(--searchy-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 md:h-14 flex items-center justify-between gap-4 md:gap-8">
          <button
            onClick={() => onSelectCategory(null)}
            className="font-serif text-lg md:text-2xl font-semibold tracking-[0.22em] text-[#171717] uppercase whitespace-nowrap shrink-0 cursor-pointer hover:text-[#652D3C] transition-colors"
            title={storeName}
          >
            {storeName}
          </button>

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
            {showAchadinhosNav && onOpenAchadinhos && (
              <button
                onClick={onOpenAchadinhos}
                className={`whitespace-nowrap shrink-0 py-1 border-b transition-colors cursor-pointer ${
                  isAchadinhosActive
                    ? 'text-[#171717] border-[#171717] font-semibold'
                    : 'border-transparent hover:text-[#171717] hover:border-[#A58B64]'
                }`}
              >
                Achadinhos
              </button>
            )}
            {onOpenLive && (
              <button
                onClick={onOpenLive}
                className="whitespace-nowrap shrink-0 py-1 border-b border-transparent text-[#652D3C] hover:border-[#652D3C] font-semibold transition-colors cursor-pointer"
              >
                Live
              </button>
            )}
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {showAchadinhosNav && onOpenAchadinhos && (
              <button
                onClick={onOpenAchadinhos}
                className={`md:hidden px-2 py-1 text-[11px] font-semibold tracking-wider uppercase border rounded-sm whitespace-nowrap shrink-0 cursor-pointer ${
                  isAchadinhosActive
                    ? 'bg-[#171717] text-[#F8F6F1] border-[#171717]'
                    : 'text-[#171717] border-[var(--searchy-border-strong)] bg-[#FFFDF9]'
                }`}
              >
                Achadinhos
              </button>
            )}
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
              className={`p-2 transition-colors cursor-pointer ${
                isSearchExpanded || searchQuery || visualSearchActive
                  ? 'text-[#652D3C]'
                  : 'text-[#171717] hover:text-[#652D3C]'
              }`}
              aria-label={isSearchExpanded ? 'Fechar busca' : 'Buscar peças ou enviar foto'}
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

            {onOpenAccount && (
              <button
                type="button"
                onClick={onOpenAccount}
                className={`px-3 py-1.5 text-xs font-medium tracking-wide rounded-sm border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                  isAccountActive
                    ? 'bg-[#171717] text-[#F8F6F1] border-[#171717]'
                    : 'bg-[#FFFDF9] text-[#171717] border-[var(--searchy-border-strong)] hover:bg-[#EDE6DB]'
                }`}
                title={userName ? `Minha Conta (${userName})` : 'Entrar ou criar conta'}
              >
                <User className="w-3.5 h-3.5 text-[#652D3C]" />
                <span className="hidden sm:inline max-w-[110px] truncate">
                  {userName ? userName.split(' ')[0] : 'Entrar'}
                </span>
              </button>
            )}

            {canAccessAdmin && (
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
            )}
          </div>
        </div>

        {isSearchExpanded && (
          <div className="border-t border-[var(--searchy-border)] bg-[#FFFDF9] px-4 sm:px-6 lg:px-8 py-3">
            <div className="max-w-3xl mx-auto space-y-2.5">
              <div className="flex items-center gap-2">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 absolute left-3 text-[#5C574F] pointer-events-none" />
                  <input
                    type="text"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={
                      allowSemantic
                        ? 'Busque por ocasião, tecido ou estilo (ex: vestido leve jantar)...'
                        : 'Buscar por nome da peça, tecido ou categoria...'
                    }
                    className="w-full bg-[#F8F6F1] text-[#171717] text-xs pl-9 pr-16 py-2.5 rounded-sm border border-[var(--searchy-border-strong)] focus:outline-none focus:border-[#171717] placeholder:text-[#5C574F]/70"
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

                {onVisualSearch && allowVisual && (
                  <button
                    type="button"
                    onClick={() => setIsVisualPanelOpen(!isVisualPanelOpen)}
                    className={`px-3 py-2.5 text-xs font-medium rounded-sm border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                      isVisualPanelOpen || visualSearchActive
                        ? 'bg-[#652D3C] text-[#F8F6F1] border-[#652D3C]'
                        : 'bg-[#F8F6F1] text-[#171717] border-[var(--searchy-border-strong)] hover:bg-[#EDE6DB]'
                    }`}
                    title="Encontrar peças semelhantes por foto"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Buscar por foto</span>
                  </button>
                )}
              </div>

              {!isVisualPanelOpen && allowSemantic && (
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar text-[11px] text-[#5C574F]">
                  <span className="inline-flex items-center gap-1 text-[#A58B64] font-medium shrink-0">
                    <Sparkles className="w-3 h-3" />
                    Sugestões:
                  </span>
                  {SEMANTIC_EXAMPLES.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => onSearchChange(example)}
                      className="px-2 py-0.5 bg-[#F8F6F1] hover:bg-[#EDE6DB] text-[#171717] border border-[var(--searchy-border)] rounded-xs whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              )}

              {isVisualPanelOpen && onVisualSearch && allowVisual && (
                <div className="p-3.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#171717] flex items-center gap-1.5">
                        <Camera className="w-3.5 h-3.5 text-[#652D3C]" />
                        <span>Busca Visual Searchy</span>
                      </p>
                      <p className="text-[11px] text-[#5C574F]">
                        Envie uma foto de referência (JPG, PNG ou WEBP até 4 MB) para localizar cortes, tecidos e paletas semelhantes.
                      </p>
                    </div>
                    {(selectedFileData || visualSearchActive) && (
                      <button
                        type="button"
                        onClick={handleResetVisual}
                        className="text-[11px] text-[#652D3C] hover:underline shrink-0 cursor-pointer"
                      >
                        Limpar foto
                      </button>
                    )}
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    {selectedFileData ? (
                      <div className="flex items-center gap-3 shrink-0">
                        <img
                          src={selectedFileData.previewUrl}
                          alt="Referência visual enviada"
                          className="w-16 h-20 object-cover rounded-xs border border-[var(--searchy-border-strong)] bg-[#FFFDF9]"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="text-[11px] text-[#5C574F] hover:text-[#171717] underline cursor-pointer"
                        >
                          Trocar imagem
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-4 py-3 bg-[#FFFDF9] hover:bg-[#EDE6DB]/60 border border-dashed border-[var(--searchy-border-strong)] rounded-xs text-xs text-[#171717] flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
                      >
                        <Upload className="w-4 h-4 text-[#652D3C]" />
                        <span>Selecionar foto de referência</span>
                      </button>
                    )}

                    <input
                      type="text"
                      value={refinementText}
                      onChange={(e) => setRefinementText(e.target.value)}
                      placeholder="Refinamento opcional (ex: em tons claros ou linho)..."
                      className="flex-1 bg-[#FFFDF9] text-[#171717] text-xs px-3 py-2.5 rounded-xs border border-[var(--searchy-border)] focus:outline-none focus:border-[#171717]"
                    />

                    <button
                      type="button"
                      disabled={!selectedFileData || visualSearchLoading}
                      onClick={handleRunVisualSearch}
                      className="px-4 py-2.5 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-xs transition-colors disabled:opacity-45 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {visualSearchLoading ? 'Analisando...' : 'Buscar Peças Parecidas'}
                    </button>
                  </div>

                  {uploadError && (
                    <p className="text-[11px] text-[#652D3C] font-medium">{uploadError}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
};
