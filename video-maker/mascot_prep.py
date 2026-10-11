"""Install the mascot into the video: python3 mascot_prep.py [pixel-tutor dir]   (needs opencv-python + Pillow)
Splits each animated GIF (pixel-tutor/mascot_gifs/mascot_<pose>.gif) into public/mascot/<pose>/<k>.png and writes
public/mascot/index.json {pose: {"size": [w, h], "frames": [[ms, mouthX, mouthY, scale], ...]}}.
The renderer picks the frame itself (so it knows exactly where the mouth is) and draws a talking mouth on top,
opened by the voice's loudness. The director picks poses from this list, so adding a GIF adds a pose."""
import sys, os, glob, json, shutil
import numpy as np, cv2
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "pixel-tutor")
OUT = os.path.join(HERE, "public", "mascot")


def frames(path):
    im = Image.open(path)
    for k in range(im.n_frames):
        im.seek(k); yield im.convert("RGBA").copy(), im.info.get("duration", 100)


def gray(im):
    a = np.asarray(im).astype(np.float32); al = a[..., 3:] / 255
    return (a[..., :3] * al + 255 * (1 - al)).mean(-1).astype(np.uint8)


# the glasses are the one shape every pose shares: find them, the mouth sits a fixed distance below.
# ponytail: reference crop + mouth offset measured by hand on explain.gif frame 0; re-measure if the art is redrawn
REF = gray(next(frames(os.path.join(SRC, "mascot_gifs", "mascot_explain.gif")))[0])[210:245, 152:236]
MOUTH = (42.5, 43.5)


def mouth(g):
    best = (-1, (0, 0), 1.0)
    for s in np.arange(0.8, 1.26, 0.05):
        t = cv2.resize(REF, None, fx=s, fy=s, interpolation=cv2.INTER_NEAREST)
        _, v, _, loc = cv2.minMaxLoc(cv2.matchTemplate(g, t, cv2.TM_CCOEFF_NORMED))
        if v > best[0]: best = (v, loc, float(s))
    _, (x, y), s = best
    return round(x + MOUTH[0] * s, 1), round(y + MOUTH[1] * s, 1), round(s, 2)


if os.path.isdir(OUT): shutil.rmtree(OUT)
index = {}
for f in sorted(glob.glob(os.path.join(SRC, "mascot_gifs", "mascot_*.gif"))):
    name = os.path.basename(f)[7:-4]
    if name == "lesson_loop": continue                       # a demo reel, not a pose
    os.makedirs(os.path.join(OUT, name))
    fr = []
    for k, (im, ms) in enumerate(frames(f)):
        im.save(os.path.join(OUT, name, f"{k}.png"), optimize=True)
        fr.append([ms, *mouth(gray(im))])
    index[name] = {"size": list(Image.open(f).size), "frames": fr}
json.dump(index, open(os.path.join(OUT, "index.json"), "w"))
print(len(index), "poses:", " ".join(index), "|", sum(len(v["frames"]) for v in index.values()), "frames")
