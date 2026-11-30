import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { repo } from './data/repo';
import type { Permission, Staff } from './data/types';

interface AuthCtx {
  staff: Staff | null;
  /** True until the first repo.me() answer. Do not redirect to /login while this is true. */
  loading: boolean;
  signIn(s: Staff): void;
  signOut(): Promise<void>;
  /** Ask the server who we are and what we may do now. */
  refresh(): Promise<void>;
  can(p: Permission): boolean;
}
const Ctx = createContext<AuthCtx>(null!);

/**
 * Nothing about the session is kept in browser storage here. Who is signed in and what they may do
 * comes from `repo.me()`, which on the real server reads the JWT and the database (permissions are never trusted from the client).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [staff, setStaff] = useState<Staff | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try { setStaff(await repo.me()); } catch { setStaff(null); }
  }, []);

  useEffect(() => {
    let live = true;
    repo.me().then((s) => live && setStaff(s), () => live && setStaff(null)).finally(() => live && setLoading(false));
    const onFocus = () => { void refresh(); };
    window.addEventListener('focus', onFocus);
    return () => { live = false; window.removeEventListener('focus', onFocus); };
  }, [refresh]);

  const value = useMemo<AuthCtx>(() => ({
    staff, loading, refresh,
    signIn(s) { setStaff(s); },
    async signOut() { try { await repo.logout(); } finally { setStaff(null); qc.clear(); } },
    can: (p) => !!staff?.permissions.includes(p),
  }), [staff, loading, refresh, qc]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
