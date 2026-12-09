/** localStorage with a memory fallback: a sandboxed frame (or private mode) can throw on access, and the game must still run (saves then last for the session only). */
export interface Store {
  getItem(k: string): string | null;
  /** Returns false when the value could not be written to persistent storage (quota full, storage blocked): it is then kept in memory only. */
  setItem(k: string, v: string): boolean;
  removeItem(k: string): void;
  readonly persistent: boolean;
}

export function makeStore(ls: Storage | null): Store {
  const mem = new Map<string, string>();
  const memOnly = new Set<string>(); // keys whose newest value never reached storage: storage still holds an older copy that must not be read back
  return {
    getItem(k) { if (memOnly.has(k)) return mem.get(k) ?? null; try { if (ls) return ls.getItem(k); } catch { /* fall through */ } return mem.get(k) ?? null; },
    setItem(k, v) {
      try { if (ls) { ls.setItem(k, v); mem.delete(k); memOnly.delete(k); return true; } } catch { /* quota or blocked */ }
      mem.set(k, v); memOnly.add(k); return false;
    },
    removeItem(k) { try { ls?.removeItem(k); } catch { /* ignore */ } mem.delete(k); memOnly.delete(k); },
    persistent: !!ls,
  };
}

let ls: Storage | null = null;
try { ls = window.localStorage; ls.getItem('deadwater.probe'); } catch { ls = null; }
export const store = makeStore(ls);
