"""Baked (not tinted) decayed faces for the infected body layer: python layers_faces_inf.py"""
import os, random
from PIL import Image, ImageDraw, ImageFilter
W, H = 192, 230
def face(sex):
    r = random.Random(7 if sex == 'm' else 8)
    im = Image.new('RGB', (W, H), (150, 160, 140)); d = ImageDraw.Draw(im)
    for _ in range(14):   # sickly blotches
        x, y, rr = r.randint(10, W - 10), r.randint(20, H - 20), r.randint(8, 24); c = r.choice(((112, 112, 88), (128, 138, 118), (96, 104, 86)))
        d.ellipse((x - rr, y - rr, x + rr, y + rr), fill=c)
    im = im.filter(ImageFilter.GaussianBlur(5)); d = ImageDraw.Draw(im)
    sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).ellipse((22, -30, W - 22, H - 8), fill=255); sh = sh.filter(ImageFilter.GaussianBlur(26))
    im = Image.composite(im, Image.new('RGB', (W, H), (92, 96, 84)), sh); d = ImageDraw.Draw(im)
    X = lambda x: (x + 0.1) / 0.2 * W; Y = lambda z: (0.80 - z) / 0.24 * H
    ex, ez = 0.038, 0.678
    for s in (-1, 1):
        cx, cy = X(s * ex), Y(ez)
        d.ellipse((cx - 22, cy - 15, cx + 22, cy + 17), fill=(58, 56, 46))          # hollow socket
        d.ellipse((cx - 13, cy - 6, cx + 13, cy + 6), fill=(196, 202, 178))         # sunken pale eye
        d.ellipse((cx - 4, cy - 4, cx + 4, cy + 4), fill=(48, 46, 34))
        d.line((cx - 16, Y(ez + 0.032) + 2 * s, cx + 16, Y(ez + 0.028) - 2 * s), fill=(70, 68, 56), width=4)   # slack brow
        d.ellipse((cx - 16, Y(0.64), cx + 16, Y(0.625)), fill=(104, 108, 92))       # hollow cheek
    d.polygon([(X(-0.012), Y(0.655)), (X(0.012), Y(0.655)), (X(0.018), Y(0.632)), (X(-0.018), Y(0.632))], fill=(96, 100, 84))
    d.ellipse((X(-0.022), Y(0.618), X(0.022), Y(0.588)), fill=(44, 26, 26))         # slack open mouth
    d.line((X(-0.03), Y(0.618), X(0.03), Y(0.618)), fill=(96, 70, 66), width=3)
    d.line((X(0.012), Y(0.59), X(0.018), Y(0.53)), fill=(78, 40, 36), width=3)       # dried stain
    return im.filter(ImageFilter.GaussianBlur(0.6)).resize((48, 58), Image.BOX)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faces')
for s in 'mf': face(s).save(os.path.join(out, 'lay_inf_%s.png' % s))
