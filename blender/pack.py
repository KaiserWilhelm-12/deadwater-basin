"""Pack renders_tmp/<char>/*.png into public/chars/<char>.png + .json (TexturePacker hash format, Pixi Spritesheet-compatible).
Downscales 2x (supersample), adds a 1px dark outline. Frame name: <clip>_<dir>_<i>. Anchor (feet) is the same for every frame."""
import sys, os, json, glob
from PIL import Image, ImageFilter, ImageChops
root = os.path.dirname(os.path.abspath(__file__)); name = sys.argv[1]
src = os.path.join(root, 'renders_tmp', sys.argv[2] if len(sys.argv) > 2 else name); out = os.path.join(root, '..', 'public', 'chars'); os.makedirs(out, exist_ok=True)
CW, CH = 112, 128; files = sorted(glob.glob(os.path.join(src, '*_*_*.png')))
# Each frame is cropped to its opaque bounding box and shelf-packed; sourceSize/spriteSourceSize keep the full cell so Pixi anchors still resolve against it.
AW, PAD = 1024, 2; crops = []
for f in files:
    im = Image.open(f).convert('RGBA').resize((CW, CH), Image.LANCZOS)
    a = im.split()[3]; edge = a.filter(ImageFilter.MaxFilter(3))
    ol = Image.new('RGBA', (CW, CH), (13, 15, 14, 255)); ol.putalpha(edge.point(lambda v: min(255, int(v * 1.0))))
    ol.alpha_composite(im); bb = ol.split()[3].getbbox() or (0, 0, 1, 1); crops.append((os.path.basename(f)[:-4], ol.crop(bb), bb))
x = y = rowh = 0; place = []
for n, c, bb in sorted(crops, key=lambda t: (-t[1].height, t[0])):   # tallest first keeps shelves tight
    if x + c.width + PAD > AW: x, y, rowh = 0, y + rowh + PAD, 0
    place.append((n, c, bb, x, y)); x += c.width + PAD; rowh = max(rowh, c.height)
ah = 1
while ah < y + rowh + PAD: ah *= 2      # power-of-two height keeps mipmapping/GPU upload friendly
atlas = Image.new('RGBA', (AW, ah), (0, 0, 0, 0)); frames = {}
for n, c, bb, px, py in place:
    atlas.paste(c, (px, py))
    frames[n] = {'frame': {'x': px, 'y': py, 'w': c.width, 'h': c.height}, 'trimmed': True, 'sourceSize': {'w': CW, 'h': CH}, 'spriteSourceSize': {'x': bb[0], 'y': bb[1], 'w': c.width, 'h': c.height}}
atlas.save(os.path.join(out, name + '.png'), optimize=True)
json.dump({'frames': frames, 'meta': {'image': name + '.png', 'size': {'w': atlas.width, 'h': atlas.height}, 'scale': 1, 'anchor': {'x': 56 / CW, 'y': 104 / CH}}}, open(os.path.join(out, name + '.json'), 'w'))
print(name, len(files), atlas.size, os.path.getsize(os.path.join(out, name + '.png')) // 1024, 'KB', atlas.width * atlas.height * 4 // 1048576, 'MiB GPU')
