# Deadwater Basin — Revised Plan (solo, iPad-first)

The original blueprint is a team-scale design (authoritative Node server, Supabase, 20 Hz netcode, 3-tier chunk sim). For one developer testing on an iPad, that is years before anything is fun. Revised approach: **prove the core loop on-device first, offline, then grow.**

## Decisions
- **Single-player, offline, local save (IndexedDB/localStorage).** No server, no Supabase, no accounts until the loop is fun.
- **One package, not a monorepo.** `src/sim/` holds pure, DOM-free game rules (iso math, collision, later loot/survival) so it can move into a shared package or server later without rewrites. Render/UI never mutate sim state directly.
- **PixiJS 8 renderer + a thin React layer for HUD only.** Game state lives in plain objects; React reads a small store. No React in the per-frame path.
- **2:1 isometric kept** (tile 64x32), touch-first: left joystick, context action button, pinch zoom 0.65–1.75x.
- **Performance presets** (render scale 0.65/0.85/1.0) wired in from M0 since iPad 10 fill-rate is the main risk.
- **Art:** procedural vector tiles first; swap in sprites after the loop works.

## Milestones
- **M0 (this):** scaffold, iso tilemap, touch joystick movement with wall collision, damped camera follow, pinch zoom, FPS/diagnostics overlay, runs on iPad over LAN.
- **M1:** one town block with buildings, doors, interiors with roof fade; loot containers; inventory UI. Rendering must scale past 64x64: ground in chunks with culling or cached textures; walls/props as Sprites sharing generated textures (M0's one-Graphics-per-wall won't scale).
- **M2:** survival stats (hunger/thirst/health), day/night, crafting basics, local save.
- **M3:** infected (sight/hearing AI), melee + one ranged weapon, noise.
- **M4:** base building, generators/lights, vehicles-lite.
- **M5+ (only if worth it):** authoritative server, accounts, multiplayer. Keep `src/sim` pure to make this possible. Note it is not yet deterministic (loop uses render-frame dt); a fixed-timestep sim tick arrives in M3 with infected AI.

## Cut for now
Server/Supabase, 3-tier chunk sim, horde flow-fields, farming, fires, admin tools, spatial audio, localisation.

## Review changes (advisor pass)
1. Player sprite was drawn half a tile south of its collision point; removed the offset.
2. Wall depth now uses tile centre (x+y+1) so players hugging the back of a wall sort correctly.
3. Block iOS Safari page-level pinch (`gesture*` events) so game pinch-zoom works.
4. Presets were claimed but missing: `?q=battery|balanced|high` now sets render scale (0.65/0.85/1.0 of device pixel ratio, default balanced).

Known limit: first finger on the left 45% becomes the joystick, so pinch needs at least one finger on the right side.

## Status (playable loop)
Built so far: roofs, 8 buildings with loot crates, inventory/consumables, hunger/thirst/health, infected AI (sight with wall-blocked LOS, hearing with wall muffling, search/investigate/chase, A* pathing), melee + pistol, noise, death/restart, localStorage save (autosave + on tab hide), fixed 60 Hz sim tick (render uses the state directly, no interpolation). Shift = sneak (quieter). Day/night is a darkness overlay; zombies see shorter at night.
Still open: real art (procedural placeholder), sound, base building, vehicles, more map. Server/multiplayer remain deferred.

## Art + sound pass (done)
Procedural wet-street look (ART.md), AI-generated ground grain from local ComfyUI (tools/gen-textures.py holds prompts/seeds; text prompts only), rain/fog/lamp pools/lit windows, solid cars and bins. Sound is synthesised with Web Audio (src/audio.ts): rain and wind beds, footsteps scaled to the sim's noise radius, swings, hits, gunshots, groans, M to mute. No downloaded clips, so there are no licences to track.

## Animation + character models (done)
Procedural rig (src/anim): poses are 3D joints projected to 2:1 iso, so all 8 directions come from one definition. Animator turns sim state/events into poses (gait phase is distance-driven). Gait bands (stand/sneak/walk/run) are shared with the noise system (src/sim/gait.ts). Infected lunge has a 0.35 s windup (dodgeable). Models: 4 survivors, 6 infected archetypes (fisherman, logger, cannery worker, clinic staff, dock hand, townsperson) x 3 decay states x body types. Corpses stay (max 15, fade after 30 s). Dev views: ?gallery (all animations x 8 directions), ?gallery=looks (models), &zoom=2 to inspect.

## Milestones 2-4 (done, 2026-12-06)
- **M2 survival + crafting + save:** hunger/thirst/health, day/night, local save (all earlier) plus crafting basics: rags, scrap and planks from loot become bandages, pistol ammo and barricade kits (`src/sim/craft.ts`, CRAFT panel / C key).
- **M3 infected + combat + noise:** already met (sight/hearing AI, melee + pistol, noise). Added horde steering: each chaser takes a personal slot on a ring around the player and separates from others, so a crowd surrounds instead of queueing (`chaseSlot`, `separation` in `src/sim/zombie.ts`). One in ten infected is a slow crawler.
- **M4 base + power + vehicles-lite** (`src/sim/base.ts`, `src/baselayer.ts`):
  - Barricade kit on a building's door tile: solid until infected chewing on it break it (`barricadeHp`), removable for a plank.
  - Generator (indoors) takes fuel cans, lights its room at night, and is loud (noise pulses draw infected).
  - Three drivable cars on the road crossings: faster than walking, burn fuel, loud, run infected down, infected cannot hurt the driver.
  - One context button: LOOT / DRIVE / EXIT CAR / START / STOP / REMOVE.
- **Install:** production build is an offline PWA (manifest, icons, service worker); it needs https to install offline (see README note in the report). Quality preset button persists for the installed app.
- Not done: base building beyond door barricades (no walls/furniture), car damage/repair, generator lights beyond a night glow, real-device frame-rate numbers.

## Character creator + ship pass (2026-12-07)
- **Creator** (`src/creator.tsx`): step 1 identity/hair+face/clothes/accessories with swatches, step 2 occupation and point-balanced traits; randomize; presets (localStorage + JSON import/export). Data: `src/data/{creator,occupations,traits}.json`; model: `src/sim/appearance.ts`; points/conflicts: `src/sim/skills.ts` (`remainingPoints`, `validTraits`). The layered figure is `src/anim/layered.ts` (tinted atlases `L_<sex>_<layer>`); without the atlases it falls back to the procedural puppet, so the creator works today.
- **Layer sprites** are rendered by `blender/layers_render.py` (run via `layers_run.py -- <m|f> <outdir> all <k>/2`, resumable) and packed by `blender/pack_layers.py <sex> <src> <out>`. STATUS: about 75% rendered on the dev PC (`C:\Deadwater\blender\layers_tmp`), not yet packed or committed. To finish: relaunch the shards, pack both sexes into `public/chars/`, rebuild.
- **iPad budgets (web equivalents):** profile at 2360x1640 showed 26-42 draw calls/frame and 74-129 MB JS heap over 480 tiles of streaming. Render scale 0.78 by default with automatic stepping down on sustained low fps. ASTC, lightmaps, mesh flags, instancing and thermal notifications do not apply to this 2D web build.
- **Audio:** the constant static was an always-on rain noise bed; it now follows rain. ElevenLabs clips merged and hooked (steps by surface, engine, campfire, door bash, car door, zombie attack).
- **Searchable furniture:** fridges, dressers, lockers, shelves, desks hold loot (container with `f`), marked by a small diamond.
- **Zombies break windows:** an infected that is pressed against a window (or walled in) hits it for 3 s, then it becomes an opening with a loud noise (`smash` event, window-smash sound). **Safehouse claim:** inside a building with a barricaded door and no infected, the context button reads CLAIM; resting there heals (`TUNING.safehouseRegen`). Tests in `tests/combat.test.ts`.
- **Not done:** real stairs/second floor (tall houses are exterior-only; a real second storey needs its own floor layer in rendering, collision and AI), NPC trading.

## Review pass after the layered sprite atlases (Sonnet executor, Opus advisor)
- **Black screen after "Begin" (fixed).** The creator's live preview is a second PixiJS Application; `destroy(true)` on it also released PixiJS's global batch and texture pools, which the running game renderer shares. The first frame after Begin threw and the ticker died. Preview apps are now destroyed with `destroyApp()` (`{ removeView: true }`). `tools/smoke-newgame.cjs` replays new game, Begin, reload, death, restart, Begin and fails on the old behaviour.
- Layer atlases: a bare-fist punch no longer draws the bat; every creator option is tested to have an atlas with the body's frame names (`tests/layers.test.ts`); atlas loads are de-duplicated; saved looks are sanitised on load.
- Survivors (NPCs) are interpolated like zombies and cars. Allies now actually kill infected they beat to 0 hp, and the pull toward a survivor no longer drags infected through walls. Putting your last weapon in a crate unequips it. A broken player-built wall restores the tile it replaced.
- Saves: when browser storage is full or blocked the newest value stays readable and the game says so once (previously the stale stored save won after a reload). A failed removal can no longer resurrect a dead character.
- iPad cost: the camera zoom-out floor depends on the quality preset (battery 0.65, balanced 0.5, high 0.4). Measured with the town map in headless Chromium, render CPU per frame was about 12 ms at 0.4 (3,700 scene nodes, 118 draws) and about 5 ms at 0.5. Cost scales with the square of the zoom-out; the speeding-car pull-back no longer goes below the floor. The region map redraws from an offscreen fog canvas instead of up to 25,600 `fillRect`s per frame.
- Known and not done: every moving thing re-sorts the single `objects` container, so PixiJS rebuilds its whole instruction set each frame (about 80% of render CPU when zoomed out); a real fix is baking static chunk content and sorting only entities against nearby occluders. The HUD re-renders 10 times a second, and the sim keeps rendering at full rate behind the map and pack panels. Real-device frame times are still unmeasured.
