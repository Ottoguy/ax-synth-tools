// The editor's tested, DOM-free core is shared with the current editor (app/): patch model,
// value codec and SysEx builders (Temporary-only guard in sysex.js), Web MIDI (midi.js).
// Only the screens are rebuilt in Angular (user 2026-12-13); nothing here sends MIDI.
// @ts-ignore: plain JS modules, typed loosely on purpose
export { Patch, display, options, isScale, centre, parseTyped, niceLabel, routing, signalPath } from '../../../app/patch.js';
// @ts-ignore
export { buildDT1, buildUserPatchDT1, userPatchAddress, hex, addrToInt, decodeValue, patchMessages } from '../../../app/sysex.js';
// @ts-ignore
export { Synth } from '../../../app/midi.js';
// @ts-ignore
import { options, niceLabel, isScale, centre } from '../../../app/patch.js';

export type Model = any;
export type Param = any;

// ---- labels (as in app/app.js) ----
export const PLAIN: Record<string, string> = {
  'common.offset_cutoff': 'Filter cutoff', 'common.offset_resonance': 'Resonance', 'common.offset_attack': 'Attack',
  'common.offset_release': 'Release', 'common.offset_velocity': 'Touch response', 'mfx.output_level': 'MFX output level',
  'common.bend_up': 'Bend up (right)', 'common.bend_down': 'Bend down (left)',
};
export const labelOf = (p: Param): string => PLAIN[p.kb] || niceLabel(p.short || p.label);
export const tonePath = (path: string, t: number) => path.replace(/^fm\.pat\.tone\[\d\]/, `fm.pat.tone[${t}]`);
// how far a value is from its zero, 0..1: the left end, or the middle of bipolar settings (pan, tune); app.js axis()
export const axisFrac = (p: Param, v: number) => {
  const [lo, hi] = p.range, span = hi - lo || 1, c = centre(p), f = (v - lo) / span, cf = c === null ? 0 : (c - lo) / span;
  return c === null ? f : Math.abs(f - cf) / Math.max(cf, 1 - cf);
};
export const toneOf = (path: string) => { const m = /^fm\.pat\.tone\[(\d)\]/.exec(path); return m ? +m[1] : null; };

export const TONE_HEAD: Record<string, string> = {
  'tone.wg': 'Wave and pitch', 'tone.delay': 'Tone delay', 'tone.pitch_env': 'Pitch envelope', 'tone.tvf': 'Filter',
  'tone.tvf_env': 'Filter envelope', 'tone.tva': 'Amp (volume and pan)', 'tone.tva_env': 'Amp envelope', 'tone.output': 'Outputs and effect sends',
  'tone.lfo': 'LFOs (wobble)', 'tone.step_lfo': 'Step LFO', 'tone.control_sw': 'Control switches',
};
// Tones tab order (user 2026-12-14): most basic and most used first, not signal-path order
export const TONE_ORDER = ['tone.wg', 'tone.tva', 'tone.tva_env', 'tone.tvf', 'tone.tvf_env', 'tone.lfo', 'tone.output',
  'tone.pitch_env', 'tone.delay', 'tone.step_lfo', 'tone.control_sw'];
export const TONE_JUMP: Record<string, string> = {
  'tone.wg': 'Wave & pitch', 'tone.delay': 'Delay', 'tone.pitch_env': 'Pitch env', 'tone.tvf': 'Filter',
  'tone.tvf_env': 'Filter env', 'tone.tva': 'Amp', 'tone.tva_env': 'Amp env', 'tone.output': 'Outputs', 'tone.lfo': 'LFOs',
  'tone.step_lfo': 'Step LFO', 'tone.control_sw': 'Control',
};
// stage of a section (app.js STAGE): its hue marks the heading, its Jump-to button and its shape drawings
export const STAGE: Record<string, string> = {
  'tone.wg': 'pitch', 'tone.delay': 'pitch', 'tone.pitch_env': 'pitch', 'common.bend': 'pitch', 'common.portamento': 'pitch',
  'tone.tvf': 'filter', 'tone.tvf_env': 'filter', 'tone.tva': 'amp', 'tone.tva_env': 'amp',
  'tone.lfo': 'lfo', 'tone.step_lfo': 'lfo', 'tone.output': 'fx',
};

// ---- value lists ----
const PLAIN_VALUES = new Set(['matrix.source', 'matrix.destination', 'mfx.control_source']);
const ABBR: Record<string, string> = {
  PCH: 'pitch', TVF: 'filter', TVA: 'amp', ENV: 'env', 'A-TIME': 'attack time', 'D-TIME': 'decay time', 'R-TIME': 'release time',
  'MFX-CTRL1': 'MFX control 1', 'MFX-CTRL2': 'MFX control 2', 'MFX-CTRL3': 'MFX control 3', 'MFX-CTRL4': 'MFX control 4', TM: 'time',
  VIB: 'vibrato', PORTA: 'portamento', SW: 'switch', PANPOT: 'pan',
};
export function plainValue(l: string): string {
  const m = /^(CC\d\d|\d+):(.*)$/.exec(l);
  // "00:OFF" is the real Off; the table's other OFF entries (32, 98…) are unused slots kept so raw = number
  if (m && m[1] !== '00' && m[2] === 'OFF') return `Off (slot ${m[1]})`;
  const [head, rest] = m ? [m[1].startsWith('CC') ? m[1] : '', m[2]] : ['', l];
  const words = rest.split(' ').filter(Boolean).map((w) => ABBR[w] ?? (/^(LFO|MFX|TMT|FXM|CC)\d*$/.test(w) ? w.replace(/(\D)(\d)$/, '$1 $2') : w.toLowerCase()));
  const text = words.join(' ');
  const out = head ? `${head}${text ? ` ${text}` : ''}` : text.charAt(0).toUpperCase() + text.slice(1);
  return out || l;
}
export const effectKindOf = (model: Model, path: string) => Object.keys(model.effects).find((k) => model.effects[k].discriminator === path);
export const isAssign = (path: string) => /mfxControlAssign\d$/.test(path);

export function choiceList(model: Model, patch: any, path: string): [number, string][] {
  const p = model.params[path];
  if (p.control === 'wave') return [[0, 'OFF'], ...model.waves.map((w: string, i: number) => [i + 1, `${i + 1}: ${w}`] as [number, string])];
  if (isAssign(path)) {
    const t = model.effects.mfx.types.find((x: any) => x.number === patch.effectType('mfx'));
    return (t?.assign ? t.assign.labels : ['OFF']).map((l: string, i: number) => [i, l]);
  }
  if (p.control === 'effectType') return p.enum.map((n: string, i: number) => [i, i && effectKindOf(model, path) === 'mfx' ? `${i}: ${n}` : n]);
  if (p.enumLong) return options(p).map(([v, l]: [number, string], i: number) => [v, p.enumLong[i].short ? `${l} (${p.enumLong[i].short})` : l]);
  if (PLAIN_VALUES.has(p.kb)) return options(p).map(([v, l]: [number, string]) => [v, plainValue(l)]);
  return options(p);
}
// Waves and MFX types: a category list, then the items of one category (choosing a category sends nothing).
export function pickerGroups(model: Model, path: string) {
  const p = model.params[path];
  if (p.control === 'wave') return { items: model.waveCategories.map((c: any) => ({ name: c.name, values: c.waves as number[] })) };
  if (p.control === 'effectType' && effectKindOf(model, path) === 'mfx')
    return { items: model.effects.mfx.categories.map((c: any) => ({ name: c.name, values: c.types as number[] })) };
  return null;
}
export const isSelect = (p: Param, path: string) =>
  (p.control === 'select' && !isScale(p)) || p.control === 'wave' || p.control === 'effectType' || isAssign(path);

// ---- live shape drawings (ported from app/app.js; schematic) ----
const pathD = (pts: number[][]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
const svg = (w: number, h: number, label: string, body: string) =>
  `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>`;

export function envShape(model: Model, patch: any, t: number, pre: string, depth: number | null = null) {
  const v = (n: string, d: number) => { const p = `fm.pat.tone[${t}].${pre}${n}`; return model.params[p] ? patch.get(p) : d; };
  const bipolar = pre === 'pitchEnv', zero = bipolar ? 64 : 0, k = depth ?? 1;
  const base = bipolar ? 22 : k < 0 ? 4 : 40;
  const y = (L: number) => (bipolar ? 22 - ((L - 64) / 63) * 18 * k : base - (L / 127) * 36 * k);
  const total = [1, 2, 3, 4].reduce((a, i) => a + 4 + (v(`Time${i}`, 0) / 127) * 46, 28), sx = 240 / Math.max(total, 120);
  const pts = [[0, y(v('Level0', zero))]];
  let x = 0, off = 0;
  for (let i = 1; i <= 4; i++) {
    if (i === 4) { x += 28 * sx; off = x; pts.push([x, pts[pts.length - 1][1]]); } // sustain, held while the key is down
    x += (4 + (v(`Time${i}`, 0) / 127) * 46) * sx;
    pts.push([x, y(v(`Level${i}`, zero))]);
  }
  const line = pathD(pts);
  return svg(240, 44, `Tone ${t + 1} envelope shape${depth === null ? '' : ', scaled by its depth'} (times drawn in proportion to their values; dashed line = key released)`,
    (bipolar ? `<line class="axis" x1="0" x2="240" y1="22" y2="22"/>` : '') +
    `<path class="area" d="${line}L${x.toFixed(1)} ${y(zero)}L0 ${y(zero)}Z"/><path class="line" d="${line}"/>` +
    `<line class="keyoff" x1="${off}" x2="${off}" y1="2" y2="42"/>`);
}
export function filterShape(model: Model, patch: any, t: number) {
  const g = (n: string) => patch.get(`fm.pat.tone[${t}].${n}`);
  const type = model.params[`fm.pat.tone[${t}].tvfFilterType`].enum[g('tvfFilterType')];
  const fc = g('tvfCutoffFrequency') / 127, q = /LPF[23]/.test(type) ? 0.71 : 0.71 + (g('tvfResonance') / 127) * 7;
  const gain: (r: number, den: number) => number = ({
    OFF: () => 1, HPF: (r: number, den: number) => (r * r) / den, BPF: (r: number, den: number) => r / q / den, PKG: (r: number, den: number) => 1 + (2 * r) / q / den,
  } as any)[type] || ((_r: number, den: number) => 1 / den); // LPF, LPF2, LPF3
  const pts: number[][] = [];
  for (let i = 0; i <= 80; i++) {
    const r = 2 ** ((i / 80 - fc) * 9), m = gain(r, Math.hypot(1 - r * r, r / q));
    pts.push([i * 3, 4 + ((18 - Math.max(-36, Math.min(18, 20 * Math.log10(m)))) / 54) * 36]);
  }
  const line = pathD(pts), cx = (fc * 240).toFixed(1);
  return svg(240, 44, `Tone ${t + 1} filter: ${type} (low frequencies left, high right)`,
    `<line class="axis" x1="0" x2="240" y1="16" y2="16"/>` + (type === 'OFF' ? '' : `<line class="keyoff" x1="${cx}" x2="${cx}" y1="2" y2="42"/>`) +
    `<path class="area" d="${line}L240 44L0 44Z"/><path class="line" d="${line}"/>`);
}
// Schematic [I]: RND, S&H, CHS, VSIN, BEND and TRP are drawn from the manual's one-line descriptions, not measured.
const RND = [0.2, -0.7, 0.9, -0.1, 0.55, -0.9, 0.35, -0.4, 0.75, -0.25, 0.05, -0.6, 0.95];
const tri = (p: number) => 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);
const LFO_WAVE: Record<string, (p: number) => number> = {
  SIN: (p) => Math.sin(2 * Math.PI * p), TRI: tri,
  'SAW-UP': (p) => 2 * (p % 1) - 1, 'SAW-DW': (p) => 1 - 2 * (p % 1), SQR: (p) => (p % 1 < 0.5 ? 1 : -1),
  RND: (p) => { const i = Math.floor(p * 3), f = p * 3 - i; return RND[i] + (RND[i + 1] - RND[i]) * (1 - Math.cos(Math.PI * f)) / 2; },
  'BEND-UP': (p) => (p < 1 ? -Math.cos(Math.PI * p) : 1), 'BEND-DW': (p) => (p < 1 ? Math.cos(Math.PI * p) : -1),
  TRP: (p) => Math.max(-1, Math.min(1, 2 * tri(p))),
  'S&H': (p) => RND[Math.floor(p) % RND.length], // one new value per cycle
  CHS: (p) => 0.6 * Math.sin(2 * Math.PI * 1.3 * p) + 0.4 * Math.sin(2 * Math.PI * 3.7 * p + 1),
  VSIN: (p) => Math.sin(2 * Math.PI * p) * (0.45 + 0.55 * Math.abs(RND[Math.floor(p) + 2])),
};
export function lfoShape(model: Model, patch: any, t: number, i: number) {
  const g = (n: string) => patch.get(`fm.pat.tone[${t}].${n}`);
  const name = model.params[`fm.pat.tone[${t}].lfoWaveForm[${i}]`].enum[g(`lfoWaveForm[${i}]`)];
  const steps = name === 'STEP' && Array.from({ length: 16 }, (_, k) => (g(`lfoStep${k + 1}`) - 64) / 36);
  const linear = g('lfoStepType') === 1; // TYPE2: steps joined linearly
  const f = steps
    ? (p: number) => { const u = (p % 1) * 16, k = Math.floor(u); return linear ? steps[k] + (steps[(k + 1) % 16] - steps[k]) * (u - k) : steps[k]; }
    : /^BEND/.test(name) && !g(`lfoKeyTrigger[${i}]`) ? () => 0 // BEND needs KEY TRIGGER ON, else no effect (KB tone.lfo_waveform)
    : LFO_WAVE[name] || LFO_WAVE['SIN'];
  const pts = Array.from({ length: 241 }, (_, k) => [k / 2, 20 - Math.max(-1, Math.min(1, f((k / 240) * 3))) * 15]);
  return svg(120, 40, `Tone ${t + 1} LFO ${i + 1} waveform: ${name}`, `<line class="axis" x1="0" x2="120" y1="20" y2="20"/><path class="line" d="${pathD(pts)}"/>`);
}
export const SHAPES: Record<string, (m: Model, p: any, t: number) => string> = {
  'tone.pitch_env': (m, p, t) => envShape(m, p, t, 'pitchEnv', (p.get(`fm.pat.tone[${t}].pitchEnvDepth`) - 64) / 12),
  'tone.tvf_env': (m, p, t) => envShape(m, p, t, 'tvfEnv', (p.get(`fm.pat.tone[${t}].tvfEnvDepth`) - 64) / 63),
  'tone.tva_env': (m, p, t) => envShape(m, p, t, 'tvaEnv'),
  'tone.tvf': (m, p, t) => filterShape(m, p, t),
  'tone.lfo': (m, p, t) => [0, 1].map((i) => lfoShape(m, p, t, i)).join(''),
};

// web/ layout decisions on top of the generated model (user 2026-12-14; app/ keeps model.json as it is):
// the output assigns are everyday settings; each tone's comes first in its Outputs section, the sound's sits in the MFX settings
// Why a setting currently does nothing ('' = it works), shown faded with the reason (user 2026-12-14). Editor manual:
// LEGATO SW 'valid only with MONO', LEGATO RETRIGGER 'valid when MONO and LEGATO SW ON'; the portamento settings need portamento on.
export function idleReason(get: (path: string) => number, path: string) {
  const c = (n: string) => get(`fm.pat.common.${n}`), MONO = 0;
  if (path === 'fm.pat.common.legatoSwitch') return c('monoPoly') === MONO ? '' : 'Only in MONO';
  if (path === 'fm.pat.common.legatoRetrigger') return c('monoPoly') !== MONO ? 'Only in MONO' : c('legatoSwitch') ? '' : 'Only with legato ON';
  if (/^fm\.pat\.common\.portamento(Mode|Type|Start|Time)$/.test(path)) return c('portamentoSwitch') ? '' : 'Only with portamento ON (the switch above or the PORTAMENTO button)';
  return '';
}
export function webLayout(model: Model) {
  const move = (path: string, to: any, at = 0) => {
    for (const pan of model.panels) for (const s of pan.sections) s.params = s.params.filter((p: string) => p !== path);
    to.params.splice(at, 0, path);
    model.params[path].simple = true;
  };
  const sec = (panel: string, id: string) => model.panels.find((p: any) => p.id === panel).sections.find((s: any) => s.id === id);
  move('fm.pat.common.patchOutputAssign', sec('effects', 'fx.mfx'));
  for (const t of [0, 1, 2, 3]) move(`fm.pat.tone[${t}].toneOutputAssign`, sec(`tone${t + 1}`, 'tone.output'));
  return model;
}
