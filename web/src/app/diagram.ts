// @ts-nocheck: port of the former classic editor's diagram() and edgePaths() (app/app.js, removed 2026-12-24; see git history) (Effects signal path), same boxes, arrows and labels;
// roomier layout and rounded, tinted boxes (user 2026-12-14). Tone boxes, MFX, Chorus/Delay, Reverb, OUTPUT; arrows
// dotted at 0, else solid and thicker with the value. data-go on boxes selects the unit shown beside the diagram (or opens the Tones tab); data-edit on labels opens an editor.
import { display, signalPath } from '../../../app/patch.js';

export function diagram(model, patch, sp, effectView) {
  const W = 920, H = 290;
  const act = "var(--flow)", idle = "var(--idle)";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const kind = (go) => (go === "tones" ? "tone" : go ? "fx" : "out");
  const box = (x, y, w, h, title, sub, on, go) =>
    `<g class="node ${kind(go)} ${on ? "on" : "off"}${go ? " link" : ""}${go && go === effectView ? " sel" : ""}"${go ? ` data-go="${go}" tabindex="0" role="button"` : ""}${go && go !== "tones" ? ` aria-pressed="${go === effectView}"` : ""}>` +
    `<title>${go === "tones" ? "Open the Tones tab" : go ? "Show these settings in the framed panel" : ""}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/>` +
    `<text x="${x + w / 2}" y="${y + (sub ? h / 2 - 3 : h / 2 + 5)}" class="t">${esc(title)}</text>` +
    (sub ? `<text x="${x + w / 2}" y="${y + h / 2 + 13}" class="s">${esc(sub)}</text>` : "") + `</g>`;
  // Arrow style: dotted only when its value is 0; otherwise solid, thicker the closer
  // the value is to its maximum (levels and sends are 0..127). Solid ink = sound flows.
  const MAXV = 127;
  const width = (v) => (v > 0 ? 1.2 + 5.3 * Math.min(1, v / MAXV) : 1.2);
  const label = (x, y, text, key, on = false, anchor = "middle", tip = "Click to see where it's set") =>
    `<text x="${x}" y="${y}" style="text-anchor:${anchor}" class="e ${on ? "on" : ""}${key ? " link" : ""}"${key ? ` data-edit="${key}" tabindex="0" role="button"` : ""}>` +
    `${key ? `<title>${esc(tip)}</title>` : ""}${esc(text)}</text>`;
  // tone: a tone's own arrow, drawn in its colour (--tone1..4, user 2026-12-14; set in style: var() in an SVG stroke attribute isn't resolved)
  const edge = (x1, y1, x2, y2, on, text, lx, ly, key, value = on ? MAXV / 2 : 0, tone = null) => {
    const mx = (x1 + x2) / 2;
    const zero = !(value > 0);
    return `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${on ? act : idle}"${on && tone !== null ? ` style="stroke:var(--tone${tone + 1})"` : ""} stroke-width="${width(value).toFixed(2)}"` +
      `${zero ? ' stroke-dasharray="4 4"' : ""} stroke-linecap="round" marker-end="url(#${on ? (tone === null ? "a1" : `t${tone}`) : "a0"})"/>` +
      (text ? label(lx ?? mx, ly ?? (y1 + y2) / 2 - 4, text, key, on) : "");
  };
  // tone boxes TH high; Tone 1 and Tone 4 centred on the Chorus/Delay and Reverb inputs, so the tones' send arrows run straight
  const TH = 38, TS = 62, tonesY = (t) => 26 + t * TS;
  const TX = 200;                               // where tone arrows start (room for "→ MFX")
  const mfx = { x: 330, y: 110, w: 170, h: 56 };
  const cho = { x: 600, y: tonesY(0) + TH / 2 - 12, w: 170, h: 50 };
  const rev = { x: 600, y: tonesY(3) + TH / 2 - 28, w: 170, h: 50 };
  const out = { x: 836, y: 110, w: 78, h: 56 };
  const mfxOn = sp.mfx.type !== 0;
  const choOn = sp.chorus.type !== 0 && sp.chorus.level > 0;
  const revOn = sp.reverb.type !== 0 && sp.reverb.level > 0;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="diagram" role="img" aria-label="Signal path"><defs>` +
    `<marker id="a1" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0L10,5L0,10z" fill="${act}"/></marker>` +
    `<marker id="a0" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path d="M0,0L10,5L0,10z" fill="${idle}"/></marker>` +
    [0, 1, 2, 3].map((i) => `<marker id="t${i}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0L10,5L0,10z" style="fill:var(--tone${i + 1})"/></marker>` +
      `<marker id="s${i}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0L10,5L0,10z" style="fill:var(--tone${i + 1})"/></marker>`).join("") + `</defs>`;
  const shown = (path) => display(model.params[path], patch.get(path), model.waves);
  // where the tones go (OUTPUT ASSIGN): the sound's, and each tone's when the sound's is TONE
  const byTone = patch.get("fm.pat.common.patchOutputAssign") === 13;
  s += label(12, 14, `sound output: ${shown("fm.pat.common.patchOutputAssign")}`, "outAssign", false, "start", "Click to change where the sound goes (OUTPUT ASSIGN)");
  for (const t of sp.tones) {
    const y = tonesY(t.tone) + TH / 2;
    if (byTone) s += label(146, y + 4, `→ ${shown(`fm.pat.tone[${t.tone}].toneOutputAssign`)}`, "outAssign", t.on, "start", `Click to change where Tone ${t.tone + 1} goes`)
      .replace('data-edit="outAssign"', `data-edit="outAssign" data-tone="${t.tone}"`); // which tone's setting to go to
    if (t.on && t.via) s += edge(TX, y, mfx.x, mfx.y + mfx.h / 2, t.out > 0, "", undefined, undefined, undefined, t.out, t.tone);
    if (t.on && !t.via) s += edge(TX, y, out.x, out.y + 10 + t.tone * 12, t.out > 0, t.tone === 0 ? "direct (bypasses MFX)" : "", mfx.x + mfx.w / 2, mfx.y - 12, undefined, t.out, t.tone);
  }
  const on = sp.tones.filter((t) => t.on);
  const sends = (key) => on.map((t) => `${on.length > 1 ? `T${t.tone + 1} ` : `Tone ${t.tone + 1} send `}${t[key]}`).join(" · ");
  const choSends = sends("cho"), revSends = sends("rev");
  const maxCho = Math.max(0, ...on.map((t) => t.cho));
  const maxRev = Math.max(0, ...on.map((t) => t.rev));
  const anyCho = maxCho > 0, anyRev = maxRev > 0;
  // the tones' sends: one line per tone in its colour, side by side as a bus (user 2026-12-14). Each leaves its box, turns at its
  // own x (Tone 1 innermost), and runs in its own lane into Chorus/Delay (Tone 1 on top) and Reverb (Tone 1 at the bottom),
  // so the lines of one bus never cross. Every playing tone has its line, always in its colour: width follows the send;
  // a send of 0 is dotted, and a unit that is OFF makes its lines faint (no sound gets through); no tone on = one grey dotted line.
  const busTop = tonesY(0) + TH / 2, busBot = tonesY(3) + TH / 2, LANE = 4.5;
  const bus = (key, unitOn, inX, inY, down) => {
    if (!on.length) return `<path d="M${TX},${down ? busBot : busTop} H${inX}" stroke="${idle}" stroke-width="1.2" stroke-dasharray="4 4" fill="none" marker-end="url(#a0)"/>`;
    return on.map((t) => {
      const i = t.tone, vx = TX + 10 + 5 * i, ly = inY + LANE * (down ? 1.5 - i : i - 1.5), v = t[key];
      return `<path d="M${TX},${tonesY(i) + TH / 2} H${vx} V${ly} H${inX}" fill="none" stroke="${act}" style="stroke:var(--tone${i + 1})${unitOn ? "" : ";opacity:.4"}"` +
        ` stroke-width="${(1 + 1.6 * v / MAXV).toFixed(2)}"${v > 0 ? "" : ' stroke-dasharray="3 3"'} stroke-linejoin="round" marker-end="url(#s${i})">` +
        `<title>Tone ${i + 1} send ${v}${unitOn ? "" : " (the unit is OFF)"}</title></path>`;
    }).join("");
  };
  s += `<g class="sends">${bus("cho", choOn, cho.x, cho.y + 12, false)}${bus("rev", revOn, rev.x, rev.y + 28, true)}</g>`;
  s += label(415, busTop - 14, choSends || "no tone on", "toneCho", anyCho && choOn);
  s += label(415, busBot + 24, revSends || "no tone on", "toneRev", anyRev && revOn);
  const mfxLive = on.some((t) => t.via);
  s += edge(mfx.x + mfx.w, mfx.y + 28, out.x, out.y + 28, mfxLive && sp.mfx.out > 0, `out ${sp.mfx.out}`, 560, mfx.y + 22, "mfxOut", sp.mfx.out);
  s += edge(mfx.x + mfx.w, mfx.y + 10, cho.x, cho.y + 36, mfxLive && sp.mfx.cho > 0 && choOn, `send ${sp.mfx.cho}`, 530, mfx.y - 22, "mfxCho", sp.mfx.cho);
  s += edge(mfx.x + mfx.w, mfx.y + 46, rev.x, rev.y + 14, mfxLive && sp.mfx.rev > 0 && revOn, `send ${sp.mfx.rev}`, 530, mfx.y + 82, "mfxRev", sp.mfx.rev);
  const choFed = choOn && (anyCho || (mfxLive && sp.mfx.cho > 0));
  s += edge(cho.x + cho.w, cho.y + 25, out.x, out.y + 12, choFed && sp.chorus.toMain, `level ${sp.chorus.level}`, 808, cho.y + 14, "choLevel", sp.chorus.toMain ? sp.chorus.level : 0);
  s += edge(cho.x + 85, cho.y + cho.h, rev.x + 85, rev.y, choFed && sp.chorus.toReverb && revOn, `to reverb: ${sp.chorus.toReverb ? "yes" : "no"} (output ${shown("fm.pat.cho.chorusOutputSelect")})`, cho.x + 85, rev.y - 22, "choSel", sp.chorus.toReverb ? sp.chorus.level : 0);
  s += edge(rev.x + rev.w, rev.y + 25, out.x, out.y + 44, revOn, `level ${sp.reverb.level}`, 808, rev.y + 46, "revLevel", sp.reverb.level);
  for (const t of sp.tones) {
    s += box(12, tonesY(t.tone), 128, TH, `Tone ${t.tone + 1}${t.on ? "" : " (off)"}`, t.on ? (t.wave ? model.waves[t.wave - 1] : "no wave") : "", t.on, "tones")
      .replace('<g class="node tone', `<g style="--tc:var(--tone${t.tone + 1})" class="node tone`); // the tone's colour
  }
  s += box(mfx.x, mfx.y, mfx.w, mfx.h, "MFX", sp.mfx.type ? sp.mfx.name : "THROUGH (no effect)", mfxOn, "mfx");
  s += box(cho.x, cho.y, cho.w, cho.h, "Chorus/Delay", sp.chorus.type ? sp.chorus.name : "OFF", choOn, "chorus");
  s += box(rev.x, rev.y, rev.w, rev.h, "Reverb", sp.reverb.type ? sp.reverb.name : "OFF", revOn, "reverb");
  s += box(out.x, out.y, out.w, out.h, "OUTPUT", "", true);
  return s + "</svg>";
}

export function edgePaths(patch, key) {
  const sp = signalPath(patch);
  const tones = sp.tones.filter((x) => x.on);
  const send = (t, unit) => `fm.pat.tone[${t.tone}].tone${unit}SendLevel${t.via ? "MFX" : "NonMFX"}`;
  return {
    toneCho: tones.map((t) => send(t, "Chorus")), toneRev: tones.map((t) => send(t, "Reverb")),
    mfxOut: ["fm.pat.mfx.mfxDrySendLevel"], mfxCho: ["fm.pat.mfx.mfxChorusSendLevel"], mfxRev: ["fm.pat.mfx.mfxReverbSendLevel"],
    outAssign: ["fm.pat.common.patchOutputAssign", ...[0, 1, 2, 3].map((t) => `fm.pat.tone[${t}].toneOutputAssign`)],
    choLevel: ["fm.pat.cho.chorusLevel"], choSel: ["fm.pat.cho.chorusOutputSelect"], revLevel: ["fm.pat.rev.reverbLevel"],
  }[key] || [];
}
