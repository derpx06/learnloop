"""Install the mascot into the video: python mascot_prep.py [pixel-tutor dir]
Copies the animated GIFs (pixel-tutor/mascot_gifs/mascot_<pose>.gif) to public/mascot/<pose>.gif and writes
public/mascot/index.json {pose: [w, h]}. The director picks poses from this list, so adding a new GIF adds a new pose."""
import sys, os, glob, json, shutil
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "pixel-tutor")
OUT = os.path.join(HERE, "public", "mascot"); os.makedirs(OUT, exist_ok=True)
index = {}
for f in sorted(glob.glob(os.path.join(SRC, "mascot_gifs", "mascot_*.gif"))):
    name = os.path.basename(f)[7:-4]
    if name == "lesson_loop": continue                       # a demo reel, not a pose
    shutil.copy(f, os.path.join(OUT, name + ".gif")); index[name] = list(Image.open(f).size)
json.dump(index, open(os.path.join(OUT, "index.json"), "w"))
print(len(index), "poses:", " ".join(index))
