import React, { useState, useEffect, useCallback } from 'react';
import {
  Package,
  Clock,
  Truck,
  ArrowLeftRight,
  Tag,
  ShieldCheck,
  ChevronRight,
  LogOut,
  UserCheck,
  KeyRound,
  MapPin,
  Heart,
  Copy,
  Check,
  Trash2,
  Plus,
  Edit3,
} from 'lucide-react';
import { useAuth, AuthRole } from '../context/AuthContext.tsx';
import { CustomerAddress, PublicCoupon, WishlistProduct } from '../types.ts';
import { BoutiqueImage } from './BoutiqueImage.tsx';

interface UserProfileViewProps {
  onOpenOrders: () => void;
  onToggleAdmin: () => void;
  isAdminOpen: boolean;
  onSelectProduct?: (slug: string) => void;
}

const ROLE_LABELS: Record<AuthRole, string> = {
  OWNER: 'Proprietário • Acesso Total',
  MANAGER: 'Gerente Geral • Acesso Operacional Quase Total',
  EDITOR: 'Editor de Coleção & Conteúdo',
  OPERATOR: 'Operador de Pedidos & Estoque',
  CUSTOMER: 'Cliente Searchy • by Edson Grubert',
};

export const UserProfileView: React.FC<UserProfileViewProps> = ({
  onOpenOrders,
  onToggleAdmin,
  onSelectProduct,
}) => {
  const {
    user,
    isStaff,
    ownerClaimed,
    statusLoading,
    login,
    register,
    claimOwner,
    logout,
    authFetch,
    updateLocalUser,
  } = useAuth();

  const [mode, setMode] = useState<'login' | 'register' | 'claim'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Dados reais da conta
  const [activeCoupons, setActiveCoupons] = useState<PublicCoupon[]>([]);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [wishlist, setWishlist] = useState<WishlistProduct[]>([]);

  // Edição de dados pessoais
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({ name: '', phone: '', cpf: '' });
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  // Cadastro de novo endereço
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [addrForm, setAddrForm] = useState({
    label: 'Casa',
    recipientName: '',
    zipCode: '',
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
    isDefault: false,
  });
  const [addrError, setAddrError] = useState<string | null>(null);
  const [savingAddr, setSavingAddr] = useState(false);

  const loadAccountExtras = useCallback(() => {
    fetch('/api/v1/coupons/active')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.data)) setActiveCoupons(d.data);
      })
      .catch(() => {});

    if (!user) {
      setAddresses([]);
      setWishlist([]);
      return;
    }

    authFetch('/api/v1/auth/me')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.data?.user) {
          updateLocalUser(d.data.user);
          setProfileForm({
            name: d.data.user.name || '',
            phone: d.data.user.phone || '',
            cpf: d.data.user.cpf || '',
          });
        }
      })
      .catch(() => {});

    authFetch('/api/v1/customer/addresses')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.data)) setAddresses(d.data);
      })
      .catch(() => {});

    authFetch('/api/v1/customer/wishlist')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && Array.isArray(d.data)) setWishlist(d.data);
      })
      .catch(() => {});
  }, [user?.id, authFetch, updateLocalUser]);

  useEffect(() => {
    loadAccountExtras();
  }, [loadAccountExtras]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);

    const activeMode = !ownerClaimed && mode === 'claim' ? 'claim' : mode;
    let res;
    if (activeMode === 'claim') {
      res = await claimOwner({ name, email, password });
    } else if (activeMode === 'register') {
      res = await register({ name, email, password, phone });
    } else {
      res = await login(email, password);
    }

    if (!res.ok) {
      setErrorMsg(res.error || 'Não foi possível autenticar.');
    } else {
      setPassword('');
    }
    setSubmitting(false);
  };

  const handleCopyCoupon = (code: string) => {
    navigator.clipboard.writeText(code).catch(() => {});
    setCopiedCoupon(code);
    setTimeout(() => setCopiedCoupon(null), 2000);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    const res = await authFetch('/api/v1/customer/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(profileForm),
    });
    const data = await res.json();
    if (data.success && data.data?.user) {
      updateLocalUser(data.data.user);
      setEditingProfile(false);
      setProfileMsg('Dados atualizados com sucesso.');
      setTimeout(() => setProfileMsg(null), 3000);
    } else {
      setProfileMsg(data.error?.message || 'Erro ao atualizar dados.');
    }
  };

  const handleLookupCep = async (rawCep: string) => {
    const clean = rawCep.replace(/\D/g, '');
    if (clean.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
      const data = await r.json();
      if (data && !data.erro) {
        setAddrForm((prev) => ({
          ...prev,
          street: data.logradouro || prev.street,
          neighborhood: data.bairro || prev.neighborhood,
          city: data.localidade || prev.city,
          state: data.uf || prev.state,
        }));
      }
    } catch {
      // fallback silencioso caso ambiente restrito bloqueie requisição externa
    }
  };

  const handleCreateAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAddr(true);
    setAddrError(null);
    try {
      const res = await authFetch('/api/v1/customer/addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...addrForm,
          recipientName: addrForm.recipientName || user?.name || '',
        }),
      });
      const data = await res.json();
      if (!data.success) {
        setAddrError(data.error?.message || 'Verifique os campos do endereço.');
      } else {
        setShowNewAddress(false);
        setAddrForm({
          label: 'Casa',
          recipientName: '',
          zipCode: '',
          street: '',
          number: '',
          complement: '',
          neighborhood: '',
          city: '',
          state: '',
          isDefault: false,
        });
        loadAccountExtras();
      }
    } catch {
      setAddrError('Erro ao salvar endereço.');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleSetDefaultAddress = async (id: string) => {
    await authFetch(`/api/v1/customer/addresses/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isDefault: true }),
    });
    loadAccountExtras();
  };

  const handleDeleteAddress = async (id: string) => {
    await authFetch(`/api/v1/customer/addresses/${id}`, { method: 'DELETE' });
    loadAccountExtras();
  };

  const handleRemoveWishlist = async (productId: string) => {
    setWishlist((prev) => prev.filter((item) => item.productId !== productId));
    await authFetch(`/api/v1/customer/wishlist/${productId}`, { method: 'DELETE' });
  };

  if (!user) {
    return (
      <div className="p-4 sm:p-6 space-y-5 pb-20 max-w-md mx-auto">
        {!statusLoading && !ownerClaimed && (
          <div className="bg-[#171717] text-[#F8F6F1] p-4 rounded-sm border border-[#A58B64]/40 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#D8CBBB]">
              <KeyRound className="w-4 h-4 text-[#A58B64]" />
              <span>Configuração Inicial da Loja</span>
            </div>
            <p className="text-xs text-[#F8F6F1]/85 leading-relaxed">
              Nenhuma conta de Proprietário foi configurada ainda. Defina o acesso principal de
              gestão da Searchy.
            </p>
            <button
              type="button"
              onClick={() => {
                setMode('claim');
                setErrorMsg(null);
              }}
              className="w-full py-2 bg-[#A58B64] hover:bg-[#8E7550] text-[#171717] text-xs font-semibold uppercase tracking-wider rounded-sm transition-colors cursor-pointer"
            >
              Configurar Conta de Proprietário
            </button>
          </div>
        )}

        <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-5 sm:p-6 space-y-5">
          <div className="text-center space-y-1">
            <p className="font-serif text-xl tracking-[0.18em] uppercase text-[#171717]">
              {mode === 'claim'
                ? 'Acesso do Proprietário'
                : mode === 'register'
                  ? 'Criar Conta'
                  : 'Entrar na Searchy'}
            </p>
            <p className="text-xs text-[#5C574F]">
              {mode === 'claim'
                ? 'Configure a conta administrativa principal com senha forte.'
                : mode === 'register'
                  ? 'Acompanhe seus pedidos, trocas e endereços salvos.'
                  : 'Acesse seus pedidos, trocas e preferências.'}
            </p>
          </div>

          {mode !== 'claim' && (
            <div className="grid grid-cols-2 border border-[var(--searchy-border)] rounded-sm overflow-hidden text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className={`py-2 cursor-pointer transition-colors ${
                  mode === 'login'
                    ? 'bg-[#171717] text-[#F8F6F1]'
                    : 'bg-[#F8F6F1] text-[#5C574F] hover:text-[#171717]'
                }`}
              >
                Entrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg(null);
                }}
                className={`py-2 cursor-pointer transition-colors ${
                  mode === 'register'
                    ? 'bg-[#171717] text-[#F8F6F1]'
                    : 'bg-[#F8F6F1] text-[#5C574F] hover:text-[#171717]'
                }`}
              >
                Criar Conta
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-[#F5ECEE] border border-[#652D3C]/30 text-xs text-[#652D3C] rounded-sm">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {(mode === 'register' || mode === 'claim') && (
              <div>
                <label className="block font-medium text-[#171717] mb-1">Nome Completo</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: Edson Grubert"
                  required
                  className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm focus:outline-none focus:border-[#171717]"
                />
              </div>
            )}

            <div>
              <label className="block font-medium text-[#171717] mb-1">E-mail</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com.br"
                required
                className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm focus:outline-none focus:border-[#171717]"
              />
            </div>

            {mode === 'register' && (
              <div>
                <label className="block font-medium text-[#171717] mb-1">Telefone (opcional)</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm focus:outline-none focus:border-[#171717]"
                />
              </div>
            )}

            <div>
              <label className="block font-medium text-[#171717] mb-1">
                {mode === 'claim' ? 'Senha do Proprietário (mín. 8 caracteres)' : 'Senha'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={mode === 'claim' ? 8 : 6}
                className="w-full px-3 py-2.5 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm focus:outline-none focus:border-[#171717]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-xs font-medium uppercase tracking-wider rounded-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? 'Processando...'
                : mode === 'claim'
                  ? 'Assumir Conta de Proprietário'
                  : mode === 'register'
                    ? 'Cadastrar e Entrar'
                    : 'Entrar'}
            </button>

            {mode === 'claim' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setErrorMsg(null);
                }}
                className="w-full py-1.5 text-[11px] text-[#5C574F] hover:text-[#171717] cursor-pointer"
              >
                Voltar para login de cliente
              </button>
            )}
          </form>

          <div className="pt-2 border-t border-[var(--searchy-border)] text-center">
            <button
              type="button"
              onClick={onOpenOrders}
              className="text-xs text-[#652D3C] hover:underline font-medium cursor-pointer"
            >
              Comprou sem cadastro? Consultar pedido como visitante
            </button>
          </div>
        </div>
      </div>
    );
  }

  const initials = user.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div className="p-4 space-y-4 pb-24 max-w-2xl mx-auto">
      <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-4 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-14 h-14 bg-[#171717] text-[#F8F6F1] rounded-full flex items-center justify-center font-serif text-xl font-semibold shrink-0">
              {initials || 'SC'}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[#171717] truncate">{user.name}</h2>
              <p className="text-xs text-[#5C574F] truncate">{user.email}</p>
              <p className="text-[11px] text-[#5C574F] mt-0.5 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-[#652D3C]" />
                <span>{ROLE_LABELS[user.role]}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setProfileForm({
                  name: user.name || '',
                  phone: user.phone || '',
                  cpf: user.cpf || '',
                });
                setEditingProfile(!editingProfile);
              }}
              className="text-xs text-[#5C574F] hover:text-[#171717] border border-[var(--searchy-border-strong)] px-2.5 py-1.5 rounded-sm flex items-center gap-1 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Dados</span>
            </button>
            <button
              type="button"
              onClick={logout}
              className="text-xs text-[#5C574F] hover:text-[#652D3C] border border-[var(--searchy-border-strong)] px-2.5 py-1.5 rounded-sm flex items-center gap-1.5 cursor-pointer"
              title="Sair da conta"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sair</span>
            </button>
          </div>
        </div>

        {profileMsg && (
          <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-sm">
            {profileMsg}
          </p>
        )}

        {editingProfile && (
          <form onSubmit={handleSaveProfile} className="pt-3 border-t border-[var(--searchy-border)] grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <input
              type="text"
              required
              value={profileForm.name}
              onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
              placeholder="Nome completo"
              className="px-3 py-2 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
            />
            <input
              type="text"
              value={profileForm.phone}
              onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
              placeholder="Telefone (DDD + número)"
              className="px-3 py-2 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm"
            />
            <input
              type="text"
              value={profileForm.cpf}
              onChange={(e) => setProfileForm({ ...profileForm, cpf: e.target.value })}
              placeholder="CPF (para NF-e)"
              className="px-3 py-2 bg-[#F8F6F1] border border-[var(--searchy-border-strong)] rounded-sm font-mono"
            />
            <div className="sm:col-span-3 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-3 py-1.5 border border-[var(--searchy-border-strong)] rounded-sm text-[#5C574F] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 bg-[#171717] text-[#F8F6F1] rounded-sm font-medium cursor-pointer hover:bg-[#652D3C]"
              >
                Salvar Dados
              </button>
            </div>
          </form>
        )}
      </div>

      {isStaff && (
        <div className="bg-[#171717] text-[#F8F6F1] p-4 rounded-sm border border-[#A58B64]/40 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 mb-1">
              <ShieldCheck className="w-4 h-4 text-[#A58B64]" />
              <span className="text-xs font-semibold text-[#F8F6F1]">
                Painel Searchy Management
              </span>
            </div>
            <p className="text-[11px] text-[#D8CBBB]/85">
              Acesse as áreas liberadas para o seu perfil ({user.role}).
            </p>
          </div>

          <button
            type="button"
            onClick={onToggleAdmin}
            className="px-3.5 py-2 bg-[#F8F6F1] text-[#171717] text-xs font-semibold rounded-sm hover:bg-[#EDE6DB] transition-colors shrink-0 cursor-pointer"
          >
            Gerenciar Loja
          </button>
        </div>
      )}

      <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-4">
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#171717]">
            Meus Pedidos
          </h3>
          <button
            type="button"
            onClick={onOpenOrders}
            className="text-xs text-[#5C574F] hover:text-[#171717] flex items-center cursor-pointer"
          >
            <span>Ver histórico completo</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2 text-center text-xs">
          {[
            { label: 'A Pagar', Icon: Clock },
            { label: 'A Enviar', Icon: Package },
            { label: 'Enviados', Icon: Truck },
            { label: 'Trocas', Icon: ArrowLeftRight },
          ].map(({ label, Icon }) => (
            <button
              key={label}
              type="button"
              onClick={onOpenOrders}
              className="flex flex-col items-center gap-1.5 p-2 hover:bg-[#F8F6F1] rounded-sm transition-colors cursor-pointer"
            >
              <div className="w-9 h-9 bg-[#EDE6DB] rounded-full flex items-center justify-center text-[#171717]">
                <Icon className="w-4 h-4" />
              </div>
              <span className="text-[11px] text-[#5C574F]">{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Endereços de Entrega Salvos */}
      <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#171717] flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-[#652D3C]" />
            <span>Endereços de Entrega ({addresses.length})</span>
          </h3>
          <button
            type="button"
            onClick={() => setShowNewAddress(!showNewAddress)}
            className="text-xs text-[#171717] hover:text-[#652D3C] font-medium flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showNewAddress ? 'Fechar' : 'Novo Endereço'}</span>
          </button>
        </div>

        {showNewAddress && (
          <form onSubmit={handleCreateAddress} className="p-3 bg-[#F8F6F1] border border-[var(--searchy-border)] rounded-sm space-y-2.5 text-xs">
            {addrError && <p className="text-red-700 font-medium">{addrError}</p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                required
                value={addrForm.label}
                onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                placeholder="Identificação (ex: Casa, Trabalho)"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
              />
              <input
                type="text"
                required
                value={addrForm.recipientName || user.name}
                onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })}
                placeholder="Destinatário"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
              />
              <input
                type="text"
                required
                value={addrForm.zipCode}
                onChange={(e) => {
                  setAddrForm({ ...addrForm, zipCode: e.target.value });
                  handleLookupCep(e.target.value);
                }}
                placeholder="CEP (ex: 01414001)"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm font-mono"
              />
              <input
                type="text"
                required
                value={addrForm.street}
                onChange={(e) => setAddrForm({ ...addrForm, street: e.target.value })}
                placeholder="Rua / Avenida"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
              />
              <input
                type="text"
                required
                value={addrForm.number}
                onChange={(e) => setAddrForm({ ...addrForm, number: e.target.value })}
                placeholder="Número"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
              />
              <input
                type="text"
                value={addrForm.complement}
                onChange={(e) => setAddrForm({ ...addrForm, complement: e.target.value })}
                placeholder="Complemento (opcional)"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
              />
              <input
                type="text"
                required
                value={addrForm.neighborhood}
                onChange={(e) => setAddrForm({ ...addrForm, neighborhood: e.target.value })}
                placeholder="Bairro"
                className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={addrForm.city}
                  onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                  placeholder="Cidade"
                  className="col-span-2 px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm"
                />
                <input
                  type="text"
                  required
                  maxLength={2}
                  value={addrForm.state}
                  onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value.toUpperCase() })}
                  placeholder="UF"
                  className="px-2.5 py-2 bg-white border border-[var(--searchy-border-strong)] rounded-sm uppercase"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-[#5C574F] cursor-pointer">
              <input
                type="checkbox"
                checked={addrForm.isDefault}
                onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })}
              />
              <span>Definir como endereço padrão no checkout</span>
            </label>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAddr}
                className="px-4 py-2 bg-[#171717] text-[#F8F6F1] rounded-sm font-medium cursor-pointer disabled:opacity-50"
              >
                {savingAddr ? 'Salvando...' : 'Salvar Endereço'}
              </button>
            </div>
          </form>
        )}

        {addresses.length === 0 ? (
          <p className="text-xs text-[#5C574F]">
            Nenhum endereço cadastrado ainda. Salve um endereço para agilizar seu próximo pedido.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {addresses.map((addr) => (
              <div
                key={addr.id}
                className="p-3 bg-[#F8F6F1] border border-[var(--searchy-border)] rounded-sm flex items-start justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 font-medium text-[#171717]">
                    <span>{addr.label}</span>
                    {addr.isDefault && (
                      <span className="text-[10px] text-[#652D3C] font-semibold">· Principal</span>
                    )}
                  </div>
                  <p className="text-[#5C574F]">
                    {addr.street}, {addr.number}
                    {addr.complement ? ` (${addr.complement})` : ''} · {addr.neighborhood}
                  </p>
                  <p className="text-[#5C574F] font-mono text-[11px]">
                    {addr.city}/{addr.state} · CEP {addr.zipCode}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!addr.isDefault && (
                    <button
                      type="button"
                      onClick={() => handleSetDefaultAddress(addr.id)}
                      className="px-2 py-1 border border-[var(--searchy-border-strong)] rounded-sm text-[11px] hover:bg-white cursor-pointer"
                    >
                      Tornar padrão
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    className="p-1.5 text-[#5C574F] hover:text-red-600 cursor-pointer"
                    title="Excluir endereço"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Peças Salvas / Favoritos */}
      <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-4 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#171717] flex items-center gap-1.5">
          <Heart className="w-4 h-4 text-[#652D3C]" />
          <span>Peças Salvas ({wishlist.length})</span>
        </h3>

        {wishlist.length === 0 ? (
          <p className="text-xs text-[#5C574F]">
            Toque no ícone de coração nas peças do catálogo para salvá-las aqui.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {wishlist.map((item) => (
              <div
                key={item.id}
                className="p-2.5 bg-[#F8F6F1] border border-[var(--searchy-border)] rounded-sm flex items-center gap-3"
              >
                <button
                  type="button"
                  onClick={() => onSelectProduct && onSelectProduct(item.slug)}
                  className="w-14 h-18 bg-[#EDE6DB] overflow-hidden shrink-0 rounded-xs cursor-pointer"
                >
                  <BoutiqueImage src={item.coverImage} alt={item.name} className="w-full h-full object-cover" />
                </button>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] text-[#5C574F] uppercase tracking-wider">
                    {item.categoryName}
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectProduct && onSelectProduct(item.slug)}
                    className="font-medium text-[#171717] hover:text-[#652D3C] text-left truncate block w-full cursor-pointer"
                  >
                    {item.name}
                  </button>
                  <p className="font-mono font-semibold text-[#171717] mt-1 tabular-nums">
                    {item.promoPriceFormatted || item.minPriceFormatted}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleRemoveWishlist(item.productId)}
                  className="p-1.5 text-[#5C574F] hover:text-red-600 cursor-pointer shrink-0"
                  title="Remover dos favoritos"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cupons Reais da Loja */}
      <div className="bg-[#FFFDF9] border border-[var(--searchy-border)] rounded-sm p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-[#171717] mb-3 flex items-center gap-1.5">
          <Tag className="w-4 h-4 text-[#652D3C]" />
          <span>Cupons Disponíveis</span>
        </h3>
        {activeCoupons.length === 0 ? (
          <p className="text-xs text-[#5C574F]">Nenhum cupom ativo no momento.</p>
        ) : (
          <div className="space-y-2 text-xs">
            {activeCoupons.map((c) => (
              <div
                key={c.id}
                className="p-2.5 bg-[#EDE6DB]/50 border border-[var(--searchy-border)] rounded-sm flex items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono font-bold text-[#652D3C] text-sm">{c.code}</span>
                  <span className="block text-[11px] text-[#5C574F]">
                    {c.discountType === 'PERCENT'
                      ? `${c.discountValue}% OFF`
                      : `R$ ${(c.discountValue / 100).toFixed(0)} OFF`}{' '}
                    {c.minOrderCents > 0 ? `acima de ${c.minOrderFormatted}` : 'sem valor mínimo'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCoupon(c.code)}
                  className="px-2.5 py-1 bg-[#171717] hover:bg-[#652D3C] text-[#F8F6F1] text-[11px] font-medium rounded-sm flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedCoupon === c.code ? (
                    <>
                      <Check className="w-3 h-3" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
