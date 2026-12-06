"""Painted frontal face texture per character (PIL, system python): python faces.py <name>. Mapped by planar projection in dw_body (x in [-.1,.1], z in [.56,.80])."""
import sys, os, random
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mpfb_chars import CAST
W, H = 192, 230
def rgb(c, f=1.0): return tuple(max(0, min(255, int(v * f))) for v in ((c >> 16) & 255, (c >> 8) & 255, c & 255))
def face(name):
    L = CAST[name]; sk = L['skin_col']; rnd = random.Random(sum(map(ord, name))); decay = L.get('decay', 0)
    im = Image.new('RGB', (W, H), rgb(sk)); d = ImageDraw.Draw(im)
    # soft form shading: darker toward the sides and under the jaw
    sh = Image.new('L', (W, H), 0); sd = ImageDraw.Draw(sh); sd.ellipse((22, -30, W - 22, H - 8), fill=255); sh = sh.filter(ImageFilter.GaussianBlur(26))
    dark = Image.new('RGB', (W, H), rgb(sk, 0.62)); im = Image.composite(im, dark, sh); d = ImageDraw.Draw(im)
    X = lambda x: (x + 0.1) / 0.2 * W; Y = lambda z: (0.80 - z) / 0.24 * H
    ex = 0.038; ez = 0.678
    for s in (-1, 1):
        cx, cy = X(s * ex), Y(ez); rx, ry = 13, 6
        d.ellipse((cx - rx - 4, cy - ry - 4, cx + rx + 4, cy + ry + 5), fill=rgb(sk, 0.78 if decay == 0 else 0.45))      # socket / eye bags
        d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(226, 224, 214) if decay < 2 else (190, 190, 170))
        d.ellipse((cx - 5, cy - 5, cx + 5, cy + 5), fill=(48, 36, 28) if decay == 0 else (30, 24, 20)); d.ellipse((cx - 2, cy - 2, cx + 2, cy + 2), fill=(8, 6, 6))
        by = Y(ez + 0.03); hair = rgb(L.get('hair_col') or 0x2a2a2a, 0.85)
        d.line((cx - rx - 2, by + 2 * s * 0, cx + rx + 3, by - 2), fill=hair, width=5)
    d.polygon([(X(-0.012), Y(0.655)), (X(0.012), Y(0.655)), (X(0.02), Y(0.628)), (X(-0.02), Y(0.628))], fill=rgb(sk, 0.82))   # nose
    d.line((X(-0.025), Y(0.608), X(0.025), Y(0.608)), fill=rgb(sk, 0.4) if decay == 0 else (60, 30, 28), width=3)             # mouth
    if L.get('mask'):   # surgical mask over nose/mouth
        d.polygon([(X(-0.075), Y(0.648)), (X(0.075), Y(0.648)), (X(0.07), Y(0.575)), (X(0.0), Y(0.552)), (X(-0.07), Y(0.575))], fill=(150, 198, 206))
        d.line((X(-0.07), Y(0.62), X(0.07), Y(0.62)), fill=(110, 160, 170), width=2)
    if L.get('stubble'):
        b = Image.new('L', (W, H), 0); bd = ImageDraw.Draw(b); bd.polygon([(X(-0.08), Y(0.66)), (X(0.08), Y(0.66)), (X(0.07), Y(0.55)), (X(-0.07), Y(0.55))], fill=150)
        b = b.filter(ImageFilter.GaussianBlur(7)); im = Image.composite(Image.new('RGB', (W, H), rgb(L.get('hair_col') or 0x3a3a3a, 0.9)), im, b)
    if decay:  # pallor, bruising around eyes, scratches
        d = ImageDraw.Draw(im)
        for _ in range(4 + decay * 3): x = rnd.randint(20, W - 20); y = rnd.randint(40, H - 30); d.line((x, y, x + rnd.randint(-14, 14), y + rnd.randint(8, 24)), fill=(88, 30, 26), width=2)
    # fine skin noise
    px = im.load()
    for yy in range(H):
        for xx in range(W):
            n = rnd.randint(-5, 5); r, g, b2 = px[xx, yy]; px[xx, yy] = (r + n, g + n, b2 + n)
    return im.filter(ImageFilter.GaussianBlur(0.6)).resize((48, 58), Image.BOX)   # low-res hand-painted look, sampled with Closest
if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faces'); os.makedirs(out, exist_ok=True)
    for n in sys.argv[1:] or CAST: face(n).save(os.path.join(out, n + '.png'))
