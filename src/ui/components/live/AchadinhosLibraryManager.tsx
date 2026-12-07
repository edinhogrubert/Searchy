import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  ImageOff,
  Info,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AchadinhoRecord,
  buildAchadinhoDirectLink,
  detectPartnerSourceLabel,
  normalizeAchadinhoCode,
} from '../../../shared/domain/liveHighlight.ts';
import { MediaPickerModal } from '../MediaLibraryView.tsx';
import { AchadinhoStoryCardModal } from './AchadinhoStoryCardModal.tsx';
import { compressImageFileToWebP, formatFileBytes } from '../../utils/imageCompress.ts';

interface AchadinhosLibraryManagerProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  canEdit: boolean;
  storeName?: string;
  origin?: string;
  compactHeader?: boolean;
  onNotify: (text: string, type?: 'success' | 'error') => void;
  onChanged?: () => void;
}

interface AchadinhosMeta {
  nextSuggestedCode: string;
  totalCount: number;
  publishedCount: number;
  totalClicks: number;
  liveClicks: number;
  pageClicks: number;
}

type FetchMetaStatus = 'idle' | 'fetching' | 'prefilled' | 'manual_fallback';

export const AchadinhosLibraryManager: React.FC<AchadinhosLibraryManagerProps> = ({
  authFetch,
  canEdit,
  storeName = 'Searchy',
  origin: originProp,
  compactHeader = false,
  onNotify,
  onChanged,
}) => {
  const origin =
    originProp || (typeof window !== 'undefined' ? window.location.origin : '');

  const [items, setItems] = useState<AchadinhoRecord[]>([]);
  const [meta, setMeta] = useState<AchadinhosMeta>({
    nextSuggestedCode: '001',
    totalCount: 0,
    publishedCount: 0,
    totalClicks: 0,
    liveClicks: 0,
    pageClicks: 0,
  });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'hidden'>('all');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [storyCardItem, setStoryCardItem] = useState<AchadinhoRecord | null>(null);
  const [showMediaPicker, setShowMediaPicker] = useState(false);

  // Estado do formulário (criar / editar)
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [destinationUrl, setDestinationUrl] = useState('');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [priceLabel, setPriceLabel] = useState('');
  const [couponCode, setCouponCode] = useState('');
  const [categoryTag, setCategoryTag] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Extração automática de metadados (OpenGraph) e upload WebP local
  const [fetchMetaStatus, setFetchMetaStatus] = useState<FetchMetaStatus>('idle');
  const [fetchMetaNotice, setFetchMetaNotice] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadAchadinhos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/achadinhos');
      const json = await res.json();
      if (json.success) {
        setItems(json.data || []);
        if (json.meta) {
          setMeta({
            nextSuggestedCode: String(json.meta.nextSuggestedCode || '001'),
            totalCount: Number(json.meta.totalCount || 0),
            publishedCount: Number(json.meta.publishedCount || 0),
            totalClicks: Number(json.meta.totalClicks || 0),
            liveClicks: Number(json.meta.liveClicks || 0),
            pageClicks: Number(json.meta.pageClicks || 0),
          });
        }
      }
    } catch {
      onNotify('Não foi possível carregar a biblioteca de achadinhos.', 'error');
    } finally {
      setLoading(false);
    }
  }, [authFetch, onNotify]);

  useEffect(() => {
    void loadAchadinhos();
  }, [loadAchadinhos]);

  const resetForm = (suggestedCode?: string) => {
    setEditingId(null);
    setDestinationUrl('');
    setCode(suggestedCode ?? meta.nextSuggestedCode);
    setTitle('');
    setSourceLabel('');
    setPriceLabel('');
    setCouponCode('');
    setCategoryTag('');
    setDescription('');
    setImageUrl('');
    setIsPublished(true);
    setIsActive(true);
    setFetchMetaStatus('idle');
    setFetchMetaNotice(null);
  };

  const handleOpenCreate = () => {
    resetForm(meta.nextSuggestedCode);
    setShowForm(true);
  };

  const handleOpenEdit = (item: AchadinhoRecord) => {
    setEditingId(item.id);
    setDestinationUrl(item.destinationUrl);
    setCode(item.code);
    setTitle(item.title);
    setSourceLabel(item.sourceLabel);
    setPriceLabel(item.priceLabel);
    setCouponCode(item.couponCode);
    setCategoryTag(item.categoryTag);
    setDescription(item.description);
    setImageUrl(item.imageUrl);
    setIsPublished(item.isPublished);
    setIsActive(item.isActive);
    setFetchMetaStatus('idle');
    setFetchMetaNotice(null);
    setShowForm(true);
  };

  const duplicateUrlMatch = useMemo(() => {
    const clean = destinationUrl.trim().replace(/\/+$/, '').toLowerCase();
    if (!clean || clean.length < 12) return null;
    return (
      items.find(
        (it) =>
          it.id !== editingId &&
          it.destinationUrl.trim().replace(/\/+$/, '').toLowerCase() === clean
      ) || null
    );
  }, [destinationUrl, items, editingId]);

  const handleDestinationUrlChange = (val: string) => {
    setDestinationUrl(val);
    if (!sourceLabel.trim() && /^https?:\/\//i.test(val.trim())) {
      setSourceLabel(detectPartnerSourceLabel(val.trim()));
    }
  };

  const handleFetchMetadata = async () => {
    const trimmed = destinationUrl.trim();
    if (!trimmed) {
      onNotify('Cole primeiro o link da loja parceira.', 'error');
      return;
    }
    setFetchMetaStatus('fetching');
    setFetchMetaNotice(null);
    try {
      const res = await authFetch('/api/v1/admin/achadinhos/fetch-metadata', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const json = await res.json();
      if (!json.success) {
        setFetchMetaStatus('manual_fallback');
        setFetchMetaNotice(
          json.error?.message ||
            'Não foi possível ler este link automaticamente. Você pode preencher os campos manualmente.'
        );
        return;
      }

      const data = json.data;
      if (data.sourceLabel) setSourceLabel(data.sourceLabel);
      if (data.title && !title.trim()) setTitle(data.title);
      if (data.description && !description.trim()) setDescription(data.description);
      if (data.imageUrl && !imageUrl.trim()) setImageUrl(data.imageUrl);
      if (data.priceLabel && !priceLabel.trim()) setPriceLabel(data.priceLabel);

      if (data.ok) {
        setFetchMetaStatus('prefilled');
        setFetchMetaNotice(
          `Dados puxados de ${data.sourceLabel}. Revise título, preço referencial e foto antes de salvar.`
        );
      } else {
        setFetchMetaStatus('manual_fallback');
        setFetchMetaNotice(
          data.fallbackReason ||
            `Loja identificada (${data.sourceLabel}). Preencha título e foto manualmente.`
        );
      }
    } catch {
      setFetchMetaStatus('manual_fallback');
      setFetchMetaNotice(
        'Falha temporária ao consultar o link. Você pode preencher título e foto manualmente.'
      );
    }
  };

  const handleUploadWebP = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('Selecione um arquivo de imagem (JPG, PNG ou WebP).', 'error');
      return;
    }
    setUploadingImage(true);
    try {
      const compressed = await compressImageFileToWebP(file, {
        maxDimension: 1080,
        quality: 0.82,
      });

      const res = await authFetch('/api/v1/admin/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: (title.trim() || `Achadinho ${code || meta.nextSuggestedCode}`).slice(0, 110),
          dataBase64: compressed.dataBase64,
          folder: 'Geral',
          altText: title.trim() || 'Foto de referência de achadinho',
          tags: ['achadinho'],
          sourceCredits: sourceLabel.trim()
            ? `Achadinho · ${sourceLabel.trim()}`
            : 'Curadoria Achadinhos',
        }),
      });
      const json = await res.json();
      if (!json.success || !json.data?.asset?.url) {
        onNotify(json.error?.message || 'Erro ao enviar imagem comprimida.', 'error');
        return;
      }

      setImageUrl(json.data.asset.url);
      setBrokenImages((prev) => ({ ...prev, preview: false }));
      onNotify(
        `Foto salva em WebP (${formatFileBytes(compressed.originalBytes)} → ${formatFileBytes(
          compressed.compressedBytes
        )}).`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Não foi possível comprimir e enviar a imagem.',
        'error'
      );
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;

    const payload = {
      code: normalizeAchadinhoCode(code),
      title: title.trim(),
      description: description.trim(),
      categoryTag: categoryTag.trim(),
      imageUrl: imageUrl.trim(),
      priceLabel: priceLabel.trim(),
      sourceLabel: sourceLabel.trim(),
      couponCode: couponCode.trim().toUpperCase(),
      destinationType: 'EXTERNAL' as const,
      destinationUrl: destinationUrl.trim(),
      isPublished,
      isActive,
    };

    setSaving(true);
    try {
      const endpoint = editingId
        ? `/api/v1/admin/achadinhos/${editingId}`
        : '/api/v1/admin/achadinhos';
      const method = editingId ? 'PUT' : 'POST';
      const res = await authFetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) {
        onNotify(json.error?.message || 'Erro ao salvar achadinho.', 'error');
        return;
      }

      onNotify(
        editingId
          ? `Achadinho #${json.data.code} atualizado.`
          : `Achadinho #${json.data.code} cadastrado com sucesso!`
      );
      setShowForm(false);
      resetForm();
      await loadAchadinhos();
      onChanged?.();
    } catch {
      onNotify('Erro de conexão ao salvar achadinho.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublished = async (item: AchadinhoRecord) => {
    if (!canEdit) return;
    try {
      const res = await authFetch(`/api/v1/admin/achadinhos/${item.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: !item.isPublished }),
      });
      const json = await res.json();
      if (json.success) {
        onNotify(
          json.data.isPublished
            ? `#${item.code} publicado na página /achadinhos.`
            : `#${item.code} ocultado da página pública.`
        );
        await loadAchadinhos();
        onChanged?.();
      } else {
        onNotify(json.error?.message || 'Não foi possível atualizar a visibilidade.', 'error');
      }
    } catch {
      onNotify('Erro de conexão ao atualizar achadinho.', 'error');
    }
  };

  const handleDelete = async (item: AchadinhoRecord) => {
    if (!canEdit) return;
    try {
      const res = await authFetch(`/api/v1/admin/achadinhos/${item.id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (json.success) {
        setConfirmDeleteId(null);
        onNotify(`Achadinho #${item.code} removido.`);
        await loadAchadinhos();
        onChanged?.();
      } else {
        onNotify(json.error?.message || 'Erro ao remover achadinho.', 'error');
      }
    } catch {
      onNotify('Erro de conexão ao remover achadinho.', 'error');
    }
  };

  const handleCopyDirectLink = (item: AchadinhoRecord) => {
    const url = buildAchadinhoDirectLink(origin, item.code);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(item.id);
    onNotify(`Link direto do #${item.code} copiado!`);
    setTimeout(() => setCopiedId((curr) => (curr === item.id ? null : curr)), 2000);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter === 'published' && (!item.isPublished || !item.isActive)) {
        return false;
      }
      if (statusFilter === 'hidden' && item.isPublished && item.isActive) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.code,
        item.title,
        item.sourceLabel,
        item.categoryTag,
        item.couponCode,
        item.description,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, searchQuery, statusFilter]);

  return (
    <div className="space-y-5">
      {/* Cabeçalho + Resumo numérico limpo */}
      <div className="bg-white border border-zinc-200 rounded-xs p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div>
            <h3
              className={`${
                compactHeader ? 'text-sm' : 'text-base'
              } font-bold text-zinc-950 flex items-center gap-2`}
            >
              <Bookmark className="w-4 h-4 text-[#652D3C]" />
              <span>Biblioteca de Achadinhos (Curadoria de Links Parceiros)</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Cadastre links externos com código curto, gere cards para Stories/WhatsApp sem custo e publique na vitrine /achadinhos.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadAchadinhos()}
              className="px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Atualizar</span>
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={showForm ? () => setShowForm(false) : handleOpenCreate}
                className="px-3.5 py-2 bg-[#171717] hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{showForm ? 'Fechar formulário' : 'Novo achadinho'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Faixa de métricas (tabular-nums, sem poluição visual) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 bg-[#F8F6F1] border border-[#D8CBBB]/70 rounded-xs">
            <span className="text-[11px] text-zinc-500 block">Cadastrados</span>
            <strong className="text-lg font-bold text-zinc-950 font-mono tabular-nums">
              {meta.totalCount}
            </strong>
          </div>
          <div className="p-3 bg-[#F8F6F1] border border-[#D8CBBB]/70 rounded-xs">
            <span className="text-[11px] text-zinc-500 block">Publicados (/achadinhos)</span>
            <strong className="text-lg font-bold text-emerald-800 font-mono tabular-nums">
              {meta.publishedCount}
            </strong>
          </div>
          <div className="p-3 bg-[#F8F6F1] border border-[#D8CBBB]/70 rounded-xs">
            <span className="text-[11px] text-zinc-500 block">Cliques totais</span>
            <strong className="text-lg font-bold text-[#652D3C] font-mono tabular-nums">
              {meta.totalClicks}
            </strong>
          </div>
          <div className="p-3 bg-[#F8F6F1] border border-[#D8CBBB]/70 rounded-xs">
            <span className="text-[11px] text-zinc-500 block">Origem (Live · Página)</span>
            <strong className="text-sm font-bold text-zinc-900 font-mono tabular-nums mt-1 block">
              {meta.liveClicks} live · {meta.pageClicks} pág.
            </strong>
          </div>
        </div>

        {/* Formulário de Cadastro / Edição */}
        {showForm && canEdit && (
          <form
            onSubmit={handleSave}
            className="p-4 bg-[#F8F6F1] border border-[#D8CBBB] rounded-xs space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#D8CBBB]/70">
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                {editingId ? `Editar achadinho #${code}` : 'Cadastrar novo achadinho'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setShowForm(false);
                  resetForm();
                }}
                className="text-xs text-zinc-500 hover:text-zinc-900 underline cursor-pointer"
              >
                Cancelar
              </button>
            </div>

            {/* Passo 1: Colar link + puxar metadados */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-zinc-800">
                Link da loja parceira (Shopee, Amazon, Mercado Livre, etc.) *
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="url"
                    required
                    value={destinationUrl}
                    onChange={(e) => handleDestinationUrlChange(e.target.value)}
                    placeholder="https://shopee.com.br/... ou https://amzn.to/..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-zinc-300 rounded-xs font-mono focus:outline-none focus:border-zinc-900"
                  />
                </div>
                <button
                  type="button"
                  disabled={fetchMetaStatus === 'fetching' || !destinationUrl.trim()}
                  onClick={() => void handleFetchMetadata()}
                  className="px-3.5 py-2 bg-[#652D3C] hover:bg-[#522330] text-white text-xs font-semibold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {fetchMetaStatus === 'fetching' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {fetchMetaStatus === 'fetching' ? 'Lendo link...' : 'Puxar dados do link'}
                  </span>
                </button>
              </div>
              {duplicateUrlMatch && (
                <div className="p-2.5 rounded-xs text-xs flex items-start gap-2 border bg-amber-50 border-amber-200 text-amber-900">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Atenção: este link já está cadastrado no achadinho{' '}
                    <strong className="font-mono">#{duplicateUrlMatch.code}</strong> (
                    {duplicateUrlMatch.title}). Você ainda pode salvar se desejar um código separado.
                  </span>
                </div>
              )}
              {fetchMetaNotice && (
                <div
                  className={`p-2.5 rounded-xs text-xs flex items-start gap-2 border ${
                    fetchMetaStatus === 'prefilled'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{fetchMetaNotice}</span>
                </div>
              )}
            </div>

            {/* Passo 2: Campos principais */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-zinc-800 mb-1">Código *</label>
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(normalizeAchadinhoCode(e.target.value))}
                  placeholder={meta.nextSuggestedCode}
                  maxLength={24}
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono font-bold uppercase tabular-nums"
                />
              </div>

              <div className="sm:col-span-6">
                <label className="block font-semibold text-zinc-800 mb-1">
                  Título do achadinho *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  placeholder="Ex: Bolsa Estruturada Minimalista Caramelo"
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block font-semibold text-zinc-800 mb-1">
                  Loja parceira (exibida ao cliente) *
                </label>
                <input
                  type="text"
                  value={sourceLabel}
                  onChange={(e) => setSourceLabel(e.target.value)}
                  maxLength={64}
                  placeholder="Ex: Shopee, Amazon, Mercado Livre"
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-zinc-800 mb-1">
                  Preço ref. (opcional)
                </label>
                <input
                  type="text"
                  value={priceLabel}
                  onChange={(e) => setPriceLabel(e.target.value)}
                  maxLength={48}
                  placeholder="Ex: R$ 89,90"
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-zinc-800 mb-1">
                  Cupom (opcional)
                </label>
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                  maxLength={40}
                  placeholder="Ex: SEARCHY10"
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs font-mono uppercase"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block font-semibold text-zinc-800 mb-1">
                  Categoria / Tag (opcional)
                </label>
                <input
                  type="text"
                  value={categoryTag}
                  onChange={(e) => setCategoryTag(e.target.value)}
                  maxLength={48}
                  placeholder="Ex: Acessórios, Casa, Beleza"
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="sm:col-span-3 flex items-end gap-4 pb-1.5">
                <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-zinc-800">
                  <input
                    type="checkbox"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                    className="accent-[#171717] w-4 h-4 cursor-pointer"
                  />
                  <span>Publicar em /achadinhos</span>
                </label>
              </div>

              <div className="sm:col-span-12">
                <label className="block font-semibold text-zinc-800 mb-1">
                  Observação / dica curta (opcional)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={400}
                  placeholder="Ex: Ótimo acabamento, mostramos no minuto 14 da live de terça."
                  className="w-full px-2.5 py-2 bg-white border border-zinc-300 rounded-xs"
                />
              </div>
            </div>

            {/* Passo 3: Imagem com WebP local + Biblioteca de Mídia */}
            <div className="p-3 bg-white border border-zinc-200 rounded-xs flex flex-col sm:flex-row items-start gap-3.5">
              <div className="w-20 h-24 rounded-xs border border-zinc-200 bg-zinc-50 overflow-hidden shrink-0 flex items-center justify-center">
                {imageUrl && !brokenImages.preview ? (
                  <img
                    src={imageUrl}
                    alt={title || 'Prévia do achadinho'}
                    referrerPolicy="no-referrer"
                    onError={() => setBrokenImages((prev) => ({ ...prev, preview: true }))}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageOff className="w-5 h-5 text-zinc-400" />
                )}
              </div>

              <div className="flex-1 w-full space-y-2 text-xs">
                <label className="block font-semibold text-zinc-800">
                  Foto de referência (WebP local recomendado para funcionar nos Stories)
                </label>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => {
                    setImageUrl(e.target.value);
                    setBrokenImages((prev) => ({ ...prev, preview: false }));
                  }}
                  placeholder="URL da imagem ou envie/escolha abaixo..."
                  className="w-full px-2.5 py-1.5 bg-zinc-50 border border-zinc-300 rounded-xs font-mono text-[11px]"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleUploadWebP}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-[11px] font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    {uploadingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{uploadingImage ? 'Comprimindo WebP...' : 'Enviar foto (WebP leve)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMediaPicker(true)}
                    className="px-3 py-1.5 bg-white hover:bg-zinc-100 text-zinc-800 border border-zinc-300 text-[11px] font-semibold rounded-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Biblioteca de Mídia</span>
                  </button>
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="px-2 py-1.5 text-[11px] text-zinc-500 hover:text-red-600 cursor-pointer"
                    >
                      Remover foto
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px] text-zinc-500">
                Conformidade BR: Achadinhos nunca entram na sacola ou checkout da loja e sempre exibem origem externa clara.
              </p>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-[#171717] hover:bg-zinc-800 text-white text-xs font-semibold rounded-xs cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {saving
                  ? 'Salvando...'
                  : editingId
                    ? 'Salvar alterações'
                    : 'Cadastrar achadinho'}
              </button>
            </div>
          </form>
        )}

        {/* Barra de busca e filtro segmentado */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="inline-flex border border-zinc-300 rounded-xs overflow-hidden bg-zinc-50 text-xs self-start">
            {(
              [
                { key: 'all', label: `Todos (${items.length})` },
                { key: 'published', label: `Publicados (${meta.publishedCount})` },
                { key: 'hidden', label: `Ocultos (${Math.max(0, items.length - meta.publishedCount)})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-3 py-1.5 font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  statusFilter === tab.key
                    ? 'bg-[#171717] text-white'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por código, título ou loja..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-300 rounded-xs bg-white"
            />
          </div>
        </div>

        {/* Lista de Achadinhos */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-44 bg-zinc-100 animate-pulse rounded-xs border border-zinc-200"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-8 text-center border border-dashed border-zinc-300 rounded-xs bg-zinc-50/60 space-y-2">
            <p className="text-sm font-semibold text-zinc-800">
              {items.length === 0
                ? 'Nenhum achadinho cadastrado ainda'
                : 'Nenhum achadinho corresponde ao filtro atual'}
            </p>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              {items.length === 0
                ? 'Clique em "Novo achadinho" para colar o primeiro link parceiro, gerar o código curto e criar seu card para Stories/WhatsApp.'
                : 'Limpe a busca ou alterne o filtro acima para visualizar outros achadinhos.'}
            </p>
            {items.length === 0 && canEdit && !showForm && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-2 px-4 py-2 bg-[#171717] text-white text-xs font-semibold rounded-xs cursor-pointer"
              >
                Cadastrar primeiro achadinho
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredItems.map((item) => {
              const isBroken = brokenImages[item.id];
              const isConfirmingDelete = confirmDeleteId === item.id;
              return (
                <div
                  key={item.id}
                  className={`border rounded-xs p-3.5 bg-white flex flex-col justify-between gap-3 transition-colors ${
                    item.isPublished && item.isActive
                      ? 'border-zinc-200 hover:border-zinc-400'
                      : 'border-zinc-200 bg-zinc-50/80 opacity-85'
                  }`}
                >
                  <div className="flex gap-3">
                    <div className="w-20 h-24 rounded-xs border border-zinc-200 bg-[#F8F6F1] overflow-hidden shrink-0 flex items-center justify-center">
                      {item.imageUrl && !isBroken ? (
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenImages((prev) => ({ ...prev, [item.id]: true }))
                          }
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center text-zinc-400 p-2 text-center">
                          <ImageOff className="w-5 h-5" />
                          <span className="text-[10px] font-mono mt-1">#{item.code}</span>
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      {/* Metadados limpos separados por · (zero pill clutter) */}
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500">
                        <span className="font-mono font-bold text-[#652D3C] tabular-nums">
                          #{item.code}
                        </span>
                        <span className="truncate">
                          {item.sourceLabel}
                          {item.categoryTag ? ` · ${item.categoryTag}` : ''}
                        </span>
                      </div>

                      <h4 className="text-xs font-bold text-zinc-950 line-clamp-2 leading-snug">
                        {item.title}
                      </h4>

                      <div className="text-[11px] text-zinc-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                        {item.priceLabel && (
                          <span className="font-mono font-semibold text-zinc-900">
                            Ref. {item.priceLabel}
                          </span>
                        )}
                        {item.couponCode && (
                          <span className="font-mono text-[#652D3C]">
                            Cupom {item.couponCode}
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-zinc-500 pt-0.5 tabular-nums">
                        <span>{item.isPublished ? 'Publicado' : 'Oculto'}</span>
                        {' · '}
                        <span>{item.clickCount} clique(s)</span>
                        {item.liveClickCount > 0 && (
                          <span> ({item.liveClickCount} live)</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Ações */}
                  <div className="pt-2.5 border-t border-zinc-100 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStoryCardItem(item)}
                        className="px-2.5 py-1.5 bg-[#F8F6F1] hover:bg-[#EDE6DB] text-zinc-900 border border-[#D8CBBB] text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Gerar card vertical para Stories e WhatsApp"
                      >
                        <Share2 className="w-3 h-3 text-[#652D3C]" />
                        <span>Card Stories</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopyDirectLink(item)}
                        className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 border border-zinc-200 text-[11px] font-semibold rounded-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        title="Copiar link direto para /achadinhos?achadinho=CODIGO"
                      >
                        {copiedId === item.id ? (
                          <Check className="w-3 h-3 text-emerald-700" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>Link</span>
                      </button>

                      <a
                        href={item.destinationUrl}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="p-1.5 bg-white hover:bg-zinc-100 text-zinc-600 border border-zinc-200 rounded-xs"
                        title={`Abrir link externo na ${item.sourceLabel}`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDelete(item)}
                              className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-[11px] font-semibold rounded-xs cursor-pointer whitespace-nowrap"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleTogglePublished(item)}
                              className="p-1.5 bg-white hover:bg-zinc-100 text-zinc-600 border border-zinc-200 rounded-xs cursor-pointer"
                              title={
                                item.isPublished
                                  ? 'Ocultar da página /achadinhos'
                                  : 'Publicar na página /achadinhos'
                              }
                            >
                              {item.isPublished ? (
                                <Eye className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              className="p-1.5 bg-white hover:bg-zinc-100 text-zinc-600 border border-zinc-200 rounded-xs cursor-pointer"
                              title="Editar achadinho"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="p-1.5 bg-white hover:bg-red-50 text-zinc-400 hover:text-red-600 border border-zinc-200 rounded-xs cursor-pointer"
                              title="Excluir achadinho"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal Biblioteca de Mídia */}
      <MediaPickerModal
        isOpen={showMediaPicker}
        onClose={() => setShowMediaPicker(false)}
        authFetch={authFetch}
        onSelect={(asset) => {
          setImageUrl(asset.url);
          setBrokenImages((prev) => ({ ...prev, preview: false }));
          onNotify(`Imagem "${asset.title}" selecionada da Biblioteca.`);
        }}
      />

      {/* Modal Gerador Local de Card Stories/WhatsApp */}
      <AchadinhoStoryCardModal
        achadinho={storyCardItem}
        storeName={storeName}
        origin={origin}
        onClose={() => setStoryCardItem(null)}
        onNotify={onNotify}
      />
    </div>
  );
};
