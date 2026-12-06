"""Pack renders_tmp/<char>/*.png into public/chars/<char>.png + .json (TexturePacker hash format, Pixi Spritesheet-compatible).
Downscales 2x (supersample), adds a 1px dark outline. Frame name: <clip>_<dir>_<i>. Anchor (feet) is the same for every frame."""
import sys, os, json, glob
from PIL import Image, ImageFilter, ImageChops
root = os.path.dirname(os.path.abspath(__file__)); name = sys.argv[1]
src = os.path.join(root, 'renders_tmp', sys.argv[2] if len(sys.argv) > 2 else name); out = os.path.join(root, '..', 'public', 'chars'); os.makedirs(out, exist_ok=True)
CW, CH = 112, 128; files = sorted(glob.glob(os.path.join(src, '*_*_*.png')))
cols = 16; rows = -(-len(files) // cols); atlas = Image.new('RGBA', (cols * CW, rows * CH), (0, 0, 0, 0)); frames = {}
for k, f in enumerate(files):
    im = Image.open(f).convert('RGBA').resize((CW, CH), Image.LANCZOS)
    a = im.split()[3]; edge = a.filter(ImageFilter.MaxFilter(3))
    ol = Image.new('RGBA', (CW, CH), (13, 15, 14, 255)); ol.putalpha(edge.point(lambda v: min(255, int(v * 1.0))))
    ol.alpha_composite(im); x, y = (k % cols) * CW, (k // cols) * CH; atlas.paste(ol, (x, y))
    frames[os.path.basename(f)[:-4]] = {'frame': {'x': x, 'y': y, 'w': CW, 'h': CH}, 'sourceSize': {'w': CW, 'h': CH}, 'spriteSourceSize': {'x': 0, 'y': 0, 'w': CW, 'h': CH}}
atlas.save(os.path.join(out, name + '.png'), optimize=True)
json.dump({'frames': frames, 'meta': {'image': name + '.png', 'size': {'w': atlas.width, 'h': atlas.height}, 'scale': 1, 'anchor': {'x': 56 / CW, 'y': 104 / CH}}}, open(os.path.join(out, name + '.json'), 'w'))
print(name, len(files), atlas.size, os.path.getsize(os.path.join(out, name + '.png')) // 1024, 'KB')
