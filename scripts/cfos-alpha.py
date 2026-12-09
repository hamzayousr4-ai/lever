#!/usr/bin/env python3
"""Cut the CrossFitOS 3D figures out of their studio backdrop, so they sit on Lever's own surfaces like the
illustrations. Input: the downloaded originals (scripts/fetch-cfos.py) and a per-frame matte for each one (made by
the ISNet general-use segmentation model, see scripts/cfos-matte.py). Output, per exercise, in assets/cfos/<id>/:
start.webp / peak.webp (transparent posters) and clip.webp (the loop as an animated image with transparency).

How each picture is made:
  - the matte is tidied: faint values (< 0.1) are backdrop, near-solid ones (> 0.92) are figure; isolated specks go;
  - the backdrop behind the figure is estimated from the visible backdrop around it (a smooth studio gradient), and
    removed from the edge pixels, so no brown fringe survives on a white card or a navy one;
  - props (the wall, bench or box an exercise uses) are neutral dark-grey blocks on the warm brown backdrop and never
    move: they're found by colour on the clip's time-median frame and kept as one fixed layer behind the figure, the
    same in every frame (the segmentation model alone drops walls and keeps a bench only in some frames). Each prop's outline is
    a convex polygon (it's a panel or a box), drawn clean, and a big wall is trimmed to a panel around the figure;
  - every picture of an exercise is cropped with the same square box, the union of where the figure (and any prop it
    uses: wall, bench, box) goes in the whole loop, so the poster and the clip line up exactly and nothing is ever
    squashed or cut off. Scaled evenly to 600 x 600.
The resulting pictures are adaptations of CC BY-SA 4.0 work and stay CC BY-SA 4.0 (see assets/cfos/LICENSE.md).
Usage: python3 scripts/cfos-alpha.py [raw_dir] [matte_dir] [ids...]"""
import json, os, sys, shutil
import numpy as np, cv2
from scipy import ndimage as nd
from PIL import Image

RAW = sys.argv[1] if len(sys.argv) > 1 else '/tmp/cfos_raw'
MAT = sys.argv[2] if len(sys.argv) > 2 else '/tmp/alpha'
ONLY = set(sys.argv[3:])
OUT, SIDE, MARGIN = 'assets/cfos', 600, 0.045

def tidy(a):
    a = np.clip((a - 0.1) / (0.92 - 0.1), 0, 1)
    solid = a > 0.5
    lab, n = nd.label(solid)
    if n > 1:   # drop specks far smaller than the figure (stray matte noise), keep every real part (props included)
        sizes = nd.sum(np.ones_like(a), lab, range(1, n + 1)); big = sizes.max()
        drop = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s < big * 0.002])
        a[nd.binary_dilation(drop, iterations=2) & ~nd.binary_dilation(solid & ~drop, iterations=1)] = 0
    return a

def norm_blur(img, w, s):
    num = cv2.GaussianBlur(img * w[..., None], (0, 0), s); den = cv2.GaussianBlur(w, (0, 0), s)[..., None]
    return num / np.maximum(den, 1e-5)

def cutout(rgb, a):
    """RGBA float picture: edge pixels have the backdrop taken out of them (I = a*F + (1-a)*B solved for F)"""
    I = rgb.astype(np.float32) / 255
    bgw = (a < 0.01).astype(np.float32)
    bgw = nd.binary_erosion(bgw > 0, iterations=4).astype(np.float32)
    s = max(I.shape[:2]) / 60
    B = norm_blur(I, bgw, s)
    # the figure's own colour next to each edge pixel, spread outward from where it's solid
    fw = (a > 0.97).astype(np.float32)
    Fn = norm_blur(I, fw, 2.0)
    am = np.maximum(a, 1e-3)[..., None]
    F = (I - (1 - am) * B) / am
    # thin, faint edge pixels: the solved colour gets noisy, lean on the neighbouring figure colour instead
    t = np.clip((a - 0.15) / 0.5, 0, 1)[..., None]
    F = np.clip(F * t + Fn * (1 - t), 0, 1)
    F = np.where(a[..., None] > 0.97, I, F)
    return np.dstack([F, a])

def props(med, fig_box):
    """soft mask of the exercise's props, from the median frame (RGB 0-255). The props are flat panels and boxes, so
    each one's outline is a convex polygon: the rough colour mask is replaced by its fitted polygon, drawn with clean
    anti-aliased edges (no holes, no ragged compression noise), and trimmed to a panel around the figure"""
    m = med.astype(np.float32); r, g, b = m[..., 0], m[..., 1], m[..., 2]
    sat = m.max(2) - m.min(2); lum = m.mean(2)
    # the backdrop is warm brown (blue always below green); the props are neutral grey
    neutral = (sat < 16) & (b >= g - 1) & (r - b < 10) & (lum > 8) & (lum < 160)
    neutral = nd.binary_opening(neutral, iterations=2)
    lab, n = nd.label(neutral)
    h, w = lum.shape
    if not n: return np.zeros((h, w), np.float32)
    sizes = nd.sum(np.ones_like(lum), lab, range(1, n + 1))
    S = 4; canvas = np.zeros((h * S, w * S), np.uint8)
    for i, sz in enumerate(sizes):
        if sz < lum.size * 0.004: continue
        ys, xs = np.nonzero(lab == i + 1)
        hull = cv2.convexHull(np.stack([xs, ys], 1).astype(np.int32))
        poly = cv2.approxPolyDP(hull, 0.006 * cv2.arcLength(hull, True), True)
        cv2.fillPoly(canvas, [(poly.astype(np.float32) * S + S / 2).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    mask = cv2.resize(canvas, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    # a wall can fill half the frame: keep a tidy panel around the figure instead, so the figure stays big
    x0, y0, x1, y1 = fig_box; side = max(x1 - x0, y1 - y0); g_ = side * 0.12
    panel = np.zeros_like(mask); panel[max(0, int(y0 - g_)):int(y1 + g_), max(0, int(x0 - g_)):int(x1 + g_)] = 1
    return mask * panel

def bbox(alphas, shape, t=0.05):
    h, w = shape; m = np.zeros((h, w), bool)
    for a in alphas: m |= cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA) > t
    ys, xs = np.nonzero(m)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1

def box_of(alphas, shape):
    """one square crop (in pixels of the clip frame) covering the figure in every picture, with a margin"""
    h, w = shape
    m = np.zeros((h, w), bool)
    for a in alphas: m |= cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA) > 0.05
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    side = max(x1 - x0, y1 - y0) * (1 + 2 * MARGIN)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    return cx - side / 2, cy - side / 2, side     # may run past the frame: that part is simply transparent

def crop(rgba, box, ref_w):
    """rgba at its own resolution, box in clip-frame pixels (ref_w wide): scale evenly into SIDE x SIDE"""
    k = rgba.shape[1] / ref_w
    x, y, side = (int(round(v * k)) for v in box)
    # premultiplied while resampling so the transparent surroundings don't bleed colour into the edge
    pm = np.dstack([rgba[..., :3] * rgba[..., 3:], rgba[..., 3]]).astype(np.float32)
    H, W = pm.shape[:2]; p = max(0, -x, -y, x + side - W, y + side - H)
    if p: pm = cv2.copyMakeBorder(pm, p, p, p, p, cv2.BORDER_CONSTANT, value=0)
    sq = pm[y + p:y + p + side, x + p:x + p + side]
    o = cv2.resize(sq, (SIDE, SIDE), interpolation=cv2.INTER_AREA if side > SIDE else cv2.INTER_CUBIC)
    o = np.clip(o, 0, 1); al = o[..., 3:]
    rgb = np.where(al > 1e-4, o[..., :3] / np.maximum(al, 1e-4), 0)
    return (np.dstack([np.clip(rgb, 0, 1), al]) * 255 + .5).astype(np.uint8)

def frames(path):
    cap = cv2.VideoCapture(path); out = []
    while True:
        ok, f = cap.read()
        if not ok: return out
        out.append(cv2.cvtColor(f, cv2.COLOR_BGR2RGB))

def process(cid, rec):
    rd, md, od = f'{RAW}/{cid}', f'{MAT}/{cid}', f'{OUT}/{cid}'
    clip = frames(f'{rd}/clip.mp4')
    ca = [tidy(cv2.imread(f'{md}/{k:03d}.png', 0) / 255.0) for k in range(len(clip))]
    keep = ['start'] + (['peak'] if rec.get('motion') == 'rep' and 'peak' in rec['frames'] else [])
    stills = {n: (np.array(Image.open(f'{rd}/{n}.webp').convert('RGB')), tidy(cv2.imread(f'{md}/{n}.png', 0) / 255.0)) for n in keep}
    h, w = clip[0].shape[:2]
    pr = props(np.median(np.stack(clip), 0), bbox(ca + [a for _, a in stills.values()], (h, w)))
    if pr.max() > 0:
        ca = [np.maximum(a, pr) for a in ca]
        stills = {n: (im, np.maximum(a, cv2.resize(pr, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_LINEAR))) for n, (im, a) in stills.items()}
    rec['props'] = round(float((pr > 0.5).mean()), 4)
    box = box_of(ca + [a for _, a in stills.values()], (h, w))
    if os.path.isdir(od): shutil.rmtree(od)
    os.makedirs(od)
    for n, (im, a) in stills.items():
        Image.fromarray(crop(cutout(im, a), box, w), 'RGBA').save(f'{od}/{n}.webp', 'WEBP', quality=82, alpha_quality=90, method=6, exact=False)
    fr = [Image.fromarray(crop(cutout(im, a), box, w), 'RGBA') for im, a in zip(clip, ca)]
    fps = (rec.get('clip') or {}).get('fps') or 15
    # animated WebP keeps the transparency and plays everywhere Lever runs (Safari 14+), with no player needed
    fr[0].save(f'{od}/clip.webp', save_all=True, append_images=fr[1:], duration=round(1000 / fps), loop=0,
               quality=62, alpha_quality=70, method=6, minimize_size=True, allow_mixed=False)
    rec['show'] = keep
    return os.path.getsize(f'{od}/clip.webp')

if __name__ == '__main__':
    man = json.load(open(f'{OUT}/manifest.json'))
    for cid, rec in man.items():
        if not rec or (ONLY and cid not in ONLY): continue
        if not os.path.exists(f'{MAT}/{cid}/done'): print('no matte yet', cid); continue
        n = process(cid, rec); print(cid, f'{n // 1024} KB', flush=True)
    json.dump(man, open(f'{OUT}/manifest.json', 'w'), indent=1)
