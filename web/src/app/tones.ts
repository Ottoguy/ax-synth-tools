import { Component, computed, inject, input, signal } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Editor } from './editor.service';
import { Setting } from './setting';
import { MatDialog } from '@angular/material/dialog';
import { confirmBox } from './dialogs';
import { openHelp } from './help';
import { expertState } from './section';
import { labelOf, tonePath, SHAPES, STAGE, TONE_HEAD, TONE_JUMP, TONE_ORDER } from './core';

const TONES = [0, 1, 2, 3];

// Tones 1–4 side by side: one row per setting, one column per tone; LFO 1/2 as two
// subcolumns; a Shape row of live drawings for the envelopes, filter and LFOs.
@Component({
  selector: 'ax-tones',
  host: { '(window:scroll)': 'mark()' },
  imports: [Setting, MatCheckboxModule, MatSlideToggleModule, MatButtonModule, MatTooltipModule],
  template: `
    @if (full()) {
    <div class="copybar">
      <b>Copy a tone:</b> all settings of
      <select #cf aria-label="Copy from">@for (t of tones; track t) { <option [value]="t">Tone {{ t + 1 }}</option> }</select> → to
      <select #ct aria-label="Copy to">@for (t of tones; track t) { <option [value]="t" [selected]="t === 1">Tone {{ t + 1 }}</option> }</select>
      <button mat-stroked-button (click)="copy(+cf.value, +ct.value)">Copy</button>
      <span class="hint">(its wave, filter, amp, LFOs, … and key/velocity range; the target's ON/OFF stays)</span>
    </div>
    }
    <div class="tonehead">
      @if (full()) {
      <nav class="jump" aria-label="Tone sections">
        @for (s of sections(); track s.id) { <button mat-stroked-button [class.here]="here() === s.id" [attr.data-stage]="s.stage" (click)="jump(s.id)">{{ s.jump }}</button> }
      </nav>
      }
      <div class="cols">
        <div class="lab"><b>Edit together</b><span>tick columns; a change in one goes to all ticked</span></div>
        @for (t of tones; track t) {
          <div class="colhead" [class.sel]="ed.linked().has(t)" [class.off]="!on()[t]" [style.--tc]="'var(--tone' + (t + 1) + ')'">
            <mat-checkbox [checked]="ed.linked().has(t)" (change)="ed.toggleLinked(t, $event.checked)">Tone {{ t + 1 }}</mat-checkbox>
            <mat-slide-toggle hideIcon [checked]="on()[t]" (change)="ed.set(sw(t), $event.checked ? 1 : 0)" [attr.aria-label]="'Tone ' + (t + 1) + ' on'"
                              matTooltip="Switch this tone on or off (TONE SWITCH)" />
          </div>
        }
      </div>
    </div>
    @for (s of sections(); track s.id) {
      <section class="sec tsec" [id]="'tsec-' + s.id" [attr.data-stage]="s.stage" [attr.data-icon]="s.id">
        <div class="lab">
          <h2>{{ s.title }}
            @if (s.help) { <button mat-icon-button class="q" [matTooltip]="s.help" matTooltipClass="ax-tip" aria-label="About this section">?</button> }
            @if (s.aka) { <span class="aka">{{ s.aka }}</span> }
          </h2>
          @if (s.expert && (s.simple || !matrix())) {
            <button mat-stroked-button class="xbtn" (click)="s.x.toggle()">{{ s.x.open() ? 'Hide expert settings' : 'Show expert settings (' + s.expert + ')' }}</button>
          }
        </div>
        <div class="rows">
          @if (s.pair) {
            <div class="trow pairhead"><span></span>@for (t of tones; track t) { <div class="pair" [class.off]="!on()[t]"><span>LFO 1</span><span>LFO 2</span></div> }</div>
          }
          @if (s.shape) {
            <div class="trow"><span class="rowname">Shape</span>
              @for (t of tones; track t) { <div class="shape" [class.pair]="s.pair" [class.off]="!on()[t]" [innerHTML]="shape(s.id, t)"></div> }
            </div>
          }
          @for (r of s.rows; track r.path) {
            @if (r.simple || s.x.open() || (matrix() && !s.simple)) {
              <div class="trow" [class.expert]="!r.simple"><span class="rowname"><span>{{ r.label }}</span><button class="qbtn" [matTooltip]="r.tip" matTooltipClass="ax-tip" (click)="help($event, r.path)" [attr.aria-label]="'Help: ' + r.label">?</button></span>
                @for (t of tones; track t) {
                  <div class="cell" [class.pair]="!!r.twin" [class.off]="!on()[t]" [class.sel]="ed.linked().has(t)">
                    @if (r.waveR) {
                      <mat-checkbox class="samel" [checked]="ed.sameWave().has(t)" (change)="ed.setSameWave(t, $event.checked)">Same as L</mat-checkbox>
                    }
                    <ax-setting [path]="at(r.path, t)" [bare]="true" [off]="r.waveR && ed.sameWave().has(t)" />
                    @if (r.twin) { <ax-setting [path]="at(r.twin, t)" [bare]="true" /> }
                  </div>
                }
              </div>
            }
          }
        </div>
      </section>
    }`,
})
export class Tones {
  readonly ed = inject(Editor);
  private san = inject(DomSanitizer);
  readonly tones = TONES;
  readonly matrix = input(false); // the Matrix tab: only the matrix control switches, as tone columns (app.js)
  readonly only = input<string[] | null>(null); // just these tone sections (the Effects tab: tone.output), without copy bar or Jump to
  readonly full = computed(() => !this.matrix() && !this.only());
  private build = (s: any) => {
    const pair = s.id === 'tone.lfo';
    const rows = s.params.map((path: string) => ({ path, p: this.ed.model.params[path] }))
      .filter(({ path, p }: any) => p && !p.hidden && p.control !== 'text' && !(pair && path.endsWith('[1]')))
      .map(({ path, p }: any) => ({
        path, simple: !!p.simple, waveR: path.endsWith('waveNumberR'), tip: `${p.label}\n\n${p.help}`,
        twin: pair && path.endsWith('[0]') ? path.replace(/\[0\]$/, '[1]') : null,
        label: pair && path.endsWith('[0]') ? labelOf(p).replace(/ 1$/, '') : labelOf(p),
      }));
    return {
      id: s.id, title: TONE_HEAD[s.id] || s.title, aka: TONE_HEAD[s.id] && TONE_HEAD[s.id].toLowerCase() !== s.title.toLowerCase() ? s.title : '', jump: TONE_JUMP[s.id] || s.title, help: s.help, pair, rows,
      stage: STAGE[s.id] ?? null, shape: !!SHAPES[s.id], x: expertState(TONE_HEAD[s.id] || s.title),
      simple: rows.filter((r: any) => r.simple).length, expert: rows.filter((r: any) => !r.simple).length,
    };
  };
  private toneSections = this.ed.model.panels.find((p: any) => p.tone === 0).sections.filter((s: any) => s.params.length)
    .sort((a: any, b: any) => TONE_ORDER.indexOf(a.id) - TONE_ORDER.indexOf(b.id)).map(this.build);
  private matrixSections = [this.build({ id: 'matrix.switches', title: 'Matrix control switches per tone', help: 'Which tones each matrix control affects.',
    params: this.ed.model.panels.find((p: any) => p.id === 'matrix').sections.find((s: any) => s.params[0]?.startsWith('fm.pat.tone[0].')).params })];
  readonly sections = computed(() => { const o = this.only(); return this.matrix() ? this.matrixSections : o ? this.toneSections.filter((s: any) => o.includes(s.id)) : this.toneSections; });
  at = tonePath;
  sw = (t: number) => `fm.pat.tmt.tmtToneSwitch[${t}]`;
  readonly on = computed(() => TONES.map((t) => !!this.ed.get(this.sw(t))));
  // our own SVG strings, no user text; the same drawing keeps the same SafeHtml, so Angular leaves its DOM alone
  private drawn = new Map<string, { svg: string; safe: any }>();
  shape(id: string, t: number) {
    const svg = (this.ed.version(), SHAPES[id](this.ed.model, this.ed.patch, t)), k = `${id}/${t}`, d = this.drawn.get(k);
    if (d?.svg === svg) return d.safe;
    const safe = this.san.bypassSecurityTrustHtml(svg);
    this.drawn.set(k, { svg, safe });
    return safe;
  }
  private dialog = inject(MatDialog);
  help(ev: Event, path: string) { openHelp(this.dialog, ev, { path }); }
  async copy(from: number, to: number) {
    if (from === to) { await confirmBox(this.dialog, 'Choose two different tones', 'Pick a source and a different target tone.', 'OK'); return; }
    if (await confirmBox(this.dialog, `Copy Tone ${from + 1} to Tone ${to + 1}?`, `Every setting of Tone ${to + 1} is replaced by Tone ${from + 1}'s. (Ctrl+Z undoes it.)`, 'Copy')) this.ed.copyTone(from, to);
  }
  // below what sticks at the top: the page header and the tone header with this bar
  private offset() { return (document.querySelector('header') as HTMLElement).offsetHeight + (document.querySelector('.tonehead') as HTMLElement).offsetHeight + 12; }
  jump(id: string) { const sec = document.getElementById(`tsec-${id}`); if (sec) scrollTo({ top: scrollY + sec.getBoundingClientRect().top - this.offset(), behavior: 'smooth' }); }
  // the Jump-to button of the section you're in (app.js markJump); the last sections can't reach the top
  readonly here = signal('');
  private frame = 0;
  mark() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const y = this.offset() + 2, atBottom = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
      let cur = '';
      for (const s of this.sections()) { const el = document.getElementById(`tsec-${s.id}`); if (el && (atBottom || el.getBoundingClientRect().top <= y)) cur = s.id; }
      this.here.set(cur);
    });
  }
}
