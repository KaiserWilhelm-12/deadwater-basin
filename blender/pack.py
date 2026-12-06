"""Pack renders_tmp/<char>/*.png into public/chars/<char>.png + .json (TexturePacker hash format, Pixi Spritesheet-compatible).
Downscales 2x (supersample), adds a 1px dark outline. Frame name: <clip>_<dir>_<i>. Anchor (feet) is the same for every frame."""
import sys, os, json, glob
from PIL import Image, ImageFilter, ImageChops
root = os.path.dirname(os.path.abspath(__file__)); name = sys.argv[1]
src = os.path.join(root, 'renders_tmp', sys.argv[2] if len(sys.argv) > 2 else name); out = os.path.join(root, '..', 'public', 'chars'); os.makedirs(out, exist_ok=True)
C = 96; files = sorted(glob.glob(os.path.join(src, '*_*_*.png')))
cols = 16; rows = -(-len(files) // cols); atlas = Image.new('RGBA', (cols * C, rows * C), (0, 0, 0, 0)); frames = {}
for k, f in enumerate(files):
    im = Image.open(f).convert('RGBA').resize((C, C), Image.LANCZOS)
    a = im.split()[3]; edge = a.filter(ImageFilter.MaxFilter(3))
    ol = Image.new('RGBA', (C, C), (13, 15, 14, 255)); ol.putalpha(edge.point(lambda v: min(255, int(v * 1.0))))
    ol.alpha_composite(im); x, y = (k % cols) * C, (k // cols) * C; atlas.paste(ol, (x, y))
    frames[os.path.basename(f)[:-4]] = {'frame': {'x': x, 'y': y, 'w': C, 'h': C}, 'sourceSize': {'w': C, 'h': C}, 'spriteSourceSize': {'x': 0, 'y': 0, 'w': C, 'h': C}}
atlas.save(os.path.join(out, name + '.png'), optimize=True)
json.dump({'frames': frames, 'meta': {'image': name + '.png', 'size': {'w': atlas.width, 'h': atlas.height}, 'scale': 1, 'anchor': {'x': 48 / C, 'y': 76 / C}}}, open(os.path.join(out, name + '.json'), 'w'))
print(name, len(files), atlas.size, os.path.getsize(os.path.join(out, name + '.png')) // 1024, 'KB')
