/** localStorage with a memory fallback: a sandboxed frame (or private mode) can throw on access, and the game must still run (saves then last for the session only). */
const mem = new Map<string, string>();
let ls: Storage | null = null;
try { ls = window.localStorage; ls.getItem('deadwater.probe'); } catch { ls = null; }
export const store = {
  getItem(k: string): string | null { try { if (ls) return ls.getItem(k); } catch { /* fall through */ } return mem.get(k) ?? null; },
  setItem(k: string, v: string): void { try { if (ls) { ls.setItem(k, v); return; } } catch { /* quota or blocked */ } mem.set(k, v); },
  removeItem(k: string): void { try { ls?.removeItem(k); } catch { /* ignore */ } mem.delete(k); },
  persistent: !!ls,
};
