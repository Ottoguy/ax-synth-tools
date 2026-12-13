import { Component, inject } from '@angular/core';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { Editor } from './editor.service';
import { MatDialog } from '@angular/material/dialog';
import { confirmBox } from './dialogs';
import { labelOf, toneOf, TONE_HEAD } from './core';

// What differs from the last Read / Load / Open / New, with an undo per row.
@Component({
  selector: 'ax-changes',
  imports: [MatTableModule, MatButtonModule],
  template: `
    <section class="sec">
      <h2>Changes ({{ ed.changes().length }})
        @if (ed.changes().length) { <button mat-stroked-button class="revert" (click)="revert()">Revert all</button> }
      </h2>
      @if (!ed.changes().length) { <p class="help">No changes since the sound was read, loaded, opened or started new.</p> }
      @else {
        <table mat-table [dataSource]="ed.changes()" class="changes">
          <ng-container matColumnDef="tab"><th mat-header-cell *matHeaderCellDef>Tab</th>
            <td mat-cell *matCellDef="let c" class="tabcol">{{ where(c.path)[0] }}</td></ng-container>
          <ng-container matColumnDef="section"><th mat-header-cell *matHeaderCellDef>Section</th>
            <td mat-cell *matCellDef="let c">{{ where(c.path)[1] }}</td></ng-container>
          <ng-container matColumnDef="setting"><th mat-header-cell *matHeaderCellDef>Setting</th>
            <td mat-cell *matCellDef="let c">{{ name(c.path) }}</td></ng-container>
          <ng-container matColumnDef="before"><th mat-header-cell *matHeaderCellDef>Before</th>
            <td mat-cell *matCellDef="let c">{{ ed.shown(c.path, c.from) }}</td></ng-container>
          <ng-container matColumnDef="now"><th mat-header-cell *matHeaderCellDef>Now</th>
            <td mat-cell *matCellDef="let c" class="now">{{ ed.shown(c.path, c.to) }}</td></ng-container>
          <ng-container matColumnDef="undo"><th mat-header-cell *matHeaderCellDef>Undo</th>
            <td mat-cell *matCellDef="let c"><button mat-stroked-button class="undo" (click)="ed.reset(c.path)" [attr.aria-label]="'Undo ' + name(c.path)">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L3 10"/></svg>Undo</button></td></ng-container>
          <tr mat-header-row *matHeaderRowDef="cols"></tr>
          <tr mat-row *matRowDef="let row; columns: cols"></tr>
        </table>
      }
    </section>`,
})
export class Changes {
  readonly ed = inject(Editor);
  readonly cols = ['tab', 'section', 'setting', 'before', 'now', 'undo'];
  // where a setting is shown (as app.js whereIs): panel + section; effect members under their type
  private whereMap = new Map<string, [string, string]>();
  where(path: string): [string, string] {
    const m = this.ed.model, w = this.whereMap;
    if (!w.size) {
      for (const pan of m.panels) for (const s of pan.sections) for (const p of s.params)
        w.set(p, pan.tone !== undefined ? ['Tones 1–4', `Tone ${pan.tone + 1} · ${TONE_HEAD[s.id] || s.title}`] : [pan.title, s.title]);
      const unit: any = { mfx: 'MFX', chorus: 'Chorus/Delay', reverb: 'Reverb' };
      for (const [kind, e] of Object.entries<any>(m.effects)) for (const t of e.types) for (const p of t.params) w.set(p, ['Effects', `${unit[kind]} ${t.number}: ${t.name}`]);
      w.set('fm.pat.common.patchName', ['Top of the page', 'Sound name']);
    }
    return w.get(path) || ['', ''];
  }
  private dialog = inject(MatDialog);
  async revert() {
    if (await confirmBox(this.dialog, 'Revert all changes?', `Puts every setting back to how "${this.ed.original.name()}" was when you loaded it, and sends that to the synth.`, 'Revert all')) this.ed.revertAll();
  }
  name(path: string) { const t = toneOf(path); return `${t === null ? '' : `Tone ${t + 1} · `}${labelOf(this.ed.model.params[path])}`; }
}
