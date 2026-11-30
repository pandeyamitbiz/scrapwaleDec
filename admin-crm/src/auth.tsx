import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Permission, Staff } from './data/types';

interface AuthCtx { staff: Staff | null; signIn(s: Staff): void; signOut(): void; can(p: Permission): boolean }
const Ctx = createContext<AuthCtx>(null!);
const KEY = 'sw_admin_session';

function load(): Staff | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null'); } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [staff, setStaff] = useState<Staff | null>(load);
  const value: AuthCtx = {
    staff,
    signIn(s) { setStaff(s); try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } },
    signOut() { setStaff(null); try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
    can: (p) => !!staff?.permissions.includes(p),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useAuth = () => useContext(Ctx);
