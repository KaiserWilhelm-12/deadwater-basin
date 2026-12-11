/** Item thumbnails for the character creator, cut from the layer atlases the game already ships (public/chars/L_*). */

interface Rect { x: number; y: number; w: number; h: number }
/** One frame of a layer, plus where it sits inside the 112x128 sprite cell. */
interface Crop { img: HTMLCanvasElement; x: number; y: number }
const crops = new Map<string, Promise<Crop | null>>();
let queue: Promise<unknown> = Promise.resolve(); // one atlas decoded at a time: a whole sheet is large on an iPad, the crop is tiny

function crop(id: string, frame: string): Promise<Crop | null> {
  const key = `${id}:${frame}`, hit = crops.get(key); if (hit) return hit;
  const run = async (): Promise<Crop | null> => {
    try {
      const base = `${import.meta.env.BASE_URL}chars/${id}`;
      const res = await fetch(`${base}.json`); if (!res.ok) return null;
      const f = (await res.json() as { frames: Record<string, { frame: Rect; spriteSourceSize: Rect }> }).frames[frame]; if (!f) return null;
      const img = new Image(); img.src = `${base}.png`; await img.decode();
      const c = document.createElement('canvas'); c.width = f.frame.w; c.height = f.frame.h;
      c.getContext('2d')!.drawImage(img, f.frame.x, f.frame.y, f.frame.w, f.frame.h, 0, 0, f.frame.w, f.frame.h);
      return { img: c, x: f.spriteSourceSize.x, y: f.spriteSourceSize.y };
    } catch { return null; }
  };
  const p = queue.then(run); queue = p.catch(() => null);
  crops.set(key, p); return p;
}

/** Tint like Pixi does: multiply the colour in, keep the alpha. */
function tinted(src: HTMLCanvasElement, tint: number): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'multiply'; g.fillStyle = `#${tint.toString(16).padStart(6, '0')}`; g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in'; g.drawImage(src, 0, 0);
  return c;
}

/** Item `layer` (tinted) worn on the bare body (skin-tinted), cropped around the item and sized to fit `bw` x `bh` CSS px. Null if the atlas is missing. */
export async function thumb(layer: string, tint: number, body: string, skin: number, frame: string, bw: number, bh: number): Promise<HTMLCanvasElement | null> {
  const [b, it] = await Promise.all([crop(body, frame), crop(layer, frame)]);
  if (!it) return null;
  const dst = document.createElement('canvas');
  const W = Math.max(26, it.img.width + 4), H = Math.max(26, it.img.height + 4);
  const ox = Math.round(it.x + it.img.width / 2 - W / 2), oy = Math.round(it.y + it.img.height / 2 - H / 2);
  dst.width = W; dst.height = H;
  const g = dst.getContext('2d')!;
  if (b) g.drawImage(tinted(b.img, skin), b.x - ox, b.y - oy);
  g.drawImage(tinted(it.img, tint), it.x - ox, it.y - oy);
  const s = Math.min(2, bh / H, bw / W);
  dst.style.width = `${Math.round(W * s)}px`; dst.style.height = `${Math.round(H * s)}px`;
  return dst;
}
