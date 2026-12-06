import { Assets, Container, Graphics, Sprite, Spritesheet, Texture } from 'pixi.js';
import { octant } from './driver';
import { Look } from './look';
import { PoseParams } from './pose';
import { Puppet } from './puppet';

/** Anything the entity layer can place in the world: a Blender-rendered sprite or the procedural puppet fallback. */
export interface Figure { readonly container: Container; update(p: PoseParams, fx: number, fy: number): void; destroy(): void }

export const CLIP_FRAMES = 8;
/** Rendered screen directions; the other three octants mirror them. Octant order: 0=E,1=SE,2=S,3=SW,4=W,5=NW,6=N,7=NE. */
const OCT_DIR = ['E', 'SE', 'S', 'SE', 'E', 'NE', 'N', 'NE'];
const OCT_MIRROR = [false, false, false, true, true, true, false, false];

export function frameName(clip: 'idle' | 'walk', oct: number, i: number): { name: string; mirror: boolean } {
  return { name: `${clip}_${OCT_DIR[oct]}_${String(i).padStart(2, '0')}`, mirror: OCT_MIRROR[oct] };
}
/** Gait phase (radians) -> walk frame index. */
export const walkFrame = (phase: number): number => Math.floor((((phase / (2 * Math.PI)) % 1) + 1) % 1 * CLIP_FRAMES) % CLIP_FRAMES;

const sheets = new Map<string, Spritesheet>();
export async function loadCharAtlases(ids: string[]): Promise<void> {
  await Promise.all(ids.map(async (id) => {
    try {
      const tex = await Assets.load<Texture>(`/chars/${id}.png`);
      const data = await (await fetch(`/chars/${id}.json`)).json();
      const sheet = new Spritesheet(tex, data); await sheet.parse(); sheets.set(id, sheet);
    } catch { /* atlas missing: the puppet is used instead */ }
  }));
}
const atlasId = (look: Look) => look.name.split(' ')[0].toLowerCase();

export class SpriteFigure implements Figure {
  readonly container = new Container();
  private sprite: Sprite;
  constructor(private sheet: Spritesheet) {
    const shadow = new Graphics().ellipse(0, 0, 13, 6).fill({ color: 0x000000, alpha: 0.35 });
    this.sprite = new Sprite(sheet.textures['idle_S_00']); this.sprite.anchor.set(48 / 96, 76 / 96);
    this.sprite.scale.set(1.15); this.container.addChild(shadow, this.sprite);
  }
  update(p: PoseParams, fx: number, fy: number) {
    const o = octant(fx, fy), moving = p.amp > 0.15 && p.death === 0;
    const { name, mirror } = frameName(moving ? 'walk' : 'idle', o, moving ? walkFrame(p.phase) : Math.floor(p.t * 3) % CLIP_FRAMES);
    this.sprite.texture = this.sheet.textures[name] ?? this.sheet.textures['idle_S_00'];
    this.sprite.scale.x = mirror ? -1.15 : 1.15;
    this.sprite.rotation = p.death * (Math.PI / 2) * (mirror ? -1 : 1); // slice: no death clip yet, topple the idle frame
  }
  destroy() { this.container.destroy({ children: true }); }
}

export function makeFigure(look: Look): Figure {
  const s = sheets.get(atlasId(look));
  return s ? new SpriteFigure(s) : new Puppet(look);
}
