import { Component, computed, inject, input, signal, type WritableSignal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Editor } from './editor.service';
import { Setting } from './setting';

// Per-section expert settings, remembered by section title (same localStorage key as the former classic editor).
const KEY = 'axsynth.xopen';
const openSet = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } };
const ALL = new URLSearchParams(location.search).has('expert'); // ?expert: every section open (app.js)
const states = new Map<string, { open: WritableSignal<boolean>; toggle(): void }>(); // one per key, so a jump from Changes can open it
export function expertState(title: string) {
  if (states.has(title)) return states.get(title)!;
  const s = signal(ALL || openSet().has(title));
  const st = {
    open: s,
    toggle() {
      s.set(!s());
      const all = openSet(); s() ? all.add(title) : all.delete(title);
      try { localStorage.setItem(KEY, JSON.stringify([...all])); } catch {}
    },
  };
  states.set(title, st);
  return st;
}

// A titled group of settings (Common, TMT, Matrix, Effects): simple settings always,
// the rest behind "Show expert settings (n)"; on the expert-only tabs (TMT, Matrix: alone) a section with no simple settings shows everything.
@Component({
  selector: 'ax-section',
  imports: [Setting, MatButtonModule, MatTooltipModule],
  template: `
    <h2>{{ title() }}
      @if (more()) { <button mat-icon-button class="q" [matTooltip]="more()" matTooltipClass="ax-tip" aria-label="About this section">?</button> }
    </h2>
    @if (help()) { <p class="help">{{ help() }}</p> }
    <ng-content />
    @if (expert().length && (simple().length || !alone())) {
      <button mat-stroked-button class="xbtn" (click)="x.toggle()" [attr.aria-expanded]="x.open()">
        {{ x.open() ? 'Hide expert settings' : 'Show expert settings (' + expert().length + ')' }}
      </button>
    }
    @if (rowSize()) {
      <!-- Matrix: one row per matrix control (source, then 4 destination / sens pairs) -->
      <div class="grid matrix">
        @for (row of rows(); track $index) { <div class="mrow">@for (path of row; track path) { <ax-setting [path]="path" /> }</div> }
      </div>
    } @else {
      <div class="grid" [class.bycols]="cols()" [style.--cols]="cols()" [style.--rows]="cols() ? ceil(visible().length / cols()) : null">
        @for (path of visible(); track path) { <ax-setting [path]="path" /> }
      </div>
    }`,
  host: { class: 'sec' },
})
export class Section {
  readonly ed = inject(Editor);
  readonly title = input.required<string>();
  readonly help = input('');
  readonly more = input('');
  readonly params = input.required<string[]>();
  readonly alone = input(false); // TMT / Matrix tab: an all-expert section is always open, no button (as app.js)
  readonly cols = input(0); // >0: this many columns, filled top to bottom (MFX control: one column per control)
  ceil = Math.ceil;
  readonly rowSize = input(0); // >0: lay the settings out in rows of this many
  readonly rows = computed(() => { const n = this.rowSize(), v = this.visible(); return Array.from({ length: Math.ceil(v.length / n) }, (_, i) => v.slice(i * n, i * n + n)); });
  readonly key = input('');       // the expert-state key, when the title changes (an effect type's section: one per unit)
  readonly xs = computed(() => expertState(this.key() || this.title()));
  get x() { return this.xs(); }
  readonly shownParams = computed(() => this.params().filter((p) => { const q = this.ed.model.params[p]; return q && !q.hidden && q.control !== 'text'; }));
  readonly simple = computed(() => this.shownParams().filter((p) => this.ed.model.params[p].simple));
  readonly expert = computed(() => this.shownParams().filter((p) => !this.ed.model.params[p].simple));
  readonly visible = computed(() => (this.x.open() || (this.alone() && !this.simple().length) ? this.shownParams() : this.simple()));
}
