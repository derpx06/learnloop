import React from "react";
import { AbsoluteFill, useCurrentFrame, interpolate } from "remotion";
import { C, HAND, SERIF, MONO, clamp } from "./theme";
import { Stroke, Line, Arrow, Box, Under, Oval, Tick, OkMark, Cross, useDraw } from "./sketch";
import { Txt, UICard, Counter, useSpring } from "./elements";

// frame (scene-local) at which fraction `frac` of the narration has been spoken
export const cue = (s, frac, START) => {
  const w = s.words || [];
  return START + (w.length ? w[Math.min(w.length - 1, Math.floor(frac * w.length))].f : Math.floor(frac * s.audioFrames));
};
const est = (t, size) => String(t).length * size * 0.42;           // rough handwriting text width
const Canvas = ({ children }) => <svg width="1920" height="1080" viewBox="0 0 1920 1080" style={{ position: "absolute", inset: 0 }}>{children}</svg>;
const Dots = () => <div style={{ position: "absolute", left: 14, top: 10, display: "flex", gap: 6 }}>{[C.rose, "#e6a23c", C.green].map((c) => <i key={c} style={{ width: 9, height: 9, borderRadius: 5, background: c }} />)}</div>;

// ---- definition: term, plain meaning, one example -------------------------------------------------------
const Definition = ({ s, q }) => {
  const size = s.term.length > 14 ? 120 : 160, tw = est(s.term, size);
  return (<>
    <Canvas>
      <Under x={120} y={270 + size * 1.02} w={tw + 30} at={q(0.1)} />
      {s.example ? <Box x={120} y={770} w={est(s.example, 56) + 250} h={120} dash="16 12" color={C.mut} sw={4} at={q(0.62)} /> : null}
    </Canvas>
    <Txt x={120} y={260} w={1500} at={q(0.02)} size={size} weight={700}>{s.term}</Txt>
    <Txt x={120} y={270 + size * 1.25} w={1500} at={q(0.3)} size={68}>{s.meaning}</Txt>
    {s.example ? <><Txt x={150} y={795} w={120} at={q(0.65)} size={56} color={C.orange} weight={700}>e.g.</Txt><Txt x={285} y={795} w={1300} at={q(0.67)} size={58}>{s.example}</Txt></> : null}
    <Txt x={1640} y={230} w={200} at={q(0.5)} size={190} color={C.orange} weight={700} style={{ transform: "rotate(10deg)" }}>?</Txt>
  </>);
};

// ---- flow: cards joined by hand-drawn arrows -----------------------------------------------------------------
const Flow = ({ s, q }) => {
  const n = s.nodes.length, gap = 150, cw = Math.min(480, (1680 - (n - 1) * gap) / n), x0 = (1920 - (n * cw + (n - 1) * gap)) / 2, y = 360, h = 320;
  const at = (k) => q(0.04 + (k * 0.72) / n);
  return (<>
    <Canvas>{s.nodes.slice(1).map((_, k) => <Arrow key={k} seed={k + 3} x1={x0 + (k + 1) * cw + k * gap + 14} y1={y + h / 2} x2={x0 + (k + 1) * (cw + gap) - 14} y2={y + h / 2} at={at(k + 1) - 8} color={C.ink} />)}</Canvas>
    {s.nodes.map((t, k) => (<React.Fragment key={k}>
      <UICard x={x0 + k * (cw + gap)} y={y} w={cw} h={h} at={at(k)} rot={k % 2 ? 1.2 : -1.2}><Dots />
        <div style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center", fontFamily: SERIF, fontWeight: 700, fontSize: t.length > 12 ? 48 : 60, textAlign: "center", padding: "34px 18px 10px" }}>{t}</div></UICard>
      <Txt x={x0 + k * (cw + gap) + cw / 2} y={y + h + 40} w={cw} align="center" at={at(k) + 8} size={58} color={C.orange}>{(s.labels && s.labels[k]) || `step ${k + 1}`}</Txt>
      {k < n - 1 && s.arrows && s.arrows[k] ? <Txt x={x0 + (k + 1) * cw + k * gap + gap / 2} y={y + h / 2 - 88} w={gap + 40} align="center" at={at(k + 1)} size={40} color={C.mut}>{s.arrows[k]}</Txt> : null}
    </React.Fragment>))}
  </>);
};

// ---- timeline / steps: an axis with ticks (events: when + what) ---------------------------------------------
const Timeline = ({ s, q }) => {
  const ev = s.events || s.steps.map((w, k) => ({ when: String(k + 1), what: w })), n = ev.length, ay = 660;
  const xs = ev.map((_, k) => 260 + (k * 1400) / Math.max(1, n - 1));
  const at = (k) => q(0.08 + (k * 0.75) / n);
  return (<>
    <Canvas>
      <Arrow x1={130} y1={ay} x2={1790} y2={ay} bend={0} at={q(0.02)} dur={26} color={C.ink} />
      {xs.map((x, k) => <g key={k}><Line x1={x} y1={ay - 24} x2={x} y2={ay + 24} seed={k + 9} at={at(k)} dur={8} sw={5} color={C.ink} /><Oval cx={x} cy={ay} rx={13} ry={13} at={at(k) + 4} color={C.orange} /></g>)}
    </Canvas>
    {ev.map((e, k) => (<React.Fragment key={k}>
      <Txt x={xs[k]} y={ay - 215} w={380} align="center" at={at(k) + 4} size={e.what.length > 22 ? 50 : 58} weight={700}>{e.what}</Txt>
      <Txt x={xs[k]} y={ay + 42} w={300} align="center" at={at(k) + 8} size={58} color={C.orange}>{e.when}</Txt>
    </React.Fragment>))}
  </>);
};

// ---- table: row labels, column headers, ticks / crosses / text cells ---------------------------------------
const Table = ({ s, q, labelW = 400 }) => {
  const cols = s.columns, nc = cols.length, rows = s.rows, x0 = 120, cw = (1680 - labelW) / nc, top = 270, rh = 125, hh = 120;
  const colX = (c) => x0 + labelW + c * cw, cx = (c) => colX(c) + cw / 2, hi = s.highlight ?? 0;
  const at = (r) => q(0.12 + (r * 0.7) / rows.length);
  const bottom = top + hh + rows.length * rh;
  return (<>
    <Canvas>
      <Line x1={x0} y1={top + hh} x2={1800} y2={top + hh} at={q(0.02)} dur={16} color={C.mut} sw={3} />
      {cols.map((_, c) => (c || labelW) ? <Line key={c} seed={c + 5} x1={colX(c)} y1={top - 10} x2={colX(c)} y2={bottom} at={q(0.04)} dur={22} color={C.mut} sw={3} /> : null)}
      {rows.map((r, i) => r.slice(1).map((cell, c) => {
        const yy = top + hh + i * rh + rh / 2, v = String(cell).trim().toLowerCase();
        if (["✓", "yes", "true", "✔"].includes(v)) return <OkMark key={`${i}-${c}`} x={cx(c)} y={yy} at={at(i) + 4} />;
        if (["✗", "no", "false", "✘", "x"].includes(v)) return <Cross key={`${i}-${c}`} x={cx(c)} y={yy} at={at(i) + 4} />;
        return null;
      }))}
    </Canvas>
    {cols.map((h, c) => <Txt key={c} x={cx(c)} y={top + 14} w={cw - 20} align="center" at={q(0.06 + c * 0.05)} size={64} weight={700} color={c === hi ? C.orange : C.ink}>{h}</Txt>)}
    {rows.map((r, i) => (<React.Fragment key={i}>
      {labelW ? <Txt x={x0} y={top + hh + i * rh + 28} w={labelW - 20} at={at(i)} size={58}>{r[0]}</Txt> : null}
      {r.slice(1).map((cell, c) => {
        const v = String(cell).trim().toLowerCase();
        if (["✓", "yes", "true", "✔", "✗", "no", "false", "✘", "x"].includes(v)) return null;
        return <Txt key={c} x={cx(c)} y={top + hh + i * rh + 30} w={cw - 30} align="center" at={at(i) + 3} size={cell.length > 20 ? 44 : 54} color={v === "-" ? C.mut : C.ink}>{cell}</Txt>;
      })}
    </React.Fragment>))}
  </>);
};

const Compare = ({ s, q }) => {
  const rows = s.left.items.map((it, i) => ["", it, (s.right.items || [])[i] || ""]);
  return <Table s={{ columns: [s.left.title, s.right.title], rows, highlight: 1 }} q={q} labelW={0} />;
};

// ---- big number ---------------------------------------------------------------------------------------
const BigNumber = ({ s, q }) => {
  const at = q(0.05), size = String(s.value).length > 6 ? 230 : 300, tw = est(s.value, size) * 0.9;
  return (<>
    <Canvas>
      <Under x={960 - tw / 2} y={300 + size * 1.0} w={tw} at={at + 40} />
      <Oval cx={960} cy={300 + size * 0.5} rx={tw / 2 + 90} ry={size * 0.62} at={at + 52} dur={26} color={C.green} sw={4} />
    </Canvas>
    <Txt x={960} y={290} w={1500} align="center" at={at} size={size} weight={700}><Counter value={s.value} at={at} /></Txt>
    <Txt x={960} y={300 + size * 1.22} w={1500} align="center" at={q(0.35)} size={84} color={C.ink}>{s.label}</Txt>
  </>);
};

// ---- chart (probabilities, shares, rankings) ------------------------------------------------------------
const Chart = ({ s, q }) => {
  const f = useCurrentFrame(), opts = s.options, mx = Math.max(...opts.map((o) => o.p)), cx0 = 120, cy0 = 270, cwid = 1000, chei = 680;
  const bw = Math.min(170, (cwid - 160) / opts.length - 50), slot = (cwid - 120) / opts.length, topIdx = opts.findIndex((o) => o.p === mx);
  const tx = cx0 + 14 + 60 + topIdx * slot + slot / 2;
  return (<>
    <UICard x={cx0} y={cy0} w={cwid} h={chei} at={q(0.02)}><Dots />
      <div style={{ position: "absolute", left: 40, top: 36, fontFamily: SERIF, fontWeight: 700, fontSize: 44 }}>{s.prompt}</div>
      {opts.map((o, k) => {
        const at = q(0.18 + k * 0.12), g = interpolate(f, [at, at + 22], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) }), H = (o.p / mx) * 380 * g;
        return (<React.Fragment key={k}>
          <div style={{ position: "absolute", left: 60 + k * slot + (slot - bw) / 2, bottom: 110, width: bw, height: H, background: o.p === mx ? C.roseDark : C.rose, border: `4px solid ${C.dark}`, borderBottom: 0 }} />
          <div style={{ position: "absolute", left: 60 + k * slot, width: slot, bottom: 120 + H, textAlign: "center", fontFamily: SERIF, fontSize: 40, fontWeight: 700, opacity: g }}>{Math.round(o.p * g)}%</div>
          <div style={{ position: "absolute", left: 60 + k * slot, width: slot, bottom: 50, textAlign: "center", fontFamily: SERIF, fontSize: 40 }}>{o.word}</div>
        </React.Fragment>);
      })}
      <div style={{ position: "absolute", left: 40, right: 40, bottom: 106, height: 4, background: C.dark }} />
    </UICard>
    <Canvas><Arrow x1={1330} y1={470} x2={tx + 80} y2={cy0 + chei - 400} bend={-0.2} at={q(0.62)} color={C.orange} /></Canvas>
    <Txt x={1290} y={380} w={520} at={q(0.6)} size={74} color={C.orange}>{s.note || "most likely"}</Txt>
  </>);
};

// ---- code ------------------------------------------------------------------------------------------------------
const KW = /(".*?"|'.*?'|\d+(?:\.\d+)?|\b(?:let|const|var|def|print|console|log|if|else|for|return|int|str|float|True|False|None)\b)/;
const paint = (line) => line.split(KW).map((p, k) => <span key={k} style={{ color: /^["']/.test(p) ? C.green : /^\d/.test(p) ? C.orange : p && KW.test(p) && !/[^\w]/.test(p) ? "#e8b4c4" : C.ink }}>{p}</span>);
const Code = ({ s, q }) => {
  const f = useCurrentFrame(), lines = s.code.slice(0, 4);
  const asg = lines.map((l) => l.match(/^\s*(?:let |const |var |int |str |float )?([A-Za-z_]\w*)\s*=\s*(.+?);?\s*$/)).find(Boolean);
  const cardW = asg ? 900 : 1500, ch = lines.length * 100 + 100, p = useSpring(q(0));
  return (<>
    <div style={{ position: "absolute", left: 120, top: 290, width: cardW, height: ch, background: C.code, border: `4px solid ${C.line}`, borderRadius: 24, padding: "26px 40px", fontFamily: MONO, fontSize: 50, opacity: p, boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 10, marginBottom: 10 }}>{[C.rose, "#e6a23c", C.green].map((c) => <i key={c} style={{ width: 16, height: 16, borderRadius: 8, background: c }} />)}</div>
      {lines.map((l, k) => {
        const at = q(0.05 + (k * 0.5) / lines.length), n = Math.max(0, Math.min(l.length, Math.floor((f - at) * 1.3)));
        return <div key={k} style={{ whiteSpace: "pre", minHeight: 90 }}><span style={{ color: C.mut, marginRight: 26 }}>{k + 1}</span>{paint(l.slice(0, n))}</div>;
      })}
    </div>
    {s.output ? <Txt x={120} y={290 + ch + 40} w={1500} at={q(0.8)} size={64} color={C.green} font={MONO}>▶ {s.output}</Txt> : null}
    {asg ? (<>
      <Canvas><Arrow x1={1060} y1={470} x2={1190} y2={520} bend={-0.25} at={q(0.42)} color={C.orange} /><Box x={1250} y={460} w={560} h={210} seed={8} at={q(0.46)} color={C.orange} sw={6} /></Canvas>
      <Txt x={1530} y={330} w={560} align="center" at={q(0.44)} size={80} color={C.orange} weight={700}>{asg[1]}</Txt>
      <Txt x={1530} y={500} w={560} align="center" at={q(0.5)} size={asg[2].length > 8 ? 60 : 96} font={MONO} weight={700}>{asg[2]}</Txt>
    </>) : null}
  </>);
};

// ---- tokens ---------------------------------------------------------------------------------------------------
const hash = (w) => { let h = 0; for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 9000; return h + 1000; };
const Tokens = ({ s, q }) => {
  let x = 120, y = 560; const pal = [C.orange, C.green, C.ink, "#e8b4c4"];
  const chips = s.tokens.map((t, k) => { const w = est(t.trim(), 80) + 70; if (x + w > 1780) { x = 120; y += 190; } const c = { t: t.trim(), x, y, w, k }; x += w + 40; return c; });
  return (<>
    <Txt x={120} y={250} w={800} at={q(0)} size={50} color={C.mut}>you type</Txt>
    <Txt x={120} y={310} w={1600} at={q(0.02)} size={94} weight={700}>“{s.tokens.join("").trim()}”</Txt>
    <Txt x={120} y={470} w={800} at={q(0.1)} size={50} color={C.mut}>the AI sees</Txt>
    <Canvas>{chips.map((c) => <Box key={c.k} x={c.x} y={c.y} w={c.w} h={120} seed={c.k + 1} at={q(0.12 + (c.k * 0.7) / chips.length)} color={pal[c.k % 4]} sw={6} />)}</Canvas>
    {chips.map((c) => (<React.Fragment key={c.k}>
      <Txt x={c.x + c.w / 2} y={c.y + 20} w={c.w} align="center" at={q(0.14 + (c.k * 0.7) / chips.length)} size={80} weight={700}>{c.t}</Txt>
      <Txt x={c.x + c.w / 2} y={c.y + 125} w={c.w} align="center" at={q(0.2 + (c.k * 0.7) / chips.length)} size={38} color={C.mut} font={MONO}>#{hash(c.t)}</Txt>
    </React.Fragment>))}
  </>);
};

// ---- quote -------------------------------------------------------------------------------------------------------
const Quote = ({ s, q }) => (<>
  <Txt x={120} y={170} w={300} at={q(0)} size={380} color={C.orange} weight={700}>“</Txt>
  <Txt x={240} y={420} w={1480} at={q(0.1)} size={s.quote.length > 40 ? 104 : 128} weight={700} style={{ lineHeight: 1.1 }}>{s.quote}</Txt>
</>);

// ---- recap: green circled ticks ----------------------------------------------------------------------------
const Recap = ({ s, q }) => (<>
  <Txt x={120} y={250} w={800} at={q(0)} size={60} color={C.orange}>remember</Txt>
  <Canvas>{s.takeaways.map((_, k) => <OkMark key={k} x={175} y={440 + k * 175} r={34} at={q(0.1 + (k * 0.75) / s.takeaways.length)} />)}</Canvas>
  {s.takeaways.map((t, k) => <Txt key={k} x={265} y={395 + k * 175} w={1500} at={q(0.1 + (k * 0.75) / s.takeaways.length) + 3} size={82}>{t}</Txt>)}
</>);

// ---- bullets (last resort) --------------------------------------------------------------------------------
const Bullets = ({ s, q }) => (<>
  <Canvas>{s.bullets.map((_, k) => <Line key={k} x1={120} y1={420 + k * 170} x2={185} y2={420 + k * 170} seed={k + 2} at={q(0.05 + (k * 0.8) / s.bullets.length)} color={C.orange} sw={8} />)}</Canvas>
  {s.bullets.map((b, k) => <Txt key={k} x={215} y={370 + k * 170} w={1500} at={q(0.05 + (k * 0.8) / s.bullets.length) + 3} size={84}>{b}</Txt>)}
</>);

// ---- diagram: hub-and-spoke or cycle ----------------------------------------------------------------------------
const Diagram = ({ s, q }) => {
  const n = s.nodes.length, cx = 960, cy = 640, cyc = s.kind === "cycle", rx = cyc ? 560 : 650, ry = cyc ? 260 : 270;
  const pos = (a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];
  const ang = (k) => -Math.PI / 2 + (k * 2 * Math.PI) / n;
  const at = (k) => q(0.1 + (k * 0.7) / n);
  const bw = (t) => Math.min(380, est(t, 56) + 80);
  return (<>
    <Canvas>
      {cyc ? s.nodes.map((_, k) => { const a0 = ang(k) + 0.30, a1 = ang(k + 1) - 0.30 + (k === n - 1 ? 2 * Math.PI : 0), [x1, y1] = pos(a0), [x2, y2] = pos(a1); return <Arrow key={k} seed={k + 4} x1={x1} y1={y1} x2={x2} y2={y2} bend={-0.2} at={at(k) + 10} color={C.ink} />; })
        : <>
          <Box x={cx - 230} y={cy - 80} w={460} h={160} seed={2} at={q(0.04)} color={C.orange} sw={6} />
          {s.nodes.map((_, k) => { const [px, py] = pos(ang(k)); return <Arrow key={k} seed={k + 4} x1={cx + (px - cx) * 0.4} y1={cy + (py - cy) * 0.45} x2={cx + (px - cx) * 0.68} y2={cy + (py - cy) * 0.74} bend={0.08} at={at(k)} color={C.ink} />; })}
        </>}
      {s.nodes.map((t, k) => { const [px, py] = pos(ang(k)); return <Box key={k} x={px - bw(t) / 2} y={py - 55} w={bw(t)} h={110} seed={k + 6} at={at(k)} color={C.ink} sw={5} />; })}
    </Canvas>
    {!cyc && s.center ? <Txt x={cx} y={cy - 48} w={460} align="center" at={q(0.04)} size={70} color={C.orange} weight={700}>{s.center}</Txt> : null}
    {cyc && s.center ? <Txt x={cx} y={cy - 48} w={600} align="center" at={q(0.04)} size={64} color={C.mut}>{s.center}</Txt> : null}
    {s.nodes.map((t, k) => { const [px, py] = pos(ang(k)); return <Txt key={k} x={px} y={py - 36} w={bw(t)} align="center" at={at(k) + 3} size={t.length > 14 ? 44 : 54}>{t}</Txt>; })}
  </>);
};

// ---- layers: a stack (network layers, call stack, architecture) -----------------------------------------------
const Layers = ({ s, q }) => {
  const f = useCurrentFrame(), n = s.layers.length, h = Math.min(120, 600 / n - 16), x0 = 420, w = 980, y0 = 280;
  const at = (k) => q(0.06 + (k * 0.75) / n), active = s.layers.reduce((m, _, k) => (f >= at(k) ? k : m), -1);
  return (<>
    <Canvas>{s.layers.map((_, k) => <Box key={k} x={x0} y={y0 + k * (h + 16)} w={w} h={h} seed={k + 2} at={at(k)} color={k === active ? C.orange : C.ink} sw={k === active ? 7 : 5} />)}
      {s.note ? <Arrow x1={1500} y1={y0 + (h + 16) * (n / 2)} x2={1430} y2={y0 + (h + 16) * Math.min(active < 0 ? 0 : active, n - 1) + h / 2} bend={0.2} at={q(0.7)} color={C.orange} /> : null}</Canvas>
    {s.layers.map((t, k) => <Txt key={k} x={x0 + w / 2} y={y0 + k * (h + 16) + h / 2 - 30} w={w} align="center" at={at(k) + 3} size={58} color={k === active ? C.orange : C.ink} weight={k === active ? 700 : 400}>{t}</Txt>)}
    {s.note ? <Txt x={1520} y={y0 + (h + 16) * (n / 2) - 40} w={340} at={q(0.7)} size={60} color={C.orange}>{s.note}</Txt> : null}
  </>);
};

// ---- venn: two or three overlapping sets and what they share --------------------------------------------------
const Venn = ({ s, q }) => {
  const n = Math.min(3, s.sets.length), r = n === 3 ? 250 : 290, cy = 600;
  const cs = n === 3 ? [[780, cy - 90], [1140, cy - 90], [960, cy + 170]] : [[790, cy], [1130, cy]];
  const col = [C.orange, C.green, "#e8b4c4"];
  return (<>
    <Canvas>{cs.slice(0, n).map(([x, y], k) => <Oval key={k} cx={x} cy={y} rx={r} ry={r * 0.9} seed={k + 3} at={q(0.06 + k * 0.18)} dur={26} color={col[k]} sw={6} />)}</Canvas>
    {cs.slice(0, n).map(([x, y], k) => {
      const out = n === 3 ? [[-200, -260], [200, -260], [r + 170, 60]][k] : [[-150, -r - 20], [150, -r - 20]][k];
      return (<React.Fragment key={k}>
        <Txt x={x + out[0]} y={y + out[1] - 30} w={420} align="center" at={q(0.06 + k * 0.18)} size={64} weight={700} color={col[k]}>{s.sets[k]}</Txt>
        {s.notes && s.notes[k] ? <Txt x={x + (n === 3 ? (k === 2 ? 0 : out[0] * 0.55) : out[0] * 0.95)} y={y + (n === 3 ? (k === 2 ? 120 : out[1] * 0.45) : -20)} w={260} align="center" at={q(0.1 + k * 0.18)} size={44} color={C.ink}>{s.notes[k]}</Txt> : null}
      </React.Fragment>);
    })}
    <Txt x={960} y={(n === 3 ? cy + 10 : cy - 40)} w={n === 3 ? 220 : 300} align="center" at={q(0.62)} size={50} weight={700} color={C.paper}>{s.overlap}</Txt>
  </>);
};

// ---- pie: shares of a whole, as a donut that sweeps in ---------------------------------------------------------
const PIE = [C.orange, C.green, "#e8b4c4", "#7fb6ff", C.mut];
const Pie = ({ s, q }) => {
  const f = useCurrentFrame(), sl = s.slices.slice(0, 5), sum = sl.reduce((a, x) => a + x.p, 0) || 1, cx = 640, cy = 620, R = 290, w = 120;
  const sweep = interpolate(f, [q(0.08), q(0.08) + 40], [0, 1], { ...clamp, easing: (x) => 1 - Math.pow(1 - x, 3) });
  let acc = 0;
  const arcs = sl.map((x, k) => { const a0 = acc / sum, a1 = (acc += x.p) / sum; return { ...x, k, a0, a1 }; });
  const pt = (a, rr) => [cx + rr * Math.sin(a * 2 * Math.PI), cy - rr * Math.cos(a * 2 * Math.PI)];
  const top = arcs.reduce((m, x) => (x.p > m.p ? x : m), arcs[0]);
  return (<>
    <Canvas>{arcs.map((x) => {
      const e = Math.min(x.a1, sweep); if (e <= x.a0) return null;
      const [x0, y0] = pt(x.a0, R), [x1, y1] = pt(e, R), big = e - x.a0 > 0.5 ? 1 : 0;
      return <path key={x.k} d={`M${x0} ${y0} A${R} ${R} 0 ${big} 1 ${x1} ${y1}`} fill="none" stroke={PIE[x.k]} strokeWidth={x === top ? w + 22 : w} />;
    })}</Canvas>
    <Txt x={cx} y={cy - 70} w={360} align="center" at={q(0.5)} size={110} weight={700} color={PIE[top.k]}><Counter value={`${Math.round((top.p / sum) * 100)}%`} at={q(0.5)} /></Txt>
    {s.prompt ? <Txt x={1080} y={250} w={760} at={q(0.02)} size={66} weight={700}>{s.prompt}</Txt> : null}
    {arcs.map((x) => (<React.Fragment key={x.k}>
      <div style={{ position: "absolute", left: 1080, top: 420 + x.k * 110, width: 46, height: 46, borderRadius: 10, background: PIE[x.k], opacity: interpolate(sweep, [x.a0, x.a0 + 0.01], [0, 1], clamp) }} />
      <Txt x={1150} y={404 + x.k * 110} w={700} at={q(0.1) + x.a0 * 40} size={58} color={x === top ? PIE[x.k] : C.ink} weight={x === top ? 700 : 400}>{x.label} · {Math.round((x.p / sum) * 100)}%</Txt>
    </React.Fragment>))}
  </>);
};

// ---- equation: a formula whose parts get labelled one by one -----------------------------------------------------
const Equation = ({ s, q }) => {
  const terms = s.terms.slice(0, 4), ops = s.ops || [], size = 120, gap = 110;
  const ws = terms.map((t) => est(t.t, size) + 40), total = ws.reduce((a, b) => a + b, 0) + gap * (terms.length - 1);
  let x = 960 - total / 2; const xs = ws.map((w) => { const c = x + w / 2; x += w + gap; return c; });
  const at = (k) => q(0.06 + (k * 0.7) / terms.length);
  return (<>
    <Canvas>{terms.map((t, k) => t.note ? <g key={k}>
      <Under x={xs[k] - ws[k] / 2 + 10} y={520} w={ws[k] - 20} seed={k + 2} at={at(k) + 6} color={k % 2 ? C.green : C.orange} />
      <Arrow x1={xs[k]} y1={545} x2={xs[k] + (k % 2 ? 30 : -30)} y2={650} seed={k + 5} bend={0.2} at={at(k) + 10} dur={12} color={C.mut} w={4} head={16} />
    </g> : null)}</Canvas>
    {terms.map((t, k) => (<React.Fragment key={k}>
      <Txt x={xs[k]} y={360} w={ws[k] + 40} align="center" at={at(k)} size={size} weight={700} color={k === (s.highlight ?? -1) ? C.orange : C.ink}>{t.t}</Txt>
      {k < terms.length - 1 ? <Txt x={xs[k] + ws[k] / 2 + gap / 2} y={360} w={gap} align="center" at={at(k + 1) - 4} size={size} color={C.orange} weight={700}>{ops[k] || "+"}</Txt> : null}
      {t.note ? <Txt x={xs[k] + (k % 2 ? 30 : -30)} y={670} w={Math.max(300, ws[k])} align="center" at={at(k) + 14} size={52} color={k % 2 ? C.green : C.orange}>{t.note}</Txt> : null}
    </React.Fragment>))}
  </>);
};

// ---- myth vs fact ---------------------------------------------------------------------------------------------
const MythFact = ({ s, q }) => {
  const f = useCurrentFrame(), struck = f >= q(0.35) + 7;
  return (<>
    <Txt x={160} y={250} w={700} at={q(0)} size={64} weight={700} color={C.mut}>MYTH</Txt>
    <div style={{ position: "absolute", left: 140, top: 350, width: 1500 }}>
      <Txt x={0} y={0} w={1500} at={q(0.02)} size={76} color={struck ? C.mut : C.ink}>{s.myth}</Txt>
    </div>
    <Canvas>
      <Cross x={90} y={300} s={44} at={q(0.35)} color={C.rose} sw={8} />
      <Line x1={130} y1={400} x2={130 + Math.min(1450, est(s.myth, 76) + 20)} y2={404} seed={3} at={q(0.35)} dur={14} color={C.rose} w={7} />
      <OkMark x={90} y={636} r={32} at={q(0.5)} />
    </Canvas>
    <Txt x={160} y={590} w={700} at={q(0.48)} size={64} weight={700} color={C.green}>FACT</Txt>
    <Txt x={140} y={690} w={1500} at={q(0.52)} size={84} weight={700}>{s.fact}</Txt>
  </>);
};

// ---- quiz: a question, options, then the answer gets circled ----------------------------------------------------
const Quiz = ({ s, q }) => {
  const f = useCurrentFrame(), opts = s.options.slice(0, 4), ans = Math.max(0, Math.min(opts.length - 1, s.answer | 0)), reveal = q(1) + 28, shown = f >= reveal;   // after the question, in the pause (index.jsx HOLD)
  return (<>
    <Txt x={120} y={230} w={1600} at={q(0)} size={80} weight={700}>{s.question}</Txt>
    <Canvas>
      {opts.map((_, k) => <Box key={k} x={120} y={420 + k * 140} w={1300} h={110} seed={k + 2} at={q(0.1 + k * 0.08)} color={shown && k === ans ? C.green : C.line} sw={shown && k === ans ? 7 : 4} />)}
      {shown ? <Tick x={1370} y={475 + ans * 140} s={50} at={reveal + 4} /> : null}
    </Canvas>
    {opts.map((o, k) => (<React.Fragment key={k}>
      <Txt x={150} y={432 + k * 140} w={90} at={q(0.1 + k * 0.08)} size={64} weight={700} color={C.orange}>{"ABCD"[k]}</Txt>
      <Txt x={250} y={436 + k * 140} w={1100} at={q(0.12 + k * 0.08)} size={60} color={shown && k !== ans ? C.mut : C.ink} weight={shown && k === ans ? 700 : 400}>{o}</Txt>
    </React.Fragment>))}
    <Txt x={1500} y={300} w={300} align="center" at={q(0.25)} size={150} color={C.orange} weight={700} style={{ opacity: shown ? 0 : 1 }}>?</Txt>
  </>);
};

// ---- analogy: the new idea next to something familiar ------------------------------------------------------------
const Analogy = ({ s, q }) => (<>
  <UICard x={160} y={330} w={620} h={360} at={q(0.04)} rot={-1.5}><Dots />
    <div style={{ display: "flex", flexDirection: "column", height: "100%", alignItems: "center", justifyContent: "center", fontFamily: SERIF, fontWeight: 700, fontSize: 70, textAlign: "center", padding: 20 }}>{s.a}</div></UICard>
  <UICard x={1140} y={330} w={620} h={360} at={q(0.32)} rot={1.5}><Dots />
    <div style={{ display: "flex", height: "100%", alignItems: "center", justifyContent: "center", fontFamily: SERIF, fontWeight: 700, fontSize: 70, textAlign: "center", padding: 20 }}>{s.b}</div></UICard>
  <Txt x={960} y={400} w={300} align="center" at={q(0.26)} size={170} color={C.orange} weight={700}>≈</Txt>
  <Txt x={960} y={590} w={340} align="center" at={q(0.28)} size={46} color={C.mut}>is like</Txt>
  {s.because ? <Txt x={960} y={760} w={1500} align="center" at={q(0.6)} size={68}>{s.because}</Txt> : null}
  {s.because ? <Canvas><Under x={960 - Math.min(700, est(s.because, 68) / 2)} y={850} w={Math.min(1400, est(s.because, 68))} at={q(0.66)} /></Canvas> : null}
</>);

// ---- spectrum: a scale from low to high with things placed on it -------------------------------------------------
const Spectrum = ({ s, q }) => {
  const marks = s.marks.slice(0, 5), x0 = 200, x1 = 1720, y = 600, X = (v) => x0 + (x1 - x0) * Math.max(0, Math.min(1, v));
  const at = (k) => q(0.2 + (k * 0.6) / marks.length);
  return (<>
    <Canvas>
      <Arrow x1={x0 - 60} y1={y} x2={x1 + 60} y2={y} bend={0} at={q(0.02)} dur={24} color={C.ink} />
      {marks.map((m, k) => <g key={k}><Line x1={X(m.at)} y1={y - 30} x2={X(m.at)} y2={y + 30} seed={k + 4} at={at(k)} dur={8} color={C.orange} sw={6} /><Oval cx={X(m.at)} cy={y} rx={16} ry={16} seed={k + 8} at={at(k) + 4} color={C.orange} /></g>)}
    </Canvas>
    <Txt x={x0 - 60} y={y + 170} w={400} at={q(0.04)} size={56} color={C.mut}>← {s.low}</Txt>
    <Txt x={x1 + 60} y={y + 170} w={400} align="right" at={q(0.08)} size={56} color={C.mut}>{s.high} →</Txt>
    {marks.map((m, k) => <Txt key={k} x={X(m.at)} y={k % 2 ? y + 70 : y - 150} w={360} align="center" at={at(k) + 3} size={58} weight={700}>{m.label}</Txt>)}
  </>);
};

// ---- line chart: a trend over time --------------------------------------------------------------------------------
const LineChart = ({ s, q }) => {
  const pts = s.points.slice(0, 8), ys = pts.map((p) => p.y), lo = Math.min(0, ...ys), hi = Math.max(...ys) || 1;
  const x0 = 220, x1 = 1640, y0 = 900, y1 = 360, X = (k) => x0 + ((x1 - x0) * k) / Math.max(1, pts.length - 1), Y = (v) => y0 - ((v - lo) / (hi - lo || 1)) * (y0 - y1);
  const at = (k) => q(0.15 + (k * 0.6) / pts.length), d = "M" + pts.map((p, k) => `${X(k)} ${Y(p.y)}`).join(" L");
  return (<>
    <Canvas>
      <Line x1={x0 - 40} y1={y0} x2={x1 + 60} y2={y0} seed={2} at={q(0.02)} dur={16} color={C.mut} sw={4} />
      <Line x1={x0 - 40} y1={y0} x2={x0 - 40} y2={y1 - 60} seed={3} at={q(0.02)} dur={16} color={C.mut} sw={4} />
      <Stroke d={d} at={q(0.15)} dur={Math.max(20, q(0.75) - q(0.15))} color={C.orange} w={8} />
      {pts.map((p, k) => <Oval key={k} cx={X(k)} cy={Y(p.y)} rx={12} ry={12} seed={k + 5} at={at(k)} dur={8} color={C.ink} />)}
    </Canvas>
    {s.prompt ? <Txt x={160} y={240} w={1400} at={q(0)} size={62} weight={700}>{s.prompt}</Txt> : null}
    {pts.map((p, k) => (<React.Fragment key={k}>
      <Txt x={X(k)} y={y0 + 20} w={240} align="center" at={at(k)} size={46} color={C.mut}>{p.x}</Txt>
      <Txt x={X(k)} y={Y(p.y) - 80} w={240} align="center" at={at(k) + 3} size={48} weight={700}>{String(p.label ?? p.y)}</Txt>
    </React.Fragment>))}
    {s.note ? <Txt x={240} y={320} w={1000} at={q(0.8)} size={56} color={C.orange}>{s.note}</Txt> : null}
  </>);
};

// ---- branch: a yes/no decision ------------------------------------------------------------------------------------
const Branch = ({ s, q }) => {
  const bw = Math.min(1100, est(s.question, 70) + 120);
  return (<>
    <Canvas>
      <Box x={960 - bw / 2} y={250} w={bw} h={140} seed={2} at={q(0.02)} color={C.orange} sw={6} />
      <Arrow x1={820} y1={400} x2={560} y2={560} seed={4} bend={0.1} at={q(0.3)} color={C.green} />
      <Arrow x1={1100} y1={400} x2={1360} y2={560} seed={5} bend={-0.1} at={q(0.6)} color={C.rose} />
      <Box x={250} y={580} w={620} h={200} seed={6} at={q(0.34)} color={C.green} sw={5} />
      <Box x={1050} y={580} w={620} h={200} seed={7} at={q(0.64)} color={C.rose} sw={5} />
    </Canvas>
    <Txt x={960} y={282} w={bw} align="center" at={q(0.02)} size={70} weight={700}>{s.question}</Txt>
    <Txt x={560} y={600} w={580} align="center" at={q(0.34)} size={46} color={C.green} weight={700}>if yes</Txt>
    <Txt x={1360} y={600} w={580} align="center" at={q(0.64)} size={46} color={C.rose} weight={700}>if no</Txt>
    <Txt x={560} y={660} w={580} align="center" at={q(0.36)} size={58}>{s.yes}</Txt>
    <Txt x={1360} y={660} w={580} align="center" at={q(0.66)} size={58}>{s.no}</Txt>
  </>);
};

// ---- cards: 2-4 numbered idea cards (a richer alternative to bullets) ------------------------------------------------
const Cards = ({ s, q }) => {
  const cs = s.cards.slice(0, 4), n = cs.length, cols = n === 4 ? 2 : n, w = n === 4 ? 760 : (1640 - (n - 1) * 60) / n, h = n === 4 ? 270 : 380;
  const at = (k) => q(0.06 + (k * 0.72) / n);
  return (<>{cs.map((c, k) => {
    const x = 140 + (k % cols) * (w + 60), y = 260 + Math.floor(k / cols) * (h + 50);
    return (<UICard key={k} x={x} y={y} w={w} h={h} at={at(k)} rot={k % 2 ? 1 : -1}>
      <div style={{ position: "absolute", left: 22, top: 18, width: 64, height: 64, borderRadius: 32, background: C.orange, color: C.paper, fontFamily: HAND, fontWeight: 700, fontSize: 48, display: "flex", alignItems: "center", justifyContent: "center" }}>{k + 1}</div>
      <div style={{ position: "absolute", left: 104, right: 24, top: 18, fontFamily: SERIF, fontWeight: 700, fontSize: 52, lineHeight: 1.1 }}>{c.title}</div>
      {c.text ? <div style={{ position: "absolute", left: 30, right: 30, top: n === 4 ? 110 : 150, fontFamily: HAND, fontSize: 50, lineHeight: 1.15 }}>{c.text}</div> : null}
    </UICard>);
  })}</>);
};

const LAY = { definition: Definition, flow: Flow, steps: Timeline, timeline: Timeline, table: Table, compare: Compare, bignumber: BigNumber, bars: Chart, chart: Chart,
  code: Code, tokens: Tokens, quote: Quote, recap: Recap, bullets: Bullets, diagram: Diagram, layers: Layers,
  venn: Venn, pie: Pie, equation: Equation, mythfact: MythFact, quiz: Quiz, analogy: Analogy, spectrum: Spectrum, linechart: LineChart, branch: Branch, cards: Cards };

export const Scene = ({ s, i, n, START }) => {
  const f = useCurrentFrame(), L = LAY[s.layout] || Bullets, q = (fr) => cue(s, fr, START);
  const acc = (s.accent || s.title.split(" ").slice(-1)[0]).toLowerCase().replace(/[^a-z0-9]/g, "");
  const words = s.title.split(" ");
  return (
    <AbsoluteFill style={{ background: C.bg, fontFamily: HAND, color: C.ink }}>
      <Txt x={120} y={46} w={1500} at={2} size={96} weight={700} style={{ lineHeight: 1.05 }}>
        {words.map((w, k) => <span key={k} style={{ color: w.toLowerCase().replace(/[^a-z0-9]/g, "") === acc ? C.orange : C.ink }}>{w}{k < words.length - 1 ? " " : ""}</span>)}
      </Txt>
      <Txt x={1800} y={70} w={260} align="right" at={4} size={44} color={C.mut}>{String(i + 1).padStart(2, "0")} / {String(n).padStart(2, "0")}</Txt>
      {/* the content makes room for the mascot's side of the canvas */}
      <AbsoluteFill style={{ transform: `translate(${s.side === "right" ? 0 : 270}px, 0) scale(${0.86 * interpolate(f, [0, s.audioFrames + 40], [1, 1.015], clamp)})`, transformOrigin: "0 0" }}><L s={s} q={q} /></AbsoluteFill>
    </AbsoluteFill>
  );
};
