import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { firstValueFrom } from 'rxjs';
import { Editor } from './editor.service';

// "Are you sure?" for Load / New / Open / Read / Revert all and chorus or reverb type changes.
@Component({
  imports: [MatDialogModule, MatButtonModule],
  template: `
    <h2 mat-dialog-title>{{ d.title }}</h2>
    <mat-dialog-content><p>{{ d.text }}</p></mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false" cdkFocusInitial>Cancel</button>
      <button mat-flat-button [mat-dialog-close]="true">{{ d.ok }}</button>
    </mat-dialog-actions>`,
})
export class ConfirmDialog { readonly d = inject<{ title: string; text: string; ok: string }>(MAT_DIALOG_DATA); }

export async function confirmBox(dialog: MatDialog, title: string, text: string, ok = 'Continue'): Promise<boolean> {
  return !!(await firstValueFrom(dialog.open(ConfirmDialog, { data: { title, text, ok }, width: '480px' }).afterClosed()));
}

// The 256 slots grouped by Librarian bank (Bank 1–8 × Number 1–32 = the 8 factory families).
export function slotGroups(model: any) {
  const out: { label: string; slots: any[] }[] = [];
  for (const f of model.factory) {
    const label = `Bank ${f.slot.split('-')[0]}: ${f.family}`;
    if (out[out.length - 1]?.label !== label) out.push({ label, slots: [] });
    out[out.length - 1].slots.push(f);
  }
  return out;
}

// Store in a memory slot (the only write outside the Temporary Patch; Editor.storeInSlot does the sending).
@Component({
  imports: [MatDialogModule, MatButtonModule, MatSelectModule, MatCheckboxModule],
  template: `
    <h2 mat-dialog-title>Store this sound in a memory slot</h2>
    <mat-dialog-content class="store">
      <p class="warn">This <b>permanently replaces</b> the sound in the slot you choose. It's the only thing in this editor that changes your stored sounds.</p>
      <mat-select [value]="slot()" [disabled]="busy()" (selectionChange)="choose($event.value)" placeholder="Choose a slot…" aria-label="Memory slot" panelClass="ax-panel">
        @for (g of groups; track g.label) {
          <mat-optgroup [label]="g.label">
            @for (f of g.slots; track f.n) { <mat-option [value]="f.n">{{ f.slot }}  (factory: {{ f.name }}){{ f.n === ed.lastSlot() ? ' · where this sound came from' : '' }}</mat-option> }
          </mat-optgroup>
        }
      </mat-select>
      <p class="current">{{ current() }}</p>
      <mat-checkbox [checked]="download()" (change)="download.set($event.checked)">Download the slot's current sound as an .a8e file first (recommended)</mat-checkbox>
      <p class="help">With this ticked, the editor reads the slot and saves its current sound as a file before writing, so this one slot can be restored
        (open that file here and store it again). If that read fails, nothing is written.</p>
      <mat-checkbox [checked]="backup()" (change)="backup.set($event.checked)">I have a backup of all my sounds, or I don't mind losing the sound in this slot.</mat-checkbox>
      <p class="help">Afterwards the editor reads the slot back to check it. Then switch the synth off and on, choose that slot under
        <b>Start from</b> and click <b>Load</b> to confirm it was kept.</p>
      @if (result(); as r) { <p class="verify" [class]="r.kind">{{ r.text }}</p> }
      @if (why()) { <p class="help" aria-live="polite">{{ why() }}</p> }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close [disabled]="busy()">{{ done() ? 'Close' : 'Cancel' }}</button>
      <button mat-flat-button class="danger" [disabled]="!!why() || busy()" (click)="store()">Store in slot</button>
    </mat-dialog-actions>`,
})
export class StoreDialog {
  readonly ed = inject(Editor);
  private dialog = inject(MatDialog);
  private ref = inject(MatDialogRef);
  readonly groups = slotGroups(this.ed.model);
  readonly slot = signal<number | null>(this.ed.lastSlot());
  readonly slotName = signal<string | null>(null);
  readonly current = signal('Choose the memory slot to store this sound in.');
  readonly download = signal(true);
  readonly backup = signal(false);
  readonly busy = signal(false);
  readonly done = signal(false);
  readonly result = signal<{ text: string; kind: string } | null>(null);
  private token = 0;
  constructor() { if (this.slot() !== null) this.choose(this.slot()!); }
  label(n: number) { return this.ed.model.factory.find((x: any) => x.n === n)?.slot ?? String(n); }
  why() {
    const connected = this.ed.connected(), slot = this.slot() !== null;
    const missing = [!connected && 'connect the synth', !slot && 'choose a slot',
      connected && slot && this.slotName() === null && (this.current().startsWith("Couldn't read") ? 'choose the slot again (or reconnect) so it can be read' : 'wait until the slot has been read'),
      !this.backup() && 'tick the backup box'].filter(Boolean);
    return missing.length ? `To store: ${missing.join(', ')}.` : '';
  }
  async choose(n: number) {
    const token = ++this.token;
    this.slot.set(n); this.slotName.set(null); this.done.set(false);
    if (!this.ed.connected()) { this.current.set('Connect the synth to see what is in this slot.'); return; }
    this.current.set('Currently in this slot: reading…');
    try {
      const name = await this.ed.readSlotName(n);
      if (token !== this.token) return;
      this.slotName.set(name);
      this.current.set(`Currently in slot ${this.label(n)}: "${name}" (will be replaced by "${this.ed.patch.name()}")`);
    } catch (e: any) {
      if (token === this.token) this.current.set(`Couldn't read the slot (${e.message}). Nothing can be stored until it can be read.`);
    }
  }
  async store() {
    const n = this.slot()!, label = this.label(n);
    if (!(await confirmBox(this.dialog, `Replace "${this.slotName()}" in slot ${label}?`,
      `The synth's stored sound in slot ${label} is replaced by "${this.ed.patch.name()}". ` +
      (this.download() ? 'The old one is downloaded as a file first.' : 'The old one is NOT saved first (download box unticked).'), 'Replace it'))) return;
    this.busy.set(true); this.ref.disableClose = true; // no Esc / backdrop close while writing
    try {
      if (await this.ed.storeInSlot(n, label, this.download(), (text, kind) => this.result.set({ text, kind }))) { this.done.set(true); this.slotName.set(this.ed.patch.name()); }
    } catch (e: any) { this.result.set({ text: e.message, kind: 'bad' }); this.ed.fail(e); }
    this.busy.set(false); this.ref.disableClose = false;
  }
}
