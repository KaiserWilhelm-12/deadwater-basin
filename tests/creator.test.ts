import { describe, expect, it } from 'vitest';
import { CATALOG, DEFAULT_APPEARANCE, layerStack, parsePreset, randomAppearance, sanitizeAppearance, serializePreset } from '../src/sim/appearance';
import { BASE_POINTS, PROFESSIONS, TRAITS, remainingPoints, traitConflict, validTraits } from '../src/sim/skills';
import { applyCharacter, createState } from '../src/sim/state';
import { generateMap } from '../src/sim/map';

describe('trait points', () => {
  it('remaining = base - positives + negatives', () => {
    expect(remainingPoints([])).toBe(BASE_POINTS);
    expect(remainingPoints(['fit'])).toBe(BASE_POINTS - 4);
    expect(remainingPoints(['fit', 'clumsy'])).toBe(BASE_POINTS);
  });
  it('rejects overspending, conflicts, unknown ids and duplicates', () => {
    expect(validTraits(['fit', 'strong'])).toBe(true);
    expect(validTraits(['fit', 'strong', 'thick'])).toBe(false);
    expect(validTraits(['fit', 'lungs'])).toBe(false);
    expect(validTraits(['nope'])).toBe(false);
    expect(validTraits(['fit', 'fit'])).toBe(false);
  });
  it('conflicts are symmetric', () => { for (const t of TRAITS) for (const c of t.conflicts) expect(TRAITS.find((x) => x.id === c)!.conflicts).toContain(t.id); expect(traitConflict(['quiet'], 'clumsy')).toBe(true); });
  it('the creator cannot end overspent after removing a flaw: that state is invalid', () => { expect(validTraits(['fit', 'strong', 'thick', 'clumsy'])).toBe(false); expect(validTraits(['fit', 'strong', 'frail'])).toBe(false); });
});
describe('appearance', () => {
  it('random looks always sanitize to themselves and only use catalog ids', () => {
    let n = 1; const r = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) { const a = randomAppearance(r); expect(sanitizeAppearance(a)).toEqual(a); expect(CATALOG.hair[a.sex]).toContain(a.hair); if (a.sex === 'f') expect(a.beard).toBe('none'); }
  });
  it('sanitize repairs junk', () => {
    const a = sanitizeAppearance({ sex: 'f', hair: 'zzz', beard: 'full', top: 'x', skin: -5, first: '  ' } as never);
    expect(a.hair).toBe('short'); expect(a.beard).toBe('none'); expect(a.top).toBe(DEFAULT_APPEARANCE.top); expect(a.skin).toBe(0); expect(a.first).toBe(DEFAULT_APPEARANCE.first);
  });
  it('layer stack is ordered and tinted', () => {
    const l = layerStack({ ...DEFAULT_APPEARANCE, hair: 'long', hat: 'cap', pack: true });
    expect(l[0]).toEqual({ id: 'L_m_body', tint: DEFAULT_APPEARANCE.skin }); expect(l.map((x) => x.id)).toEqual(['L_m_body', 'L_m_pants_cargo', 'L_m_shoes_sneaker', 'L_m_top_tee', 'L_m_hair_long', 'L_m_hat_cap', 'L_m_backpack']);
  });
  it('presets round-trip as JSON and reject garbage', () => {
    const p = { appearance: randomAppearance(), occupation: PROFESSIONS[1].id, traits: ['fit', 'quiet'] };
    expect(parsePreset(serializePreset(p))).toEqual({ v: 1, ...p }); expect(parsePreset('{"v":2}')).toBeNull(); expect(parsePreset('nope')).toBeNull();
  });
  it('a created character keeps its look, name and valid traits only', () => {
    const s = createState(generateMap(), 5); const app = randomAppearance();
    applyCharacter(s, { name: '', profession: 'cook', traits: ['fit', 'lungs'], app });
    expect(s.player.app).toEqual(app); expect(s.player.name).toBe(`${app.first} ${app.last}`.slice(0, 20)); expect(s.player.traits).toEqual([]);
  });
});
