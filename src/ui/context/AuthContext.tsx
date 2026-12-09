import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

export type AuthRole = 'OWNER' | 'MANAGER' | 'EDITOR' | 'OPERATOR' | 'CUSTOMER';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: AuthRole;
  phone?: string;
  cpf?: string;
}

interface AuthResult {
  ok: boolean;
  error?: string;
  user?: AuthUser;
}

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  ownerClaimed: boolean;
  envPasscodeConfigured: boolean;
  statusLoading: boolean;
  isStaff: boolean;
  refreshAuthStatus: () => Promise<void>;
  updateLocalUser: (patch: Partial<AuthUser>) => void;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (input: {
    name: string;
    email: string;
    password: string;
    cpf?: string;
    phone?: string;
  }) => Promise<AuthResult>;
  claimOwner: (input: { name: string; email: string; password: string }) => Promise<AuthResult>;
  logout: () => Promise<void>;
  authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Sessão mantida apenas em memória React (nunca em localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ownerClaimed, setOwnerClaimed] = useState<boolean>(true);
  const [envPasscodeConfigured, setEnvPasscodeConfigured] = useState<boolean>(false);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);

  const refreshAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/v1/auth/status');
      const data = await res.json();
      if (data.success && data.data) {
        setOwnerClaimed(Boolean(data.data.ownerClaimed));
        setEnvPasscodeConfigured(Boolean(data.data.envPasscodeConfigured));
      }
    } catch (err) {
      console.error('Erro ao verificar status de autenticação:', err);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!data.success) {
        return { ok: false, error: data.error?.message || 'Credenciais inválidas.' };
      }
      setToken(data.data.token);
      setUser(data.data.user);
      return { ok: true, user: data.data.user };
    } catch {
      return { ok: false, error: 'Erro de conexão ao realizar login.' };
    }
  }, []);

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      cpf?: string;
      phone?: string;
    }): Promise<AuthResult> => {
      try {
        const res = await fetch('/api/v1/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!data.success) {
          return { ok: false, error: data.error?.message || 'Não foi possível criar sua conta.' };
        }
        setToken(data.data.token);
        setUser(data.data.user);
        return { ok: true, user: data.data.user };
      } catch {
        return { ok: false, error: 'Erro de conexão ao registrar conta.' };
      }
    },
    []
  );

  const claimOwner = useCallback(
    async (input: { name: string; email: string; password: string }): Promise<AuthResult> => {
      try {
        const res = await fetch('/api/v1/auth/claim-owner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (!data.success) {
          return {
            ok: false,
            error: data.error?.message || 'Não foi possível configurar o Proprietário.',
          };
        }
        setToken(data.data.token);
        setUser(data.data.user);
        setOwnerClaimed(true);
        return { ok: true, user: data.data.user };
      } catch {
        return { ok: false, error: 'Erro de conexão ao configurar Proprietário.' };
      }
    },
    []
  );

  const logout = useCallback(async () => {
    setToken(null);
    setUser(null);
    try {
      await fetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignora erro de rede no logout stateless
    }
  }, []);

  const authFetch = useCallback(
    (input: RequestInfo | URL, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(input, { ...init, headers });
    },
    [token]
  );

  const updateLocalUser = useCallback((patch: Partial<AuthUser>) => {
    setUser((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  const isStaff =
    user?.role === 'OWNER' ||
    user?.role === 'MANAGER' ||
    user?.role === 'EDITOR' ||
    user?.role === 'OPERATOR';

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        ownerClaimed,
        envPasscodeConfigured,
        statusLoading,
        isStaff,
        refreshAuthStatus,
        updateLocalUser,
        login,
        register,
        claimOwner,
        logout,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider.');
  }
  return ctx;
}
