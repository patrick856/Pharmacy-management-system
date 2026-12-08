import React, { createContext, useContext, useEffect, useState } from 'react';
import { ApiClientError, onSessionExpired } from '../services/apiClient';
import { pharmacyApi } from '../services/pharmacyApi';
import type { CurrentUser } from '../types/api';

interface AuthContextValue {
  user: CurrentUser | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function accountForDisplay(account: CurrentUser): CurrentUser {
  // Existing session cookies can still contain the original seeded display name.
  if (!account.username.startsWith('demo.')) return account;
  return { ...account, fullName: account.fullName.replace(/ \(Demo (?:Admin(?: 2)?|Pharmacist|Inventory)\)$/u, '') };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const unsubscribe = onSessionExpired(() => setUser(null));
    pharmacyApi.me()
      .then((res) => { if (active) setUser((current) => current ?? accountForDisplay(res.data)); })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;

    function checkSession() {
      // The API client clears the session on a 401. Temporary network failures leave it intact.
      void pharmacyApi.me().catch(() => {});
    }

    window.addEventListener('focus', checkSession);
    return () => window.removeEventListener('focus', checkSession);
  }, [user]);

  async function login(username: string, password: string) {
    const res = await pharmacyApi.login(username, password);
    setUser(accountForDisplay(res.data.user));
  }

  async function logout() {
    try {
      await pharmacyApi.logout();
    } catch (error) {
      if (!(error instanceof ApiClientError) || error.status !== 401) throw error;
    }
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
