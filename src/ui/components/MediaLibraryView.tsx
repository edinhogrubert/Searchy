import React, { useEffect, useState, useRef } from 'react';
import {
  Image as ImageIcon,
  Upload,
  Link2,
  Search,
  Trash2,
  Check,
  X,
  FolderOpen,
  Sparkles,
  Crosshair,
  AlertTriangle,
} from 'lucide-react';
import { BoutiqueImage } from './BoutiqueImage.tsx';

export type MediaFolder = 'Alfaiataria' | 'Lookbook' | 'Banners' | 'Tecidos' | 'Geral';

export interface MediaAssetItem {
  id: string;
  title: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  folder: MediaFolder;
  tags: string[];
  altText: string;
  focalPoint: { x: number; y: number };
  sourceCredits: string;
  usageCount?: number;
  createdAt: string;
}

const FOLDERS: ('all' | MediaFolder)[] = [
  'all',
  'Alfaiataria',
  'Lookbook',
  'Banners',
  'Tecidos',
  'Geral',
];

interface MediaLibraryViewProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  canEdit: boolean;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

export const MediaLibraryView: React.FC<MediaLibraryViewProps> = ({
  authFetch,
  canEdit,
  onNotify,
}) => {
  const [assets, setAssets] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [folder, setFolder] = useState<'all' | MediaFolder>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAsset, setSelectedAsset] = useState<MediaAssetItem | null>(null);

  const [uploadMode, setUploadMode] = useState<'none' | 'file' | 'url'>('none');
  const [newTitle, setNewTitle] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newFolder, setNewFolder] = useState<MediaFolder>('Geral');
  const [newAlt, setNewAlt] = useState('');
  const [newTags, setNewTags] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editDraft, setEditDraft] = useState<{
    title: string;
    folder: MediaFolder;
    altText: string;
    tagsText: string;
    sourceCredits: string;
    focalPoint: { x: number; y: number };
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchMedia = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/media');
      const data = await res.json();
      if (data.success) {
        setAssets(data.data || []);
      }
    } catch {
      onNotify('Erro ao carregar Biblioteca de Mídias.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMedia();
  }, []);

  useEffect(() => {
    if (selectedAsset) {
      setEditDraft({
        title: selectedAsset.title,
        folder: selectedAsset.folder,
        altText: selectedAsset.altText || '',
        tagsText: (selectedAsset.tags || []).join(', '),
        sourceCredits: selectedAsset.sourceCredits || '',
        focalPoint: selectedAsset.focalPoint || { x: 50, y: 35 },
      });
    } else {
      setEditDraft(null);
    }
  }, [selectedAsset?.id]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify('O arquivo excede o limite de 5 MB.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Falha ao ler arquivo.'));
        reader.readAsDataURL(file);
      });

      const title =
        newTitle.trim() || file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Imagem Searchy';
      const tags = newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await authFetch('/api/v1/admin/media/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          dataBase64: base64,
          folder: newFolder,
          altText: newAlt.trim() || title,
          tags,
        }),
      });
      const json = await res.json();
      if (json.success) {
        onNotify(
          json.data?.duplicate
            ? 'Arquivo idêntico já existia na biblioteca — versão existente reutilizada.'
            : 'Imagem salva na Biblioteca Central com sucesso!'
        );
        setUploadMode('none');
        setNewTitle('');
        setNewAlt('');
        setNewTags('');
        await fetchMedia();
      } else {
        onNotify(json.error?.message || 'Erro no upload.', 'error');
      }
    } catch {
      onNotify('Erro ao enviar arquivo de imagem.', 'error');
    } finally {
      setSubmitting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRegisterUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newUrl.trim()) return;
    setSubmitting(true);
    try {
      const tags = newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await authFetch('/api/v1/admin/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          url: newUrl.trim(),
          folder: newFolder,
          altText: newAlt.trim() || newTitle.trim(),
          tags,
        }),
      });
      const json = await res.json();
      if (json.success) {
        onNotify(
          json.data?.duplicate
            ? 'Esta URL já estava cadastrada no acervo.'
            : 'Mídia registrada na biblioteca!'
        );
        setUploadMode('none');
        setNewTitle('');
        setNewUrl('');
        setNewAlt('');
        setNewTags('');
        await fetchMedia();
      } else {
        onNotify(json.error?.message || 'URL inválida.', 'error');
      }
    } catch {
      onNotify('Erro ao registrar URL.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset || !editDraft) return;
    setSubmitting(true);
    try {
      const tags = editDraft.tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await authFetch(`/api/v1/admin/media/${selectedAsset.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editDraft.title.trim(),
          folder: editDraft.folder,
          altText: editDraft.altText.trim(),
          tags,
          sourceCredits: editDraft.sourceCredits.trim(),
          focalPoint: editDraft.focalPoint,
        }),
      });
      const json = await res.json();
      if (json.success) {
        onNotify('Metadados e ponto focal atualizados.');
        setSelectedAsset(json.data);
        await fetchMedia();
      } else {
        onNotify(json.error?.message || 'Erro ao atualizar.', 'error');
      }
    } catch {
      onNotify('Erro ao salvar metadados.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAsset = async (asset: MediaAssetItem) => {
    try {
      const res = await authFetch(`/api/v1/admin/media/${asset.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        onNotify('Mídia removida do acervo.');
        if (selectedAsset?.id === asset.id) setSelectedAsset(null);
        await fetchMedia();
      } else {
        onNotify(json.error?.message || 'Não foi possível excluir mídia.', 'error');
      }
    } catch {
      onNotify('Erro ao excluir mídia.', 'error');
    }
  };

  const visibleAssets = assets.filter((a) => {
    const matchesFolder = folder === 'all' || a.folder === folder;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      a.title.toLowerCase().includes(q) ||
      a.altText.toLowerCase().includes(q) ||
      (a.tags || []).some((t) => t.toLowerCase().includes(q));
    return matchesFolder && matchesQuery;
  });

  return (
    <div className="space-y-5">
      <div className="bg-white border border-zinc-200 rounded-xs p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div>
          <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-[#A58B64]" />
            <span>Biblioteca Central de Mídias</span>
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Acervo único com deduplicação SHA-256, ponto focal, texto alternativo (SEO) e trava contra remoção em uso.
          </p>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUploadMode(uploadMode === 'file' ? 'none' : 'file')}
              className="px-3.5 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1.5 hover:bg-black cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Enviar Arquivo Local</span>
            </button>
            <button
              type="button"
              onClick={() => setUploadMode(uploadMode === 'url' ? 'none' : 'url')}
              className="px-3.5 py-2 border border-zinc-300 bg-white text-zinc-900 text-xs font-bold rounded-xs flex items-center gap-1.5 hover:border-zinc-900 cursor-pointer whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Registrar URL</span>
            </button>
          </div>
        )}
      </div>

      {uploadMode !== 'none' && canEdit && (
        <div className="bg-[#FFFDF9] border border-zinc-300 rounded-xs p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
              {uploadMode === 'file' ? 'Upload Local (JPG, PNG, WebP até 5 MB)' : 'Cadastrar Imagem por URL HTTPS'}
            </h3>
            <button
              type="button"
              onClick={() => setUploadMode('none')}
              className="text-zinc-500 hover:text-zinc-900 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleRegisterUrl} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-bold text-zinc-700 mb-1">Título *</label>
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex: Blazer Linho Camel"
                className="w-full p-2 border border-zinc-300 rounded-xs bg-white"
              />
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">Pasta</label>
              <select
                value={newFolder}
                onChange={(e) => setNewFolder(e.target.value as MediaFolder)}
                className="w-full p-2 border border-zinc-300 rounded-xs bg-white font-semibold"
              >
                {FOLDERS.filter((f) => f !== 'all').map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">Texto Alternativo (SEO)</label>
              <input
                type="text"
                value={newAlt}
                onChange={(e) => setNewAlt(e.target.value)}
                placeholder="Descrição acessível da foto"
                className="w-full p-2 border border-zinc-300 rounded-xs bg-white"
              />
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">Tags (separadas por vírgula)</label>
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="linho, lookbook, camel"
                className="w-full p-2 border border-zinc-300 rounded-xs bg-white"
              />
            </div>

            {uploadMode === 'url' ? (
              <div className="sm:col-span-2 lg:col-span-4 flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  type="url"
                  required
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                  placeholder="https://seu-acervo.com.br/editorial.jpg"
                  className="flex-1 p-2 border border-zinc-300 rounded-xs bg-white font-mono text-[11px]"
                />
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 bg-zinc-950 text-white font-bold rounded-xs hover:bg-black cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Salvando...' : 'Adicionar ao Acervo'}
                </button>
              </div>
            ) : (
              <div className="sm:col-span-2 lg:col-span-4 flex items-center gap-3 pt-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleFileUpload}
                  disabled={submitting}
                  className="text-xs file:mr-3 file:py-2 file:px-4 file:rounded-xs file:border-0 file:bg-zinc-950 file:text-white file:text-xs file:font-bold hover:file:bg-black cursor-pointer"
                />
                {submitting && <span className="text-xs text-zinc-500">Validando e gravando...</span>}
              </div>
            )}
          </form>
        </div>
      )}

      <div className="bg-white border border-zinc-200 rounded-xs p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {FOLDERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFolder(f)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-xs whitespace-nowrap cursor-pointer transition-colors ${
                folder === f
                  ? 'bg-zinc-950 text-white'
                  : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-950'
              }`}
            >
              {f === 'all' ? `Todas (${assets.length})` : f}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar título, tag ou alt..."
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-300 rounded-xs focus:outline-none focus:border-zinc-950"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={selectedAsset ? 'lg:col-span-8' : 'lg:col-span-12'}>
          {loading ? (
            <div className="bg-white border border-zinc-200 rounded-xs p-12 text-center text-xs text-zinc-500">
              Carregando biblioteca de mídias...
            </div>
          ) : visibleAssets.length === 0 ? (
            <div className="bg-white border border-zinc-200 rounded-xs p-12 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-zinc-300 mx-auto" />
              <p className="text-xs font-semibold text-zinc-700">Nenhuma imagem encontrada nesta pasta.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {visibleAssets.map((asset) => {
                const isSelected = selectedAsset?.id === asset.id;
                return (
                  <div
                    key={asset.id}
                    onClick={() => setSelectedAsset(asset)}
                    className={`bg-white border rounded-xs overflow-hidden cursor-pointer transition-all group ${
                      isSelected
                        ? 'border-zinc-950 ring-2 ring-zinc-950/20'
                        : 'border-zinc-200 hover:border-zinc-400'
                    }`}
                  >
                    <div className="aspect-[4/5] bg-[#EDE6DB] overflow-hidden relative">
                      <BoutiqueImage
                        src={asset.url}
                        alt={asset.altText || asset.title}
                        fallbackLabel={asset.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2.5 space-y-1">
                      <p className="text-xs font-bold text-zinc-900 truncate">{asset.title}</p>
                      <p className="text-[11px] text-zinc-500 tabular-nums truncate">
                        {asset.folder} · {asset.usageCount ?? 0} {(asset.usageCount ?? 0) === 1 ? 'uso' : 'usos'}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {selectedAsset && editDraft && (
          <aside className="lg:col-span-4 bg-white border border-zinc-200 rounded-xs p-4 space-y-4 shadow-xs lg:sticky lg:top-24">
            <div className="flex items-center justify-between pb-2 border-b border-zinc-200">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                Detalhes do Ativo
              </span>
              <button
                type="button"
                onClick={() => setSelectedAsset(null)}
                className="text-zinc-400 hover:text-zinc-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <span className="block text-[11px] font-semibold text-zinc-600 mb-1 flex items-center gap-1">
                <Crosshair className="w-3.5 h-3.5 text-[#652D3C]" />
                <span>Clique na imagem para definir o Ponto Focal ({editDraft.focalPoint.x}% / {editDraft.focalPoint.y}%)</span>
              </span>
              <div
                onClick={(e) => {
                  if (!canEdit) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
                  const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
                  setEditDraft({
                    ...editDraft,
                    focalPoint: {
                      x: Math.max(0, Math.min(100, x)),
                      y: Math.max(0, Math.min(100, y)),
                    },
                  });
                }}
                className="relative aspect-[4/3] bg-[#EDE6DB] rounded-xs overflow-hidden border border-zinc-300 cursor-crosshair"
              >
                <BoutiqueImage
                  src={selectedAsset.url}
                  alt={selectedAsset.altText}
                  className="w-full h-full object-cover"
                />
                <div
                  style={{
                    left: `${editDraft.focalPoint.x}%`,
                    top: `${editDraft.focalPoint.y}%`,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-white bg-[#652D3C]/90 shadow-md pointer-events-none"
                />
              </div>
            </div>

            <form onSubmit={handleSaveMetadata} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-zinc-700 mb-1">Título</label>
                <input
                  type="text"
                  value={editDraft.title}
                  onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                  disabled={!canEdit}
                  className="w-full p-2 border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-zinc-700 mb-1">Pasta</label>
                  <select
                    value={editDraft.folder}
                    onChange={(e) => setEditDraft({ ...editDraft, folder: e.target.value as MediaFolder })}
                    disabled={!canEdit}
                    className="w-full p-2 border border-zinc-300 rounded-xs bg-white"
                  >
                    {FOLDERS.filter((f) => f !== 'all').map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-zinc-700 mb-1">Créditos</label>
                  <input
                    type="text"
                    value={editDraft.sourceCredits}
                    onChange={(e) => setEditDraft({ ...editDraft, sourceCredits: e.target.value })}
                    disabled={!canEdit}
                    className="w-full p-2 border border-zinc-300 rounded-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-zinc-700 mb-1">Texto Alternativo (Alt / Acessibilidade)</label>
                <input
                  type="text"
                  value={editDraft.altText}
                  onChange={(e) => setEditDraft({ ...editDraft, altText: e.target.value })}
                  disabled={!canEdit}
                  className="w-full p-2 border border-zinc-300 rounded-xs"
                />
              </div>

              <div>
                <label className="block font-bold text-zinc-700 mb-1">Tags</label>
                <input
                  type="text"
                  value={editDraft.tagsText}
                  onChange={(e) => setEditDraft({ ...editDraft, tagsText: e.target.value })}
                  disabled={!canEdit}
                  className="w-full p-2 border border-zinc-300 rounded-xs"
                />
              </div>

              <div className="p-2 bg-zinc-50 border border-zinc-200 rounded-xs font-mono text-[10px] text-zinc-500 break-all">
                {selectedAsset.url}
              </div>

              {canEdit && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                  <button
                    type="button"
                    onClick={() => handleDeleteAsset(selectedAsset)}
                    className="px-3 py-2 text-red-600 hover:bg-red-50 border border-red-200 rounded-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 bg-zinc-950 text-white rounded-xs font-bold hover:bg-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Salvar Metadados</span>
                  </button>
                </div>
              )}

              {(selectedAsset.usageCount ?? 0) > 0 && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-2 rounded-xs flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>
                    Em uso em {selectedAsset.usageCount} local(is) da loja. A exclusão é bloqueada pelo servidor enquanto referenciada.
                  </span>
                </p>
              )}
            </form>
          </aside>
        )}
      </div>
    </div>
  );
};

interface MediaPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (asset: MediaAssetItem) => void;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

export const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  authFetch,
}) => {
  const [assets, setAssets] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [folder, setFolder] = useState<'all' | MediaFolder>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    authFetch('/api/v1/admin/media')
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setAssets(json.data || []);
      })
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const filtered = assets.filter((a) => {
    const matchesFolder = folder === 'all' || a.folder === folder;
    const q = searchQuery.trim().toLowerCase();
    const matchesQ =
      !q ||
      a.title.toLowerCase().includes(q) ||
      a.altText.toLowerCase().includes(q) ||
      (a.tags || []).some((t) => t.toLowerCase().includes(q));
    return matchesFolder && matchesQ;
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div className="bg-white border border-zinc-300 rounded-xs w-full max-w-4xl max-h-[85vh] flex flex-col shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-zinc-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#A58B64]" />
            <span className="text-xs font-bold uppercase tracking-wider">
              Selecionar Mídia da Biblioteca Searchy
            </span>
          </div>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 border-b border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-zinc-50">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {FOLDERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFolder(f)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-xs whitespace-nowrap cursor-pointer ${
                  folder === f
                    ? 'bg-zinc-950 text-white'
                    : 'bg-white border border-zinc-200 text-zinc-600 hover:text-zinc-950'
                }`}
              >
                {f === 'all' ? 'Todas' : f}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filtrar imagem..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-zinc-300 rounded-xs bg-white"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <div className="py-12 text-center text-xs text-zinc-500">Carregando acervo...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-500">
              Nenhuma mídia encontrada para este filtro.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {filtered.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    onSelect(asset);
                    onClose();
                  }}
                  className="text-left border border-zinc-200 hover:border-zinc-950 rounded-xs overflow-hidden bg-white group cursor-pointer transition-all"
                >
                  <div className="aspect-[4/5] bg-[#EDE6DB] overflow-hidden">
                    <BoutiqueImage
                      src={asset.url}
                      alt={asset.altText || asset.title}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform"
                    />
                  </div>
                  <div className="p-2">
                    <p className="text-xs font-bold text-zinc-900 truncate">{asset.title}</p>
                    <span className="text-[10px] text-zinc-500">{asset.folder}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
