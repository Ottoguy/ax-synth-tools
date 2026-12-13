import { Component, computed, inject, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { Editor } from './editor.service';
import { Section } from './section';
import { Setting } from './setting';
import { routing, signalPath, labelOf, toneOf } from './core';
import { diagram, edgePaths } from './diagram';

const VIEW: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.mfx_control': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };
const MEMBERS: Record<string, string> = { 'fx.mfx': 'mfx', 'fx.chorus': 'chorus', 'fx.reverb': 'reverb' };

// Effects tab: the signal-path diagram; clicking MFX / Chorus/Delay / Reverb picks the one effect view shown,
// an underlined value opens its settings under the diagram, a tone box opens the Tones tab.
@Component({
  selector: 'ax-effects',
  imports: [Section, Setting],
  template: `
    <section class="sec routingbox">
      <h2>Signal path</h2>
      @if (warnings().length) { <ul class="routing">@for (w of warnings(); track w) { <li class="warn">{{ w }}</li> }</ul> }
      <div class="diagwrap" [innerHTML]="svg()" (click)="click($event)"></div>
      @if (edit(); as e) {
        <div class="edgeedit"><div class="grid">@for (p of e.paths; track p) { <ax-setting [path]="p" [name]="edgeName(p)" [class.inactive]="dim(e.key, p)" /> }</div>
          @if (!e.paths.length) { <p>No tone is switched on.</p> }
          @if (e.key === 'outAssign') { <p class="hint">The per-tone settings only count when the sound's OUTPUT ASSIGN is TONE.</p> }
          <button class="close" (click)="edit.set(null)" aria-label="Close">×</button></div>
      }
    </section>
    @if (offNote()) { <p class="offnote">{{ offNote() }}</p> }
    @if (view() === 'chorus') {
      <p class="note"><b>Mono in, stereo out.</b> The tones always reach this Chorus/Delay unit as one <b>mono</b> mix
        (their panning is lost on the way in). It sends its result out in <b>stereo</b> (OUTPUT SELECT MAIN) and/or in mono to the reverb.
        Want chorus or delay on the <b>stereo</b> sound instead? The <b>MFX</b> has them too: its categories <i>Chorus &amp; flanger</i> and <i>Delay</i>.</p>
    }
    @for (s of sections(); track s.id) { <ax-section [title]="s.title" [help]="s.help" [more]="s.more || ''" [params]="s.params" [key]="s.key || ''" /> }`,
  host: { '(document:mousedown)': 'outside($event)', '(document:keydown.escape)': 'edit.set(null)' },
})
export class Effects {
  readonly ed = inject(Editor);
  private san = inject(DomSanitizer);
  readonly view = signal('mfx');
  readonly edit = signal<{ key: string; paths: string[] } | null>(null);
  dim(key: string, p: string) { return key === 'outAssign' && toneOf(p) !== null && !this.byTone(); } // per-tone assign while the sound's isn't TONE
  byTone() { return this.ed.get('fm.pat.common.patchOutputAssign') === 13; }
  edgeName(p: string) { const t = toneOf(p); return t === null ? '' : `Tone ${t + 1}: ${labelOf(this.ed.model.params[p])}`; }
  // like app.js: a mousedown outside the value editor (and not on another diagram value) closes it, so it never goes stale
  outside(e: Event) { const t = e.target as Element; if (this.edit() && !t.closest?.('.edgeedit, [data-edit], .cdk-overlay-container')) this.edit.set(null); }
  readonly svg = computed(() => (this.ed.version(), this.san.bypassSecurityTrustHtml(diagram(this.ed.model, this.ed.patch, signalPath(this.ed.patch), this.view()))));
  // routing() as in app.js; the Setup effect switches come from the System read (if any)
  private readonly route = computed(() => {
    this.ed.version();
    const sv = this.ed.systemValues(), setup: any = sv ? {} : null;
    if (sv) for (const [k, v] of Object.entries(sv)) if (k.startsWith('fm.setup.')) setup[k.split('.').pop()!] = v;
    return routing(this.ed.patch, setup) as any[];
  });
  readonly warnings = computed(() => this.route().filter((x) => x.level === 'warn').map((x) => x.text));
  // a chorus/reverb set to OFF while sends still feed it
  readonly offNote = computed(() => {
    const kind = this.view(), unit = { chorus: 'Chorus/Delay', reverb: 'Reverb' }[kind];
    return unit && this.route().some((x) => x.unit === kind && x.offFed) ? `${unit} is OFF, so the sound sent to it is not heard. Pick a type below to hear it, or turn its sends down to 0.` : '';
  });
  readonly sections = computed(() => {
    this.ed.version();
    const pan = this.ed.model.panels.find((p: any) => p.id === 'effects');
    return pan.sections.filter((s: any) => VIEW[s.id] === this.view())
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
  click(ev: Event) {
    const t = ev.target as Element, go = t.closest('[data-go]')?.getAttribute('data-go'), key = t.closest('[data-edit]')?.getAttribute('data-edit');
    if (go === 'tones') location.hash = 'tones';
    else if (go) { this.view.set(go); this.edit.set(null); }
    else if (key) this.edit.set({ key, paths: edgePaths(this.ed.patch, key) });
  }
}
