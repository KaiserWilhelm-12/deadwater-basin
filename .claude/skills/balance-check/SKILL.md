---
name: balance-check
description: Use when asked to check Deadwater's balance, or after changing traits, professions, skills, loot tables, weapons, stamina, hunger, thirst, fuel or other tuning values. Read-only audit for broken loops and overpowered builds.
argument-hint: "[traits|loot|weapons|survival|fuel]"
allowed-tools: Read, Grep, Glob, Bash(git log *), Bash(git diff *)
disallowed-tools: Write, Edit, NotebookEdit
---

# Deadwater balance check

Read-only: report, never edit. Check the area in `$ARGUMENTS`, or all five.

The data lives in TypeScript, not JSON or CSV. Read current values every time; never quote numbers from memory.

| Area | Read |
|------|------|
| Character creation | `src/sim/skills.ts` (TRAITS, PROFESSIONS, FX), `src/hud.tsx` (POINTS, trait toggle, Begin button), `src/sim/state.ts` (what creation applies) |
| Loot | `src/sim/items.ts` (LOOT_TABLE, LOOT_BY_KIND, RECIPES, ITEMS), `src/sim/state.ts` (how containers roll) |
| Weapons | `src/sim/items.ts` (WEAPONS), `src/sim/step.ts` (damage, wear, accuracy), repair code (grep `cond`) |
| Survival | `src/sim/items.ts` (TUNING, ITEMS eat), `src/sim/step.ts`, `src/sim/body.ts`, `src/sim/weather.ts`, `src/sim/homestead.ts` |
| Fuel | `src/sim/items.ts` (car*, gen*, fuel), `src/sim/base.ts` |

If a file or symbol has moved, grep for it. If a mechanic does not exist, say "not built" and do not judge it.

## Checks

- **Creation:** can any click order (including removing a flaw after buying traits) finish with negative points? Do the screen and the sim agree on the point pool? Which trait or profession is strictly better than another? Which flaw refunds points but barely matters (grep where each id is used; unused means free points)?
- **Loot:** per building kind, each item's share = weight / sum of weights. Every recipe ingredient and tool must be obtainable somewhere (loot, forage, farm, craft or starting kit). Flag craft loops that create more than they consume.
- **Weapons:** damage per second = dmg / cooldown; hits to kill = ceil(zombieHp / dmg); kills per weapon = hits / hits to kill; noise per kill. Flag a weapon that loses on every axis to another.
- **Survival:** minutes from full to empty for hunger and thirst, food and water needed per game day (`dayLength`), and what a loot container supplies on average. Sprint seconds and recovery seconds, with the best and worst fitness and traits.
- **Fuel:** metres per fuel can = carFuelCan / carBurn * carSpeed; compare with the 5120-tile map width (about 1 tile per metre). Generator minutes per can. Can fuel run out for good (loot is looted once)?

## Report

Verdict first: `BROKEN` (a rule can be bypassed or a loop cannot be sustained), `CONCERNS` (tuning) or `OK`. Then a table: finding, file:line, the numbers with the arithmetic, suggested change. Say what you could not assess. A judgment with no stated target is an opinion; label it so.
