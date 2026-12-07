"""White-skin painted faces for the layered customiser (tinted by skin colour in game): python layers_faces.py"""
import os
from PIL import Image, ImageDraw, ImageFilter
W, H = 192, 230
def face(sex):
    im = Image.new('RGB', (W, H), (252, 250, 248)); d = ImageDraw.Draw(im)
    sh = Image.new('L', (W, H), 0); ImageDraw.Draw(sh).ellipse((22, -30, W - 22, H - 8), fill=255); sh = sh.filter(ImageFilter.GaussianBlur(26))
    im = Image.composite(im, Image.new('RGB', (W, H), (168, 160, 156)), sh); d = ImageDraw.Draw(im)
    X = lambda x: (x + 0.1) / 0.2 * W; Y = lambda z: (0.80 - z) / 0.24 * H
    ex, ez = 0.038, 0.678
    for s in (-1, 1):
        cx, cy = X(s * ex), Y(ez); rx, ry = 13, 6
        d.ellipse((cx - rx - 4, cy - ry - 4, cx + rx + 4, cy + ry + 5), fill=(205, 196, 192))
        d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(238, 238, 236))
        d.ellipse((cx - 5, cy - 5, cx + 5, cy + 5), fill=(58, 46, 40)); d.ellipse((cx - 2, cy - 2, cx + 2, cy + 2), fill=(10, 8, 8))
        by = Y(ez + 0.03); d.line((cx - rx - 2, by, cx + rx + 3, by - 2), fill=(70, 58, 52), width=5 if sex == 'm' else 3)
        if sex == 'f': d.line((cx - rx - 2, cy - ry - 1, cx + rx + 3, cy - ry - 2), fill=(40, 32, 30), width=2)
    d.polygon([(X(-0.012), Y(0.655)), (X(0.012), Y(0.655)), (X(0.02), Y(0.628)), (X(-0.02), Y(0.628))], fill=(214, 204, 200))
    d.line((X(-0.025), Y(0.608), X(0.025), Y(0.608)), fill=(150, 112, 108) if sex == 'f' else (120, 100, 96), width=3)
    return im.filter(ImageFilter.GaussianBlur(0.6)).resize((48, 58), Image.BOX)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'faces'); os.makedirs(out, exist_ok=True)
for s in 'mf': face(s).save(os.path.join(out, 'lay_%s.png' % s))
