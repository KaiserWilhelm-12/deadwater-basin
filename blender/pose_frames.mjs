// node blender/pose_frames.mjs  ->  blender/pose_frames.json: per clip, the weapons drawn in hand and each frame's joint angles,
// computed by the game's own pose code (src/anim/pose.ts) from its clip table (src/anim/clips.ts). layers_render_v2.py reads it.
import { writeFileSync } from 'node:fs';
import { HUMAN_CLIPS, INFECTED_CLIPS } from '../src/anim/clips.ts';
import { angles, NEUTRAL } from '../src/anim/pose.ts';

const dump = (table) => Object.fromEntries(Object.entries(table).map(([clip, spec]) => [clip, {
  weapons: spec.weapons ?? [],
  frames: Array.from({ length: spec.n }, (_, i) => { const p = { ...NEUTRAL, ...spec.at(i, spec.n) }; return { ...angles(p), flinch: p.flinch, death: p.death }; }),
}]));
const out = new URL('./pose_frames.json', import.meta.url);
writeFileSync(out, JSON.stringify({ human: dump(HUMAN_CLIPS), infected: dump(INFECTED_CLIPS) }));
console.log('wrote', out.pathname);
