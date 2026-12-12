"""python preview_sheet.py <out.png> : contact sheet of v2 preview renders (layers_tmp/v2p_<sex>) vs old (full_<sex>)"""
import sys, os
from PIL import Image, ImageFilter, ImageDraw
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'layers_tmp'); CW, CH, Z = 112, 128, 2
NO_OL = ('beard_', 'glasses', 'shades'); DIRS = ('S', 'SE', 'E')
def hexc(c): return ((c >> 16) & 255, (c >> 8) & 255, c & 255)
def cell(run, layer, d, tint):
    f = os.path.join(ROOT, run, layer, 'idle_%s_00.png' % d)
    if not os.path.exists(f): return None
    im = Image.open(f).convert('RGBA').resize((CW, CH), Image.LANCZOS)
    if not layer.startswith(NO_OL):
        a = im.split()[3].filter(ImageFilter.MaxFilter(3)); ol = Image.new('RGBA', (CW, CH), (13, 15, 14, 255)); ol.putalpha(a); ol.alpha_composite(im); im = ol
    if tint:
        r, g, b, a = im.split(); t = hexc(tint)
        im = Image.merge('RGBA', (r.point(lambda v: v * t[0] // 255), g.point(lambda v: v * t[1] // 255), b.point(lambda v: v * t[2] // 255), a))
    return im
ORDER = ['body', 'body_infected', 'pants_', 'shoes_', 'top_', 'suit_', 'beard_', 'hair_', 'hat_', 'glasses', 'shades']
def build(run, parts, d):
    out = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))
    for layer, tint in sorted(parts, key=lambda p: next(i for i, o in enumerate(ORDER) if p[0].startswith(o))):
        c = cell(run, layer, d, tint)
        if c: out.alpha_composite(c)
    return out
SKIN = 0xd9b08e; SKIN2 = 0x8a5e45
OUT = {
 'm': [('body', SKIN), ('top_tee', 0x6d7a8c), ('pants_cargo', 0x5b5a46), ('shoes_boot', 0x3a2f28), ('hair_short', 0x3b2d22), ('beard_full', 0x3b2d22)],
}
def outfits(sex):
    if sex == 'm': return [
        [('body', SKIN), ('top_tee', 0x6d7a8c), ('pants_cargo', 0x5b5a46), ('shoes_boot', 0x3a2f28), ('hair_short', 0x3b2d22), ('beard_full', 0x3b2d22)],
        [('body', SKIN2), ('top_sweater', 0x7d5a4a), ('pants_wool', 0x4a4f5a), ('shoes_oxford', 0x2a2420), ('hair_messy', 0x6a5a48), ('hat_cap', 0x4a5a48)],
        [('body', SKIN), ('top_polo', 0x8a8a78), ('pants_shorts', 0x6a7a8a), ('shoes_sneaker', 0x9a9a90), ('hair_crew', 0x5a4632), ('glasses', 0x2a2a2a)]]
    return [
        [('body', SKIN), ('top_tank', 0x8a6a5a), ('pants_cargo', 0x5b5a46), ('shoes_boot', 0x3a2f28), ('hair_ponytail', 0x4a3220)],
        [('body', SKIN2), ('top_sweater', 0x5a6a5a), ('pants_skirt', 0x4a4f5a), ('shoes_flats', 0x2a2420), ('hair_long', 0x2a2018)],
        [('body', SKIN), ('top_turtle', 0x7a6a7a), ('pants_wool', 0x4a4a4a), ('shoes_trainer', 0x9a9a90), ('hair_bob', 0x6a4a30)]]
INF = lambda sex: [('body_infected', None), ('top_torn', 0x7a7468), ('pants_torn', 0x4e4a40), ('hair_matted', 0x3a3228)]
BG = (92, 98, 86, 255); GAP = 6
rows = 5; W = 2 * 3 * CW * Z + 3 * GAP; H = rows * CH * Z + (rows - 1) * GAP
sheet = Image.new('RGBA', (W, H), BG)
for si, sex in enumerate('mf'):
    runs = []
    of = outfits(sex)
    rowspec = [('v2p_' + sex, of[0]), ('v2p_' + sex, of[1]), ('v2p_' + sex, of[2]), ('v2p_' + sex, INF(sex)), ('full_' + sex, of[0])]
    for ri, (run, parts) in enumerate(rowspec):
        for di, d in enumerate(DIRS):
            c = build(run, parts, d).resize((CW * Z, CH * Z), Image.NEAREST)
            x = si * (3 * CW * Z + GAP) + di * CW * Z; y = ri * (CH * Z + GAP); sheet.alpha_composite(c, (x, y))
dr = ImageDraw.Draw(sheet)
for ri, t in enumerate(['v2 outfit 1', 'v2 outfit 2', 'v2 outfit 3', 'v2 INFECTED', 'OLD (same as outfit 1)']): dr.text((4, ri * (CH * Z + GAP) + 2), t, fill=(255, 255, 255, 255))
dr.text((W // 2 + 4, 2), 'female', fill=(255, 255, 255, 255)); dr.text((200, 2), 'male', fill=(255, 255, 255, 255))
sheet.convert('RGB').save(sys.argv[1]); print(sheet.size)
