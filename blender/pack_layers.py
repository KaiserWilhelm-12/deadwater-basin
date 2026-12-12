"""Pack layers_tmp/<run>/<layer>/*.png into <out>/L_<sex>_<layer>.png + .json (Pixi Spritesheet hash format): python pack_layers.py <sex> <srcdir> <outdir>
Each frame is downscaled 2x, given a 1px dark outline (except thin shell layers), cropped to its bbox and shelf-packed."""
import sys, os, json, glob
from PIL import Image, ImageFilter
sex, root, out = sys.argv[1:4]; os.makedirs(out, exist_ok=True)
CW, CH = 112, 128; NO_OUTLINE = ('beard_', 'glasses', 'shades')
for ld in sorted(d for d in glob.glob(os.path.join(root, '*')) if os.path.isdir(d)):
    layer = os.path.basename(ld); files = sorted(glob.glob(os.path.join(ld, '*_*_*.png')))
    if not files: continue
    ol_on = not layer.startswith(NO_OUTLINE); crops = []
    for f in files:
        im = Image.open(f).convert('RGBA').resize((CW, CH), Image.LANCZOS)
        if ol_on:
            a = im.split()[3]; edge = a.filter(ImageFilter.MaxFilter(3)); ol = Image.new('RGBA', (CW, CH), (13, 15, 14, 255)); ol.putalpha(edge); ol.alpha_composite(im); im = ol
        bb = im.split()[3].getbbox()
        if not bb: bb = (0, 0, 1, 1)
        crops.append((os.path.basename(f)[:-4], im.crop(bb), bb))
    AW, PAD = 1024, 2; x = y = rowh = 0; place = []
    for n, c, bb in sorted(crops, key=lambda t: (-t[1].height, t[0])):
        if x + c.width + PAD > AW: x, y, rowh = 0, y + rowh + PAD, 0
        place.append((n, c, bb, x, y)); x += c.width + PAD; rowh = max(rowh, c.height)
    ah = (y + rowh + PAD + 3) // 4 * 4   # WebGL2 takes any size: a power-of-two height would waste up to half the texture memory
    atlas = Image.new('RGBA', (AW, ah), (0, 0, 0, 0)); frames = {}
    for n, c, bb, px, py in place:
        atlas.paste(c, (px, py)); frames[n] = {'frame': {'x': px, 'y': py, 'w': c.width, 'h': c.height}, 'trimmed': True, 'sourceSize': {'w': CW, 'h': CH}, 'spriteSourceSize': {'x': bb[0], 'y': bb[1], 'w': c.width, 'h': c.height}}
    name = 'L_%s_%s' % (sex, layer); atlas.save(os.path.join(out, name + '.png'), optimize=True)
    json.dump({'frames': frames, 'meta': {'image': name + '.png', 'size': {'w': atlas.width, 'h': atlas.height}, 'scale': 1}}, open(os.path.join(out, name + '.json'), 'w'))
    print(name, len(files), atlas.size, os.path.getsize(os.path.join(out, name + '.png')) // 1024, 'KB')
