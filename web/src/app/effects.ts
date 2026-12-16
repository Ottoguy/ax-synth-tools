import { Component, computed, inject } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import { Editor } from './editor.service';
import { Section } from './section';
import { signalPath, toneOf, tonePath, TONE_HEAD } from './core';
import { expertState } from './section';
import { diagram, edgePaths } from './diagram';
import { Tones } from './tones';

export const VIEW: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };
const MEMBERS: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };
const MAIN: Record<string, string> = { mfx: 'fx.mfx', chorus: 'fx.chorus', reverb: 'fx.reverb' }; // a unit's main settings (type, level, sends)
// the unit whose panel holds a diagram value's setting (the tones' sends are in the tone columns, whatever the panel shows)
const UNIT: Record<string, string> = { mfxOut: 'mfx', mfxCho: 'mfx', mfxRev: 'mfx', choLevel: 'chorus', choSel: 'chorus', revLevel: 'reverb' };

// Effects tab (user 2026-12-14): the selected unit's settings (main + its type's own) beside the signal-path diagram, MFX
// until a box is clicked; MFX / Chorus/Delay / Reverb boxes select it; the other units' settings are hidden. Below: the
// tones' outputs and sends (one column per tone). MFX control is on the Controllers tab. An underlined value shows where it
// is set: the panel switches to its unit if needed and its settings blink for 2.5 s (user 2026-12-14); a tone box opens the Tones tab.
@Component({
  selector: 'ax-effects',
  imports: [Section, Tones, NgTemplateOutlet],
  template: `
    <ng-template #notes let-id>
      @if (id === 'fx.chorus' || id === 'fx.reverb') { @if (offNotes()[unitOf(id)]; as n) { <p class="offnote">{{ n }}</p> } }
      @if (id === 'fx.chorus') {
        <p class="note"><b>Mono in, stereo out.</b> The tones always reach this Chorus/Delay unit as one <b>mono</b> mix
          (their panning is lost on the way in). It sends its result out in <b>stereo</b> (OUTPUT SELECT MAIN) and/or in mono to the reverb.
          Want chorus or delay on the <b>stereo</b> sound instead? The <b>MFX</b> has them too: its categories <i>Chorus &amp; flanger</i> and <i>Delay</i>.</p>
      }
    </ng-template>
    <div class="fxtop">
    <section class="sec routingbox" data-stage="fx">
      <h2 data-icon="signal">Signal path</h2>
      <p class="help">Click MFX, Chorus/Delay or Reverb to show its settings in the framed panel (a tone box opens the Tones tab); click an <u>underlined value</u> to see where it's set (it blinks).</p>
      @if (warnings().length) { <ul class="routing">@for (w of warnings(); track w) { <li class="warn">{{ w }}</li> }</ul> }
      <div class="diagwrap" [innerHTML]="svg()" (click)="click($event)" (keydown.enter)="key($event)" (keydown.space)="key($event)"></div>
      <p class="legend" aria-label="How to read the arrows">
        <span><svg width="28" height="8" aria-hidden="true"><path d="M1 4H27" stroke="var(--flow)" stroke-width="4" stroke-linecap="round"/></svg>sound flows (thicker = more)</span>
        <span><svg width="28" height="8" aria-hidden="true"><path d="M1 4H27" stroke="var(--idle)" stroke-width="1.2" stroke-dasharray="4 4"/></svg>set to 0</span>
        <span><svg width="28" height="8" aria-hidden="true"><path d="M1 4H27" stroke="var(--idle)" stroke-width="2.5" stroke-linecap="round"/></svg>grey or faint: no sound gets through</span>
        <span>T1–T4 = tones 1–4</span></p>
      <p class="help">One multi-effect, one chorus and one reverb per sound. Want a second wobble? Each tone's LFOs can add one
        (Tones tab, LFOs: Depth TVA = tremolo, Depth pan = auto-pan, Depth pitch = vibrato), or pick a multi-effect that combines two
        (27 Tremolo chorus, 66–77).</p>
    </section>
    <!-- the selected unit's main settings beside the diagram, one setting per row, framed like its box -->
    <div class="side">
      @for (s of sections(); track s.id) {
        <ax-section data-stage="fx" [attr.data-icon]="s.id.replace('type.', 'fx.')" [title]="s.title" [help]="s.help" [more]="s.more || ''" [params]="s.params" [key]="s.key || ''">
          <ng-container *ngTemplateOutlet="notes; context: { $implicit: s.id }" />
        </ax-section>
      }
    </div>
    </div>
    <ax-tones [only]="['tone.output']" />`,
})
export class Effects {
  readonly ed = inject(Editor);
  private san = inject(DomSanitizer);
  readonly view = this.ed.effectView; // the selected unit (mfx / chorus / reverb)
  // the string first: an unchanged diagram keeps its DOM (focus, hover) when an unrelated setting moves
  private readonly html = computed(() => (this.ed.version(), diagram(this.ed.model, this.ed.patch, signalPath(this.ed.patch), this.view())));
  readonly svg = computed(() => this.san.bypassSecurityTrustHtml(this.html()));
  private readonly route = computed(() => this.ed.route());
  // the effect types: the sections below change only with them (or the selection), not with every edit
  private readonly types = computed(() => (this.ed.version(), Object.keys(MEMBERS).map((s) => this.ed.patch.effectType(MEMBERS[s])).join()));
  readonly warnings = computed(() => this.route().filter((x) => x.level === 'warn').map((x) => x.text));
  // a chorus/reverb set to OFF while sends still feed it
  readonly offNotes = computed(() => Object.fromEntries((['chorus', 'reverb'] as const).map((kind) => {
    const unit = { chorus: 'Chorus/Delay', reverb: 'Reverb' }[kind];
    return [kind, this.route().some((x) => x.unit === kind && x.offFed) ? `${unit} is OFF, so the sound sent to it is not heard. Pick a type below to hear it, or turn its sends down to 0.` : ''];
  })) as Record<string, string>);
  unitOf(id: string) { return VIEW[id]; }
  private readonly pan = this.ed.model.panels.find((p: any) => p.id === 'effects');
  // the selected unit's sections, beside the diagram: its main settings, then its current type's own settings (a section of
  // their own, titled with the type, with Roland's description; expert state kept per unit across type changes, app.js renderEffects)
  readonly sections = computed(() => {
    this.types();
    const kind = this.view(), s = this.pan.sections.find((x: any) => x.id === MAIN[kind]);
    const n = this.ed.patch.effectType(kind), t = this.ed.model.effects[kind].types.find((x: any) => x.number === n);
    if (!t || !t.params.length) return [s];
    const unit = ({ mfx: 'MFX', chorus: 'CHORUS/DELAY', reverb: 'REVERB' } as any)[kind];
    return [s, { id: `type.${kind}`, key: `effect:${kind}`, title: `${unit} ${n}: ${t.name}${t.category ? ` (${t.category})` : ''}`, help: t.description || '', params: this.ed.patch.effectParams(kind) }];
  });
  // Enter / Space on a focused diagram box or label does what a click does (app.js)
  key(ev: Event) {
    if (!(ev.target as Element).closest?.('[data-go], [data-edit]')) return;
    ev.preventDefault(); this.click(ev);
  }
  click(ev: Event) {
    const t = ev.target as Element, go = t.closest('[data-go]')?.getAttribute('data-go'), key = t.closest('[data-edit]')?.getAttribute('data-edit');
    if (go === 'tones') location.hash = 'tones';
    else if (go) this.view.set(go);
    else if (key === 'outAssign') { // the sound's (MFX panel) or one tone's (Outputs below)
      const tone = t.closest('[data-tone]')?.getAttribute('data-tone');
      this.show(tone == null ? ['fm.pat.common.patchOutputAssign'] : [`fm.pat.tone[${tone}].toneOutputAssign`], tone == null ? 'mfx' : null);
    } else if (key) this.show(edgePaths(this.ed.patch, key), UNIT[key] ?? null);
  }
  // where a diagram value is set: switch the panel to its unit, open a closed expert section, scroll to the settings,
  // make them blink for 2.5 s and focus the first (the tones' sends: their columns under the diagram)
  private show(paths: string[], unit: string | null) {
    if (unit) this.view.set(unit);
    for (const p of paths) this.openExpert(p);
    setTimeout(() => {
      const els = paths.map((p) => document.querySelector(`ax-setting[data-path="${CSS.escape(p)}"]`) as HTMLElement | null).filter((e): e is HTMLElement => !!e);
      if (!els.length) { this.ed.last.set(paths.length ? 'That setting isn\'t shown here.' : 'No tone is switched on.'); return; }
      els[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      (els[0].querySelector('mat-select, input') as HTMLElement | null)?.focus({ preventScroll: true });
      const off = () => document.querySelectorAll('.setting.blink').forEach((e) => e.classList.remove('blink'));
      off(); clearTimeout(this.blinkEnd); // also an earlier click's settings
      for (const e of els) { void e.offsetWidth; e.classList.add('blink'); } // restart if still blinking
      this.blinkEnd = setTimeout(off, 2600);
    }, 60);
  }
  private blinkEnd: any;
  private openExpert(path: string) {
    const m = this.ed.model;
    if (m.params[path].simple) return;
    const tone = toneOf(path) !== null;
    const sec = tone ? m.panels.find((x: any) => x.tone === 0).sections.find((s: any) => s.params.includes(tonePath(path, 0)))
      : this.pan.sections.find((s: any) => s.params.includes(path));
    const x = sec && expertState(tone ? TONE_HEAD[sec.id] || sec.title : sec.title);
    if (x && !x.open()) x.toggle();
  }
}
