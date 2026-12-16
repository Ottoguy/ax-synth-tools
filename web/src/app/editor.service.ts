import { Injectable, computed, signal } from '@angular/core';
import { Patch, Synth, buildDT1, buildUserPatchDT1, userPatchAddress, addrToInt, decodeValue, display, hex, patchMessages, labelOf, toneOf, effectKindOf, axisFrac, routing, type Model, webLayout } from './core';

// Editor state and the MIDI side of every action: the same behaviour as app/app.js
// (live edits throttled ~25 ms, whole blocks for effect type changes and undo, send + read-back check).
@Injectable({ providedIn: 'root' })
export class Editor {
  model!: Model;
  patch: any;
  original: any;
  readonly version = signal(0);                 // bumped on every patch change; views read through it
  readonly connected = signal(false);
  readonly live = signal(true);
  readonly status = signal<{ text: string; kind: 'off' | 'on' | 'err' }>({ text: 'Not connected', kind: 'off' });
  readonly last = signal('');                   // status bar: what the last change did
  readonly verify = signal<{ text: string; kind: string } | null>(null);
  readonly logLines = signal<string[]>([]);
  readonly linked = signal<Set<number>>(new Set());
  readonly sameWave = signal<Set<number>>(new Set()); // tones whose Wave R follows Wave L ('Same as L'; UI only, user 2026-12-14)
  readonly effectView = signal('mfx'); // the Effects tab's unit (MFX / Chorus/Delay / Reverb), shared so Changes can jump to it
  readonly canUndo = signal(false);
  readonly canRedo = signal(false);
  readonly changes = computed(() => (this.version(), this.patch ? this.patch.diff(this.original) : []));
  private synth: any = new Synth((t: string) => this.log(t));
  readonly activity = signal({ out: false, in: false });
  private ledTimers: any = {};
  // the live readout: the setting being dragged, big (fades 1.2 s after the last move)
  // routing() as in app.js (Effects tab warnings, the tab's ⚠); the Setup effect switches come from the System read (if any)
  readonly route = computed(() => {
    this.version();
    const sv = this.systemValues(), setup: any = sv ? {} : null;
    if (sv) for (const [k, v] of Object.entries(sv)) if (k.startsWith('fm.setup.')) setup[k.split('.').pop()!] = v;
    return routing(this.patch, setup) as any[];
  });
  readonly routeWarn = computed(() => this.route().some((x) => x.level === 'warn'));
  readonly readout = signal<{ label: string; text: string; frac: number; show: boolean; top: number | null } | null>(null);
  private readoutTimer: any;
  showReadout(path: string, value: number, control?: Element, frac?: number) {
    const p = this.model.params[path];
    // never cover the control being changed: when it sits under the bottom-right spot, move to the left,
    // just above that control's row (below it if there's no room above)
    const r = control?.getBoundingClientRect(), h = 150, top = (document.querySelector('header') as HTMLElement)?.offsetHeight + 8 || 8;
    const dock = !!r && r.right > innerWidth - 340 && r.bottom > innerHeight - 240;
    this.readout.set({ label: `${this.tag(path)}${labelOf(p)}`, text: String(this.shown(path, value)).replace(/^\d+: /, ''), frac: frac ?? axisFrac(p, value), show: true,
      top: dock ? (r!.top - h - 12 >= top ? r!.top - h - 12 : Math.min(r!.bottom + 12, innerHeight - h - 8)) : null });
    clearTimeout(this.readoutTimer);
    this.readoutTimer = setTimeout(() => this.readout.update((r) => r && { ...r, show: false }), 1600);
  }
  private pending = new Map<number, any>();
  private flushTimer: any = null;
  private undoStack: any[] = [];
  private redoStack: any[] = [];
  private lastStep = { key: null as string | null, t: 0 };

  async load() {
    this.model = webLayout(await (await fetch('model.json')).json());
    this.patch = Patch.initial(this.model);
    this.original = this.patch.clone();
    // MIDI OUT / IN lights: lit for 90 ms per message
    this.synth.onactivity = (dir: 'out' | 'in') => {
      this.activity.update((a) => ({ ...a, [dir]: true }));
      clearTimeout(this.ledTimers[dir]);
      this.ledTimers[dir] = setTimeout(() => this.activity.update((a) => ({ ...a, [dir]: false })), 90);
    };
    this.synth.ondisconnect = () => {
      this.connected.set(false);
      this.pending.clear();
      this.status.set({ text: 'The synth was disconnected. Plug it in / switch it on, then click Connect.', kind: 'err' });
      this.log('synth disconnected');
    };
    this.bump();
  }

  log(text: string) {
    const t = new Date().toISOString().slice(11, 23);
    this.logLines.update((l) => [...l.slice(-3000), `${t} ${text}`]);
  }
  private bump() { this.version.update((v) => v + 1); }
  get(path: string) { this.version(); return this.patch.get(path); }
  changed(path: string) { this.version(); return this.patch.get(path) !== this.original.get(path); }
  // a number setting at its top value of 127 reads MAX (user 2026-12-14); lists, notes and offsets keep their labels
  shown(path: string, raw = this.get(path)) {
    const p = this.model.params[path], s = display(p, raw, this.model.waves);
    return s === '127' && !p.enum && raw === p.range?.[1] && !path.endsWith('patchCategory') ? 'MAX' : s; // a category number, not an amount
  }
  // once per browser, after the first change (like app.js)
  private firstTip() {
    try { if (localStorage.getItem('axsynth.tip') === '1') return ''; localStorage.setItem('axsynth.tip', '1'); } catch { return ''; }
    return '  ·  Tip: click a number to type it; Ctrl+Z undoes.';
  }
  private sentNote() { return !this.connected() ? ' (not sent: not connected)' : !this.live() ? ' (not sent: Send changes live is off)' : ''; }
  fail(e: any) { console.error(e); this.log(`ERROR ${e.message}`); this.status.set({ text: e.message, kind: 'err' }); }

  // ---- sending (Temporary Patch only: sysex.js buildDT1 refuses anything else)
  private transmit(c: any) {
    if (!this.connected() || !this.live()) return;
    this.pending.set(c.address, c); // latest value per address wins while dragging
    this.flushTimer ??= setTimeout(() => this.flush(), 25);
  }
  private flush() {
    this.flushTimer = null;
    for (const c of this.pending.values()) this.synth.send(buildDT1(c.address, Array.from(c.data)), 10).catch((e: any) => this.fail(e));
    this.pending.clear();
  }
  private sendNow(address: number, data: any, gap = 20) {
    if (this.connected() && this.live()) this.synth.send(buildDT1(address, Array.from(data)), gap).catch((e: any) => this.fail(e));
  }
  private dropPending(block: string) {
    const b = this.model.blocks.find((x: any) => x.name === block), start = this.patch.blockAddress(block);
    for (const a of [...this.pending.keys()]) if (a >= start && a < start + b.size) this.pending.delete(a);
  }

  // ---- editing
  set(path: string, value: number) {
    const p = this.model.params[path];
    try {
      this.remember(p.control === 'effectType' ? null : path);
      if (p.control === 'effectType') {
        this.dropPending(p.block);
        const [block, type] = this.patch.changeEffectType(effectKindOf(this.model, path), value);
        this.sendNow(block.address, block.data); this.sendNow(type.address, type.data); // the Roland Editor's pattern
      } else {
        const changes = this.patch.setLinked(path, value, [...this.linked()]);
        changes.forEach((c: any) => this.transmit(c));
        this.followL();
      }
      this.bump();
      this.last.set(`${this.tag(path)}${labelOf(p)} = ${this.shown(path, value)}${this.sentNote()}${this.firstTip()}`);
    } catch (e) { this.fail(e); }
  }
  // back to the value from the last Read / Load / Open / New (app.js resetOne): an effect type or member brings
  // the whole effect back (block, then type byte); anything else only this setting, unlinked, range unchecked
  reset(path: string) {
    const p = this.model.params[path];
    this.remember(null);
    try {
      const kind = p.union ? p.union[0] : effectKindOf(this.model, path);
      if (kind && (p.union ? p.union[1] > 0 : true)) {
        this.dropPending(p.block);
        const [block, type] = this.patch.restoreEffect(kind, this.original);
        this.sendNow(block.address, block.data); this.sendNow(type.address, type.data);
      } else {
        const r = /^fm\.pat\.tone\[(\d)\]\.waveNumberR$/.exec(path); // undoing Wave R itself unticks "Same as L"
        if (r) this.setSameWave(+r[1], false);
        this.transmit(this.patch.set(path, this.original.get(path), false)); this.followL();
      }
      this.bump();
    } catch (e) { this.fail(e); }
  }
  private tag(path: string) {
    const t = toneOf(path);
    if (t === null) return '';
    const ts = this.linked().has(t) && this.linked().size > 1 ? [...this.linked()].sort() : [t];
    return `Tone${ts.length > 1 ? 's' : ''} ${ts.map((x) => x + 1).join(' + ')} · `;
  }
  private wave = (t: number, s: 'L' | 'R') => `fm.pat.tone[${t}].waveNumber${s}`;
  private sameLR = (t: number) => this.patch.get(this.wave(t, 'L')) === this.patch.get(this.wave(t, 'R'));
  private followL() { for (const t of this.sameWave()) if (!this.sameLR(t)) this.patch.setWave(this.wave(t, 'R'), this.patch.get(this.wave(t, 'L'))).forEach((c: any) => this.transmit(c)); }
  setSameWave(t: number, on: boolean) {
    this.sameWave.update((s) => { const n = new Set(s); on ? n.add(t) : n.delete(t); return n; });
    if (!on || this.sameLR(t)) return;
    try { this.remember(null); this.followL(); this.bump(); this.last.set(`Tone ${t + 1} · Wave R = Wave L${this.sentNote()}`); } catch (e) { this.fail(e); }
  }
  // after an undo, Copy a tone, Revert all or a new sound the box stays ticked only where R still equals L
  private keepSame(all = false) { this.sameWave.set(new Set([0, 1, 2, 3].filter((t) => (all || this.sameWave().has(t)) && this.sameLR(t)))); }
  toggleLinked(t: number, on: boolean) {
    this.linked.update((s) => { const n = new Set(s); on ? n.add(t) : n.delete(t); return n; });
  }

  // ---- undo / redo: whole-patch snapshots; one drag of one setting = one step
  private remember(key: string | null) {
    const now = performance.now();
    if (key !== null && key === this.lastStep.key && now - this.lastStep.t < 1000) { this.lastStep.t = now; return; }
    this.lastStep = { key, t: now };
    this.undoStack.push(this.patch.clone());
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack.length = 0;
    this.history();
  }
  private history() { this.canUndo.set(this.undoStack.length > 0); this.canRedo.set(this.redoStack.length > 0); }
  undo() { this.step(this.undoStack, this.redoStack, 'Undone'); }
  redo() { this.step(this.redoStack, this.undoStack, 'Redone'); }
  private step(from: any[], to: any[], what: string) {
    const prev = from.pop();
    if (!prev) { this.last.set(`Nothing to ${what === 'Undone' ? 'undo' : 'redo'}.`); return; }
    const d = this.patch.diff(prev), c = d[0], cp = c && this.model.params[c.path]; // name what comes back
    const named = c ? `: ${this.tag(c.path)}${labelOf(cp)} ${this.shown(c.path, c.to)} → ${this.shown(c.path, c.from)}${d.length > 1 ? ` (+${d.length - 1} more)` : ''}` : '';
    to.push(this.patch.clone());
    for (const b of this.model.blocks) {
      if (hex(prev.blocks[b.name]) === hex(this.patch.blocks[b.name])) continue;
      this.dropPending(b.name);
      this.sendNow(this.patch.blockAddress(b.name), prev.blocks[b.name], 60); // each differing block, whole
    }
    this.patch = prev;
    this.lastStep = { key: null, t: 0 };
    this.keepSame();
    this.bump(); this.history();
    this.last.set(`${what}${named}${this.sentNote()}`);
  }

  // ---- whole sounds
  setPatch(p: any) {
    this.patch = p;
    this.original = p.clone();
    this.undoStack = []; this.redoStack = [];
    this.lastStep = { key: null, t: 0 };
    this.verify.set(null);
    this.keepSame(true);
    this.history(); this.bump();
  }
  copyTone(from: number, to: number) {
    try {
      this.remember(null);
      this.dropPending(`tone[${to}]`);
      const { block, changes } = this.patch.copyTone(from, to);
      this.sendNow(block.address, block.data);
      changes.forEach((c: any) => this.transmit(c));
      this.keepSame();
      this.bump();
      this.log(`copied Tone ${from + 1} to Tone ${to + 1}`);
      this.last.set(`Copied Tone ${from + 1} to Tone ${to + 1}${this.sentNote()}`);
    } catch (e) { this.fail(e); }
  }
  unsaved() { return this.changes().length; }
  revertAll() {
    this.remember(null);
    this.patch = this.original.clone();
    this.keepSame();
    this.bump();
    if (this.connected()) this.sendWhole();
  }
  newPatch() { this.setPatch(Patch.initial(this.model)); if (this.connected()) this.sendWhole(); }
  rename(name: string) {
    if (name.trimEnd() === this.patch.name()) return;
    try {
      const undo = this.patch.clone();
      this.transmit(this.patch.set('fm.pat.common.patchName', name)); // throws on non-ASCII: nothing changed then
      this.undoStack.push(undo); this.redoStack.length = 0; this.history();
      this.lastStep = { key: 'name', t: performance.now() }; // a later drag starts its own undo step
      this.bump();
    } catch (e) { this.fail(e); }
  }
  private everConnected = false;
  private a8eTemplate: Uint8Array | null = null; // the last opened .a8e keeps its Setup/System on save
  openA8e(bytes: Uint8Array) { this.setPatch(Patch.fromA8e(this.model, bytes)); this.a8eTemplate = bytes; if (this.connected()) this.sendWhole(); }
  saveA8e(): Blob { return new Blob([this.patch.toA8e(this.a8eTemplate)], { type: 'application/octet-stream' }); }

  // ---- synth
  private connecting = false;
  async connect() {
    if (this.connecting) return; // a double click: one identity exchange and read
    this.connecting = true;
    try {
      this.status.set({ text: 'connecting…', kind: 'off' });
      const reply = await this.synth.connect(this.model.identityReply);
      this.connected.set(true);
      this.status.set({ text: 'Connected: Roland AX-Synth', kind: 'on' });
      this.log(`Identity Reply ${hex(reply)}`);
      // a reconnect keeps unsaved edits (Read or Send whole sound decide what the synth gets)
      if (this.everConnected && this.unsaved()) this.status.set({ text: 'Reconnected: your edits are kept. Send whole sound to put them on the synth.', kind: 'on' });
      else if (!(await this.read())) return; // a failed first read: Read tries again
      this.everConnected = true;
    } catch (e) { this.fail(e); } finally { this.connecting = false; }
  }
  private async readBlocks(base: number) {
    const blocks: any = {};
    for (const b of this.model.blocks) blocks[b.name] = await this.synth.request(base + b.offset, b.size);
    return new Patch(this.model, blocks);
  }
  private differing(got: any) { return this.model.blocks.filter((b: any) => hex(got.blocks[b.name]) !== hex(this.patch.blocks[b.name])).map((b: any) => b.name); }
  // System / Setup (read-only): what the D-Beam sends, the Setup effect switches
  readonly system = signal<{ label: string; text: string }[]>([]);
  readonly systemValues = signal<Record<string, number> | null>(null);
  private async readSystem() { // reads first, sets nothing until every area arrived
    const areas: any = {}, values: Record<string, number> = {}, rows = [];
    for (const a of this.model.readonly.areas) areas[a.name] = await this.synth.request(addrToInt(a.address.split(' ').map((x: string) => parseInt(x, 16))), a.size);
    for (const p of this.model.readonly.params) {
      const bytes = areas[p.area];
      if (!bytes) continue;
      values[p.path] = decodeValue(p, bytes.slice(p.offset, p.offset + p.size));
      rows.push({ label: p.label, text: display(p, values[p.path], this.model.waves) });
    }
    this.systemValues.set(values); this.system.set(rows);
  }
  async read(): Promise<boolean> {
    try {
      const p = await this.readBlocks(this.model.meta.temporaryPatch);
      await this.readSystem(); // both read before anything changes (app.js)
      this.setPatch(p);
      this.log(`read Temporary Patch "${this.patch.name()}"`);
      return true;
    } catch (e) { this.fail(e); return false; }
  }
  readonly lastSlot = signal<number | null>(null); // memory slot last loaded (Store's default)
  // Load a stored sound: read-only on the User area, then sent to the Temporary Patch
  async loadSlot(n: number) {
    try {
      const p = await this.readBlocks(userPatchAddress(n));
      this.lastSlot.set(n);
      this.log(`read stored sound ${n} "${p.name()}" (read-only); sending it to the Temporary Patch`);
      this.setPatch(p);
      await this.sendWhole();
    } catch (e) { this.fail(e); }
  }
  unsavedNote() { const n = this.unsaved(); return n ? ` Your ${n} change${n === 1 ? '' : 's'} to "${this.patch.name()}" will be lost unless you saved them (Save .a8e).` : ''; }
  download(bytes: Uint8Array, filename: string) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([bytes as any], { type: 'application/octet-stream' })), download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- store in a memory slot: the only write outside the Temporary Patch (user request 2026-09-28).
  // Order (as app/app.js storeInSlot): the dialog's backup box and "are you sure" come first; then the optional
  // read + download of the slot's current sound (a failed read aborts before any write); then 9 whole-block DT1s
  // in Roland's Librarian format (sysex.js buildUserPatchDT1, its own guard); then read back and compare.
  async readSlotName(n: number): Promise<string> {
    const common = await this.synth.request(userPatchAddress(n), this.model.blocks[0].size);
    return String.fromCharCode(...common.slice(0, 12)).trimEnd();
  }
  async storeInSlot(n: number, label: string, backup: boolean, progress: (text: string, kind: string) => void): Promise<boolean> {
    this.pending.clear();
    if (backup) {
      progress(`Backing up slot ${label}…`, 'busy');
      const old = await this.readBlocks(userPatchAddress(n)); // throws -> nothing written
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      this.download(old.toA8e(null), `slot-${label}-${old.name().replace(/[^\w.-]+/g, '_') || 'patch'}-backup-${stamp}.a8e`);
      this.log(`backup of slot ${label} "${old.name()}" downloaded`);
    } else this.log(`slot ${label}: no backup download (unticked)`);
    progress(`Writing "${this.patch.name()}" to slot ${label}…`, 'busy');
    for (const b of this.model.blocks) await this.synth.send(buildUserPatchDT1(n, b.offset, Array.from(this.patch.blocks[b.name])), 60);
    await new Promise((r) => setTimeout(r, 200));
    const bad = this.differing(await this.readBlocks(userPatchAddress(n)));
    if (bad.length) {
      progress(`Slot ${label} doesn't match after writing (${bad.join(', ')}).${backup ? ' The backup file of the old sound was downloaded.' : ''}`, 'bad');
      this.log(`store FAILED for slot ${label}: ${bad.join(', ')}`);
      return false;
    }
    progress(`Stored "${this.patch.name()}" in slot ${label} and read it back. To be sure it survives power-off: switch the synth off and on, then Load slot ${label}.`, 'ok');
    this.log(`stored "${this.patch.name()}" in slot ${label} (verified by read-back)`);
    return true;
  }
  async sendWhole() {
    if (!this.connected()) { this.verify.set({ text: 'Not connected: click Connect first.', kind: 'bad' }); return; }
    try {
      this.pending.clear();
      this.verify.set({ text: 'Sending the whole sound…', kind: 'busy' });
      for (const m of patchMessages(this.model, this.patch.blocks)) await this.synth.send(m, 60);
      await new Promise((r) => setTimeout(r, 100));
      const bad = this.differing(await this.readBlocks(this.model.meta.temporaryPatch));
      this.verify.set(bad.length ? { text: `The synth's copy differs (${bad.join(', ')}). Try again.`, kind: 'bad' }
        : { text: `The synth now plays exactly this sound ("${this.patch.name()}").`, kind: 'ok' });
      this.log(bad.length ? `verify FAILED for ${bad.join(', ')}` : 'verify OK: the synth holds exactly the patch we sent');
    } catch (e: any) { this.verify.set({ text: `No answer from the synth (${e.message}). Check the cable and try again.`, kind: 'bad' }); this.fail(e); }
  }
}
