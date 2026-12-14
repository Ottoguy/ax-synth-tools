import { Section } from './section';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Editor } from './editor.service';
import { Setting } from './setting';
import { choiceList, options } from './core';

const SRC_AFTERTOUCH = 97; // matrix source raw value (raw = CC number; 96 PITCH BEND, 97 AFTERTOUCH)

// Shortcuts to what the performance controllers do in this sound (as app/app.js renderControllers):
// the mod bar sends CC01, the AFTER TOUCH knob channel aftertouch, the D-Beam (ASSIGNABLE) the CC in the
// synth's system settings; the sound reacts through its Matrix Control routings with that source.
@Component({
  selector: 'ax-controllers',
  imports: [Setting, MatButtonModule, Section],
  template: `
    @for (s of sections(); track s.title) {
      <section class="sec">
        <h2>{{ s.title }}</h2>
        <p class="help">{{ s.help }}</p>
        @if (s.note) { <p class="note">{{ s.note }}</p> }
        @if (s.xt) {
          <button mat-stroked-button class="xbtn" (click)="toggle(s.title)" [attr.aria-expanded]="!!all()[s.title]"
                  title="Shown: every Matrix Control target. Hidden: only the everyday ones (OFF … REVERB SEND).">
            {{ all()[s.title] ? 'Hide expert targets' : 'Show expert targets' }}</button>
        }
        <div class="grid">
          @for (r of s.rows; track r.path) { <ax-setting class="simple" [path]="r.path" [name]="r.name" [list]="r.target && s.xt ? targets(r.path, s.title) : null" /> }
        </div>
        @if (s.mfx?.length) {
          <h3>The mod bar also controls the multi-effect (MFX)</h3>
          <div class="grid">@for (r of s.mfx; track r.path) { <ax-setting class="simple" [path]="r.path" [name]="r.name" /> }</div>
        }
      </section>
    }
    <!-- MFX control (moved from the Effects tab, user 2026-12-14): one column per control 1-4 -->
    <ax-section data-stage="fx" [title]="mfxControl.title" [help]="mfxControl.help" [more]="mfxControl.more || ''" [params]="mfxControl.params" [cols]="4" />`,
})
export class Controllers {
  readonly ed = inject(Editor);
  readonly mfxControl = this.ed.model.panels.find((p: any) => p.id === 'effects').sections.find((s: any) => s.id === 'fx.mfx_control');
  readonly all = signal<Record<string, boolean>>({}); // "show expert targets" per section
  toggle(t: string) { this.all.update((a) => ({ ...a, [t]: !a[t] })); }
  private withSource(src: number, prefix: string, suffix: string) { return [1, 2, 3, 4].filter((k) => this.ed.get(`${prefix}${k}${suffix}`) === src); }
  private routing(ks: number[]) {
    return ks.flatMap((k) => [1, 2, 3, 4].flatMap((d) => [
      { path: `fm.pat.common.matrixControl${k}Destination${d}`, name: `Target ${d}`, target: true },
      { path: `fm.pat.common.matrixControl${k}Sens${d}`, name: `Amount ${d}`, target: false }]));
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
  readonly sections = computed(() => {
    this.ed.version();
    const sv = this.ed.systemValues(), raw = sv?.['fm.system.controller.beamAssign'];
    const cc = raw === undefined ? null : raw < 31 ? raw + 1 : raw + 2; // the beam table has no CC32 slot (raw 68 = CC70)
    const mod = this.withSource(1, 'fm.pat.common.matrixControl', 'Source'), at = this.withSource(SRC_AFTERTOUCH, 'fm.pat.common.matrixControl', 'Source');
    const modMfx = this.withSource(1, 'fm.pat.mfx.mfxControl', 'Source');
    let beamNote = 'Connect (or click Read) to see which CC the D-Beam sends. It\'s a synth setting, not part of the sound.', beamRows: any[] = [];
    if (cc !== null && sv) {
      const lo = sv['fm.system.controller.beamRangeLower'], hi = sv['fm.system.controller.beamRangeUpper'], name = `CC${String(cc).padStart(2, '0')}`;
      const bk = cc === 1 ? [] : this.withSource(cc, 'fm.pat.common.matrixControl', 'Source');
      beamNote = `ASSIGNABLE mode sends ${name}, range ${lo}–${hi}${lo > hi ? ' (inverted)' : ''}. These are synth settings, not part of the sound (the CC is chosen on the synth: hold SHIFT and press the D-Beam's ASSIGNABLE button).` +
        (cc === 1 ? ' That\'s the same CC as the mod bar, so the beam changes exactly the mod bar\'s targets above.' : bk.length ? '' : ` This sound has no routing for ${name}, so in ASSIGNABLE mode the D-Beam changes nothing here.`);
      beamRows = this.routing(bk);
    }
    return [
      { title: 'Modulation bar', help: 'The bar on the neck sends CC01. What it changes in this sound, and how much (−63…+63; negative = the other way).',
        note: mod.length ? '' : 'This sound has no mod-bar routing (no Matrix Control with source CC01).', xt: mod.length > 0, rows: this.routing(mod),
        mfx: modMfx.flatMap((k) => [{ path: `fm.pat.mfx.mfxControlAssign${k}`, name: `MFX target ${k}` }, { path: `fm.pat.mfx.mfxControl${k}Sens`, name: `MFX amount ${k}` }]) },
      { title: 'D-Beam', help: 'Wave your hand over the beam. In PITCH or FILTER mode it works by itself; in ASSIGNABLE mode it sends a controller (CC) number, and this is what that does in this sound.',
        note: beamNote, xt: false, rows: beamRows },
      { title: 'Ribbon (touch controller)', help: 'Slide along the ribbon to bend the pitch. How far, in semitones:', note: '', xt: false,
        rows: [{ path: 'fm.pat.common.pitchBendRangeUp', name: 'Bend up (right)' }, { path: 'fm.pat.common.pitchBendRangeDown', name: 'Bend down (left)' }] },
      { title: 'Aftertouch knob', help: 'The AFTER TOUCH knob (the keys themselves send no aftertouch). What it changes in this sound, and how much:',
        note: at.length ? '' : 'This sound has no aftertouch routing (no Matrix Control with source AFTERTOUCH).', xt: at.length > 0, rows: this.routing(at) },
    ];
  });
}
