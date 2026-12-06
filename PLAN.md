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
