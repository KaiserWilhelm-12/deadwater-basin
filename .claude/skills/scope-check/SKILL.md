---
name: scope-check
description: Use before starting a new Deadwater feature, or when asked about scope creep, whether something fits the 5 km Denver / Front Range slice, or whether it fits iPad memory, performance or heat limits. Read-only.
argument-hint: "[feature idea, or a git range]"
allowed-tools: Read, Grep, Glob, Bash(git log *), Bash(git diff *), Bash(du *)
disallowed-tools: Write, Edit, NotebookEdit
---

# Deadwater scope check

Read-only: report, never edit.

## Baseline

- **World:** one 5 km x 5 km (25 km²) Denver / Front Range square, 5120 x 5120 tiles of about 1 m (`WORLD` in `src/sim/worldgen.ts`). Real geography is compressed into it. Anything outside the square, or a second map, is creep.
- **Game:** gritty single-player zombie survival, offline, on an iPad in Safari. Server and multiplayer are deferred (`PLAN.md`). Also read `HANDOVER.md` for later decisions; they win over `PLAN.md`.
- **Originality:** genre inspiration only. No names, assets, maps or text copied from another game.

## iPad budgets

PLACEHOLDERS until measured on the real iPad, except where noted. Replace them with measured values.

| Budget | Limit |
|--------|-------|
| Frame rate | 60 fps target, never under 30 |
| Simulation tick | under 4 ms on the PC (enforced by `tests/perf.test.ts`) |
| JavaScript memory | 300 MB |
| GPU textures | 200 MB (estimate: width x height x 4 bytes per loaded atlas) |
| Download (`public/`) | 50 MB |
| Heat | 20 minutes of play with no frame-rate drop |

## Do

1. Take the feature in `$ARGUMENTS`; if it is a git range or empty, use `git log --stat` for recent work.
2. For each item: inside the world and game above? What does it add per frame, to memory, to textures and to download? Does it grow with map size (anything looping over the whole map is a red flag)? Does it change the save format (needs a migration)?
3. Measure what you can (`du -sh public`, image sizes, grep for the loops). Never report an unmeasured budget as met.

## Report

One verdict per item: `IN SCOPE`, `RISK` (name the budget), `CREEP` (suggest cutting or deferring) or `UNKNOWN` (say what to measure). End with the one thing to cut first, if any.
