# Removes the flat light-blue backdrop from the RepDB illustrations so they sit on the app's own surfaces.
# Licence term 4 allows recolouring/cropping; this is plain pixel maths, no AI.
#  - backdrop = near-backdrop pixels connected to the image border (so enclosed white shoes/socks stay solid),
#    plus large enclosed pockets of pure backdrop (gaps between limbs);
#  - floor shadows (pale blue, next to the backdrop) become a soft neutral shadow that works on light and dark;
#  - a 2 px soft edge with colour de-contamination so no blue halo remains.
import sys, numpy as np
from PIL import Image
from scipy import ndimage as nd
BG = np.array([0xda, 0xf1, 0xfd], float)
def key(src, dst):
    im = np.array(Image.open(src).convert('RGB')).astype(float)
    edge_px = np.concatenate([im[0], im[-1], im[:, 0], im[:, -1]])
    BGc = np.median(edge_px, 0)  # each image's own backdrop, read from its border
    d = np.sqrt(((im - BGc) ** 2).sum(2))
    near = d < 26
    lab, n = nd.label(near)
    border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    sizes = nd.sum(np.ones_like(d), lab, range(1, n + 1)); means = nd.mean(d, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    for i in range(1, n + 1):
        if i in border or (sizes[i - 1] > 1500 and means[i - 1] < 9): keep[i] = True
    bg = keep[lab]
    # floor shadows: pale bluish pixels touching the backdrop
    br = im[..., 2] - im[..., 0]
    sh_c = (~bg) & (im.sum(2) > 430) & (((d < 60) & (br > 12)) | ((d < 130) & (br > 34)))
    sl, sn = nd.label(sh_c); touch = set(np.unique(sl[nd.binary_dilation(bg, iterations=1) & sh_c])) - {0}
    shadow = np.isin(sl, list(touch)) if touch else np.zeros_like(bg)
    alpha = np.ones_like(d); rgb = im.copy()
    alpha[bg] = 0
    s = np.clip((d - 20) / 80, 0, 1) * 0.42
    alpha[shadow] = s[shadow]; rgb[shadow] = [24, 34, 48]
    edge = nd.binary_dilation(bg, iterations=2) & ~bg & ~shadow
    ea = np.clip((d - 8) / 48, 0, 1)
    alpha[edge] = np.minimum(alpha[edge], ea[edge])
    a3 = alpha[..., None]
    fix = edge[..., None] & (a3 > 0.03)
    rgb = np.where(fix, (im - BGc * (1 - a3)) / np.maximum(a3, 0.03), rgb)
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').save(dst, 'WEBP', quality=90, method=6, exact=False)
if __name__ == '__main__':
    inplace = '--inplace' in sys.argv
    for s in [a for a in sys.argv[1:] if not a.startswith('--')]: key(s, s if inplace else '/tmp/k-' + s.split('/')[-1])
