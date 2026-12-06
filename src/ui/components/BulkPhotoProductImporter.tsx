import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  X,
  Sparkles,
  Trash2,
  Check,
  RefreshCw,
  Radio,
  Image as ImageIcon,
  AlertCircle,
} from 'lucide-react';
import { formatBRL } from '../../shared/domain/money.ts';

interface BulkPhotoProductImporterProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Array<{ id: string; name: string }>;
  existingTestBatchCount: number;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  showNotification: (msg: string, type?: 'success' | 'error') => void;
  onImportCompleted: () => Promise<void>;
  onGoToLive: () => void;
}

interface DraftBulkItem {
  localId: string;
  file: File;
  previewUrl: string;
  fileName: string;
  name: string;
  categoryId: string;
  priceReais: number;
  promoPriceReais: number | null;
  costReais: number;
  colorName: string;
  colorHex: string;
  status: 'pending' | 'uploading' | 'done' | 'error';
  errorText?: string;
}

const FICTIONAL_PREFIXES = [
  'Vestido Midi Linho',
  'Blazer Alfaiataria',
  'Calça Pantalona',
  'Camisa Seda Pura',
  'Conjunto Resort',
  'Saia Plissada',
  'Macacão Estruturado',
  'Blusa Tricot Fino',
  'Casaco Trench',
  'Chemise Algodão',
  'Top Corset',
  'Shorts Alfaiataria',
];

const FICTIONAL_NAMES = [
  'Aurora',
  'Milão',
  'Toscana',
  'Riviera',
  'Biarritz',
  'Amalfi',
  'Florença',
  'Capri',
  'Provença',
  'Siena',
  'Verona',
  'Veneza',
  'Bordeaux',
  'Lisboa',
  'Valência',
  'Mônaco',
];

const FICTIONAL_COLORS = [
  { name: 'Off-White', hex: '#F5F1EB' },
  { name: 'Preto Clássico', hex: '#171717' },
  { name: 'Areia Natural', hex: '#D6C7B2' },
  { name: 'Terracota', hex: '#B85D43' },
  { name: 'Bordô Vinho', hex: '#652D3C' },
  { name: 'Verde Oliva', hex: '#556B2F' },
  { name: 'Azul Marinho', hex: '#1E3A5F' },
  { name: 'Caramelo', hex: '#A46A3E' },
];

function cleanFileNameToTitle(fileName: string, index: number): string {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '');
  const cleaned = withoutExt
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length < 2) {
    return `Peça Coleção Live #${String(index + 1).padStart(2, '0')}`;
  }
  return cleaned
    .split(' ')
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ')
    .slice(0, 90);
}

function generateFictionalName(index: number): string {
  const prefix = FICTIONAL_PREFIXES[index % FICTIONAL_PREFIXES.length];
  const suffix = FICTIONAL_NAMES[Math.floor(index / FICTIONAL_PREFIXES.length) % FICTIONAL_NAMES.length];
  const num = String(index + 1).padStart(2, '0');
  return `${prefix} ${suffix} #${num}`;
}

function generateNicePriceReais(minPrice: number, maxPrice: number, seed: number): number {
  const safeMin = Math.max(29, Math.min(minPrice, maxPrice));
  const safeMax = Math.max(safeMin, maxPrice);
  const span = safeMax - safeMin;
  // Distribuição determinística variada em múltiplos de 10 terminando em .90
  const pseudo = ((seed * 37 + 13) % 100) / 100;
  const raw = safeMin + span * pseudo;
  const roundedTen = Math.max(safeMin, Math.round(raw / 10) * 10);
  return Math.max(29.9, Number((roundedTen - 0.1).toFixed(2)));
}

async function compressImageToDataUrl(file: File, maxDimension = 1000, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida ou corrompida.'));
      img.onload = () => {
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const webpUrl = canvas.toDataURL('image/webp', quality);
        if (webpUrl.startsWith('data:image/webp')) {
          resolve(webpUrl);
        } else {
          resolve(canvas.toDataURL('image/jpeg', quality));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const BulkPhotoProductImporter: React.FC<BulkPhotoProductImporterProps> = ({
  isOpen,
  onClose,
  categories,
  existingTestBatchCount,
  authFetch,
  showNotification,
  onImportCompleted,
  onGoToLive,
}) => {
  const [items, setItems] = useState<DraftBulkItem[]>([]);
  const [namingMode, setNamingMode] = useState<'FICTIONAL' | 'FILENAME'>('FICTIONAL');
  const [categoryMode, setCategoryMode] = useState<string>('AUTO_ROTATE');
  const [minPrice, setMinPrice] = useState<number>(170);
  const [maxPrice, setMaxPrice] = useState<number>(450);
  const [promoPercent, setPromoPercent] = useState<number>(15);
  const [costRatioPercent, setCostRatioPercent] = useState<number>(45);
  const [stockPerSize, setStockPerSize] = useState<number>(12);
  const [isTestBatch, setIsTestBatch] = useState<boolean>(true);
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [completedCount, setCompletedCount] = useState<number | null>(null);
  const [importErrorBanner, setImportErrorBanner] = useState<string | null>(null);
  const [confirmCleanup, setConfirmCleanup] = useState<boolean>(false);
  const [cleaningUp, setCleaningUp] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
  }, []);

  const validCategories = useMemo(
    () => (categories.length > 0 ? categories : [{ id: 'cat-1', name: 'Coleção' }]),
    [categories]
  );

  if (!isOpen) return null;

  const buildDraftFromFiles = (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|jfif|bmp|avif)$/i.test(f.name)
    );
    if (fileArray.length === 0) {
      showNotification('Selecione arquivos de imagem (JPG, PNG ou WebP).', 'error');
      return;
    }

    const startIdx = items.length;
    const nextDrafts: DraftBulkItem[] = fileArray.map((file, offset) => {
      const idx = startIdx + offset;
      const priceReais = generateNicePriceReais(minPrice, maxPrice, idx + 1);
      const promoPriceReais =
        promoPercent > 0
          ? Number((priceReais * (1 - promoPercent / 100)).toFixed(2))
          : null;
      const costReais = Number((priceReais * (costRatioPercent / 100)).toFixed(2));
      const color = FICTIONAL_COLORS[idx % FICTIONAL_COLORS.length];
      const catId =
        categoryMode === 'AUTO_ROTATE'
          ? validCategories[idx % validCategories.length].id
          : categoryMode;

      return {
        localId: `bulk-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        previewUrl: URL.createObjectURL(file),
        fileName: file.name,
        name:
          namingMode === 'FICTIONAL'
            ? generateFictionalName(idx)
            : cleanFileNameToTitle(file.name, idx),
        categoryId: catId,
        priceReais,
        promoPriceReais,
        costReais,
        colorName: color.name,
        colorHex: color.hex,
        status: 'pending',
      };
    });

    setCompletedCount(null);
    setItems((prev) => [...prev, ...nextDrafts]);
  };

  const handleRegenerateAll = () => {
    setItems((prev) =>
      prev.map((it, idx) => {
        const priceReais = generateNicePriceReais(minPrice, maxPrice, idx + 1);
        const promoPriceReais =
          promoPercent > 0
            ? Number((priceReais * (1 - promoPercent / 100)).toFixed(2))
            : null;
        const costReais = Number((priceReais * (costRatioPercent / 100)).toFixed(2));
        const catId =
          categoryMode === 'AUTO_ROTATE'
            ? validCategories[idx % validCategories.length].id
            : categoryMode;

        return {
          ...it,
          name:
            namingMode === 'FICTIONAL'
              ? generateFictionalName(idx)
              : cleanFileNameToTitle(it.fileName, idx),
          categoryId: catId,
          priceReais,
          promoPriceReais,
          costReais,
        };
      })
    );
    showNotification('Nomes, categorias e valores atualizados em toda a lista!');
  };

  const handleRemoveItem = (localId: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((i) => i.localId !== localId);
    });
  };

  const handleUpdateItem = (localId: string, patch: Partial<DraftBulkItem>) => {
    setItems((prev) =>
      prev.map((it) => (it.localId === localId ? { ...it, ...patch } : it))
    );
  };

  const handleClearDrafts = () => {
    items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    setItems([]);
    setCompletedCount(null);
  };

  const handleCleanupPreviousTests = async () => {
    setCleaningUp(true);
    try {
      const res = await authFetch('/api/v1/admin/products/bulk-cleanup-demo', {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success && json.data) {
        const { deletedCount, skippedWithOrdersCount } = json.data;
        showNotification(
          skippedWithOrdersCount > 0
            ? `${deletedCount} produto(s) de teste removidos (${skippedWithOrdersCount} preservados por já terem pedidos).`
            : `${deletedCount} produto(s) de teste removidos do catálogo.`
        );
        setConfirmCleanup(false);
        await onImportCompleted();
      } else {
        showNotification(json.error?.message || 'Erro ao limpar lote de teste.', 'error');
      }
    } catch {
      showNotification('Erro de conexão ao limpar produtos de teste.', 'error');
    } finally {
      setCleaningUp(false);
    }
  };

  const handleStartImport = async () => {
    const pendingItems = items.filter((it) => it.status !== 'done');
    if (pendingItems.length === 0 || isImporting) return;
    setIsImporting(true);
    setCompletedCount(null);
    setImportErrorBanner(null);
    setProgressPct(2);

    const uploadedBatchPayloads: Array<{
      localId: string;
      payload: {
        name: string;
        categoryId: string;
        imageUrl: string;
        colorName: string;
        colorHex: string;
        priceCents: number;
        promoPriceCents: number | null;
        costPriceCents: number;
        sizes: string[];
        stockPerSize: number;
        isTestBatch: boolean;
      };
    }> = [];

    let failedUploads = 0;
    let firstErrorMsg: string | null = null;

    // 1. Otimiza no navegador e faz upload de cada imagem (1 por vez para manter RAM mínima na VM)
    for (let i = 0; i < pendingItems.length; i++) {
      const item = pendingItems[i];
      setProgressText(`Otimizando e enviando foto ${i + 1} de ${pendingItems.length}...`);
      setProgressPct(Math.round(((i + 0.5) / pendingItems.length) * 75));
      handleUpdateItem(item.localId, { status: 'uploading', errorText: undefined });

      try {
        const compressedBase64 = await compressImageToDataUrl(item.file, 1000, 0.82);
        const upRes = await authFetch('/api/v1/admin/media/upload', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: item.name.slice(0, 110),
            dataBase64: compressedBase64,
            folder: 'Geral',
            altText: item.name,
            tags: isTestBatch ? ['live-teste', 'lote'] : ['lote'],
          }),
        });
        const upJson = await upRes.json();
        const uploadedUrl = upJson?.data?.asset?.url;
        if (!upJson.success || !uploadedUrl) {
          throw new Error(upJson?.error?.message || `Falha no upload (HTTP ${upRes.status})`);
        }

        const priceCents = Math.max(100, Math.round(item.priceReais * 100));
        const promoPriceCents =
          item.promoPriceReais && item.promoPriceReais > 0 && item.promoPriceReais < item.priceReais
            ? Math.round(item.promoPriceReais * 100)
            : null;
        const costPriceCents = Math.max(0, Math.round(item.costReais * 100));

        uploadedBatchPayloads.push({
          localId: item.localId,
          payload: {
            name: item.name.trim() || `Peça Live #${i + 1}`,
            categoryId: item.categoryId,
            imageUrl: uploadedUrl,
            colorName: item.colorName,
            colorHex: item.colorHex,
            priceCents,
            promoPriceCents,
            costPriceCents,
            sizes: ['P', 'M', 'G'],
            stockPerSize,
            isTestBatch,
          },
        });
      } catch (err: unknown) {
        failedUploads += 1;
        const msg = err instanceof Error ? err.message : 'Erro no upload';
        if (!firstErrorMsg) firstErrorMsg = msg;
        handleUpdateItem(item.localId, {
          status: 'error',
          errorText: msg,
        });
      }
    }

    // 2. Cria produtos no banco em lotes leves de 10 itens
    let totalCreated = 0;
    const CHUNK_SIZE = 10;
    for (let start = 0; start < uploadedBatchPayloads.length; start += CHUNK_SIZE) {
      const chunk = uploadedBatchPayloads.slice(start, start + CHUNK_SIZE);
      setProgressText(
        `Cadastrando produtos ${start + 1}–${Math.min(start + chunk.length, uploadedBatchPayloads.length)} de ${uploadedBatchPayloads.length}...`
      );
      setProgressPct(
        75 + Math.round(((start + chunk.length) / Math.max(1, uploadedBatchPayloads.length)) * 23)
      );

      try {
        const res = await authFetch('/api/v1/admin/products/bulk-import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ items: chunk.map((c) => c.payload) }),
        });
        const json = await res.json();
        if (json.success && json.data) {
          totalCreated += json.data.count || chunk.length;
          chunk.forEach((c) => handleUpdateItem(c.localId, { status: 'done' }));
        } else {
          const msg = json.error?.message || `Erro ao cadastrar (HTTP ${res.status})`;
          if (!firstErrorMsg) firstErrorMsg = msg;
          chunk.forEach((c) =>
            handleUpdateItem(c.localId, {
              status: 'error',
              errorText: msg,
            })
          );
        }
      } catch {
        if (!firstErrorMsg) firstErrorMsg = 'Erro de rede ao cadastrar produtos.';
        chunk.forEach((c) =>
          handleUpdateItem(c.localId, { status: 'error', errorText: 'Erro de rede' })
        );
      }
    }

    setProgressPct(100);
    setProgressText('');
    setIsImporting(false);
    setCompletedCount(totalCreated);
    if (firstErrorMsg) {
      setImportErrorBanner(firstErrorMsg);
    }

    if (totalCreated > 0) {
      await onImportCompleted();
      showNotification(
        failedUploads > 0
          ? `${totalCreated} produtos criados! (${failedUploads} foto(s) falharam.)`
          : `${totalCreated} produtos criados e prontos para a Live!`
      );
    } else {
      showNotification(firstErrorMsg || 'Nenhum produto pôde ser importado.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white border border-zinc-200 rounded-xs shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 py-4 bg-zinc-950 text-white flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
              <Upload className="w-4 h-4 text-amber-400" />
              Importar Fotos em Lote (Gerador de Catálogo & Live)
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Selecione quantas imagens quiser de uma vez (ex.: 77 fotos). O sistema otimiza o peso, gera nomes, custos e preços fictícios com margem segura e cadastra tudo automaticamente.
            </p>
          </div>
          <button
            type="button"
            disabled={isImporting}
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com scroll */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Painel de regras automáticas */}
          <div className="bg-zinc-50 border border-zinc-200 rounded-xs p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
              <div>
                <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">
                  Padrão de Nomes
                </label>
                <select
                  value={namingMode}
                  onChange={(e) => setNamingMode(e.target.value as 'FICTIONAL' | 'FILENAME')}
                  className="w-full px-2 py-1.5 bg-white border border-zinc-300 rounded-xs text-xs"
                >
                  <option value="FICTIONAL">Nomes Fictícios de Moda</option>
                  <option value="FILENAME">Nome do Arquivo Limpo</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">
                  Categoria
                </label>
                <select
                  value={categoryMode}
                  onChange={(e) => setCategoryMode(e.target.value)}
                  className="w-full px-2 py-1.5 bg-white border border-zinc-300 rounded-xs text-xs"
                >
                  <option value="AUTO_ROTATE">Distribuir em Todas</option>
                  {validCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">
                  Preço Mín (R$)
                </label>
                <input
                  type="number"
                  min={29}
                  value={minPrice}
                  onChange={(e) => setMinPrice(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-white border border-zinc-300 rounded-xs font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">
                  Preço Máx (R$)
                </label>
                <input
                  type="number"
                  min={29}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-white border border-zinc-300 rounded-xs font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">
                  Desconto Promo (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={promoPercent}
                  onChange={(e) => setPromoPercent(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-white border border-zinc-300 rounded-xs font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">
                  Custo (% do Cheio)
                </label>
                <input
                  type="number"
                  min={15}
                  max={80}
                  value={costRatioPercent}
                  onChange={(e) => setCostRatioPercent(Number(e.target.value))}
                  className="w-full px-2 py-1.5 bg-white border border-zinc-300 rounded-xs font-mono text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/80">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-1.5 text-zinc-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isTestBatch}
                    onChange={(e) => setIsTestBatch(e.target.checked)}
                    className="rounded-xs"
                  />
                  <span>
                    Marcar como <strong>Lote de Teste</strong> (permite apagar tudo depois com 1 clique)
                  </span>
                </label>

                <div className="flex items-center gap-1.5 text-zinc-700">
                  <span>Estoque/tam (P/M/G):</span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={stockPerSize}
                    onChange={(e) => setStockPerSize(Math.max(1, Number(e.target.value)))}
                    className="w-14 px-1.5 py-0.5 bg-white border border-zinc-300 rounded-xs font-mono text-center"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                {items.length > 0 && (
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={handleRegenerateAll}
                    className="px-2.5 py-1 bg-white hover:bg-zinc-100 border border-zinc-300 text-zinc-800 text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Aplicar Regras na Lista</span>
                  </button>
                )}

                {existingTestBatchCount > 0 && !confirmCleanup && (
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => setConfirmCleanup(true)}
                    className="px-2.5 py-1 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Limpar Lote de Teste ({existingTestBatchCount})</span>
                  </button>
                )}

                {confirmCleanup && (
                  <div className="flex items-center gap-1.5 bg-red-50 border border-red-300 px-2 py-1 rounded-xs text-[11px]">
                    <span className="font-bold text-red-800">Apagar {existingTestBatchCount} de teste?</span>
                    <button
                      type="button"
                      disabled={cleaningUp}
                      onClick={handleCleanupPreviousTests}
                      className="px-2 py-0.5 bg-red-600 text-white font-bold rounded-xs cursor-pointer"
                    >
                      {cleaningUp ? '...' : 'Sim'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCleanup(false)}
                      className="px-2 py-0.5 bg-white border border-zinc-300 text-zinc-700 font-bold rounded-xs cursor-pointer"
                    >
                      Não
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Zona de seleção / arrastar fotos */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (!isImporting && e.dataTransfer.files?.length) {
                buildDraftFromFiles(e.dataTransfer.files);
              }
            }}
            onClick={() => !isImporting && fileInputRef.current?.click()}
            className="border-2 border-dashed border-zinc-300 hover:border-zinc-900 bg-zinc-50/70 hover:bg-zinc-50 rounded-xs p-6 text-center cursor-pointer transition-colors"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  buildDraftFromFiles(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <ImageIcon className="w-8 h-8 text-zinc-400 mx-auto mb-2" />
            <p className="text-xs font-bold text-zinc-900">
              Clique aqui ou arraste suas fotos (pode selecionar todas as 77 de uma vez!)
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">
              JPG, PNG ou WebP · Redimensionadas automaticamente no navegador para manter o servidor super leve.
            </p>
          </div>

          {/* Barra de progresso */}
          {isImporting && (
            <div className="bg-zinc-950 text-white p-3.5 rounded-xs space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400 animate-spin" />
                  {progressText || 'Importando lote...'}
                </span>
                <span className="font-mono font-black text-amber-400">{progressPct}%</span>
              </div>
              <div className="w-full h-2 bg-zinc-800 rounded-xs overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {/* Banner de erro claro se alguma foto falhar */}
          {importErrorBanner && !isImporting && (
            <div className="bg-red-50 border border-red-300 rounded-xs p-3 flex items-center gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>
                <strong>Detalhe do erro:</strong> {importErrorBanner}
              </span>
            </div>
          )}

          {/* Banner de sucesso após finalizar */}
          {completedCount !== null && completedCount > 0 && !isImporting && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xs p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-emerald-900">
                <Check className="w-5 h-5 text-emerald-600 shrink-0" />
                <div>
                  <strong className="block">
                    {completedCount} produto(s) importado(s) com sucesso!
                  </strong>
                  <span className="text-[11px] text-emerald-800">
                    Todas as peças já estão no catálogo e disponíveis no Distribuidor Inteligente do Storyboard da Live.
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onGoToLive();
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase rounded-xs flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Abrir Sala da Live Agora</span>
              </button>
            </div>
          )}

          {/* Prévia editável das fotos selecionadas */}
          {items.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-zinc-800">
                  Prévia do Lote ({items.length} foto{items.length > 1 ? 's' : ''})
                </span>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={handleClearDrafts}
                  className="text-[11px] font-bold text-zinc-500 hover:text-red-600 underline cursor-pointer disabled:opacity-40"
                >
                  Limpar seleção
                </button>
              </div>

              <div className="border border-zinc-200 rounded-xs divide-y divide-zinc-200 max-h-80 overflow-y-auto">
                {items.map((it, idx) => (
                  <div
                    key={it.localId}
                    className={`p-2.5 flex flex-wrap sm:flex-nowrap items-center gap-2.5 text-xs ${
                      it.status === 'done'
                        ? 'bg-emerald-50/50'
                        : it.status === 'error'
                        ? 'bg-red-50/60'
                        : 'bg-white'
                    }`}
                  >
                    <span className="text-[10px] font-mono text-zinc-400 w-6 text-right shrink-0">
                      #{idx + 1}
                    </span>
                    <img
                      src={it.previewUrl}
                      alt={it.name}
                      className="w-10 h-12 object-cover rounded-xs border border-zinc-200 shrink-0"
                    />
                    <input
                      type="text"
                      disabled={isImporting || it.status === 'done'}
                      value={it.name}
                      onChange={(e) => handleUpdateItem(it.localId, { name: e.target.value })}
                      className="flex-1 min-w-[160px] px-2 py-1 border border-zinc-300 rounded-xs text-xs font-semibold"
                    />
                    <select
                      disabled={isImporting || it.status === 'done'}
                      value={it.categoryId}
                      onChange={(e) => handleUpdateItem(it.localId, { categoryId: e.target.value })}
                      className="px-2 py-1 border border-zinc-300 rounded-xs text-[11px] bg-white max-w-[125px]"
                    >
                      {validCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-[10px] text-zinc-500">R$</span>
                      <input
                        type="number"
                        step="0.10"
                        disabled={isImporting || it.status === 'done'}
                        value={it.priceReais}
                        onChange={(e) => {
                          const nextPrice = Number(e.target.value);
                          handleUpdateItem(it.localId, {
                            priceReais: nextPrice,
                            promoPriceReais:
                              promoPercent > 0
                                ? Number((nextPrice * (1 - promoPercent / 100)).toFixed(2))
                                : null,
                            costReais: Number((nextPrice * (costRatioPercent / 100)).toFixed(2)),
                          });
                        }}
                        className="w-20 px-1.5 py-1 border border-zinc-300 rounded-xs font-mono text-xs"
                        title="Preço cheio (R$)"
                      />
                    </div>
                    <span
                      className="text-[10px] font-mono text-zinc-500 w-24 shrink-0 hidden md:inline"
                      title="Preço promocional e custo fictício"
                    >
                      {it.promoPriceReais ? formatBRL(Math.round(it.promoPriceReais * 100)) : 'Sem promo'}
                    </span>

                    <div className="w-16 flex items-center justify-end shrink-0">
                      {it.status === 'done' ? (
                        <span className="px-1.5 py-0.5 bg-emerald-600 text-white text-[10px] font-bold rounded-xs flex items-center gap-0.5">
                          <Check className="w-3 h-3" /> OK
                        </span>
                      ) : it.status === 'error' ? (
                        <span
                          className="text-red-600 flex items-center gap-0.5 text-[10px] font-bold"
                          title={it.errorText}
                        >
                          <AlertCircle className="w-3.5 h-3.5" /> Erro
                        </span>
                      ) : it.status === 'uploading' ? (
                        <span className="text-[10px] font-mono text-amber-600 font-bold">...</span>
                      ) : (
                        <button
                          type="button"
                          disabled={isImporting}
                          onClick={() => handleRemoveItem(it.localId)}
                          className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"
                          title="Remover foto"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <div className="px-5 py-3.5 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-3">
          <span className="text-[11px] text-zinc-600">
            {items.length > 0
              ? `${items.length} foto(s) pronta(s) · Tamanhos P/M/G com ${stockPerSize} un. cada`
              : 'Nenhuma foto selecionada ainda.'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isImporting}
              onClick={onClose}
              className="px-4 py-2 border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 text-xs font-bold rounded-xs cursor-pointer disabled:opacity-40"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={isImporting || items.length === 0}
              onClick={handleStartImport}
              className="px-5 py-2 bg-zinc-950 hover:bg-black text-white text-xs font-black uppercase tracking-wider rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>
                {isImporting
                  ? 'Importando...'
                  : `Importar ${items.length} Produto${items.length === 1 ? '' : 's'}`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
