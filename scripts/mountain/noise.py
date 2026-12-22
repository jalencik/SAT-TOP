"""Small numpy tools: gradient noise, blur, sampling. No packages beyond numpy."""
import numpy as np

F = np.float32

def perlin(x, y, seed):
    """Gradient noise in about [-0.7, 0.7], one cell per unit."""
    rng = np.random.default_rng(seed)
    n = 256
    ang = rng.random((n, n)).astype(F) * F(2 * np.pi)
    gx, gy = np.cos(ang).ravel(), np.sin(ang).ravel()
    xi, yi = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
    xf, yf = (x - xi).astype(F), (y - yi).astype(F)
    u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    def corner(dx, dy):
        k = ((yi + dy) % n) * n + (xi + dx) % n
        return gx[k] * (xf - dx) + gy[k] * (yf - dy)
    a, b, c, d = corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)
    top = a + u * (b - a)
    return top + v * (c + u * (d - c) - top)

def fbm(x, y, seed, octaves=5, gain=0.5, lac=2.03):
    out, amp = np.zeros(np.broadcast(x, y).shape, F), 1.0
    for o in range(octaves):
        out += F(amp) * perlin(x, y, seed + o)
        x, y, amp = x * F(lac) + F(17.3), y * F(lac) + F(9.1), amp * gain
    return out

def ridged(x, y, seed, octaves=5, gain=0.5, lac=2.07):
    """Sharp crests: 0 in the hollows, about 1 on the lines."""
    out, amp, weight, total = np.zeros(np.broadcast(x, y).shape, F), 1.0, F(1), 0.0
    for o in range(octaves):
        n = 1 - np.abs(perlin(x, y, seed + o)) * F(1.7)
        n = np.clip(n, 0, 1) ** 2 * weight
        weight = np.clip(n * F(1.8), 0, 1)
        out += F(amp) * n
        total += amp
        x, y, amp = x * F(lac) + F(31.7), y * F(lac) + F(11.9), amp * gain
    return out / F(total)

def blur(a, r):
    """Close to a gaussian of about r cells: three box blurs."""
    r = max(1, int(round(r)))
    for _ in range(3):
        for axis in (0, 1):
            pad = [(0, 0), (0, 0)]
            pad[axis] = (r + 1, r)
            c = np.cumsum(np.pad(a, pad, mode="edge").astype(np.float64), axis=axis)
            lead = c[2 * r + 1:, :] if axis == 0 else c[:, 2 * r + 1:]
            tail = c[:-(2 * r + 1), :] if axis == 0 else c[:, :-(2 * r + 1)]
            a = ((lead - tail) / (2 * r + 1)).astype(F)
    return a

def sample(a, fx, fy):
    """Bilinear, in cells; the edge goes on for ever."""
    h, w = a.shape
    fx, fy = np.clip(fx, 0, w - 1.001), np.clip(fy, 0, h - 1.001)
    xi, yi = fx.astype(np.int32), fy.astype(np.int32)
    xf, yf = (fx - xi).astype(F), (fy - yi).astype(F)
    k = yi * w + xi
    r = a.ravel()
    top = r[k] * (1 - xf) + r[k + 1] * xf
    low = r[k + w] * (1 - xf) + r[k + w + 1] * xf
    return top * (1 - yf) + low * yf

def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)
