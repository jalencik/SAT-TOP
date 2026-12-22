# The mountain

The mountain on Home is computed, not a photo: `terrain.py` builds the ground
(ridges, noise, rain erosion), `render.py` draws it with sun, snow, woods, mist
and a forest in front. It needs Python with numpy and Pillow, nothing else.

To draw it again, work in an empty folder outside the project (the files in
between are large):

    python <project>/scripts/mountain/terrain.py
    python <project>/scripts/mountain/render.py phone 4 phone.png
    python <project>/scripts/mountain/render.py desk 3 desk.png
    node <project>/scripts/mountain/export.mjs phone.png desk.png

The two drawings take about 1 and 2 minutes. `render.py` also saves the way up
the mountain (`phone-route.npy`, `desk-route.npy`). If the ground or the camera
changed, print the new points and put them in `src/components/climb/way.ts`:

    python <project>/scripts/mountain/points.py phone-route.npy
