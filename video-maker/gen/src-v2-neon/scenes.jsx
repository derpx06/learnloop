import React from "react";
import { AbsoluteFill, useCurrentFrame, interpolate } from "remotion";
import { C, ACC, FONT, clamp } from "./theme";
import { Icon } from "./icons";
import { Pop, Typewriter, DrawLine, Counter, Confetti, FloatShapes, useSpring, Sfx } from "./elements";

// frame (scene-local) at which fraction `frac` of the narration has been spoken
export const cue = (s, frac, START) => {
  const w = s.words || [];
  return START + (w.length ? w[Math.min(w.length - 1, Math.floor(frac * w.length))].f : Math.floor(frac * s.audioFrames));
};
const W = 1040; // content width (the region is zoomed 1.15x, so 1196px on screen)

const Bullets = ({ s, a, q }) => (
  <>
    <div style={{ position: "absolute", right: 0, top: -20 }}><Pop at={q(0.1)} sfx={false}><Icon name={s.icon} color={a} size={230} /></Pop></div>
    {s.bullets.map((b, k) => (
      <Pop key={k} at={q(0.05 + (k * 0.8) / s.bullets.length)} from="right" style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 52, margin: "26px 0" }}>
        <div style={{ width: 28, height: 28, borderRadius: 8, background: ACC[(k + 1) % 5], flex: "none" }} /><span>{b}</span>
      </Pop>
    ))}
  </>
);

const Flow = ({ s, a, q }) => {
  const f = useCurrentFrame(), n = s.nodes.length, gap = 90, bw = (W - gap * (n - 1)) / n, y = 130;
  const at = (k) => q(0.05 + (k * 0.75) / n);
  const dot = (f * 7) % (W - 60);
  return (
    <div style={{ position: "relative", height: 320 }}>
      <svg width={W} height={320} style={{ position: "absolute", left: 0, top: 0 }}>
        {s.nodes.slice(1).map((_, k) => <DrawLine key={k} x1={k * (bw + gap) + bw + 8} y1={y} x2={(k + 1) * (bw + gap) - 8} y2={y} at={at(k + 1) - 8} dur={10} color={a} />)}
        {f > at(n - 1) + 20 && <circle cx={30 + dot} cy={y + 150} r="12" fill={C.yellow} />}
        {f > at(n - 1) + 20 && <line x1="30" y1={y + 150} x2={W - 30} y2={y + 150} stroke={C.mut} strokeWidth="3" strokeDasharray="4 12" opacity=".5" />}
      </svg>
      {s.nodes.map((t, k) => (
        <Pop key={k} at={at(k)} style={{ position: "absolute", left: k * (bw + gap), top: y - 110, width: bw, height: 220, background: C.card, borderRadius: 28, borderBottom: `10px solid ${ACC[(k + 1) % 5]}`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 48, fontWeight: 700, textAlign: "center", padding: 10 }}>
          <div style={{ fontSize: 30, color: ACC[(k + 1) % 5], marginBottom: 8 }}>STEP {k + 1}</div>{t}
        </Pop>
      ))}
    </div>
  );
};

const BigNumber = ({ s, a, q }) => {
  const f = useCurrentFrame(), at = q(0.05), p = interpolate(f, [at, at + 40], [0, 1], clamp), R = 210, Cc = 2 * Math.PI * R;
  return (
    <div style={{ position: "relative", width: W, height: 520 }}>
      <svg width="520" height="520" style={{ position: "absolute", left: 40, top: 0, transform: "rotate(-90deg)" }}>
        <circle cx="260" cy="260" r={R} stroke={C.card} strokeWidth="26" fill="none" />
        <circle cx="260" cy="260" r={R} stroke={a} strokeWidth="26" fill="none" strokeLinecap="round" strokeDasharray={Cc} strokeDashoffset={Cc * (1 - 0.82 * p)} />
      </svg>
      <div style={{ position: "absolute", left: 40, top: 0, height: 520, width: 520, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: String(s.value).length > 6 ? 72 : String(s.value).length > 4 ? 100 : 140, fontWeight: 800 }}><Counter value={s.value} at={at} /></div>
      <Pop at={q(0.35)} from="right" style={{ position: "absolute", left: 590, top: 150, width: 440, fontSize: 56, lineHeight: 1.2 }}>{s.label}</Pop>
      <Pop at={q(0.6)} style={{ position: "absolute", left: 590, top: 360 }}><Icon name={s.icon} color={a} size={120} /></Pop>
    </div>
  );
};

const Card = ({ d, at, side, color }) => (
  <Pop at={at} from={side} style={{ width: 485, background: C.card, borderRadius: 28, padding: "28px 32px", borderTop: `10px solid ${color}` }}>
    <div style={{ fontSize: 60, fontWeight: 800, color, marginBottom: 18 }}>{d.title}</div>
    {d.items.map((t, k) => <div key={k} style={{ fontSize: 46, margin: "16px 0", display: "flex", gap: 14 }}><span style={{ color }}>✔</span>{t}</div>)}
  </Pop>
);
const Compare = ({ s, q }) => (
  <div style={{ display: "flex", gap: 70, position: "relative" }}>
    <Card d={s.left} at={q(0.05)} side="left" color={C.pink} />
    <Pop at={q(0.4)} style={{ position: "absolute", left: 485 + 35 - 40, top: 130, width: 80, height: 80, borderRadius: 40, background: C.yellow, color: C.dark, fontWeight: 800, fontSize: 34, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 2 }}>VS</Pop>
    <Card d={s.right} at={q(0.45)} side="right" color={C.cyan} />
  </div>
);

const Steps = ({ s, q }) => {
  const f = useCurrentFrame(), n = s.steps.length, xs = s.steps.map((_, k) => 80 + (k * (W - 160)) / (n - 1 || 1));
  return (
    <div style={{ position: "relative", height: 400 }}>
      <svg width={W} height="200" style={{ position: "absolute", top: 40 }}>
        <DrawLine x1={xs[0]} y1="60" x2={xs[n - 1]} y2="60" at={q(0.05)} dur={50} color={C.mut} w={8} head={false} />
      </svg>
      {s.steps.map((t, k) => {
        const at = q(0.1 + (k * 0.7) / n), pulse = 1 + 0.08 * Math.sin(f / 5) * (f > at + 10 ? 1 : 0);
        return (
          <React.Fragment key={k}>
            <Pop at={at} style={{ position: "absolute", left: xs[k] - 60, top: 40, width: 120, height: 120, borderRadius: 60, background: ACC[(k + 1) % 5], color: C.dark, fontSize: 64, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", transform: `scale(${pulse})` }}>{k + 1}</Pop>
            <Pop at={at + 6} from="down" sfx={false} style={{ position: "absolute", left: xs[k] - 150, top: 190, width: 300, textAlign: "center", fontSize: 44, fontWeight: 700 }}>{t}</Pop>
          </React.Fragment>
        );
      })}
    </div>
  );
};

const hash = (w) => { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 9000; return h + 1000; };
const Tokens = ({ s, q }) => (
  <>
    <div style={{ fontSize: 34, letterSpacing: 6, color: C.mut, marginBottom: 12 }}>WHAT YOU TYPE</div>
    <Pop at={q(0)} sfx={false} style={{ fontSize: 66, marginBottom: 50, transformOrigin: "left" }}>“{s.tokens.join("").trim()}”</Pop>
    <div style={{ fontSize: 34, letterSpacing: 6, color: C.mut, marginBottom: 18 }}>WHAT AI SEES</div>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
      {s.tokens.map((t, k) => (
        <Pop key={k} at={q(0.08 + (k * 0.7) / s.tokens.length)} style={{ textAlign: "center" }}>
          <div style={{ background: ACC[k % 5], color: C.dark, fontSize: s.tokens.length > 5 ? 48 : 58, fontWeight: 700, padding: "10px 24px", borderRadius: 18, whiteSpace: "pre" }}>{t.trim()}</div>
          <div style={{ fontSize: 28, color: C.mut, marginTop: 8 }}>#{hash(t)}</div>
        </Pop>
      ))}
    </div>
  </>
);

const Bars = ({ s, a, q }) => {
  const f = useCurrentFrame(), top = s.options.reduce((m, o) => (o.p > m.p ? o : m), s.options[0]), done = f > q(0.8);
  return (
    <>
      <div style={{ fontSize: 70, marginBottom: 40 }}>
        <Typewriter text={s.prompt} at={q(0)} cps={1} />{done && <Pop at={q(0.8)} sfx={false} style={{ display: "inline-block", color: a, fontWeight: 800 }}>&nbsp;{top.word}</Pop>}
      </div>
      {s.options.map((o, k) => {
        const at = q(0.25 + k * 0.15), g = interpolate(f, [at, at + 24], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
        return (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 24, margin: "20px 0", fontSize: 46 }}>
            <div style={{ width: 200 }}>{o.word}</div>
            <div style={{ width: 620, height: 54, background: C.card, borderRadius: 14, overflow: "hidden" }}>
              <div style={{ width: `${o.p * g}%`, height: "100%", background: o === top ? a : C.violet, borderRadius: 14 }} />
            </div>
            <div style={{ width: 110, fontWeight: 700 }}>{Math.round(o.p * g)}%</div>
            <Sfx at={at} />
          </div>
        );
      })}
    </>
  );
};

const Quote = ({ s, a, q }) => (
  <div style={{ position: "relative" }}>
    <Pop at={q(0)} sfx={false} style={{ fontSize: 280, lineHeight: 0.8, color: a, fontWeight: 800 }}>“</Pop>
    <div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1.15, maxWidth: 1000 }}><Typewriter text={s.quote} at={q(0.1)} cps={0.9} /></div>
  </div>
);


const KW = /(".*?"|'.*?'|\d+(?:\.\d+)?|\b(?:let|const|var|def|print|console|log|if|else|for|return|int|str|float|True|False|None)\b)/;
const paint = (line) => line.split(KW).map((p, k) => {
  const color = /^["']/.test(p) ? C.green : /^\d/.test(p) ? C.yellow : KW.test(p) && p && !/[^\w]/.test(p) ? C.pink : C.ink;
  return <span key={k} style={{ color }}>{p}</span>;
});
const Code = ({ s, a, q }) => {
  const f = useCurrentFrame(), lines = s.code.slice(0, 4);
  const asg = lines.map((l) => l.match(/^\s*(?:let |const |var |int |str |float )?([A-Za-z_]\w*)\s*=\s*(.+?);?\s*$/)).find(Boolean);
  const done = f > q(0.8);
  return (
    <div style={{ display: "flex", gap: 40, alignItems: "center" }}>
      <div style={{ width: asg ? 600 : 880 }}>
        <Pop at={q(0)} sfx={false} style={{ background: "#0b1030", borderRadius: 24, padding: "26px 34px", fontFamily: "'DejaVu Sans Mono', Menlo, monospace", fontSize: 44, lineHeight: 1.7, border: `4px solid ${C.card}` }}>
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>{[C.pink, C.yellow, C.green].map((c) => <div key={c} style={{ width: 18, height: 18, borderRadius: 9, background: c }} />)}</div>
          {lines.map((l, k) => {
            const at = q(0.05 + (k * 0.5) / lines.length), n = Math.max(0, Math.min(l.length, Math.floor((f - at) * 1.3)));
            return <div key={k} style={{ whiteSpace: "pre", minHeight: 75 }}><span style={{ color: C.mut, marginRight: 22 }}>{k + 1}</span>{paint(l.slice(0, n))}{n > 0 && n < l.length ? <span>▌</span> : null}</div>;
          })}
        </Pop>
        {s.output ? <Pop at={q(0.8)} from="up" style={{ marginTop: 22, background: C.card, borderRadius: 18, padding: "14px 30px", fontSize: 40, fontFamily: "'DejaVu Sans Mono', Menlo, monospace" }}>
          <span style={{ color: a }}>▶ </span>{s.output}</Pop> : null}
      </div>
      {asg ? (
        <Pop at={q(0.45)} style={{ textAlign: "center", width: 380 }}>
          <div style={{ fontSize: 40, color: C.mut, marginBottom: 10 }}>variable</div>
          <div style={{ fontSize: 64, fontWeight: 800, color: a, marginBottom: 14 }}>{asg[1]}</div>
          <div style={{ border: `8px solid ${a}`, borderRadius: 24, background: C.card, padding: "26px 20px", fontSize: 70, fontWeight: 800, fontFamily: "'DejaVu Sans Mono', Menlo, monospace", wordBreak: "break-all" }}>{asg[2]}</div>
        </Pop>
      ) : null}
    </div>
  );
};

const LAY = { code: Code, bullets: Bullets, flow: Flow, bignumber: BigNumber, compare: Compare, steps: Steps, tokens: Tokens, bars: Bars, quote: Quote };

export const Scene = ({ s, i, n, dur, START }) => {
  const f = useCurrentFrame(), a = ACC[i % 5], q = (fr) => cue(s, fr, START), L = LAY[s.layout] || Bullets;
  const bar = useSpring(4, { damping: 200 });
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: FONT, color: C.ink }}>
      <FloatShapes />
      <AbsoluteFill style={{ transform: `scale(${interpolate(f, [0, dur], [1, 1.04], clamp)})` }}>
        <div style={{ position: "absolute", left: 650, top: 90 }}>
          <Pop at={2} from="left" sfx={false} style={{ display: "inline-flex", alignItems: "center", gap: 14, background: a, color: C.dark, borderRadius: 40, padding: "8px 26px", fontSize: 28, fontWeight: 800, letterSpacing: 4 }}>
            LESSON {i + 1} / {n}
          </Pop>
          <div style={{ fontSize: 88, fontWeight: 800, lineHeight: 1.05, margin: "18px 0 10px", minHeight: 96 }}><Typewriter text={s.title} at={8} cps={1.2} /></div>
          <div style={{ height: 10, width: 520 * bar, background: a, borderRadius: 5 }} />
        </div>
        <div style={{ position: "absolute", left: 650, top: 330, width: W, height: 480, zoom: 1.15, display: "flex", flexDirection: "column", justifyContent: "center" }}><L s={s} a={a} q={q} /></div>
      </AbsoluteFill>
      {i === n - 1 && <Confetti at={q(0.55)} />}
    </AbsoluteFill>
  );
};
