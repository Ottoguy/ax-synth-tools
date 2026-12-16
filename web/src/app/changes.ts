import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Editor } from './editor.service';
import { MatDialog } from '@angular/material/dialog';
import { confirmBox, StoreDialog } from './dialogs';
import { expertState } from './section';
import { VIEW } from './effects';
import { labelOf, toneOf, tonePath, TONE_HEAD } from './core';

// What differs from the last Read / Load / Open / New, with an undo per row; a setting's name jumps to it;
// below, the summary: what the synth has and how to keep the sound (as app.js renderSummary).
@Component({
  selector: 'ax-changes',
  imports: [MatButtonModule],
  template: `
    <section class="sec">
      <h2 data-icon="changes">Changes ({{ ed.changes().length }})</h2>
      @if (!ed.changes().length) { <p class="help">No changes since the sound was read, loaded, opened or started new.</p> }
      @else {
        <table class="changes">
          <thead><tr><th>Tab</th><th>Section</th><th>Setting</th><th>Before</th><th>Now</th><th>Undo</th></tr></thead>
          <tbody>
            @for (c of ed.changes(); track c.path) {
              <tr>
                <td class="tabcol">{{ where(c.path)[0] }}</td><td>{{ where(c.path)[1] }}</td>
                <td><button class="golink" (click)="go(c.path)" title="Show this setting">{{ name(c.path) }}</button></td>
                <td>{{ ed.shown(c.path, c.from) }}</td><td class="now">{{ ed.shown(c.path, c.to) }}</td>
                <td><button mat-stroked-button class="undo" (click)="ed.reset(c.path)" [attr.aria-label]="'Undo ' + name(c.path)">
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L3 10"/></svg>Undo</button></td>
              </tr>
            }
          </tbody>
        </table>
      }
    </section>
    <section class="sec sendbox">
      <h2 data-icon="summary">Summary</h2>
      <p><b>{{ ed.changes().length }}</b> change{{ ed.changes().length === 1 ? '' : 's' }} to "<b>{{ ed.patch.name() }}</b>".
        {{ !ed.connected() ? "The editor isn't connected, so nothing has been sent yet."
           : ed.live() ? 'Your changes were sent live, one at a time, so the synth should already sound like this.'
           : '"Send changes live" is off: the synth still plays the sound from before your changes.' }}</p>
      <div class="sendrow">
        <button mat-flat-button (click)="ed.sendWhole()" [disabled]="!ed.connected()" [title]="ed.connected() ? '' : 'Connect first'">Send whole sound to synth + check</button>
        @if (ed.verify(); as v) { <span class="verify" [class]="v.kind">{{ v.text }}</span> }
      </div>
      <p class="help"><b>What does sending do?</b> It <b>replaces the sound the synth is playing right now</b> (its working copy)
        with exactly what you see here, then reads it back and compares, so you see a check mark when the synth has it.
        Sending never touches your <b>256 stored sounds</b> (only "Store in synth slot" does). Selecting another sound on the keytar brings back the stored version
        and discards this one.</p>
      <h3>Happy with it? Keep it</h3>
      <ol class="keep">
        <li><b>Save .a8e</b> (top of the page): stores the sound as a file on this computer. You can open it here any time.</li>
        <li>To store it <b>inside the synth</b> (so it's there without the computer): click <b>Store in synth slot…</b>,
          choose one of the 256 memory slots, and confirm. The slot's old sound is <b>replaced</b>; the editor can download it as a file first
          (recommended), then writes and checks. Afterwards, switch the synth off and on and load that slot to make sure it stuck.</li>
      </ol>
      <div class="row">
        <button mat-stroked-button (click)="store()" [disabled]="!ed.connected()">Store in synth slot…</button>
        <button mat-stroked-button (click)="revert()" [disabled]="!ed.changes().length">Revert all changes</button>
      </div>
      @if (!ed.connected()) { <p class="help">Connect to the synth (top left) to send or store.</p> }
    </section>`,
})
export class Changes {
  readonly ed = inject(Editor);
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
      for (const p of m.panels.find((x: any) => x.id === 'effects').sections.find((s: any) => s.id === 'fx.mfx_control').params) w.set(p, ['Controllers', w.get(p)![1]]);
      for (const p of m.panels.find((x: any) => x.id === 'common').sections.find((s: any) => s.id === 'common.bend').params) w.set(p, ['Controllers', 'Ribbon (touch controller)']);
    }
    return w.get(path) || ['', ''];
  }
  // as app.js goToSetting: open its tab (and effect view), open its section's expert settings if it's one, focus it
  go(path: string) {
    const m = this.ed.model, p = m.params[path], tone = toneOf(path) !== null;
    const pan = m.panels.find((x: any) => x.tone === undefined && x.sections.some((s: any) => s.params.includes(path)));
    const sec = pan?.sections.find((s: any) => s.params.includes(path));
    const tsec = tone ? m.panels.find((x: any) => x.tone === 0).sections.find((s: any) => s.params.includes(tonePath(path, 0))) : null;
    const tab = sec?.id === 'fx.mfx_control' || sec?.id === 'common.bend' ? 'controllers' : pan?.id || (tone ? 'tones' : p.union ? 'effects' : 'common'); // MFX control, pitch bend: Controllers tab
    const view = p.union?.[0] ?? VIEW[sec?.id];
    if (view) this.ed.effectView.set(view);
    const key = tsec ? TONE_HEAD[tsec.id] || tsec.title : p.union ? `effect:${p.union[0]}` : sec?.title;
    const xs = key ? expertState(key) : null;
    if (!p.simple && xs && !xs.open()) xs.toggle(); // opened and remembered, as a click on its button (app.js setSectionExpert)
    location.hash = tab;
    setTimeout(() => {
      const el = document.querySelector(p.control === 'text' ? 'input.name' : `ax-setting[data-path="${CSS.escape(path)}"]`) as HTMLElement | null; // the name: its field at the top
      if (!el) { this.ed.last.set(`"${labelOf(p)}" isn't shown in this sound.`); return; }
      el.scrollIntoView({ block: 'center' });
      ((el.matches('input') ? el : el.querySelector('input, mat-select')) as HTMLElement | null)?.focus({ preventScroll: true });
    }, 60);
  }
  private dialog = inject(MatDialog);
  store() { this.dialog.open(StoreDialog, { width: '620px', autoFocus: 'dialog' }); }
  async revert() {
    if (await confirmBox(this.dialog, 'Revert all changes?', `Puts every setting back to how "${this.ed.original.name()}" was when you loaded it, and sends that to the synth.`, 'Revert all')) this.ed.revertAll();
  }
  name(path: string) { const t = toneOf(path); return `${t === null ? '' : `Tone ${t + 1} · `}${labelOf(this.ed.model.params[path])}`; }
}
