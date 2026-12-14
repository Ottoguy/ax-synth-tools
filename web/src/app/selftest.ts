import { Editor } from './editor.service';
import { Patch, addrToInt, hex, userPatchAddress } from './core';

// ?selftest: offline check of the Editor's MIDI logic with a fake synth that has its own memory
// (DT1s are written into it, RQ1s answered from it). Result: body[data-selftest] (JSON) + one SELFTEST log line.
// Checks the throttled sends, Edit together, reset, undo/redo, effect type changes (block, then type byte),
// Send + check, Load, the whole Store flow (and its abort when the backup read fails), Copy a tone + undo, a refused
// name, Revert all, the Changes tab's jump to a setting, and that every DT1 lands only in the Temporary Patch or the chosen slot.
export async function runSelftest(ed: Editor) {
  const m = ed.model, mem = new Map<number, number>(), sent: number[][] = [];
  const TEMP = m.meta.temporaryPatch, last = m.blocks[m.blocks.length - 1], TEMP_END = TEMP + last.offset + last.size;
  const STORE_SLOT = 7, LOAD_SLOT = 5;
  const write = (base: number, p: any) => { for (const b of m.blocks) p.blocks[b.name].forEach((x: number, i: number) => mem.set(base + b.offset + i, x)); };
  const named = (name: string) => { const p = Patch.initial(m); p.set('fm.pat.common.patchName', name); return p; };
  write(TEMP, Patch.initial(m)); write(userPatchAddress(LOAD_SLOT), named('SLOT FIVE')); write(userPatchAddress(STORE_SLOT), named('OLD SEVEN'));
  const fake = {
    send: async (msg: number[] | Uint8Array) => {
      const b = Array.from(msg);
      sent.push(b);
      if (b[6] === 0x12) { const a = addrToInt(b.slice(7, 11)); b.slice(11, -2).forEach((x, i) => mem.set(a + i, x)); }
    },
    request: async (address: number, size: number) => Uint8Array.from({ length: size }, (_, i) => mem.get(address + i) ?? 0),
  };
  (ed as any).synth = fake;
  ed.connected.set(true); ed.live.set(true);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const res: any = {};
  const cut = (t: number) => `fm.pat.tone[${t}].tvfCutoffFrequency`;

  // 1. one edit -> one throttled DT1 to the Temporary Patch
  sent.length = 0;
  ed.set(cut(0), 33); ed.set(cut(0), 34); await wait(120);
  res.throttle = sent.length === 1 && hex(sent[0].slice(11, -2)) === hex([34]);
  // 2. Edit together: tones 1 + 3 ticked
  ed.toggleLinked(0, true); ed.toggleLinked(2, true);
  ed.set(cut(0), 40);
  const c0 = ed.original.get(cut(1)); // INIT: the same cutoff in every tone
  res.linked = [0, 1, 2, 3].map((t) => ed.get(cut(t))).join('/') === `40/${c0}/40/${c0}`;
  // 3. reset one ticked tone: only that tone
  ed.reset(cut(2));
  res.resetOne = [0, 1, 2, 3].map((t) => ed.get(cut(t))).join('/') === `40/${c0}/${c0}/${c0}`;
  ed.toggleLinked(0, false); ed.toggleLinked(2, false);
  // 3b. 'Same as L': ticking copies Wave L to R, then R follows L; an undo back to R ≠ L unticks it
  const wv = (s: string) => `fm.pat.tone[1].waveNumber${s}`;
  ed.set(wv('L'), 5); await wait(1100);
  ed.setSameWave(1, true); const toR = ed.get(wv('R')) === 5;
  ed.set(wv('L'), 9); const follows = ed.get(wv('R')) === 9; await wait(1100);
  ed.undo(); ed.undo();
  res.sameAsL = toR && follows && ed.get(wv('R')) !== ed.get(wv('L')) && !ed.sameWave().has(1);
  // 4. undo / redo
  const lvl = 'fm.pat.common.patchLevel', l0 = ed.get(lvl);
  ed.set(lvl, 50); await wait(1100); // a new undo step (drags within 1 s merge)
  ed.undo(); const undone = ed.get(lvl); ed.redo();
  res.undoRedo = undone === l0 && ed.get(lvl) === 50;
  // 5. effect type change after a member edit: block, then the type byte last
  sent.length = 0;
  ed.set('fm.pat.rev.reverbType', 3); ed.set('fm.pat.rev.srvHall-tm', 32800); ed.set('fm.pat.rev.reverbType', 4); await wait(150);
  const lastMsg = hex(sent[sent.length - 1] || []);
  res.typeChangeLastIsType = lastMsg.startsWith('F0 41 10 00 00 3C 12 1F 00 06 00 04');
  // 6. reset an effect type: the whole original block comes back
  ed.set('fm.pat.mfx.mfxType', 39); ed.reset('fm.pat.mfx.mfxType');
  res.resetEffect = hex(ed.patch.blocks.mfx) === hex(ed.original.blocks.mfx);
  // 7. Send whole sound + check (memory = what was sent)
  await ed.sendWhole();
  res.sendCheck = ed.verify()?.kind === 'ok';
  // 8. Load a stored sound (read-only), then it plays via the Temporary Patch
  await ed.loadSlot(LOAD_SLOT);
  res.load = ed.patch.name() === 'SLOT FIVE' && ed.changes().length === 0;
  // 9. Store with backup (download stubbed), then read back
  let downloads = 0;
  (ed as any).download = () => { downloads++; };
  ed.set(lvl, 77); ed.rename('NEW SEVEN'); await wait(100);
  const stored = await ed.storeInSlot(STORE_SLOT, '1-8', true, () => {});
  const back = await (ed as any).readBlocks(userPatchAddress(STORE_SLOT));
  res.store = stored && downloads === 1 && back.name() === 'NEW SEVEN' && back.get(lvl) === 77;
  // 9b. Store with backup when the slot can't be read: nothing is written (CLAUDE.md rule 2: abort before any write)
  const req = fake.request, slotA = userPatchAddress(STORE_SLOT);
  fake.request = async (a: number, s: number) => { if (a >= slotA && a < slotA + 0x10000) throw new Error('no reply'); return req(a, s); };
  const before = sent.length;
  let threw = false;
  try { await ed.storeInSlot(STORE_SLOT, '1-8', true, () => {}); } catch { threw = true; }
  fake.request = req;
  res.storeAbort = threw && sent.slice(before).every((b) => b[6] !== 0x12) && downloads === 1;
  // 9c. Copy a tone, then undo: tone 2's block comes back, on screen and on the synth
  const t1 = hex(ed.patch.blocks['tone[1]']);
  ed.set(cut(0), 99); await wait(60); ed.copyTone(0, 1); await wait(60);
  const copied = ed.get(cut(1)) === 99;
  ed.undo(); await wait(150);
  res.copyUndo = copied && hex(ed.patch.blocks['tone[1]']) === t1 &&
    hex(Array.from({ length: 154 }, (_, i) => mem.get(TEMP + m.blocks[6].offset + i))) === t1;
  // 9d. a refused name (not ASCII) changes nothing and adds no undo step
  const nm = ed.patch.name(), undoN = (ed as any).undoStack.length;
  ed.rename('Bä'); await wait(60);
  res.renameRefused = ed.patch.name() === nm && (ed as any).undoStack.length === undoN;
  // 9e. Revert all: the original comes back and the synth holds it
  ed.revertAll(); await wait(1200);
  res.revertAll = ed.changes().length === 0 && ed.verify()?.kind === 'ok';
  // 9f. Changes tab: a setting's name jumps to it (as app.js goToSetting): a hidden expert tone setting gets its section
  // opened and focus, a chorus member switches the Effects view, the sound name focuses its field; the matrix tone
  // switches (app.js: tone columns on the Matrix tab) must be on screen too
  const jumps: [string, number][] = [['fm.pat.tone[2].toneRandomPitchDepth', 5], ['fm.pat.cho.chorus-delay', 32850], ['fm.pat.tone[1].toneControl2Switch3', 2], ['fm.pat.common.pitchBendRangeUp', 5]];
  const withChorus = Patch.initial(m); withChorus.changeEffectType('chorus', 1); ed.setPatch(withChorus); // members are listed only while the type is the original's
  for (const [p, v] of jumps) ed.set(p, v); ed.rename('JUMP TEST'); await wait(100);
  const landed = async (path: string) => {
    location.hash = 'changes'; await wait(400);
    const i = ed.changes().findIndex((c: any) => c.path === path);
    (document.querySelectorAll('table.changes tbody tr')[i]?.querySelector('button.golink') as HTMLElement | undefined)?.click(); await wait(600);
    const a = document.activeElement;
    return path === 'fm.pat.common.patchName' ? !!a?.matches('input.name') : a?.closest('ax-setting')?.getAttribute('data-path') === path;
  };
  const j1 = await landed(jumps[0][0]), j2 = await landed(jumps[1][0]), j2v = ed.effectView() === 'chorus', j3 = await landed('fm.pat.common.patchName');
  res.jumpTo = j1 && j2 && j2v && j3;
  res.jumpMatrixSwitch = await landed(jumps[2][0]);
  res.jumpBend = await landed(jumps[3][0]) && location.hash === '#controllers'; // pitch bend: on the Ribbon card
  // 9g. a diagram value shows where it's set: Reverb's level -> the panel switches to Reverb and the setting blinks
  location.hash = 'effects'; await wait(400); ed.effectView.set('mfx'); await wait(100);
  (document.querySelector('.diagwrap [data-edit="revLevel"]') as HTMLElement | null)?.dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(400);
  res.diagramBlink = ed.effectView() === 'reverb' && !!document.querySelector('ax-setting.blink[data-path="fm.pat.rev.reverbLevel"]');
  ed.revertAll(); await wait(1200);
  // 10. guard: every DT1 hit the Temporary Patch or the chosen slot, nothing else
  const slot = userPatchAddress(STORE_SLOT);
  const stray = sent.filter((b) => b[6] === 0x12).map((b) => addrToInt(b.slice(7, 11)))
    .filter((a) => !(a >= TEMP && a < TEMP_END) && !(a >= slot && a < slot + last.offset + last.size));
  res.guard = stray.length === 0;
  res.ok = Object.entries(res).every(([, v]) => v === true);
  ed.connected.set(false);
  document.body.dataset['selftest'] = JSON.stringify(res);
  ed.log(`SELFTEST ${JSON.stringify(res)}`);
  return res;
}
