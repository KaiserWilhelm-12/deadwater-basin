/** localStorage with a memory fallback: a sandboxed frame (or private mode) can throw on access, and the game must still run (saves then last for the session only). */
export interface Store {
  getItem(k: string): string | null;
  /** Returns false when the value could not be written to persistent storage (quota full, storage blocked): it is then kept in memory only. */
  setItem(k: string, v: string): boolean;
  removeItem(k: string): void;
  /** False when storage is missing, or the last write to it failed (iOS private mode and a full quota both throw on write while reads still work). */
  readonly persistent: boolean;
}

export function makeStore(ls: Storage | null): Store {
  const mem = new Map<string, string>();
  const memOnly = new Set<string>(); // keys whose newest value never reached storage (or whose removal failed): storage may still hold an older copy that must not be read back
  let persistent = !!ls;
  return {
    getItem(k) { if (memOnly.has(k)) return mem.get(k) ?? null; try { if (ls) return ls.getItem(k); } catch { /* fall through */ } return mem.get(k) ?? null; },
    setItem(k, v) {
      try { if (ls) { ls.setItem(k, v); mem.delete(k); memOnly.delete(k); persistent = true; return true; } } catch { /* quota or blocked */ }
      persistent = false; mem.set(k, v); memOnly.add(k); return false;
    },
    removeItem(k) {
      mem.delete(k);
      try { ls?.removeItem(k); memOnly.delete(k); } catch { memOnly.add(k); } // could not remove: remember it is gone, so a dead character's save does not come back
    },
    get persistent() { return persistent; },
  };
}

let ls: Storage | null = null;
try { ls = window.localStorage; ls.getItem('deadwater.probe'); } catch { ls = null; }
export const store = makeStore(ls);
