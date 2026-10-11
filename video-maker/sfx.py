"""Synthesised sound effects + quiet pad (numpy only, no AI). usage: python sfx.py"""
import numpy as np, wave, os
R = 44100
os.makedirs("public/sfx", exist_ok=True)
def save(name, x):
    x = np.clip(x, -1, 1); w = wave.open(f"public/sfx/{name}.wav", "wb")
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(R); w.writeframes((x * 32000).astype("<i2").tobytes()); w.close()
t = np.arange(int(R * .12)) / R                      # pop: rising blip
save("pop", np.sin(2 * np.pi * (500 + 2500 * t) * t) * np.exp(-t * 28) * .8)
t = np.arange(int(R * .5)) / R                       # whoosh: swept noise
n = np.random.default_rng(1).normal(size=t.size)
env = np.sin(np.pi * t / t[-1]) ** 2
save("whoosh", np.convolve(n, np.ones(40) / 40, "same") * env * .9)
t = np.arange(R * 30) / R                            # pad: soft chord, 30 s
pad = sum(np.sin(2 * np.pi * f * t) for f in (110, 164.8, 220, 277.2)) / 4 * (.7 + .3 * np.sin(2 * np.pi * .15 * t))
save("pad", pad * .6)
print("ok", os.listdir("public/sfx"))
