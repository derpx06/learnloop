// Sketchnote style (matched to the reference video): plain near-black canvas, handwriting, ONE orange accent,
// cream UI cards, thin white lines, green ticks. No gradients, no blur.
import { staticFile, delayRender, continueRender } from "remotion";
export const C = { bg: "#0e0e0e", ink: "#f2f2f2", mut: "#8c8c8c", line: "#3a3a3a", orange: "#ff6b2c", green: "#5fd38a", blush: "#efdbe2", paper: "#f7f3ee", rose: "#c94f6d", roseDark: "#a63a57", code: "#171717", dark: "#1b1b1b" };
export const HAND = "'Gaegu', 'Comic Sans MS', cursive";
export const SERIF = "Georgia, 'Times New Roman', serif";
export const MONO = "'DejaVu Sans Mono', Menlo, monospace";
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
export const SFX = false;     // whoosh + pad (sfx.py) read as background noise under the voice; true brings them back

const h = delayRender("font");
Promise.all([[400, "gaegu-latin-400-normal.woff2"], [700, "gaegu-latin-700-normal.woff2"]].map(([w, f]) =>
  new FontFace("Gaegu", `url(${staticFile("fonts/" + f)})`, { weight: String(w) }).load().then((ff) => document.fonts.add(ff))))
  .catch(() => {}).finally(() => continueRender(h));
