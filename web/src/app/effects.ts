import { Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Editor } from './editor.service';
import { Section } from './section';
import { Setting } from './setting';
import { signalPath, labelOf, toneOf } from './core';
import { diagram, edgePaths } from './diagram';
import { Tones } from './tones';

export const VIEW: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.mfx_control': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };
const MEMBERS: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };

// Effects tab: the signal-path diagram, the tones' outputs and sends (one column per tone), then every effect's settings
// (user 2026-12-14: all at once); clicking MFX / Chorus/Delay / Reverb scrolls to its settings, an underlined value
// opens its settings under the diagram, a tone box opens the Tones tab.
@Component({
  selector: 'ax-effects',
  imports: [Section, Setting, Tones],
  template: `
    <section class="sec routingbox" data-stage="fx">
      <h2>Signal path</h2>
      <p class="help">Click a box to go to its settings below (a tone box opens the Tones tab); click an <u>underlined value</u> to change it right here.</p>
      @if (warnings().length) { <ul class="routing">@for (w of warnings(); track w) { <li class="warn">{{ w }}</li> }</ul> }
      <div class="diagwrap" [innerHTML]="svg()" (click)="click($event)" (keydown.enter)="key($event)" (keydown.space)="key($event)"></div>
      @if (edited(); as e) {
        <div class="edgeedit"><div class="grid">@for (p of e.paths; track p) { <ax-setting [path]="p" [name]="edgeName(p)" [class.inactive]="dim(e.key, p)" /> }</div>
          @if (!e.paths.length) { <p>No tone is switched on.</p> }
          @if (e.key === 'outAssign') { <p class="hint">The per-tone settings only count when the sound's OUTPUT ASSIGN is TONE.</p> }
          <button class="close" (click)="edit.set(null)" aria-label="Close">×</button></div>
      }
      <p class="legend" aria-label="How to read the arrows">
        <span><svg width="28" height="8" aria-hidden="true"><path d="M1 4H27" stroke="var(--flow)" stroke-width="4" stroke-linecap="round"/></svg>sound flows (thicker = more)</span>
        <span><svg width="28" height="8" aria-hidden="true"><path d="M1 4H27" stroke="var(--idle)" stroke-width="1.2" stroke-dasharray="4 4"/></svg>set to 0</span>
        <span><svg width="28" height="8" aria-hidden="true"><path d="M1 4H27" stroke="var(--idle)" stroke-width="2.5" stroke-linecap="round"/></svg>grey: no sound gets through</span>
        <span>T1–T4 = tones 1–4</span></p>
      <p class="help">One multi-effect, one chorus and one reverb per sound. Want a second wobble? Each tone's LFOs can add one
        (Tones tab, LFOs: Depth TVA = tremolo, Depth pan = auto-pan, Depth pitch = vibrato), or pick a multi-effect that combines two
        (27 Tremolo chorus, 66–77).</p>
    </section>
    <ax-tones [only]="['tone.output']" />
    @for (s of sections(); track s.id) {
      <ax-section data-stage="fx" [attr.id]="anchor(s.id)" [title]="s.title" [help]="s.help" [more]="s.more || ''" [params]="s.params" [key]="s.key || ''">
        @if (s.id === 'fx.chorus' || s.id === 'fx.reverb') { @if (offNotes()[unitOf(s.id)]; as n) { <p class="offnote">{{ n }}</p> } }
        @if (s.id === 'fx.chorus') {
          <p class="note"><b>Mono in, stereo out.</b> The tones always reach this Chorus/Delay unit as one <b>mono</b> mix
            (their panning is lost on the way in). It sends its result out in <b>stereo</b> (OUTPUT SELECT MAIN) and/or in mono to the reverb.
            Want chorus or delay on the <b>stereo</b> sound instead? The <b>MFX</b> has them too: its categories <i>Chorus &amp; flanger</i> and <i>Delay</i>.</p>
        }
      </ax-section>
    }`,
  host: { '(document:mousedown)': 'outside($event)', '(document:keydown.escape)': 'edit.set(null)' },
})
export class Effects {
  readonly ed = inject(Editor);
  private san = inject(DomSanitizer);
  readonly view = this.ed.effectView;
  readonly edit = signal<string | null>(null); // the diagram value being edited
  // its settings follow the patch (Ctrl+Z, a tone switched on/off), so the list never goes stale
  readonly edited = computed(() => { const key = this.edit(); return key ? (this.ed.version(), { key, paths: edgePaths(this.ed.patch, key) as string[] }) : null; });
  dim(key: string, p: string) { return key === 'outAssign' && toneOf(p) !== null && !this.byTone(); } // per-tone assign while the sound's isn't TONE
  byTone() { return this.ed.get('fm.pat.common.patchOutputAssign') === 13; }
  edgeName(p: string) { const t = toneOf(p); return t === null ? '' : `Tone ${t + 1}: ${labelOf(this.ed.model.params[p])}`; }
  // like app.js: a mousedown outside the value editor (and not on another diagram value) closes it, so it never goes stale
  outside(e: Event) { const t = e.target as Element; if (this.edit() && !t.closest?.('.edgeedit, [data-edit], .cdk-overlay-container')) this.edit.set(null); }
  // the string first: an unchanged diagram keeps its DOM (focus, hover) when an unrelated setting moves
  private readonly html = computed(() => (this.ed.version(), diagram(this.ed.model, this.ed.patch, signalPath(this.ed.patch), null))); // every unit is shown, so no box is 'selected'
  readonly svg = computed(() => this.san.bypassSecurityTrustHtml(this.html()));
  private readonly route = computed(() => this.ed.route());
  // the effect types: the sections below change only with them, not with every edit
  private readonly types = computed(() => (this.ed.version(), Object.keys(MEMBERS).map((s) => this.ed.patch.effectType(MEMBERS[s])).join()));
  readonly warnings = computed(() => this.route().filter((x) => x.level === 'warn').map((x) => x.text));
  // a chorus/reverb set to OFF while sends still feed it
  readonly offNotes = computed(() => Object.fromEntries((['chorus', 'reverb'] as const).map((kind) => {
    const unit = { chorus: 'Chorus/Delay', reverb: 'Reverb' }[kind];
    return [kind, this.route().some((x) => x.unit === kind && x.offFed) ? `${unit} is OFF, so the sound sent to it is not heard. Pick a type below to hear it, or turn its sends down to 0.` : ''];
  })) as Record<string, string>);
  unitOf(id: string) { return VIEW[id]; }
  anchor(id: string) { return MEMBERS[id] ? `fx-${MEMBERS[id]}` : null; }
  readonly sections = computed(() => {
    this.types();
    const pan = this.ed.model.panels.find((p: any) => p.id === 'effects');
    return pan.sections.filter((s: any) => VIEW[s.id])
      .flatMap((s: any) => {
        const kind = MEMBERS[s.id];
        if (!kind) return [s];
        // the current type's own settings: a section of their own, titled with the type, with Roland's description;
        // its expert state is kept per unit, across type changes (app.js renderEffects)
        const n = this.ed.patch.effectType(kind), t = this.ed.model.effects[kind].types.find((x: any) => x.number === n);
        if (!t || !t.params.length) return [s];
        const unit = ({ mfx: 'MFX', chorus: 'CHORUS/DELAY', reverb: 'REVERB' } as any)[kind];
        return [s, { id: `type.${kind}`, key: `effect:${kind}`, title: `${unit} ${n}: ${t.name}${t.category ? ` (${t.category})` : ''}`, help: t.description || '', params: this.ed.patch.effectParams(kind) }];
      });
  });
  // Enter / Space on a focused diagram label does what a click does (app.js)
  key(ev: Event) {
    if (!(ev.target as Element).closest?.('[data-go], [data-edit]')) return;
    ev.preventDefault(); this.click(ev);
    setTimeout(() => (document.querySelector('.edgeedit input, .edgeedit mat-select') as HTMLElement | null)?.focus()); // into the value editor, if one opened
  }
  click(ev: Event) {
    const t = ev.target as Element, go = t.closest('[data-go]')?.getAttribute('data-go'), key = t.closest('[data-edit]')?.getAttribute('data-edit');
    if (go === 'tones') location.hash = 'tones';
    else if (go) { this.view.set(go); this.edit.set(null); document.getElementById(`fx-${go}`)?.scrollIntoView({ behavior: 'smooth' }); }
    else if (key) this.edit.set(key);
  }
}
