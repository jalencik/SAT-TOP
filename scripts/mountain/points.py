"""Prints the way up as 56 points the same distance apart, for src/components/climb/way.ts.
python points.py phone-route.npy"""
import sys
import numpy as np

r = np.load(sys.argv[1])[:, :2]
far = np.r_[0, np.cumsum(np.hypot(*np.diff(r, axis=0).T))]
t = np.linspace(0, far[-1], 56)
for x, y in zip(np.interp(t, far, r[:, 0]), np.interp(t, far, r[:, 1])):
    print(f"[{x:.1f}, {y:.1f}],", end=" ")
print()
