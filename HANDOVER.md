# Deadwater handover

## Decisions
- 2026-12-07: the playable world is a 5 km x 5 km Denver / Front Range square. Gameplay is about 1 m per tile; the imported geography is compressed (about 7 m of real ground per tile), on purpose. `PLAN.md` and `ART.md` still describe the earlier small Pacific Northwest town.
- Single-player and offline; server and multiplayer deferred (`PLAN.md`).
- Target is iPad Safari; keyboard and mouse keep working for PC playtests.

## Conventions
- `src/sim/` is pure TypeScript with no DOM. Tunable values are data in `src/sim/items.ts` and `skills.ts`, not in logic.
- Bumping `SAVE_VERSION` needs a matching entry in `MIGRATIONS` (`src/sim/state.ts`).
- `npm test` and `npm run build` before committing.

## Hand-tuned and generated (check before overwriting)
- Hand-tuned: `src/sim/items.ts`, `src/sim/skills.ts`, `src/sim/regionSeed.ts`.
- Generated: `public/region/front-range.json` (`tools/osm-import.ts`; replaces the hand-drawn seed when present). To rebuild the map with the same framing pass `--km 36 --north 39.914 --west -105.109 --slat 39.7392 --slon -105.06`; the importer defaults differ. Also generated: `public/chars/` and `public/props/` (`blender/` scripts). Change the script, not the output.

## Active bugs
- Character creation: take a flaw, spend its points, then remove the flaw. Points go negative and Begin still works (`src/hud.tsx`, trait toggle).
- Point pool disagrees: `POINTS = 8` in `src/hud.tsx`, but `traitPoints` in `src/sim/skills.ts` gives 4 and nothing calls it.
