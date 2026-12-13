// @ts-nocheck: verbatim port of app/app.js diagram() and edgePaths() (Effects signal path)
// The Effects signal-path SVG: tone boxes, MFX, Chorus/Delay, Reverb, OUTPUT; arrows dotted at 0, else
// solid and thicker with the value. data-go on boxes picks the effect view; data-edit on labels opens a popover.
import { display, signalPath } from '../../../app/patch.js';

export function diagram(model, patch, sp, effectView) {
  const W = 760, H = 172;
  const act = "var(--flow)", idle = "var(--idle)";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const box = (x, y, w, h, title, sub, on, go) =>
    `<g class="node ${on ? "on" : "off"}${go ? " link" : ""}${go && go === effectView ? " sel" : ""}"${go ? ` data-go="${go}"` : ""}>` +
    `<title>${go === "tones" ? "Open the Tones tab" : go ? "Show these settings below" : ""}</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2"/>` +
    `<text x="${x + w / 2}" y="${y + (sub ? h / 2 - 2 : h / 2 + 4)}" class="t">${esc(title)}</text>` +
    (sub ? `<text x="${x + w / 2}" y="${y + h / 2 + 11}" class="s">${esc(sub)}</text>` : "") + `</g>`;
  // Arrow style: dotted only when its value is 0; otherwise solid, thicker the closer
  // the value is to its maximum (levels and sends are 0..127). Solid ink = sound flows.
  const MAXV = 127;
  const width = (v) => (v > 0 ? 1.2 + 5.3 * Math.min(1, v / MAXV) : 1.2);
  const label = (x, y, text, key, on = false, anchor = "middle", tip = "Click to change") =>
    `<text x="${x}" y="${y}" style="text-anchor:${anchor}" class="e ${on ? "on" : ""}${key ? " link" : ""}"${key ? ` data-edit="${key}" tabindex="0" role="button"` : ""}>` +
    `${key ? `<title>${esc(tip)}</title>` : ""}${esc(text)}</text>`;
  const edge = (x1, y1, x2, y2, on, text, lx, ly, key, value = on ? MAXV / 2 : 0) => {
    const mx = (x1 + x2) / 2;
    const zero = !(value > 0);
    return `<path d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}" fill="none" stroke="${on ? act : idle}" stroke-width="${width(value).toFixed(2)}"` +
      `${zero ? ' stroke-dasharray="4 4"' : ""} stroke-linecap="round" marker-end="url(#${on ? "a1" : "a0"})"/>` +
      (text ? label(lx ?? mx, ly ?? (y1 + y2) / 2 - 4, text, key, on) : "");
  };
  const tonesY = (t) => 18 + t * 38;          // tone boxes 30 high
  const TX = 172;                               // where tone arrows start (room for "→ MFX")
  const mfx = { x: 270, y: 60, w: 150, h: 46 };
  const cho = { x: 490, y: 6, w: 150, h: 40 };
  const rev = { x: 490, y: 124, w: 150, h: 40 };
  const out = { x: 690, y: 60, w: 64, h: 46 };
  const mfxOn = sp.mfx.type !== 0;
  const choOn = sp.chorus.type !== 0 && sp.chorus.level > 0;
  const revOn = sp.reverb.type !== 0 && sp.reverb.level > 0;
  let s = `<svg viewBox="0 0 ${W} ${H}" class="diagram" role="img" aria-label="Signal path"><defs>` +
    `<marker id="a1" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path d="M0,0L10,5L0,10z" fill="${act}"/></marker>` +
    `<marker id="a0" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path d="M0,0L10,5L0,10z" fill="${idle}"/></marker></defs>`;
  const shown = (path) => display(model.params[path], patch.get(path), model.waves);
  // where the tones go (OUTPUT ASSIGN): the sound's, and each tone's when the sound's is TONE
  const byTone = patch.get("fm.pat.common.patchOutputAssign") === 13;
  s += label(12, 11, `sound output: ${shown("fm.pat.common.patchOutputAssign")}`, "outAssign", false, "start", "Click to change where the sound goes (OUTPUT ASSIGN)");
  for (const t of sp.tones) {
    const y = tonesY(t.tone) + 15;
    if (byTone) s += label(130, y - 4, `→ ${shown(`fm.pat.tone[${t.tone}].toneOutputAssign`)}`, "outAssign", t.on, "start", `Click to change where Tone ${t.tone + 1} goes`);
    if (t.on && t.via) s += edge(TX, y, mfx.x, mfx.y + mfx.h / 2, t.out > 0, "", undefined, undefined, undefined, t.out);
    if (t.on && !t.via) s += edge(TX, y, out.x, out.y + 8 + t.tone * 9, t.out > 0, t.tone === 0 ? "direct (bypasses MFX)" : "", 440, 58, undefined, t.out);
  }
  const on = sp.tones.filter((t) => t.on);
  const sends = (key) => on.map((t) => `${on.length > 1 ? `T${t.tone + 1} ` : `Tone ${t.tone + 1} send `}${t[key]}`).join(" · ");
  const choSends = sends("cho"), revSends = sends("rev");
  const maxCho = Math.max(0, ...on.map((t) => t.cho));
  const maxRev = Math.max(0, ...on.map((t) => t.rev));
  const anyCho = maxCho > 0, anyRev = maxRev > 0;
  // the tones' sends leave from a bracket joining all four tones, so no single tone looks like the source (critique F21)
  const busTop = tonesY(0) + 15, busBot = tonesY(3) + 15;
  if (on.length) s += `<path d="M${TX},${busTop} V${busBot}" stroke="${act}" stroke-width="1.2" fill="none"/>`;
  s += edge(TX, busTop, cho.x, cho.y + 12, anyCho && choOn, choSends || "no tone on", 330, 16, "toneCho", maxCho);
  s += edge(TX, busBot, rev.x, rev.y + 28, anyRev && revOn, revSends || "no tone on", 330, 168, "toneRev", maxRev);
  const mfxLive = on.some((t) => t.via);
  s += edge(mfx.x + mfx.w, mfx.y + 23, out.x, out.y + 23, mfxLive && sp.mfx.out > 0, `out ${sp.mfx.out}`, 520, 79, "mfxOut", sp.mfx.out);
  s += edge(mfx.x + mfx.w, mfx.y + 6, cho.x, cho.y + 30, mfxLive && sp.mfx.cho > 0 && choOn, `send ${sp.mfx.cho}`, 452, 48, "mfxCho", sp.mfx.cho);
  s += edge(mfx.x + mfx.w, mfx.y + 40, rev.x, rev.y + 10, mfxLive && sp.mfx.rev > 0 && revOn, `send ${sp.mfx.rev}`, 452, 128, "mfxRev", sp.mfx.rev);
  const choFed = choOn && (anyCho || (mfxLive && sp.mfx.cho > 0));
  s += edge(cho.x + cho.w, cho.y + 20, out.x, out.y + 10, choFed && sp.chorus.toMain, `level ${sp.chorus.level}`, 668, 30, "choLevel", sp.chorus.toMain ? sp.chorus.level : 0);
  s += edge(cho.x + 75, cho.y + cho.h, rev.x + 75, rev.y, choFed && sp.chorus.toReverb && revOn, `to reverb: ${sp.chorus.toReverb ? "yes" : "no"} (output ${shown("fm.pat.cho.chorusOutputSelect")})`, cho.x + 84, 110, "choSel", sp.chorus.toReverb ? sp.chorus.level : 0);
  s += edge(rev.x + rev.w, rev.y + 20, out.x, out.y + 38, revOn, `level ${sp.reverb.level}`, 668, 150, "revLevel", sp.reverb.level);
  for (const t of sp.tones) {
    s += box(12, tonesY(t.tone), 112, 30, `Tone ${t.tone + 1}${t.on ? "" : " (off)"}`, t.on ? (t.wave ? model.waves[t.wave - 1] : "no wave") : "", t.on, "tones");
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
