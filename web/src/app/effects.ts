import { Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { DomSanitizer } from '@angular/platform-browser';
import { Editor } from './editor.service';
import { Section } from './section';
import { Setting } from './setting';
import { signalPath, labelOf, toneOf } from './core';
import { diagram, edgePaths } from './diagram';
import { Tones } from './tones';

export const VIEW: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };
const MEMBERS: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };
const MAIN: Record<string, string> = { mfx: 'fx.mfx', chorus: 'fx.chorus', reverb: 'fx.reverb' }; // a unit's main settings (type, level, sends)

// Effects tab (user 2026-12-14): the selected unit's settings (main + its type's own) beside the signal-path diagram, MFX
// until a box is clicked; MFX / Chorus/Delay / Reverb boxes select it; the other units' settings are hidden. Below: the
// tones' outputs and sends (one column per tone). MFX control is on the Controllers tab. An underlined value opens its
// settings under the diagram, a tone box opens the Tones tab.
@Component({
  selector: 'ax-effects',
  imports: [Section, Setting, Tones, NgTemplateOutlet],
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
      <h2>Signal path</h2>
      <p class="help">Click MFX, Chorus/Delay or Reverb to show its settings in the framed panel (a tone box opens the Tones tab); click an <u>underlined value</u> to change it right here.</p>
      @if (warnings().length) { <ul class="routing">@for (w of warnings(); track w) { <li class="warn">{{ w }}</li> }</ul> }
      <div class="diagwrap" [innerHTML]="svg()" (click)="click($event)" (keydown.enter)="key($event)" (keydown.space)="key($event)"></div>
      @if (edited(); as e) {
        <div class="edgeedit"><div class="grid">@for (p of e.paths; track p) { <ax-setting [path]="p" [name]="edgeName(p)" /> }</div>
          @if (!e.paths.length) { <p>No tone is switched on.</p> }
          <button class="close" (click)="edit.set(null)" aria-label="Close">×</button></div>
      }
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
        <ax-section data-stage="fx" [title]="s.title" [help]="s.help" [more]="s.more || ''" [params]="s.params" [key]="s.key || ''">
          <ng-container *ngTemplateOutlet="notes; context: { $implicit: s.id }" />
        </ax-section>
      }
    </div>
    </div>
    <ax-tones [only]="['tone.output']" />`,
  host: { '(document:mousedown)': 'outside($event)', '(document:keydown.escape)': 'edit.set(null)' },
})
export class Effects {
  readonly ed = inject(Editor);
  private san = inject(DomSanitizer);
  readonly view = this.ed.effectView; // the selected unit (mfx / chorus / reverb)
  readonly edit = signal<string | null>(null); // the diagram value being edited
  // its settings follow the patch (Ctrl+Z, a tone switched on/off), so the list never goes stale
  readonly edited = computed(() => { const key = this.edit(); return key ? (this.ed.version(), { key, paths: edgePaths(this.ed.patch, key) as string[] }) : null; });
  edgeName(p: string) { const t = toneOf(p); return t === null ? '' : `Tone ${t + 1}: ${labelOf(this.ed.model.params[p])}`; }
  // like app.js: a mousedown outside the value editor (and not on another diagram value) closes it, so it never goes stale
  outside(e: Event) { const t = e.target as Element; if (this.edit() && !t.closest?.('.edgeedit, [data-edit], .cdk-overlay-container')) this.edit.set(null); }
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
    setTimeout(() => (document.querySelector('.edgeedit input, .edgeedit mat-select') as HTMLElement | null)?.focus()); // into the value editor, if one opened
  }
  click(ev: Event) {
    const t = ev.target as Element, go = t.closest('[data-go]')?.getAttribute('data-go'), key = t.closest('[data-edit]')?.getAttribute('data-edit');
    if (go === 'tones') location.hash = 'tones';
    else if (go) { this.view.set(go); this.edit.set(null); }
    // where the sound / a tone goes: its setting is already on screen (MFX panel / Outputs below), so go there (user 2026-12-14)
    else if (key === 'outAssign') {
      const tone = t.closest('[data-tone]')?.getAttribute('data-tone');
      if (tone == null) this.view.set('mfx');
      this.goTo(tone == null ? 'fm.pat.common.patchOutputAssign' : `fm.pat.tone[${tone}].toneOutputAssign`);
    } else if (key) this.edit.set(key);
  }
  private goTo(path: string) {
    this.edit.set(null);
    setTimeout(() => {
      const el = document.querySelector(`ax-setting[data-path="${CSS.escape(path)}"]`) as HTMLElement | null;
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      (el?.querySelector('mat-select, input') as HTMLElement | null)?.focus({ preventScroll: true });
    }, 60);
  }
}
