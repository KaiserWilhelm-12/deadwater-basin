import { describe, expect, it } from 'vitest';
import { makeStore } from '../src/store';

/** A Storage whose quota is `limit` characters in total. */
const quota = (limit: number): Storage => {
  const m = new Map<string, string>();
  const used = () => [...m.values()].reduce((a, v) => a + v.length, 0);
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { if (used() - (m.get(k)?.length ?? 0) + v.length > limit) throw new DOMException('full', 'QuotaExceededError'); m.set(k, v); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear(), key: () => null, get length() { return m.size; } } as Storage;
};

describe('store', () => {
  it('writes through to storage and reports success', () => {
    const ls = quota(100), s = makeStore(ls);
    expect(s.setItem('a', 'x')).toBe(true); expect(ls.getItem('a')).toBe('x'); expect(s.getItem('a')).toBe('x'); expect(s.persistent).toBe(true);
  });
  it('when the quota is hit, reports the failure and reads back the newest value, not the stale stored one', () => {
    const ls = quota(10), s = makeStore(ls);
    expect(s.setItem('save', 'old')).toBe(true);
    expect(s.setItem('save', 'a much newer and longer save')).toBe(false);
    expect(ls.getItem('save')).toBe('old');                 // storage still holds the stale copy
    expect(s.getItem('save')).toBe('a much newer and longer save');
  });
  it('goes back to persistent storage once a write fits again', () => {
    const ls = quota(10), s = makeStore(ls);
    s.setItem('save', 'old'); s.setItem('save', 'x'.repeat(50));
    expect(s.setItem('save', 'new')).toBe(true); expect(ls.getItem('save')).toBe('new'); expect(s.getItem('save')).toBe('new');
  });
  it('removeItem clears both copies', () => {
    const ls = quota(10), s = makeStore(ls);
    s.setItem('save', 'old'); s.setItem('save', 'x'.repeat(50)); s.removeItem('save');
    expect(s.getItem('save')).toBeNull(); expect(ls.getItem('save')).toBeNull();
  });
  it('a removal that throws still hides the value, so a dead character is not resurrected on reload', () => {
    const ls = quota(100); ls.removeItem = () => { throw new Error('blocked'); };
    const s = makeStore(ls); s.setItem('save', 'alive'); s.removeItem('save');
    expect(s.getItem('save')).toBeNull();
    expect(s.setItem('save', 'again')).toBe(true); expect(s.getItem('save')).toBe('again');
  });
  it('persistent follows whether writes work, not just whether storage exists', () => {
    const ls = quota(3), s = makeStore(ls);
    expect(s.persistent).toBe(true); s.setItem('a', 'toolong'); expect(s.persistent).toBe(false); s.setItem('a', 'ok'); expect(s.persistent).toBe(true);
  });
  it('works with no storage at all (sandboxed frame): memory only, setItem reports false', () => {
    const s = makeStore(null);
    expect(s.persistent).toBe(false); expect(s.setItem('a', '1')).toBe(false); expect(s.getItem('a')).toBe('1'); s.removeItem('a'); expect(s.getItem('a')).toBeNull();
  });
});
