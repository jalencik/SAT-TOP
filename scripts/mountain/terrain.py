"""The mountain itself: ridges first, then noise, then rain. Saves terrain.npy.
World: x across, y away from the camera, height up. One unit is about 500 m."""
import sys, time
import numpy as np
from noise import F, blur, fbm, perlin, ridged, sample, smooth

N, X0, Y0, SIZE = 1200, -7.0, -1.0, 14.0
CELL = SIZE / N
t0 = time.time()
say = lambda s: print(f"{time.time() - t0:5.1f}s {s}", flush=True)
ax = (X0 + (np.arange(N) + 0.5) * CELL).astype(F)
ay = (Y0 + (np.arange(N) + 0.5) * CELL).astype(F)
X, Y = np.meshgrid(ax, ay)

# Nothing in nature is straight: the ridges are drawn on a bent sheet.
WX = X + F(0.34) * fbm(X * F(0.55), Y * F(0.55), 3, 3) + F(0.10) * fbm(X * F(1.9), Y * F(1.9), 13, 3)
WY = Y + F(0.34) * fbm(X * F(0.55), Y * F(0.55), 23, 3) + F(0.10) * fbm(X * F(1.9), Y * F(1.9), 33, 3)

A, B = (-1.0, 6.0, 3.85), (1.6, 6.35, 3.05)
MAIN = [
    # the skyline: steep under each summit, longer and lower further out
    [(-6.8, 7.9, 0.6), (-5.0, 7.3, 1.05), (-3.6, 6.9, 1.62), (-2.45, 6.45, 2.02), (-1.62, 6.15, 2.80), A,
     (-0.50, 6.10, 3.02), (0.38, 6.30, 2.20), (0.95, 6.30, 2.38), B, (2.08, 6.50, 2.42), (3.1, 6.95, 1.78), (4.7, 7.5, 1.15), (6.8, 8.2, 0.6)],
    # towards the camera
    [A, (-0.82, 5.40, 3.02), (-0.42, 4.55, 2.18), (-0.78, 3.65, 1.38), (-0.35, 2.65, 0.70), (-0.55, 1.6, 0.25)],
    [A, (-1.72, 5.42, 2.72), (-2.45, 4.65, 1.88), (-3.35, 3.95, 1.05), (-3.95, 2.95, 0.42)],
    [B, (1.78, 5.62, 2.36), (2.25, 4.85, 1.62), (1.95, 3.85, 0.92), (2.3, 2.8, 0.38)],
    [B, (2.55, 5.80, 2.10), (3.55, 5.10, 1.28), (4.5, 4.2, 0.58)],
    [(-2.45, 6.45, 2.02), (-3.40, 5.75, 1.40), (-4.6, 4.95, 0.70), (-5.5, 4.0, 0.3)],
    [(3.1, 6.95, 1.78), (4.15, 6.15, 1.12), (5.4, 5.2, 0.50)],
    # and away from it, for the shadows
    [A, (-1.3, 7.4, 1.9), (-1.6, 8.8, 0.6)],
    [B, (2.0, 7.6, 1.5), (2.4, 8.9, 0.5)],
]
rng = np.random.default_rng(8)
FLANK = 1.72                                   # how steep a side falls under its crest: about 60 degrees
height = np.full((N, N), -9.0, F)

def segment(p, q, flank):
    """Raise the ground to a ridge from p to q, only as far out as it reaches."""
    global height
    reach = max(p[2], q[2]) / flank * 1.7 + 0.5
    x0, x1 = min(p[0], q[0]) - reach, max(p[0], q[0]) + reach
    y0, y1 = min(p[1], q[1]) - reach, max(p[1], q[1]) + reach
    i0, i1 = [int(np.clip((v - X0) / CELL, 0, N)) for v in (x0, x1)]
    j0, j1 = [int(np.clip((v - Y0) / CELL, 0, N)) for v in (y0, y1)]
    if i1 - i0 < 2 or j1 - j0 < 2: return
    gx, gy = WX[j0:j1, i0:i1], WY[j0:j1, i0:i1]
    dx, dy = q[0] - p[0], q[1] - p[1]
    t = np.clip(((gx - p[0]) * dx + (gy - p[1]) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
    d = np.hypot(gx - (p[0] + t * dx), gy - (p[1] + t * dy))
    top = p[2] + t * (q[2] - p[2])
    # Steep under the crest and flatter at the foot.
    ground = top - flank * d * (1 - F(0.115) * np.minimum(d, 3.0))
    height[j0:j1, i0:i1] = np.maximum(height[j0:j1, i0:i1], ground)

def ridge(points, level, flank):
    for p, q in zip(points, points[1:]): segment(p, q, flank)
    if level == 0: return
    # Side ridges leave it left and right in turn, always downhill.
    side = 1 if rng.random() < 0.5 else -1
    for p, q in zip(points, points[1:]):
        length = np.hypot(q[0] - p[0], q[1] - p[1])
        gap = {3: 0.80, 2: 0.40, 1: 0.22}[level]
        steps = max(1, int(length / gap))
        low = -1 if q[2] < p[2] else 1        # the way down along the parent
        ux, uy = (q[0] - p[0]) / length * -low, (q[1] - p[1]) / length * -low
        for k in range(steps):
            t = (k + 0.25 + rng.random() * 0.5) / steps
            top = p[2] + t * (q[2] - p[2])
            if top < 0.35: continue
            side = -side
            turn = side * np.radians(58 + rng.normal() * 11)
            vx, vy = ux * np.cos(turn) - uy * np.sin(turn), ux * np.sin(turn) + uy * np.cos(turn)
            long = top * (0.36 + rng.random() * 0.26) * {3: 1.0, 2: 0.58, 1: 0.38}[level]
            drop = flank * (0.58 + rng.random() * 0.14)
            sx, sy = p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])
            start, bend = top - 0.02 * level, rng.normal() * 0.18
            mid = (sx + vx * long * 0.5 - vy * bend * long, sy + vy * long * 0.5 + vx * bend * long, start - drop * long * 0.5)
            end = (sx + vx * long, sy + vy * long, start - drop * long)
            ridge([(sx, sy, start), mid, end], level - 1, flank * 1.07)

for line in MAIN: ridge(line, 3, FLANK)
say("ridges")

# The valley floor, and a gentle rise of forest hills in front.
floor = F(0.10) + F(0.16) * fbm(X * F(0.7), Y * F(0.7), 41, 4) + F(0.05) * fbm(X * F(2.6), Y * F(2.6), 47, 4)
k = F(0.10)
height = np.where(np.abs(height - floor) < k, np.maximum(height, floor) + (k - np.abs(height - floor)) ** 2 / (4 * k), np.maximum(height, floor))

high = smooth(0.15, 1.6, height)
height += high * F(0.12) * (ridged(X * F(1.1) + F(0.4) * WX, Y * F(1.1), 51, 5) - F(0.42))
height += high * F(0.030) * (ridged(X * F(5.1), Y * F(5.1), 61, 4) - F(0.4))
say("noise")

def rain(h, batches, drops, steps, seed):
    """Drops run downhill, take rock along where it is steep and leave it where it is flat."""
    rng = np.random.default_rng(seed)
    n = h.shape[0]
    flat = h.ravel()
    for b in range(batches):
        px, py = rng.random(drops) * (n - 3) + 1, rng.random(drops) * (n - 3) + 1
        # More rain falls high up, where the gullies begin.
        keep = rng.random(drops) < 0.25 + 0.75 * np.clip(flat[py.astype(np.int64) * n + px.astype(np.int64)] / 2.0, 0, 1)
        px, py = px[keep], py[keep]
        dx = dy = np.zeros(px.size); speed = np.ones(px.size); water = np.ones(px.size); load = np.zeros(px.size)
        for s in range(steps):
            xi, yi = px.astype(np.int64), py.astype(np.int64)
            fx, fy = px - xi, py - yi
            k = yi * n + xi
            a, c, d, e = flat[k], flat[k + 1], flat[k + n], flat[k + n + 1]
            gx = ((c - a) * (1 - fy) + (e - d) * fy) / CELL
            gy = ((d - a) * (1 - fx) + (e - c) * fx) / CELL
            here = a * (1 - fx) * (1 - fy) + c * fx * (1 - fy) + d * (1 - fx) * fy + e * fx * fy
            dx, dy = dx * 0.08 - gx * 0.92, dy * 0.08 - gy * 0.92
            size = np.hypot(dx, dy) + 1e-9
            dx, dy = dx / size, dy / size
            nx, ny = px + dx, py + dy
            inside = (nx > 1) & (nx < n - 3) & (ny > 1) & (ny < n - 3)
            nx, ny = np.where(inside, nx, px), np.where(inside, ny, py)
            xj, yj = nx.astype(np.int64), ny.astype(np.int64)
            gx2, gy2 = nx - xj, ny - yj
            j = yj * n + xj
            there = flat[j] * (1 - gx2) * (1 - gy2) + flat[j + 1] * gx2 * (1 - gy2) + flat[j + n] * (1 - gx2) * gy2 + flat[j + n + 1] * gx2 * gy2
            fall = here - there
            room = np.maximum(fall / CELL, 0.02) * speed * water * 0.011
            drop = np.where(fall < 0, np.minimum(load, -fall), np.maximum(load - room, 0) * 0.22)
            take = np.where((fall > 0) & (load < room), np.minimum((room - load) * 0.34, fall * 0.5), 0)
            change = drop - take
            load = load + take - drop
            w = np.concatenate([change * (1 - fx) * (1 - fy), change * fx * (1 - fy), change * (1 - fx) * fy, change * fx * fy])
            flat += np.bincount(np.concatenate([k, k + 1, k + n, k + n + 1]), w, minlength=n * n).astype(F)
            speed = np.sqrt(np.clip(speed * speed + fall / CELL * 0.6, 0.05, 9))
            water *= 0.975
            px, py = nx, ny
    return flat.reshape(n, n)

raw = height.copy()
height = rain(height, int(sys.argv[1]) if len(sys.argv) > 1 else 14, 60000, 56, 5)
say("rain")
np.save("terrain.npy", height)
np.save("wear.npy", (height - raw).astype(F))      # what the water took and left: streaks for the colours
print("top", float(height.max()), "at", [float(v) for v in (ax[np.unravel_index(height.argmax(), height.shape)[1]], ay[np.unravel_index(height.argmax(), height.shape)[0]])])
