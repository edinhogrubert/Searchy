import React, { useEffect, useState } from 'react';
import {
  Camera,
  Plus,
  Edit3,
  Trash2,
  Check,
  X,
  MapPin,
  Image as ImageIcon,
  ArrowLeft,
  Calendar,
} from 'lucide-react';
import { BoutiqueImage } from './BoutiqueImage.tsx';
import { MediaPickerModal } from './MediaLibraryView.tsx';
import { formatBRL } from '../../shared/domain/money.ts';

interface HotspotDraft {
  id: string;
  productId: string;
  xPercent: number;
  yPercent: number;
  label?: string;
}

interface LookbookPostDraft {
  id?: string;
  title: string;
  slug?: string;
  subtitle: string;
  collectionTag: string;
  coverImageUrl: string;
  videoUrl: string;
  status: 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';
  scheduledFor: string | null;
  hotspots: HotspotDraft[];
}

interface LookbookManagerViewProps {
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  products: any[];
  canEdit: boolean;
  onNotify: (text: string, type?: 'success' | 'error') => void;
  onLookbookChanged?: () => void;
}

const STATUS_LABELS: Record<LookbookPostDraft['status'], string> = {
  PUBLISHED: 'Publicado',
  SCHEDULED: 'Agendado',
  DRAFT: 'Rascunho',
  ARCHIVED: 'Arquivado',
};

export const LookbookManagerView: React.FC<LookbookManagerViewProps> = ({
  authFetch,
  products,
  canEdit,
  onNotify,
  onLookbookChanged,
}) => {
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<LookbookPostDraft | null>(null);
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadPosts = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/v1/admin/lookbook');
      const json = await res.json();
      if (json.success) setPosts(json.data || []);
    } catch {
      onNotify('Erro ao carregar editoriais do Lookbook.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPosts();
  }, []);

  const handleNewPost = () => {
    const defaultProdId = products[0]?.id || 'prod-1';
    const firstPin: HotspotDraft = {
      id: `hs-${Date.now()}`,
      productId: defaultProdId,
      xPercent: 50,
      yPercent: 45,
      label: products[0]?.name || 'Peça do Look',
    };
    setEditing({
      title: '',
      subtitle: '',
      collectionTag: 'Searchy Editorial',
      coverImageUrl:
        'https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?auto=format&fit=crop&w=1000&q=85',
      videoUrl: '',
      status: 'PUBLISHED',
      scheduledFor: null,
      hotspots: [firstPin],
    });
    setActiveHotspotId(firstPin.id);
  };

  const handleEditPost = (post: any) => {
    const hs: HotspotDraft[] = (post.hotspots || []).map((h: any) => ({
      id: h.id,
      productId: h.productId,
      xPercent: h.xPercent,
      yPercent: h.yPercent,
      label: h.label || '',
    }));
    setEditing({
      id: post.id,
      title: post.title,
      slug: post.slug,
      subtitle: post.subtitle || '',
      collectionTag: post.collectionTag || 'Searchy Editorial',
      coverImageUrl: post.coverImageUrl,
      videoUrl: post.videoUrl || '',
      status: post.status,
      scheduledFor: post.scheduledFor
        ? new Date(post.scheduledFor).toISOString().slice(0, 16)
        : null,
      hotspots: hs,
    });
    setActiveHotspotId(hs[0]?.id || null);
  };

  const handleImageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!editing || !canEdit) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPercent = Math.max(4, Math.min(96, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
    const yPercent = Math.max(4, Math.min(96, Math.round(((e.clientY - rect.top) / rect.height) * 100)));

    if (activeHotspotId) {
      setEditing({
        ...editing,
        hotspots: editing.hotspots.map((h) =>
          h.id === activeHotspotId ? { ...h, xPercent, yPercent } : h
        ),
      });
    } else {
      const defaultProd = products[0];
      const newPin: HotspotDraft = {
        id: `hs-${Date.now()}`,
        productId: defaultProd?.id || 'prod-1',
        xPercent,
        yPercent,
        label: defaultProd?.name || 'Peça marcada',
      };
      setEditing({
        ...editing,
        hotspots: [...editing.hotspots, newPin],
      });
      setActiveHotspotId(newPin.id);
    }
  };

  const handleAddHotspot = () => {
    if (!editing) return;
    const defaultProd = products[0];
    const newPin: HotspotDraft = {
      id: `hs-${Date.now()}`,
      productId: defaultProd?.id || 'prod-1',
      xPercent: 50,
      yPercent: 50,
      label: defaultProd?.name || 'Nova Peça',
    };
    setEditing({
      ...editing,
      hotspots: [...editing.hotspots, newPin],
    });
    setActiveHotspotId(newPin.id);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const isNew = !editing.id;
      const url = isNew ? '/api/v1/admin/lookbook' : `/api/v1/admin/lookbook/${editing.id}`;
      const method = isNew ? 'POST' : 'PUT';

      const payload = {
        ...editing,
        scheduledFor:
          editing.status === 'SCHEDULED' && editing.scheduledFor
            ? new Date(editing.scheduledFor).toISOString()
            : null,
      };

      const res = await authFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        onNotify(isNew ? 'Lookbook criado e salvo!' : 'Editorial do Lookbook atualizado!');
        setEditing(null);
        await loadPosts();
        if (onLookbookChanged) onLookbookChanged();
      } else {
        onNotify(json.error?.message || 'Erro ao salvar Lookbook.', 'error');
      }
    } catch {
      onNotify('Erro ao salvar Lookbook.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: LookbookPostDraft['status']) => {
    try {
      const res = await authFetch(`/api/v1/admin/lookbook/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const json = await res.json();
      if (json.success) {
        onNotify(`Status alterado para ${STATUS_LABELS[status]}.`);
        await loadPosts();
        if (onLookbookChanged) onLookbookChanged();
      }
    } catch {
      onNotify('Erro ao alterar status.', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await authFetch(`/api/v1/admin/lookbook/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        onNotify('Editorial removido.');
        await loadPosts();
        if (onLookbookChanged) onLookbookChanged();
      }
    } catch {
      onNotify('Erro ao excluir editorial.', 'error');
    }
  };

  if (editing) {
    return (
      <div className="bg-white border border-zinc-200 rounded-xs p-5 space-y-5 shadow-xs">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-200">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="p-1.5 text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded-xs flex items-center gap-1 text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar ao Lookbook</span>
            </button>
            <span className="text-zinc-300">/</span>
            <h2 className="text-sm font-bold text-zinc-900">
              {editing.id ? `Editar Editorial: ${editing.title}` : 'Novo Editorial Interativo'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setEditing(null)}
            className="text-xs text-zinc-500 hover:text-zinc-900 cursor-pointer"
          >
            Cancelar
          </button>
        </div>

        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#652D3C]" />
                <span>
                  {activeHotspotId
                    ? 'Clique na foto para reposicionar o pino selecionado'
                    : 'Clique na foto para adicionar uma nova marcação'}
                </span>
              </span>
              {activeHotspotId && (
                <button
                  type="button"
                  onClick={() => setActiveHotspotId(null)}
                  className="text-[11px] font-semibold text-[#652D3C] underline cursor-pointer"
                >
                  + Modo Novo Pino
                </button>
              )}
            </div>

            <div
              onClick={handleImageClick}
              className="relative aspect-[4/3] bg-[#EDE6DB] border border-zinc-300 rounded-xs overflow-hidden cursor-crosshair select-none"
            >
              <BoutiqueImage
                src={editing.coverImageUrl}
                alt={editing.title || 'Lookbook preview'}
                className="w-full h-full object-cover"
              />
              {editing.hotspots.map((hs, idx) => {
                const isSelected = activeHotspotId === hs.id;
                return (
                  <button
                    key={hs.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveHotspotId(hs.id);
                    }}
                    style={{ left: `${hs.xPercent}%`, top: `${hs.yPercent}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full border-2 flex items-center justify-center text-[11px] font-bold shadow-md transition-transform cursor-pointer ${
                      isSelected
                        ? 'bg-[#652D3C] text-white border-white scale-115 ring-4 ring-[#652D3C]/30'
                        : 'bg-[#171717]/90 text-[#F8F6F1] border-white hover:scale-105'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={editing.coverImageUrl}
                onChange={(e) => setEditing({ ...editing, coverImageUrl: e.target.value })}
                placeholder="URL da foto editorial..."
                className="flex-1 p-2 text-xs border border-zinc-300 rounded-xs font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="px-3 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1.5 hover:bg-black cursor-pointer shrink-0 whitespace-nowrap"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Biblioteca</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4 text-xs">
            <div>
              <label className="block font-bold text-zinc-700 mb-1">Título do Editorial *</label>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                placeholder="Ex: Composição Alfaiataria & Linho Puro"
                className="w-full p-2.5 border border-zinc-300 rounded-xs font-bold"
              />
            </div>

            <div>
              <label className="block font-bold text-zinc-700 mb-1">Subtítulo / Texto Editorial</label>
              <textarea
                rows={2}
                value={editing.subtitle}
                onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })}
                placeholder="Descreva a proposta estética do look..."
                className="w-full p-2 border border-zinc-300 rounded-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-zinc-700 mb-1">Coleção / Tag</label>
                <input
                  type="text"
                  value={editing.collectionTag}
                  onChange={(e) => setEditing({ ...editing, collectionTag: e.target.value })}
                  placeholder="Ex: Tendência 2026"
                  className="w-full p-2 border border-zinc-300 rounded-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-zinc-700 mb-1">Status de Publicação</label>
                <select
                  value={editing.status}
                  onChange={(e) =>
                    setEditing({
                      ...editing,
                      status: e.target.value as LookbookPostDraft['status'],
                    })
                  }
                  className="w-full p-2 border border-zinc-300 rounded-xs bg-white font-bold"
                >
                  <option value="PUBLISHED">Publicado</option>
                  <option value="DRAFT">Rascunho</option>
                  <option value="SCHEDULED">Agendado</option>
                  <option value="ARCHIVED">Arquivado</option>
                </select>
              </div>
            </div>

            {editing.status === 'SCHEDULED' && (
              <div>
                <label className="block font-bold text-zinc-700 mb-1 flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5 text-[#A58B64]" />
                  <span>Data e Hora Programada</span>
                </label>
                <input
                  type="datetime-local"
                  value={editing.scheduledFor || ''}
                  onChange={(e) => setEditing({ ...editing, scheduledFor: e.target.value })}
                  className="w-full p-2 border border-zinc-300 rounded-xs font-mono"
                />
              </div>
            )}

            <div className="border-t border-zinc-200 pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-zinc-800">
                  Peças Marcadas no Look ({editing.hotspots.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddHotspot}
                  className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 font-bold rounded-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar Peça</span>
                </button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {editing.hotspots.map((hs, idx) => {
                  const isSelected = activeHotspotId === hs.id;
                  const linkedProd = products.find((p) => p.id === hs.productId);
                  return (
                    <div
                      key={hs.id}
                      onClick={() => setActiveHotspotId(hs.id)}
                      className={`p-2.5 border rounded-xs space-y-2 cursor-pointer ${
                        isSelected ? 'border-[#652D3C] bg-[#F5ECEE]/50' : 'border-zinc-200 bg-zinc-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-zinc-900 tabular-nums">
                          Pino #{idx + 1} · X {hs.xPercent}% · Y {hs.yPercent}%
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing({
                              ...editing,
                              hotspots: editing.hotspots.filter((item) => item.id !== hs.id),
                            });
                            if (activeHotspotId === hs.id) setActiveHotspotId(null);
                          }}
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <select
                        value={hs.productId}
                        onChange={(e) => {
                          const prod = products.find((p) => p.id === e.target.value);
                          setEditing({
                            ...editing,
                            hotspots: editing.hotspots.map((item) =>
                              item.id === hs.id
                                ? {
                                    ...item,
                                    productId: e.target.value,
                                    label: prod?.name || item.label,
                                  }
                                : item
                            ),
                          });
                        }}
                        className="w-full p-1.5 border border-zinc-300 rounded-xs bg-white font-semibold"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.minPriceFormatted || formatBRL(p.variants?.[0]?.priceCents || 0)})
                          </option>
                        ))}
                      </select>

                      {linkedProd && (
                        <span className="block text-[11px] text-zinc-500">
                          Preço sincronizado do catálogo: <strong>{linkedProd.minPriceFormatted}</strong>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-zinc-300 text-zinc-700 font-bold rounded-xs cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2 bg-zinc-950 text-white font-bold uppercase tracking-wider rounded-xs hover:bg-black flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4 text-emerald-400" />
                <span>{saving ? 'Salvando...' : 'Salvar Lookbook'}</span>
              </button>
            </div>
          </div>
        </form>

        <MediaPickerModal
          isOpen={pickerOpen}
          onClose={() => setPickerOpen(false)}
          onSelect={(asset) => setEditing({ ...editing, coverImageUrl: asset.url })}
          authFetch={authFetch}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-xs p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div>
          <h2 className="text-sm font-bold text-zinc-950 uppercase tracking-wider flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#A58B64]" />
            <span>Lookbook Editorial Interativo</span>
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Vincule fotos editoriais a peças reais do catálogo com pontos interativos clicáveis e preços sempre sincronizados.
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            onClick={handleNewPost}
            className="px-4 py-2 bg-zinc-950 text-white text-xs font-bold rounded-xs flex items-center gap-1.5 hover:bg-black cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Lookbook</span>
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-white border border-zinc-200 rounded-xs p-12 text-center text-xs text-zinc-500">
          Carregando publicações do Lookbook...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {posts.map((post) => (
            <article
              key={post.id}
              className="bg-white border border-zinc-200 rounded-xs overflow-hidden flex flex-col justify-between shadow-xs"
            >
              <div>
                <div className="relative aspect-[4/3] bg-[#EDE6DB]">
                  <BoutiqueImage
                    src={post.coverImageUrl}
                    alt={post.title}
                    className="w-full h-full object-cover"
                  />
                  {(post.hotspots || []).map((hs: any, i: number) => (
                    <span
                      key={hs.id || i}
                      style={{ left: `${hs.xPercent}%`, top: `${hs.yPercent}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[#171717]/85 border border-white text-white text-[10px] font-bold flex items-center justify-center"
                    >
                      {i + 1}
                    </span>
                  ))}
                </div>
                <div className="p-4 space-y-1.5">
                  <p className="text-[11px] font-medium text-zinc-500 tabular-nums">
                    {post.collectionTag} · {STATUS_LABELS[post.status as LookbookPostDraft['status']] || post.status} · {(post.hotspots || []).length} peça(s)
                  </p>
                  <h3 className="text-sm font-bold text-zinc-950">{post.title}</h3>
                  <p className="text-xs text-zinc-500 line-clamp-2">{post.subtitle}</p>
                </div>
              </div>

              {canEdit && (
                <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between gap-2 text-xs">
                  <select
                    value={post.status}
                    onChange={(e) =>
                      handleStatusChange(post.id, e.target.value as LookbookPostDraft['status'])
                    }
                    className="p-1 border border-zinc-300 rounded-xs bg-white text-[11px] font-bold cursor-pointer"
                  >
                    <option value="PUBLISHED">Publicado</option>
                    <option value="DRAFT">Rascunho</option>
                    <option value="SCHEDULED">Agendado</option>
                    <option value="ARCHIVED">Arquivado</option>
                  </select>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEditPost(post)}
                      className="px-2.5 py-1 bg-zinc-900 text-white rounded-xs text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-black"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Editar</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(post.id)}
                      className="p-1.5 text-red-500 hover:bg-red-50 rounded-xs cursor-pointer"
                      title="Excluir Lookbook"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
