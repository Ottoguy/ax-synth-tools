import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Editor } from './editor.service';
import { Setting } from './setting';
import { choiceList, options } from './core';

const SRC_MOD = 1, SRC_RIBBON = 96, SRC_AFTERTOUCH = 97; // matrix/MFX control source raw values (raw = CC number; 96 PITCH BEND, 97 AFTERTOUCH)
const K = [1, 2, 3, 4];
const MX = (k: number, s: string) => `fm.pat.common.matrixControl${k}${s}`;
const FX = (k: number) => ({ src: `fm.pat.mfx.mfxControl${k}Source`, path: `fm.pat.mfx.mfxControlAssign${k}`, amt: `fm.pat.mfx.mfxControl${k}Sens`, target: false, tip: `MFX control ${k}` });

// What each performance controller does in this sound (as app/app.js renderControllers, laid out as cards, user 2026-12-14):
// the mod bar sends CC01, the ribbon pitch bend, the AFTER TOUCH knob channel aftertouch, the D-Beam (ASSIGNABLE) the CC in
// the synth's system settings; the sound reacts through its Matrix Control and MFX Control routings with that source.
// Routings from any other source, and the unused MFX controls, sit in an "Other sources" card.
@Component({
  selector: 'ax-controllers',
  imports: [Setting, MatButtonModule],
  template: `
    <div class="ctlgrid">
    @for (s of sections(); track s.title) {
      <section class="sec ctl" [attr.data-icon]="s.title">
        <h2>{{ s.title }}</h2>
        <p class="help">{{ s.help }}</p>
        <p class="sum">
          @for (x of s.sum; track $index) { <span class="chip" [class.dead]="x.dead" [title]="x.dead ? (x.t.startsWith('Pitch') ? 'No playing tone follows the ribbon' : 'Amount 0: this routing does nothing') : ''">{{ x.t }}</span> }
          @empty { @if (!s.quiet) { <span class="none">Nothing in this sound reacts to it.</span> } }
        </p>
        @if (s.note) { <p class="note">{{ s.note }}</p> }
        @if (s.fixed.length) { <div class="fixed">@for (r of s.fixed; track r.path) { <ax-setting class="simple" [path]="r.path" [name]="r.name" /> }</div> }
        @if (s.rows.length) {
          <div class="route head"><span>Target</span><span>Amount</span></div>
          @for (r of s.rows; track r.path; let i = $index) {
            <div class="route" [title]="r.tip">
              <ax-setting [bare]="true" [path]="r.path" [name]="'Target ' + (i + 1)" [list]="r.target && s.xt ? targets(r.path, s.title) : null" />
              <ax-setting [bare]="true" [path]="r.amt" [name]="'Amount ' + (i + 1)" />
            </div>
          }
        }
        @if (s.free || s.xt) {
          <div class="acts">
            @if (s.free) { <button mat-stroked-button (click)="add(s.free)" title="Show the next unused target of this controller's Matrix Control">+ Add target</button> }
            @if (s.xt) {
              <button mat-stroked-button class="xbtn" (click)="toggle(s.title)" [attr.aria-expanded]="!!all()[s.title]"
                      title="Shown: every Matrix Control target. Hidden: only the everyday ones (OFF … REVERB SEND).">
                {{ all()[s.title] ? 'Hide expert targets' : 'Show expert targets' }}</button>
            }
          </div>
        }
        @if (s.mfx.length) {
          <h3>Multi-effect (MFX)</h3>
          <div class="route head"><span>MFX target</span><span>Amount</span></div>
          @for (r of s.mfx; track r.path; let i = $index) {
            <div class="route" [title]="r.tip"><ax-setting [bare]="true" [path]="r.path" [name]="'MFX target ' + (i + 1)" /><ax-setting [bare]="true" [path]="r.amt" [name]="'MFX amount ' + (i + 1)" /></div>
          }
        }
        @if (s.tones) {
          <h3>Tones that follow the ribbon</h3>
          <div class="tones4">@for (t of tones; track t) { <div><span class="tl">Tone {{ t + 1 }}</span><ax-setting [bare]="true" [path]="bender(t)" [name]="'Tone ' + (t + 1) + ' follows the ribbon'" /></div> }</div>
        }
      </section>
    }
    @if (other(); as o) {
      <section class="sec ctl">
        <h2 data-icon="Other sources">Other sources</h2>
        <p class="help">Routings driven by something other than the four controllers above (an external CC, velocity, an LFO, …), and the MFX controls this sound doesn't use yet.</p>
        @for (g of o.mx; track g.src) {
          <h3>Matrix control {{ g.k }}</h3>
          <div class="fixed"><ax-setting class="simple" [path]="g.src" name="Source" /></div>
          @if (g.rows.length) {
            <div class="route head"><span>Target</span><span>Amount</span></div>
            @for (r of g.rows; track r.path; let i = $index) {
              <div class="route" [title]="r.tip"><ax-setting [bare]="true" [path]="r.path" [name]="'Target ' + (i + 1)" /><ax-setting [bare]="true" [path]="r.amt" [name]="'Amount ' + (i + 1)" /></div>
            }
          }
        }
        @if (o.fx.length) {
          <h3>MFX controls</h3>
          <div class="route three head"><span>Source</span><span>MFX target</span><span>Amount</span></div>
          @for (r of o.fx; track r.path) {
            <div class="route three" [title]="r.tip"><ax-setting [bare]="true" [path]="r.src" [name]="r.tip + ' source'" /><ax-setting [bare]="true" [path]="r.path" [name]="r.tip + ' target'" /><ax-setting [bare]="true" [path]="r.amt" [name]="r.tip + ' amount'" /></div>
          }
        }
        @if (o.unused) {
          <div class="acts"><button mat-stroked-button class="xbtn" (click)="showUnused.set(!showUnused())" [attr.aria-expanded]="showUnused()">
            {{ showUnused() ? 'Hide unused MFX controls' : 'Show unused MFX controls (' + o.unused + ')' }}</button></div>
        }
      </section>
    }
    </div>`,
})
export class Controllers {
  readonly ed = inject(Editor);
  readonly tones = [0, 1, 2, 3];
  bender = (t: number) => `fm.pat.tone[${t}].toneReceiveBender`;
  readonly all = signal<Record<string, boolean>>({}); // "show expert targets" per card
  toggle(t: string) { this.all.update((a) => ({ ...a, [t]: !a[t] })); }
  readonly shown = signal<Set<string>>(new Set()); // empty targets revealed by '+ Add target' (UI only, sends nothing)
  add(path: string) { this.shown.update((s) => new Set(s).add(path)); }
  readonly showUnused = signal(false);
  private isOff(path: string) { return /OFF$/.test(String(new Map(options(this.ed.model.params[path])).get(this.ed.get(path)) ?? '')); }
  private kept(r: any) { return this.ed.changed(r.path) || this.ed.changed(r.amt); } // an edited routing stays listed (Changes can jump to it)
  // the targets of the Matrix Controls with this source: the used ones (not OFF, or edited) and the revealed ones
  private lines(src: number | null) {
    const slots = src === null ? [] : K.filter((k) => this.ed.get(MX(k, 'Source')) === src)
      .flatMap((k) => K.map((d) => ({ path: MX(k, `Destination${d}`), amt: MX(k, `Sens${d}`), target: true, tip: `Matrix control ${k}, target ${d}` })));
    const rows = slots.filter((r) => this.ed.get(r.path) !== 0 || this.kept(r) || this.shown().has(r.path));
    return { rows, free: slots.find((r) => !rows.includes(r))?.path ?? '', has: slots.length > 0 };
  }
  private fx(src: number | null) { return src === null ? [] : K.map(FX).filter((r) => this.ed.get(r.src) === src); }
  // the chips under a card's heading: target + amount of every routing that is on; amount 0 = does nothing
  private sum(rows: any[]) {
    return rows.filter((r) => this.ed.get(r.path) !== 0).map((r) => {
      const v = this.ed.get(r.path), t = new Map(choiceList(this.ed.model, this.ed.patch, r.path)).get(v) ?? v;
      return { t: `${t} ${this.ed.shown(r.amt, this.ed.get(r.amt))}`, dead: this.ed.get(r.amt) === 64 };
    });
  }
  // Unticked: only OFF … REVERB SEND; a current value further down stays listed, under "Other targets".
  targets(path: string, title: string) {
    return () => {
      const list = choiceList(this.ed.model, this.ed.patch, path);
      if (this.all()[title]) return list;
      const end = options(this.ed.model.params[path]).findIndex(([, l]: [number, string]) => l === 'REVERB SEND');
      const v = this.ed.get(path);
      return list.map(([x, l], i) => [x, l, i > end ? 'Other targets' : undefined]).filter(([x, , g]) => !g || x === v);
    };
  }
  // the D-Beam's CC in ASSIGNABLE mode (null until a System read); the beam table has no CC32 slot (raw 68 = CC70)
  private beamCC = computed(() => { const raw = this.ed.systemValues()?.['fm.system.controller.beamAssign']; return raw === undefined ? null : raw < 31 ? raw + 1 : raw + 2; });
  readonly sections = computed(() => {
    this.ed.version();
    const sv = this.ed.systemValues(), cc = this.beamCC();
    const card = (title: string, help: string, src: number | null, none: string, extra: any = {}) => {
      const l = this.lines(src), mfx = this.fx(src);
      return { title, help, note: l.has || mfx.length || src === null ? '' : none, xt: l.rows.length > 0, rows: l.rows, free: l.free, mfx,
        sum: this.sum([...l.rows, ...mfx]), fixed: [], tones: false, quiet: false, ...extra };
    };
    let beamNote = 'Connect (or click Read) to see which CC the D-Beam sends. It\'s a synth setting, not part of the sound.', beamSrc: number | null = null;
    if (cc !== null && sv) {
      const lo = sv['fm.system.controller.beamRangeLower'], hi = sv['fm.system.controller.beamRangeUpper'], name = `CC${String(cc).padStart(2, '0')}`;
      beamSrc = cc === 1 ? null : cc;
      const routed = beamSrc !== null && (this.lines(cc).has || this.fx(cc).length > 0);
      beamNote = `ASSIGNABLE mode sends ${name}, range ${lo}–${hi}${lo > hi ? ' (inverted)' : ''}. These are synth settings, not part of the sound (the CC is chosen on the synth: hold SHIFT and press the D-Beam's ASSIGNABLE button).` +
        (cc === 1 ? ' That\'s the same CC as the mod bar, so the beam changes exactly the mod bar\'s targets.' : routed ? '' : ` This sound has no routing for ${name}, so in ASSIGNABLE mode the D-Beam changes nothing here.`);
    }
    const bend = (k: string) => this.ed.shown(`fm.pat.common.pitchBendRange${k}`, this.ed.get(`fm.pat.common.pitchBendRange${k}`));
    const ribbon = card('Ribbon (touch controller)', 'Slide along the ribbon to bend the pitch (it sends pitch bend), in semitones. Matrix and MFX controls with the source PITCH BEND follow it too.',
      SRC_RIBBON, '', { fixed: [{ path: 'fm.pat.common.pitchBendRangeUp', name: 'Bend up (right)' }, { path: 'fm.pat.common.pitchBendRangeDown', name: 'Bend down (left)' }], tones: true });
    const bends = [0, 1, 2, 3].some((t) => this.ed.get(`fm.pat.tmt.tmtToneSwitch[${t}]`) && this.ed.get(this.bender(t)));
    ribbon.sum = [{ t: `Pitch ${bend('Down')} / +${bend('Up')}`, dead: !bends }, ...ribbon.sum];
    const mod = card('Modulation bar', 'The bar on the neck sends CC01. What it changes in this sound, and how much (−63…+63; negative = the other way).',
        SRC_MOD, 'This sound has no mod-bar routing (no Matrix Control with source CC01).');
    return [
      mod,
      card('Aftertouch knob', 'The AFTER TOUCH knob (the keys themselves send no aftertouch). What it changes in this sound, and how much.',
        SRC_AFTERTOUCH, 'This sound has no aftertouch routing (no Matrix Control with source AFTERTOUCH).'),
      { ...card('D-Beam', 'Wave your hand over the beam. In PITCH or FILTER mode it works by itself; in ASSIGNABLE mode it sends a controller (CC) number, and this is what that does in this sound.', beamSrc, ''),
        note: beamNote, quiet: cc === null, ...(cc === 1 ? { sum: mod.sum } : {}) }, // CC01: the mod bar's routings
      ribbon,
    ];
  });
  // routings from any other (not OFF) source; MFX controls with source OFF only on request (or when edited)
  readonly other = computed(() => {
    this.ed.version();
    const cc = this.beamCC(), claimed = [SRC_MOD, SRC_AFTERTOUCH, SRC_RIBBON, ...(cc === null ? [] : [cc])];
    const mx = K.filter((k) => !claimed.includes(this.ed.get(MX(k, 'Source'))) && !this.isOff(MX(k, 'Source')))
      .map((k) => ({ k, src: MX(k, 'Source'), rows: K.map((d) => ({ path: MX(k, `Destination${d}`), amt: MX(k, `Sens${d}`), tip: `Matrix control ${k}, target ${d}` }))
        .filter((r) => this.ed.get(r.path) !== 0 || this.kept(r)) }));
    const rest = K.map(FX).filter((r) => !claimed.includes(this.ed.get(r.src)));
    const used = rest.filter((r) => !this.isOff(r.src) || this.ed.changed(r.src) || this.kept(r));
    return { mx, fx: this.showUnused() ? rest : used, unused: rest.length - used.length };
  });
}
