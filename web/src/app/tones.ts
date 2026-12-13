import { Component, computed, inject } from '@angular/core';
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
import { labelOf, tonePath, SHAPES, STAGE, TONE_HEAD, TONE_JUMP } from './core';

const TONES = [0, 1, 2, 3];

// Tones 1–4 side by side: one row per setting, one column per tone; LFO 1/2 as two
// subcolumns; a Shape row of live drawings for the envelopes, filter and LFOs.
@Component({
  selector: 'ax-tones',
  imports: [Setting, MatCheckboxModule, MatSlideToggleModule, MatButtonModule, MatTooltipModule],
  template: `
    <div class="copybar">
      <b>Copy a tone:</b> all settings of
      <select #cf aria-label="Copy from">@for (t of tones; track t) { <option [value]="t">Tone {{ t + 1 }}</option> }</select> → to
      <select #ct aria-label="Copy to">@for (t of tones; track t) { <option [value]="t" [selected]="t === 1">Tone {{ t + 1 }}</option> }</select>
      <button mat-stroked-button (click)="copy(+cf.value, +ct.value)">Copy</button>
      <span class="hint">(its wave, filter, amp, LFOs, … and key/velocity range; the target's ON/OFF stays)</span>
    </div>
    <div class="tonehead">
      <nav class="jump" aria-label="Tone sections">
        @for (s of sections; track s.id) { <button mat-stroked-button (click)="jump(s.id)">{{ s.jump }}</button> }
      </nav>
      <div class="cols">
        <div class="lab"><b>Edit together</b><span>tick columns; a change in one goes to all ticked</span></div>
        @for (t of tones; track t) {
          <div class="colhead" [class.sel]="ed.linked().has(t)" [class.off]="!on()[t]">
            <mat-checkbox [checked]="ed.linked().has(t)" (change)="ed.toggleLinked(t, $event.checked)">Tone {{ t + 1 }}</mat-checkbox>
            <mat-slide-toggle hideIcon [checked]="on()[t]" (change)="ed.set(sw(t), $event.checked ? 1 : 0)" [attr.aria-label]="'Tone ' + (t + 1) + ' on'"
                              matTooltip="Switch this tone on or off (TONE SWITCH)" />
          </div>
        }
      </div>
    </div>
    @for (s of sections; track s.id) {
      <section class="sec tsec" [id]="'tsec-' + s.id" [attr.data-stage]="s.stage">
        <div class="lab">
          <h2>{{ s.title }}
            @if (s.help) { <button mat-icon-button class="q" [matTooltip]="s.help" matTooltipClass="ax-tip" aria-label="About this section">?</button> }
          </h2>
          @if (s.expert && s.simple) {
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
            @if (r.simple || s.x.open() || !s.simple) {
              <div class="trow" [class.expert]="!r.simple"><span class="rowname"><span>{{ r.label }}</span><button class="qbtn" [matTooltip]="r.tip" matTooltipClass="ax-tip" (click)="help($event, r.path)" [attr.aria-label]="'Help: ' + r.label">?</button></span>
                @for (t of tones; track t) {
                  <div class="cell" [class.pair]="!!r.twin" [class.off]="!on()[t]" [class.sel]="ed.linked().has(t)">
                    <ax-setting [path]="at(r.path, t)" [bare]="true" />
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
  readonly sections = this.ed.model.panels.find((p: any) => p.tone === 0).sections.filter((s: any) => s.params.length).map((s: any) => {
    const pair = s.id === 'tone.lfo';
    const rows = s.params.map((path: string) => ({ path, p: this.ed.model.params[path] }))
      .filter(({ path, p }: any) => p && !p.hidden && p.control !== 'text' && !(pair && path.endsWith('[1]')))
      .map(({ path, p }: any) => ({
        path, simple: !!p.simple, tip: `${p.label}\n\n${p.help}`,
        twin: pair && path.endsWith('[0]') ? path.replace(/\[0\]$/, '[1]') : null,
        label: pair && path.endsWith('[0]') ? labelOf(p).replace(/ 1$/, '') : labelOf(p),
      }));
    return {
      id: s.id, title: TONE_HEAD[s.id] || s.title, jump: TONE_JUMP[s.id] || s.title, help: s.help, pair, rows,
      stage: STAGE[s.id] ?? null, shape: !!SHAPES[s.id], x: expertState(TONE_HEAD[s.id] || s.title),
      simple: rows.filter((r: any) => r.simple).length, expert: rows.filter((r: any) => !r.simple).length,
    };
  });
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
  jump(id: string) { document.getElementById(`tsec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}
