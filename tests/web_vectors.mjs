// Node runner for tests/test_web.py: executes the browser modules in app/
// on test cases and prints the results as JSON. No MIDI involved.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, isAbsolute, join } from "node:path";
import * as sx from "../app/sysex.js";
import { Patch, display, options, routing, signalPath, isScale, centre, parseTyped, niceLabel } from "../app/patch.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const model = JSON.parse(readFileSync(join(ROOT, "app/model.json"), "utf8"));
const cases = JSON.parse(readFileSync(process.argv[2], "utf8"));
const bytes = (rel) => new Uint8Array(readFileSync(isAbsolute(rel) ? rel : join(ROOT, rel)));
const out = {};

// one live edit = one DT1 (Patch.set from INIT)
out.dt1 = cases.dt1.map(([path, value]) => {
  const p = Patch.initial(model);
  const c = p.set(path, value, false);
  return sx.hex(sx.buildDT1(c.address, Array.from(c.data)));
});

// decode(encode(v)) for every visible parameter at lo/default/hi
out.roundtrip = cases.roundtrip.map(([path, value]) => {
  const pr = model.params[path];
  return sx.decodeValue(pr, sx.encodeValue(pr, value, false));
});

// .a8e -> 9 Temporary DT1s (must equal dump_experiment.py a8-to-syx output)
out.a8e = Object.fromEntries(cases.a8e.map((rel) => [rel,
  sx.patchMessages(model, Patch.fromA8e(model, bytes(rel)).blocks).map(sx.hex)]));

// .a8e open -> save round trip (with the same file as template)
out.a8eRoundtrip = Object.fromEntries(cases.a8e.map((rel) => {
  const b = bytes(rel);
  return [rel, sx.hex(Patch.fromA8e(model, b).toA8e(b)) === sx.hex(b)];
}));

// synth reply -> Temporary blocks
out.replyBlocks = Object.fromEntries(Object.entries(sx.temporaryBlocks(model, sx.splitSysex(bytes(cases.reply))))
  .map(([k, v]) => [k, sx.hex(v)]));

// RQ1s for the 9 Temporary blocks and for User patch n
out.rq1 = model.blocks.map((b) => sx.hex(sx.buildRQ1(model.meta.temporaryPatch + b.offset, b.size)));
out.rq1User = cases.users.map((n) => sx.hex(sx.buildRQ1(sx.userPatchAddress(n), model.blocks[0].size)));

// MFX type change from INIT (compare with the Roland Editor's captured block)
{
  const p = Patch.initial(model);
  const [block, type] = p.changeEffectType("mfx", cases.mfxType);
  out.mfxChange = [sx.hex(sx.buildDT1(block.address, block.data)), sx.hex(sx.buildDT1(type.address, Array.from(type.data)))];
  out.mfxChangeParams = p.effectParams("mfx");
}

// the address guard
out.guard = cases.guard.map(([addr, len]) => {
  try {
    sx.buildDT1(sx.addrToInt(addr), new Array(len).fill(0));
    return "allowed";
  } catch (e) {
    return "refused";
  }
});

// display strings
out.display = cases.display.map(([path, raw]) => display(model.params[path], raw, model.waves));

// wave selection sets the wave group
{
  const p = Patch.initial(model);
  p.set("fm.pat.tone[0].waveGroupType", 0);
  const ch = p.setWave("fm.pat.tone[0].waveNumberL", 61);
  out.wave = [ch.length, p.get("fm.pat.tone[0].waveGroupType"), p.get("fm.pat.tone[0].waveGroupID")];
}


// diff / clone
{
  const orig = Patch.initial(model);
  const p = orig.clone();
  p.set("fm.pat.tone[0].tvfCutoffFrequency", 40);
  p.set("fm.pat.common.patchLevel", 100);
  const d1 = p.diff(orig).map((r) => [r.path, r.from, r.to]);
  p.changeEffectType("reverb", 3);
  const d2 = p.diff(orig).map((r) => r.path);
  out.diff = { d1, d2, origUntouched: orig.get("fm.pat.tone[0].tvfCutoffFrequency") };
}

// linked tones: tone 1 edit with tones 1 and 3 linked
{
  const p = Patch.initial(model);
  const ch = p.setLinked("fm.pat.tone[0].tvfCutoffFrequency", 33, [0, 2]);
  const solo = p.setLinked("fm.pat.tone[1].tvfCutoffFrequency", 44, [0, 2]);
  out.linked = { values: [0, 1, 2, 3].map((t) => p.get(`fm.pat.tone[${t}].tvfCutoffFrequency`)),
                 dt1: ch.concat(solo).map((c) => sx.hex(sx.buildDT1(c.address, Array.from(c.data)))) };
}

// routing on files and, if given, on every patch of a backup (.syx of 30 nn DT1s)
out.routing = Object.fromEntries(cases.a8e.map((rel) => [rel, routing(Patch.fromA8e(model, bytes(rel)))]));
{
  const p = Patch.initial(model);
  p.changeEffectType("reverb", 4);
  p.set("fm.pat.tmt.tmtToneSwitch[0]", 1);
  const silent = routing(p).filter((r) => r.unit === "reverb").map((r) => r.level);
  p.set("fm.pat.tone[0].toneReverbSendLevelMFX", 50);
  const toneFed = routing(p).filter((r) => r.unit === "reverb").map((r) => r.level);
  p.set("fm.pat.tone[0].toneReverbSendLevelMFX", 0);
  p.changeEffectType("chorus", 1);
  p.set("fm.pat.tone[0].toneChorusSendLevelMFX", 50);
  p.set("fm.pat.cho.chorusOutputSelect", 2);
  const choFed = routing(p).filter((r) => r.unit === "reverb").map((r) => r.level);
  const setupOff = routing(p, { reverbSwitch: 0 }).filter((r) => r.unit === "reverb").map((r) => r.level);
  const choWhere = [0, 1, 2].map((v) => { p.set("fm.pat.cho.chorusOutputSelect", v); const c = signalPath(p).chorus; return [c.toMain, c.toReverb]; });
  out.routingCases = { silent, toneFed, choFed, setupOff, choWhere };
}
if (cases.backup) {
  const msgs = sx.splitSysex(bytes(cases.backup));
  const byAddr = new Map(msgs.map((m) => [sx.parse(m).address, Uint8Array.from(sx.parse(m).payload)]));
  const summary = { reverbOn: 0, reverbWarn: [], warnUnits: {} };
  for (let n = 0; n < 256; n++) {
    const blocks = {};
    for (const b of model.blocks) blocks[b.name] = byAddr.get(sx.userPatchAddress(n) + b.offset);
    const p = new Patch(model, blocks);
    const r = routing(p);
    if (p.effectType("reverb") && p.get("fm.pat.rev.reverbLevel")) summary.reverbOn++;
    for (const x of r) if (x.level === "warn") summary.warnUnits[x.unit] = (summary.warnUnits[x.unit] || 0) + 1;
    if (r.some((x) => x.unit === "reverb" && x.level === "warn")) {
      (p.get("fm.pat.rev.reverbLevel") === 0 ? (summary.reverbLevel0 ||= []) : summary.reverbWarn).push(n);
    }
  }
  out.backupRouting = summary;
}

// signal path data behind the routing diagram
{
  const p = Patch.fromA8e(model, bytes("patches/guitar01.a8e"));
  out.signalPath = signalPath(p);
}

// storing into a memory slot: whole blocks only, Roland's Librarian format
{
  const init = Patch.initial(model);
  out.userWrite = cases.users.map((n) => model.blocks.map((b) => sx.hex(sx.buildUserPatchDT1(n, b.offset, Array.from(init.blocks[b.name])))));
  out.userLayout = sx.PATCH_BLOCK_LAYOUT;
  const tryIt = (f) => { try { f(); return "allowed"; } catch { return "refused"; } };
  out.userGuard = [
    tryIt(() => sx.buildUserPatchDT1(256, 0, new Array(79).fill(0))),       // no slot 256
    tryIt(() => sx.buildUserPatchDT1(0, 0, new Array(12).fill(0))),         // partial block
    tryIt(() => sx.buildUserPatchDT1(0, 1, new Array(79).fill(0))),         // not a block start
    tryIt(() => sx.buildUserPatchDT1(3, 4096, new Array(154).fill(0))),     // whole Tone 1 block: ok
    tryIt(() => sx.buildDT1(sx.userPatchAddress(0), new Array(79).fill(0))), // the normal builder still refuses
  ];
}

// MFX type change with a Control Assign set: SUPER FILTER (5) assign 4 = ATTACK, then THROUGH (0)
{
  const p = Patch.initial(model);
  p.changeEffectType("mfx", 5);
  for (let k = 1; k <= 4; k++) p.set(`fm.pat.mfx.mfxControlAssign${k}`, 4);
  p.changeEffectType("mfx", 0);
  out.assignAfterTypeChange = [1, 2, 3, 4].map((k) => p.get(`fm.pat.mfx.mfxControlAssign${k}`));
}

// undo of one effect (restoreEffect) and the Changes list (diff) after an effect type change,
// on guitar01.a8e (MFX 39 GUITAR AMP SIMULATOR, Control Assign 1 = 4, chorus 2, reverb 4)
{
  const original = Patch.fromA8e(model, bytes("patches/guitar01.a8e"));
  const member = model.effects.mfx.types.find((t) => t.number === 39).params.find((x) => !model.params[x].hidden && !model.params[x].schemaOnly);
  const pr = model.params[member];
  // member + dry send edited, then the member's undo
  const p = original.clone();
  const memberBefore = p.get(member);
  p.set(member, p.get(member) === pr.range[0] ? pr.range[1] : pr.range[0]);
  p.set("fm.pat.mfx.mfxDrySendLevel", original.get("fm.pat.mfx.mfxDrySendLevel") === 0 ? 127 : 0);
  const dryEdited = p.get("fm.pat.mfx.mfxDrySendLevel");
  const msgs = p.restoreEffect("mfx", original);
  out.restoreMember = {
    member, memberBack: p.get(member) === memberBefore, dryKept: p.get("fm.pat.mfx.mfxDrySendLevel") === dryEdited,
    blockMsg: sx.hex(msgs[0].data) === sx.hex(p.blocks.mfx), blockAddr: msgs[0].address === p.blockAddress("mfx"),
    typeMsg: [msgs[1].address === p.address(model.params["fm.pat.mfx.mfxType"]), Array.from(msgs[1].data)],
    diff: p.diff(original).map((d) => d.path),
  };
  // type change (resets Control Assign) + undo: the whole block comes back
  const results = {};
  for (const [kind, to] of [["mfx", 0], ["mfx", 5], ["chorus", 1], ["reverb", 1]]) {
    const q = original.clone();
    q.changeEffectType(kind, to);
    const diffPaths = q.diff(original).map((d) => d.path);
    const block = model.params[model.effects[kind].discriminator].block;
    q.restoreEffect(kind, original);
    results[`${kind}->${to}`] = {
      diffTypeRow: diffPaths.includes(model.effects[kind].discriminator),
      diffMembers: diffPaths.filter((x) => model.params[x].union),
      blockBack: sx.hex(q.blocks[block]) === sx.hex(original.blocks[block]),
      diffAfterUndo: q.diff(original).length,
    };
  }
  out.restoreType = results;
}

// hidden values (user 2026-12-12): not shown, but still stored, sent, saved and reset on a type change
{
  const ts = "fm.pat.mfx.superFilter-rateNote", tp = model.params[ts];
  const p = Patch.initial(model);
  p.changeEffectType("mfx", 5);
  p.set(ts, tp.default === tp.range[0] ? tp.range[1] : tp.range[0], false);
  const edited = p.get(ts);
  const msgs = p.changeEffectType("mfx", 5);
  const q = Patch.initial(model);
  q.set("fm.pat.tone[2].waveGroupType", 0, false);
  q.set("fm.pat.mfx.mfxOutputAssign", 1, false);
  const tmpl = bytes("original-roland-files/Script/A8EE/InitialData.a8e");
  const back = Patch.fromA8e(model, q.toA8e(tmpl));
  const sent = sx.patchMessages(model, q.blocks).map(sx.hex);
  const cos = model.params["fm.pat.cho.chorusOutputSelect"];
  out.hiddenValues = {
    tempoSyncReset: [edited !== tp.default, p.get(ts) === tp.default, sx.hex(msgs[0].data) === sx.hex(p.blocks.mfx)],
    savedInA8e: [back.get("fm.pat.tone[2].waveGroupType"), back.get("fm.pat.mfx.mfxOutputAssign")],
    inWholeSend: sent.join() === sx.patchMessages(model, back.blocks).map(sx.hex).join() &&
                 sent.join() !== sx.patchMessages(model, Patch.initial(model).blocks).map(sx.hex).join(),
    diffOfHiddenOnly: q.diff(Patch.initial(model)).map((d) => d.path),
    chorusSelect: [[0, 1, 2].map((r) => display(cos, r)), options(cos)],
  };
}

// copy a tone: whole tone block + its TMT key/velocity range, not its ON/OFF switch
{
  const p = Patch.fromA8e(model, bytes("patches/guitar01.a8e"));
  const before3 = p.get("fm.pat.tmt.tmtToneSwitch[3]");
  const { block, changes } = p.copyTone(1, 3);
  out.copyTone = {
    blockEqual: sx.hex(p.blocks["tone[3]"]) === sx.hex(p.blocks["tone[1]"]),
    blockAddr: sx.hex(sx.intToAddr(block.address)),
    tmt: ["VelocityRangeLower", "VelocityRangeUpper", "KeyboardRangeLower", "KeyboardRangeUpper"].map((n) =>
      [p.get(`fm.pat.tmt.tmt${n}[1]`), p.get(`fm.pat.tmt.tmt${n}[3]`)]),
    switchKept: p.get("fm.pat.tmt.tmtToneSwitch[3]") === before3, nChanges: changes.length,
  };
}

// slider helpers: scale lists as sliders, bipolar centre, typed values, sentence-case labels
{
  const P = model.params;
  const pan = P["fm.pat.tone[0].tonePan"], tune = P["fm.pat.common.patchCoarseTune"], down = P["fm.pat.common.pitchBendRangeDown"];
  out.helpers = {
    scale: [pan, down, tune, P["fm.pat.tone[0].tvfFilterType"]].map(isScale),
    centre: [pan, tune, down, P["fm.pat.common.patchLevel"]].map(centre),
    typed: [[pan, "L20"], [pan, "-20"], [pan, "0"], [tune, "+12"], [tune, "99"], [down, "-5"], [tune, "x"]].map(([p, t]) => parseTyped(p, t, model.waves)),
    nice: ["TUNE COARSE", "LEGATO Switch", "Receive Hold-1", "RCV EXP", "Low Gain", "MONO/POLY"].map(niceLabel),
  };
  // whole-model sweeps: every label of a slider-shown list types back to its own raw value,
  // every bipolar zero is labelled 0, every scale list runs in one direction
  const num = (l) => parseFloat(l.replace(/^L(\d)/, "-$1").replace(/^D(\d+):.*/, "$1").replace(/R$/, ""));
  const scales = Object.entries(P).filter(([, p]) => isScale(p));
  out.helpers.scaleCount = scales.length;
  out.helpers.typedRoundTripBad = scales.flatMap(([path, p]) => {
    const bad = [];
    for (let r = p.range[0]; r <= p.range[1]; r++) if (parseTyped(p, display(p, r, model.waves), model.waves) !== r) bad.push(`${path}:${r}`);
    return bad;
  });
  out.helpers.scaleNonMonotonic = scales.filter(([, p]) => {
    const n = p.enum.map(num), d = n.slice(1).map((x, i) => Math.sign(x - n[i]));
    if (n.some(Number.isNaN)) return false; // note names C-1…G9: ordered by construction
    return d.some((s) => s !== d[0] || s === 0);
  }).map(([path]) => path);
  out.helpers.centreNotZero = Object.entries(P).filter(([, p]) => centre(p) !== null)
    .filter(([, p]) => !/^[+-]?0(\.0+)?( ?[a-z]+|%)?$/i.test(display(p, centre(p), model.waves))).map(([path]) => path);
  out.helpers.centreExamples = ["fm.pat.mfx.equalizer-mid1Gain", "fm.pat.mfx.pitchShifter-crs", "fm.pat.cho.delay-fbk", "fm.pat.tone[0].toneCoarseTune"]
    .map((path) => [centre(P[path]), display(P[path], centre(P[path]), model.waves)]);
}

// list items without Roland's "NN:" prefixes (critique 2026-12-11): display() and options() agree
{
  const P = model.params, src = P["fm.pat.common.matrixControl1Source"], ratio = P["fm.pat.mfx.limiter-ratio"];
  out.clean = {
    src: [0, 1, 3, 32, 97, 98].map((r) => display(src, r, model.waves)),
    opts: options(src).filter(([v]) => [0, 1, 97].includes(v)),
    wave0: display(P["fm.pat.tone[0].waveNumberL"], 0, model.waves),
    ratio: [32768, 32769, 32771].map((r) => display(ratio, r, model.waves)),
  };
}

// MIDI activity lights: Active Sensing / clock don't count, notes and SysEx do, every send does
{
  const { Synth } = await import("../app/midi.js");
  const s = new Synth(() => {});
  const seen = [];
  s.onactivity = (d) => seen.push(d);
  s.receive([0xfe]); s.receive([0xf8]); s.receive([0x90, 60, 100]); s.receive([0xf0, 0x7e, 0x10, 0x06, 0x02, 0xf7]);
  s.output = { send: () => {} };
  await s.send(sx.buildDT1(sx.addrToInt([0x1f, 0, 0, 0]), [0]), 0);
  out.activity = seen;
}

process.stdout.write(JSON.stringify(out));
