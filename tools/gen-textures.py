"""Generate Deadwater ground textures with a local ComfyUI (text prompts only; no reference images).
Usage: python tools/gen-textures.py [name ...]   (needs ComfyUI on 127.0.0.1:8188 with DreamShaperXL_Lightning)
Provenance: prompts and seeds below are the record of how each texture was made."""
import json, sys, time, urllib.request, io
from PIL import Image
import numpy as np

HOST = "http://127.0.0.1:8188"
CKPT = "DreamShaperXL_Lightning.safetensors"
NEG = "perspective, horizon, sky, objects, people, text, logo, watermark, vignette, border, frame, shadow gradient, 3d render, cartoon"
# name: (prompt, seed, (r,g,b) target mean colour, saturation)
TEX = {
    "asphalt": ("flat top-down photo texture of wet dark asphalt road surface, fine gravel grain, hairline cracks, evenly lit, overcast, muted", 11, (46, 52, 58), 0.45),
    "moss": ("flat top-down photo texture of damp mossy grass and clover ground, pacific northwest, evenly lit, overcast, muted green", 23, (63, 79, 58), 0.55),
    "gravel": ("flat top-down photo texture of wet gravel and mud ground, small stones, evenly lit, overcast, muted brown grey", 37, (77, 74, 62), 0.5),
    "water": ("flat top-down texture of dark murky estuary water surface with soft ripples, teal grey, evenly lit, muted", 41, (37, 65, 74), 0.6),
}

def post(path, data=None):
    req = urllib.request.Request(HOST + path, data=json.dumps(data).encode() if data else None, headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))

def workflow(prompt, seed):
    return {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": CKPT}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": NEG, "clip": ["1", 1]}},
        "4": {"class_type": "EmptyLatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 1}},
        "5": {"class_type": "KSampler", "inputs": {"model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0],
              "seed": seed, "steps": 6, "cfg": 1.5, "sampler_name": "dpmpp_sde", "scheduler": "karras", "denoise": 1.0}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"images": ["6", 0], "filename_prefix": "deadwater_tex"}},
    }

def generate(prompt, seed):
    pid = post("/prompt", {"prompt": workflow(prompt, seed)})["prompt_id"]
    for _ in range(300):
        h = json.load(urllib.request.urlopen(f"{HOST}/history/{pid}", timeout=30))
        if pid in h:
            im = h[pid]["outputs"]["7"]["images"][0]
            raw = urllib.request.urlopen(f"{HOST}/view?filename={im['filename']}&subfolder={im['subfolder']}&type={im['type']}", timeout=60).read()
            return Image.open(io.BytesIO(raw)).convert("RGB")
        time.sleep(1)
    raise TimeoutError(pid)

def seamless(img):
    """Offset by half and cross-fade the seams so the result tiles."""
    a = np.asarray(img, dtype=np.float32)
    n = a.shape[0]
    sh = np.roll(np.roll(a, n // 2, 0), n // 2, 1)
    r = np.abs(np.linspace(-1, 1, n))
    wx, wy = r[None, :], r[:, None]
    w = np.clip(np.maximum(wx, wy) * 1.0, 0, 1)[..., None] ** 2  # 1 at borders of the original -> use shifted copy there
    out = a * (1 - w) + sh * w
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

def grade(img, target, sat):
    """Pull toward the Deadwater palette: desaturate, then shift mean colour to target while keeping local detail."""
    a = np.asarray(img, dtype=np.float32)
    g = a.mean(axis=2, keepdims=True)
    a = g + (a - g) * sat
    detail = a - a.mean(axis=(0, 1), keepdims=True)
    out = np.array(target, dtype=np.float32) + detail * 0.55
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

if __name__ == "__main__":
    for name in (sys.argv[1:] or TEX):
        prompt, seed, target, sat = TEX[name]
        print("generating", name, flush=True)
        raw = generate(prompt, seed)
        raw.save(f"tools/raw_{name}.png")
        out = grade(seamless(raw), target, sat).resize((256, 256), Image.LANCZOS)
        out.save(f"public/tex/{name}.png")
        print("saved", name)
