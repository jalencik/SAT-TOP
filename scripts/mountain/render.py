"""Draws the mountain as a camera would see it. python render.py phone|desk scale out.png"""
import sys, time, os
import numpy as np
from PIL import Image
from noise import F, blur, fbm, perlin, ridged, sample, smooth

N, X0, Y0, SIZE = 1200, -7.0, -1.0, 14.0
CELL = SIZE / N
t0 = time.time()
say = lambda s: print(f"{time.time() - t0:5.1f}s {s}", flush=True)
rgb = lambda s: np.array([int(s[i:i + 2], 16) / 255 for i in (1, 3, 5)], F)
lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(F)
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 0, None) ** (1 / 2.4) - 0.055).astype(F)

# One lens for both: x and y of the picture in CSS pixels, f is the zoom.
VIEWS = {
    "phone": dict(w=480, h=400, f=566, cx=239.5, cy=283.0),
    "desk": dict(w=1700, h=400, f=690, cx=1462.0, cy=266.0),
}
CAM = np.array([0.05, -6.0, 1.15], F)
SUN = np.array([-0.80, -0.26, 0.46]); SUN = SUN / np.linalg.norm(SUN)

height = np.load("terrain.npy"); wear = np.load("wear.npy")

def sun_and_sky():
    """How much sun reaches each cell, and how much open sky it sees."""
    if os.path.exists("light.npy") and os.path.getmtime("light.npy") > os.path.getmtime("terrain.npy"):
        return np.load("light.npy")
    jj, ii = np.mgrid[0:N, 0:N].astype(F)
    flat = np.hypot(SUN[0], SUN[1]); ux, uy, rise = SUN[0] / flat, SUN[1] / flat, SUN[2] / flat
    gap = np.full((N, N), 9.0, F)
    d = 1.5
    while d < 420:
        above = height + F(d * CELL * rise) - sample(height, ii + F(ux * d), jj + F(uy * d))
        gap = np.minimum(gap, above / F(d * CELL))
        d *= 1.035; d += 0.4
    lit = smooth(-0.012, 0.03, gap)
    # Hollows are darker than crests, at three sizes.
    open_sky = np.ones((N, N), F)
    for r, k in ((3, 5.0), (10, 2.1), (34, 0.75)):
        open_sky *= np.clip(1 - np.maximum(blur(height, r) - height, 0) * F(k), 0.25, 1)
    out = np.stack([lit, open_sky]); np.save("light.npy", out); return out

lit_map, sky_map = sun_and_sky(); say("light")
gy_map, gx_map = np.gradient(height, CELL)
hollow = np.clip((blur(height, 5) - height) * 14, -1, 1)

def look(view, scale):
    w, h = int(view["w"] * scale), int(view["h"] * scale)
    f, cx, cy = view["f"] * scale, view["cx"] * scale, view["cy"] * scale
    sx = (np.arange(w) + 0.5 - cx) / f
    sy = (cy - (np.arange(h) + 0.5)) / f
    return w, h, sx.astype(F), sy.astype(F)

def march(field, sx, sy, depths):
    """First ground each ray meets: its depth, or nan for the sky."""
    e = field(sx[None, :] * depths[:, None] + CAM[0], np.broadcast_to(depths[:, None] + CAM[1], (depths.size, sx.size)))
    e = (e - CAM[2]) / depths[:, None]
    top = np.maximum.accumulate(e, axis=0)
    out = np.full((sy.size, sx.size), np.nan, F)
    for i in range(sx.size):
        k = np.searchsorted(top[:, i], sy)
        hit = k < depths.size
        kk = np.clip(k, 1, depths.size - 1)
        a, b = e[kk - 1, i], e[kk, i]
        t = np.clip((sy - a) / np.where(np.abs(b - a) < 1e-9, 1e-9, b - a), 0, 1)
        d = depths[kk - 1] + t * (depths[kk] - depths[kk - 1])
        out[:, i] = np.where(hit, d, np.nan)
    return out

def ground(x, y): return sample(height, (x - X0) / CELL - 0.5, (y - Y0) / CELL - 0.5)

def curve(c): return srgb(np.clip(c * (F(2.51) * c + F(0.03)) / (c * (F(2.43) * c + F(0.59)) + F(0.14)), 0, 1))
_in = np.linspace(0, 6, 6000).astype(F); _out = curve(_in)
def want(hexa): return np.interp(rgb(hexa), _out, _in).astype(F)
SKY_TOP, SKY_LOW = want("#b4cdff"), want("#e2ecff")
HAZE = want("#bdd2fb")

def paint(name, scale, strip=1300):
    view = VIEWS[name]
    w, h, all_x, sy = look(view, scale)
    pic, depth = np.zeros((h, w, 3), F), np.zeros((h, w), F)
    for a in range(0, w, strip):
        b = min(w, a + strip)
        pic[:, a:b], depth[:, a:b] = paint_strip(view, scale, a, b, w, h, all_x, sy)
        say(f"strip to {b} of {w}")
    return pic, depth

def paint_strip(view, scale, a, b, whole, h, all_x, sy):
    sx, w = all_x[a:b], b - a
    yy = ((np.arange(h) + 0.5) / h)[:, None].astype(F)
    px = ((np.arange(a, b) + 0.5) / scale)[None, :].astype(F)
    # Sky: deeper above, pale at the horizon, a little warmer towards the sun.
    t = smooth(0.0, 0.52, yy)[..., None]
    img = np.broadcast_to(SKY_TOP * (1 - t) + SKY_LOW * t, (h, w, 3)).copy()
    # The air is thickest along the ground, where the far chains stand.
    t = smooth(0.40, 0.60, yy)[..., None]
    img = img * (1 - t) + HAZE * t
    glow = np.exp(-(((px - (view["cx"] - 330)) / 330) ** 2 + ((yy * 400 - 150) / 150) ** 2))[..., None] * F(0.42)
    img = img * (1 - glow) + want("#f3f7ff") * glow
    # Thin high cloud.
    U, V = np.meshgrid(sx * 3.2, sy * 11.0)
    cloud = smooth(0.02, 0.62, fbm(U + F(0.6) * V + 40, V + 7, 71, 5, 0.55)) * smooth(0.78, 0.42, yy) * smooth(0.02, 0.40, yy) * F(0.30)
    img = img * (1 - cloud[..., None]) + cloud[..., None] * want("#f7faff")

    img = far_ranges(img, sx, sy, all_x)
    depths = np.concatenate([np.arange(6.2, 17.5, 0.0085)]).astype(F)
    d = march(ground, sx, sy, depths)
    hit = ~np.isnan(d)
    dd = np.where(hit, d, 12).astype(F)
    PX, PY = sx[None, :] * dd + CAM[0], dd + CAM[1]
    img[hit] = shade(PX, PY, dd, scale, view["f"])[hit]
    return develop(img), d

def shade(PX, PY, dd, scale, f):
    fx, fy = (PX - X0) / CELL - 0.5, (PY - Y0) / CELL - 0.5
    z = sample(height, fx, fy)
    gx, gy = sample(gx_map, fx, fy), sample(gy_map, fx, fy)
    # Stone is rough at sizes the ground itself is too coarse for.
    steep = np.hypot(gx, gy)
    sx0, sy0 = gx, gy
    e = F(0.006)
    def rough(x, y): return ridged(x * 7.5, y * 7.5 + z * 3, 81, 4, 0.62) * F(0.040) + perlin(x * 34, y * 34 + z * 11, 91) * F(0.0052)
    r0 = rough(PX, PY)
    amount = smooth(0.35, 1.0, steep) * smooth(0.25, 0.8, z)
    gx = gx + (rough(PX + e, PY) - r0) / e * amount
    gy = gy + (rough(PX, PY + e) - r0) / e * amount
    lit, open_sky = sample(lit_map, fx, fy), sample(sky_map, fx, fy)
    hole, worn = sample(hollow, fx, fy), sample(wear, fx, fy)

    # What lies there. Layers in the stone are tilted, and broken up by noise.
    big = fbm(PX * 1.3, PY * 1.3 + z, 101, 4)
    layer = np.sin((z * 21 + PX * 3.4 + big * 5.5)) * F(0.5) + F(0.5)
    stone = lin(rgb("#6d748c")) * (1 - layer[..., None]) + lin(rgb("#545d7c")) * layer[..., None]
    stone = stone * (F(0.82) + F(0.5) * r0[..., None] / F(0.04) * F(0.55))
    tops = perlin(PX * 26, PY * 26 + z * 20, 171) + F(0.6) * perlin(PX * 55, PY * 55 + z * 40, 172)
    grass = lin(rgb("#22355c")) * (F(0.75) + F(1.1) * np.clip(tops + F(0.35), 0, 1))[..., None]
    patch = fbm(PX * 4.2, PY * 4.2 + z * 2, 141, 5, 0.6)
    low = smooth(1.02, 0.80, z + big * F(0.8) + patch * F(0.9) + tops * F(0.30)) * smooth(1.75, 1.25, steep + patch * F(0.6))
    base = stone * (1 - low[..., None]) + grass * low[..., None]
    # Snow lies high, on what is not too steep, and stays longest in the gullies.
    slope_real = np.hypot(gx, gy)
    line = F(1.62) + F(0.42) * big + F(0.10) * perlin(PX * 6, PY * 6, 121)
    snow = smooth(-0.16, 0.30, z - line + hole * F(0.55) - np.maximum(slope_real - F(1.32), 0) * F(0.62))
    snow = np.maximum(snow, smooth(0.25, 0.75, hole) * smooth(1.15, 1.75, z) * smooth(1.6, 1.1, slope_real) * F(0.9))
    base = base * (1 - snow[..., None]) + lin(rgb("#f3f7ff")) * snow[..., None]
    # Snow fills the small holes, so it is smoother than the stone beside it.
    calm = snow * F(0.72)
    gx, gy = gx * (1 - calm) + sx0 * calm, gy * (1 - calm) + sy0 * calm
    n = np.stack([-gx, -gy, np.ones_like(gx)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)

    face = np.clip((n * SUN.astype(F)).sum(-1), 0, 1)
    face = face * (1 - F(0.35) * snow) + F(0.35) * snow * np.sqrt(face)      # snow scatters
    sun = np.array([1.0, 0.915, 0.775], F) * F(1.56)
    sky = np.array([0.37, 0.53, 1.0], F) * F(0.43)
    back = np.array([0.30, 0.44, 0.80], F) * F(0.07)
    side = np.clip(n[..., 0] * F(0.55) - n[..., 1] * F(0.75), -1, 1)      # open sky on the shaded side
    up = F(0.36) + F(0.50) * n[..., 2] + F(0.34) * side
    light = (face * lit)[..., None] * sun + (up * open_sky)[..., None] * sky + (F(1) - n[..., 2])[..., None] * back
    c = base * light
    # Air: paler with distance, and mist lying in the valley.
    far = 1 - np.exp(-np.maximum(dd - 9.5, 0) * F(0.050))
    # Far off, a screen line crosses many patches of mist at once, which would draw
    # them as thin level stripes: the patches fade out there.
    near = smooth(12.5, 8.0, dd)
    mist = np.exp(-np.maximum(z - F(0.02), 0) * F(1.9)) * F(0.42) * smooth(7.0, 11.0, dd) * (F(1) + F(0.7) * near * fbm(PX * F(0.8) + z, PY * F(0.8), 151, 3))
    a = 1 - (1 - far) * (1 - mist)
    edge = np.maximum(smooth(5.2, 7.2, np.abs(PX)), smooth(11.0, 13.0, PY))
    a = np.maximum(a, edge)[..., None]
    veil = smooth(19.0, 7.0, dd + F(1.6) * near * fbm(PX * F(0.35), PY * F(0.9), 161, 3))[..., None]
    air = HAZE * (1 - veil) + want("#86a5ea") * veil
    return c * (1 - a) + air * a

def far_ranges(img, sx, sy, all_x):
    """Three chains behind, each one paler than the one before."""
    for depth, tall, seed, air, wide in ((46, 5.4, 7, 0.80, 9.5), (31, 3.7, 19, 0.64, 6.2), (21.5, 2.15, 31, 0.46, 4.2)):
        n = 700
        y = np.linspace(depth - wide * 0.55, depth + wide * 0.3, n).astype(F)
        reach = (depth + wide * 0.3 - CAM[1]) * 1.02
        x = np.linspace(all_x[0] * reach, all_x[-1] * reach, int(min(3000, all_x.size * 1.3))).astype(F)
        XX, YY = np.meshgrid(x, y)
        s = F(1 / wide)
        crest = np.exp(-((YY - depth) / (wide * 0.30)) ** 2)
        g = crest * (F(0.34) + F(0.85) * ridged(XX * s * 1.5, YY * s * 1.5, seed, 6, 0.52) + F(0.45) * fbm(XX * s * 0.8, YY * s * 0.8, seed + 3, 2)) * tall
        gy, gx = np.gradient(g, y[1] - y[0], x[1] - x[0])
        cellx, celly = x[1] - x[0], y[1] - y[0]
        field = lambda px, py: sample(g, (px - x[0]) / cellx, (py - y[0]) / celly)
        dep = (y - CAM[1])[::1]
        d = march(field, sx, sy, np.linspace(dep[0], dep[-1], 900).astype(F))
        hit = ~np.isnan(d); dd = np.where(hit, d, depth).astype(F)
        px, py = sx[None, :] * dd + CAM[0], dd + CAM[1]
        ax_, ay_ = (px - x[0]) / cellx, (py - y[0]) / celly
        zx, zy, z = sample(gx, ax_, ay_), sample(gy, ax_, ay_), sample(g, ax_, ay_)
        nn = np.sqrt(zx * zx + zy * zy + 1)
        face = np.clip((-zx * SUN[0] - zy * SUN[1] + SUN[2]) / nn, 0, 1).astype(F)
        snow = smooth(tall * 0.42, tall * 0.72, z + tall * F(0.10) * perlin(px * 2, py * 2, seed + 9))[..., None]
        base = lin(rgb("#5b6896")) * (1 - snow) + lin(rgb("#f3f7ff")) * snow
        c = base * (face[..., None] * np.array([1.0, 0.93, 0.82], F) * 1.5 + np.array([0.24, 0.42, 1.0], F) * 0.40)
        a = (air + (1 - air) * np.exp(-z / tall * 3.0))[..., None]
        c = c * (1 - a) + HAZE * a
        img[hit] = c[hit]
    return img

def develop(img):
    return curve(img)

NAVY = rgb("#10235a")

def still(pic, depth, scale):
    """The mist beyond the foot of the mountain has no edge: where the ground of
    the picture stops, a level line would show, so that strip is blurred up and
    down. Nothing nearer is touched."""
    h, w, _ = pic.shape
    yy = ((np.arange(h) + 0.5) / scale).astype(F)
    far = np.where(np.isnan(depth), F(1), smooth(10.5, 13.5, depth)).astype(F)
    m = far * (smooth(286, 300, yy) * smooth(372, 352, yy))[:, None]
    r = int(22 * scale); k = np.exp(-0.5 * (np.arange(-r, r + 1) / (9 * scale)) ** 2); k = (k / k.sum()).astype(F)
    a, b = max(0, int(286 * scale) - r - 1), min(h, int(372 * scale) + r + 1)
    part, weight = pic[a:b] * far[a:b, :, None], far[a:b]
    pad = lambda v: np.concatenate([np.repeat(v[:1], r, 0), v, np.repeat(v[-1:], r, 0)], 0)
    P, W = pad(part), pad(weight)
    soft, total = np.zeros_like(part), np.zeros_like(weight)
    for i, v in enumerate(k):
        soft += P[i:i + part.shape[0]] * v; total += W[i:i + part.shape[0]] * v
    soft = np.where(total[..., None] > 1e-3, soft / np.maximum(total, 1e-3)[..., None], pic[a:b])
    out = pic.copy()
    out[a:b] = pic[a:b] * (1 - m[a:b, :, None]) + soft * m[a:b, :, None]
    return out

def forest(pic, scale, seed=4):
    """Spruces in three rows. The nearest one is exactly the page's navy, so the
    picture has no bottom edge."""
    h, w, _ = pic.shape
    rng = np.random.default_rng(seed)
    x = np.arange(w) / scale
    rows = [  # where the row stands, how it rolls, how tall its trees are, how close together, colour
        (347, 3.0, (3, 7), 1.7, "#6f8fd6", 0.0),
        (354, 4.0, (6, 12), 2.8, "#4666b4", 0.0),
        (366, 5.5, (10, 20), 4.2, "#29468f", 0.0),
        (386, 6.5, (13, 33), 5.2, "#10235a", 1.0),
    ]
    for at, wave, (small, tall), gap, colour, solid in rows:
        c = rgb(colour)
        ground_y = at + wave * 1.8 * fbm(x / 110 + at, np.zeros_like(x), seed + at, 3) + wave * 0.5 * np.sin(x / 71 + at)
        mask = np.zeros((h, w), F)
        yy = (np.arange(h) + 0.5) / scale
        mask = np.maximum(mask, smooth(-0.4, 0.4, yy[:, None] - ground_y[None, :]).astype(F))
        px = -10.0
        while px < w / scale + 10:
            # Trees stand in groups with openings between them.
            group = float(perlin(np.array([px / 46.0]), np.array([at * 0.37]), seed + 5)[0])
            px += gap * (0.35 + rng.random() * 0.9) * (1.0 + max(0.0, -group) * 4.5)
            tree = small + (tall - small) * rng.random() ** 1.5 * (0.70 + max(0.0, group) * 1.1)
            foot = float(np.interp(px, x, ground_y)) + 2 + rng.random() * 2
            wide = tree * (0.36 + rng.random() * 0.16)
            j0, j1 = int((foot - tree) * scale), int((foot + 1) * scale)
            i0, i1 = int((px - wide) * scale), int((px + wide) * scale) + 1
            if i1 <= 0 or i0 >= w: continue
            i0, i1, j0, j1 = max(i0, 0), min(i1, w), max(j0, 0), min(j1, h)
            if j1 <= j0: continue
            ty = ((np.arange(j0, j1) + 0.5) / scale - (foot - tree)) / tree
            levels = 5 + tree / 4.5
            saw = (np.clip(ty, 0, 1) ** 0.9 * levels + rng.random()) % 1.0
            lean = (rng.random() - 0.5) * 0.05 * tree
            half = wide * 0.5 * np.clip(ty, 0, 1) ** 0.9 * (0.60 + 0.40 * saw) + 0.14
            left = half * (1 + 0.30 * (rng.random(ty.size) - 0.5)); right = half * (1 + 0.30 * (rng.random(ty.size) - 0.5))
            tx = (np.arange(i0, i1) + 0.5) / scale - px - lean * (1 - ty[:, None])
            edge = np.clip((np.where(tx < 0, left[:, None], right[:, None]) - np.abs(tx)) * scale + 0.5, 0, 1).astype(F)
            mask[j0:j1, i0:i1] = np.maximum(mask[j0:j1, i0:i1], edge)
        # Mist between this row and the one in front of it.
        shade_y = smooth(at - tall * 0.8, at + 10, yy)[:, None, None].astype(F)
        k = (1 - solid) * 0.42 * shade_y
        pic = pic * (1 - mask[..., None]) + (c * (1 - k) + rgb("#8eabe9") * k) * mask[..., None]
    return pic

# The way up: across the valley, to the saddle, and along the ridge to the top.
ROUTE = [(1.36, 2.55), (1.00, 3.1), (0.62, 3.75), (0.70, 4.45), (0.98, 5.0), (0.72, 5.55), (0.40, 5.92), (0.10, 5.92), (-0.22, 5.88), (-0.50, 5.88), (-0.74, 5.92), (-0.916, 5.982)]

def route(view, steps=260):
    pts = np.array(ROUTE); t = np.arange(len(pts)); tt = np.linspace(0, len(pts) - 1, steps)
    # A smooth line through the points (Catmull-Rom).
    k = np.clip(tt.astype(int), 0, len(pts) - 2); u = (tt - k)[:, None]
    p0, p1, p2, p3 = pts[np.maximum(k - 1, 0)], pts[k], pts[k + 1], pts[np.minimum(k + 2, len(pts) - 1)]
    q = 0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u ** 2 + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3)
    z = ground(q[:, 0].astype(F), q[:, 1].astype(F)) + 0.015
    d = q[:, 1] - CAM[1]
    return np.stack([view["cx"] + view["f"] * (q[:, 0] - CAM[0]) / d, view["cy"] - view["f"] * (z - CAM[2]) / d, d], 1)

if __name__ == "__main__":
    name, scale, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
    pic, d = paint(name, scale)
    np.save(out.replace(".png", "-raw.npy"), pic.astype(np.float16))
    pic = still(pic, d, scale); say("still")
    pic = forest(pic, scale); say("forest")
    np.save(out.replace(".png", "-depth.npy"), d)
    im = Image.fromarray((np.clip(pic, 0, 1) * 255 + 0.5).astype(np.uint8))
    im.save(out); say(out)
    r = route(VIEWS[name])
    np.save(out.replace(".png", "-route.npy"), r)
    from PIL import ImageDraw
    g = ImageDraw.Draw(im)
    for x, y, dist in r[::4]:
        i, j = int(x * scale), int(y * scale)
        seen = 0 <= j < d.shape[0] and 0 <= i < d.shape[1] and (np.isnan(d[j, i]) or dist < d[j, i] + 0.25)
        g.ellipse([x * scale - 3, y * scale - 3, x * scale + 3, y * scale + 3], fill="white" if seen else "red")
    im.save(out.replace(".png", "-route.png"))
    print("summit", r[-1][:2], "start", r[0][:2])
