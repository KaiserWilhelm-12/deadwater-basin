
from PIL import Image, ImageFilter
import os, json, sys
src, out = sys.argv[1:3]   # python pack_cars.py <cars.py render dir> <out dir>
CW, CH = 256, 144; names = ["sedan","pickup","hatch","van"]; dirs = ["%02d" % k for k in range(16)]
crops = []
for n in names:
    for d in dirs:
        im = Image.open(os.path.join(src, f"{n}_{d}.png")).convert("RGBA").resize((CW, CH), Image.LANCZOS)
        a = im.split()[3]; edge = a.filter(ImageFilter.MaxFilter(3)); ol = Image.new("RGBA", (CW, CH), (13,15,14,255)); ol.putalpha(edge); ol.alpha_composite(im)
        bb = ol.split()[3].getbbox() or (0,0,1,1); crops.append((f"{n}_{d}", ol.crop(bb), bb))
AW, PAD = 1024, 2; x = y = rowh = 0; place = []
for nm, c, bb in sorted(crops, key=lambda t: (-t[1].height, t[0])):
    if x + c.width + PAD > AW: x, y, rowh = 0, y + rowh + PAD, 0
    place.append((nm, c, bb, x, y)); x += c.width + PAD; rowh = max(rowh, c.height)
ah = (y + rowh + PAD + 3) // 4 * 4   # WebGL2 takes any size: a power-of-two height would waste up to half the texture memory
atlas = Image.new("RGBA", (AW, ah), (0,0,0,0)); frames = {}
for nm, c, bb, px, py in place:
    atlas.paste(c, (px, py)); frames[nm] = {"frame": {"x": px, "y": py, "w": c.width, "h": c.height}, "trimmed": True, "sourceSize": {"w": CW, "h": CH}, "spriteSourceSize": {"x": bb[0], "y": bb[1], "w": c.width, "h": c.height}}
atlas.save(os.path.join(out, "cars.png"), optimize=True)
json.dump({"frames": frames, "meta": {"image": "cars.png", "size": {"w": atlas.width, "h": atlas.height}, "scale": 1, "anchor": {"x": 128/CW, "y": 96/CH}}}, open(os.path.join(out, "cars.json"), "w"))
# contact sheet
sh = Image.new("RGBA", (len(dirs)*CW, 4*CH), (70,78,76,255))
for r_, n in enumerate(names):
    for c_, d in enumerate(dirs):
        f = frames[f"{n}_{d}"]; fr = f["frame"]; o = f["spriteSourceSize"]; sh.alpha_composite(atlas.crop((fr["x"], fr["y"], fr["x"]+fr["w"], fr["y"]+fr["h"])), (c_*CW + o["x"], r_*CH + o["y"]))
sh.save(os.path.join(out, "cars_sheet.png"))
print(atlas.size, os.path.getsize(os.path.join(out, "cars.png"))//1024, "KB")
