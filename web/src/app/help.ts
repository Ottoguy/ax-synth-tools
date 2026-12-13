import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { Editor } from './editor.service';
import { labelOf } from './core';

// The "?" help panel of one setting (as app/app.js toggleHelp): Roland's text, value explanations, the Roland
// concepts that cover it, sound-design tips and Synth Secrets examples (model.explain).
@Component({
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <div class="helphead"><h3>{{ title }}@if (aka) { <span class="aka">{{ aka }}</span> }</h3>
      <button class="close" mat-dialog-close aria-label="Close">×</button></div>
    <mat-dialog-content class="helppanel">
      <p class="lead">{{ p.help }}</p>
      @if (x.source) { <p class="src">{{ x.source }}</p> }
      @if (values.length) { <h4>The values</h4><dl class="values">@for (v of values; track v[0]) { <dt>{{ v[0] }}</dt><dd>{{ v[1] }}</dd> }</dl> }
      @for (c of concepts; track c.title) { <h4>{{ c.title }}</h4><p>{{ c.text }}</p><p class="src">{{ c.source }}</p> }
      @if (tips.length) {
        <details class="tips"><summary>Sound-design tips ({{ tips.length }})</summary>
          @for (t of tips; track t.title) {
            <div class="tip"><h4>{{ t.title }}</h4><p class="hint">On the AX-Synth: {{ t.hint }}</p>
              @for (b of t.blocks; track $index) { @if (b.list) { <ul>@for (li of b.list; track $index) { <li>{{ li }}</li> }</ul> } @else { <p>{{ b.text }}</p> } }
            </div>
          }
        </details>
      }
      @if (examples.length) { <details class="examples"><summary>Examples ({{ examples.length }})</summary><ul>@for (e of examples; track $index) { <li>{{ e }}</li> }</ul></details> }
      @if (tips.length || examples.length) { <p class="note">Sound-design notes adapted from Synth Secrets (Sound On Sound); not tested on the AX-Synth.</p> }
    </mat-dialog-content>`,
})
export class HelpPanel {
  private d = inject<{ path: string | null; title?: string; lead?: string }>(MAT_DIALOG_DATA);
  private ed = inject(Editor);
  readonly p = this.d.path ? this.ed.model.params[this.d.path] : { help: this.d.lead };
  readonly title = this.d.path ? labelOf(this.p) : this.d.title!;
  readonly aka = this.d.path && this.p.label.toLowerCase() !== this.title.toLowerCase() ? this.p.label : '';
  readonly x = (this.d.path && this.ed.model.explain.kb[this.p.kb]) || {};
  readonly values: string[][] = (this.p.enumLong || []).map((v: any, i: number) => [this.p.enum[i], v.text]).filter((v: any) => v[1]);
  readonly concepts = (this.x.concepts || []).map((id: string) => this.ed.model.explain.concepts[id]);
  // a principle's rule: paragraphs, and "- " lines as a real list
  readonly tips = (this.x.tips || []).map(([id, hint]: [string, string]) => {
    const pr = this.ed.model.explain.principles[id], blocks: any[] = [];
    for (const line of pr.rule.split('\n')) {
      if (line.startsWith('- ')) { const last = blocks[blocks.length - 1]; if (last?.list) last.list.push(line.slice(2)); else blocks.push({ list: [line.slice(2)] }); }
      else if (line.trim()) blocks.push({ text: line });
    }
    return { title: pr.title, hint, blocks };
  });
  readonly examples = (this.x.examples || []).map((e: any) => e[1]);
}

export function openHelp(dialog: MatDialog, ev: Event, data: { path: string | null; title?: string; lead?: string }) {
  ev.stopPropagation();
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect(), w = Math.min(460, innerWidth - 16);
  const left = Math.max(8, Math.min(r.left - 12, innerWidth - w - 16)), down = innerHeight - r.bottom > r.top;
  dialog.open(HelpPanel, { data, width: `${w}px`, maxHeight: '70vh', backdropClass: 'cdk-overlay-transparent-backdrop', panelClass: 'ax-help',
    position: down ? { left: `${left}px`, top: `${r.bottom + 6}px` } : { left: `${left}px`, bottom: `${innerHeight - r.top + 6}px` } });
}
