import { Component, HostListener, afterRenderEffect, computed, inject, signal } from '@angular/core';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatTabsModule } from '@angular/material/tabs';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Editor } from './editor.service';
import { Section } from './section';
import { Tones } from './tones';
import { Changes } from './changes';
import { Controllers } from './controllers';
import { Effects } from './effects';
import { MatSelectModule } from '@angular/material/select';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { confirmBox, slotGroups, StoreDialog } from './dialogs';
import { Patch, STAGE } from './core';
import { DomSanitizer } from '@angular/platform-browser';

type Tab = { id: string; title: string; short?: string; group: string }; // group: a CSS class (each group has its own look)
const TABS: Tab[] = [
  { id: 'common', title: 'Common', group: 'sound' }, { id: 'tones', title: 'Tones 1–4', group: 'sound' },
  { id: 'controllers', title: 'Controllers', group: 'sound' }, { id: 'effects', title: 'Effects', group: 'sound' },
  { id: 'tmt', title: 'TMT / Structure', short: 'TMT', group: 'advanced' }, { id: 'matrix', title: 'Matrix Control', short: 'Matrix', group: 'advanced' },
  { id: 'changes', title: 'Changes', group: 'tools' }, { id: 'system', title: 'System', group: 'tools' },
  { id: 'log', title: 'MIDI log', group: 'tools' }, { id: 'help', title: '?', group: 'help' },
];

// TMT and Matrix only with 'Show advanced tabs' (user 2026-12-14; remembered per browser); a jump or link to one turns it on
const ADV_KEY = 'axsynth.advtabs';
const isAdv = (id: string) => TABS.find((t) => t.id === id)?.group === 'advanced';
const tabOf = () => (TABS.some((t) => t.id === location.hash.slice(1)) ? location.hash.slice(1) : 'common'); // #store etc. aren't tabs

@Component({
  selector: 'app-root',
  imports: [MatSelectModule, MatDialogModule, MatToolbarModule, MatButtonModule, MatTabsModule, MatSlideToggleModule, MatTooltipModule, Section, Tones, Changes, Controllers, Effects],
  templateUrl: './app.html',
})
export class App {
  readonly ed = inject(Editor);
  readonly tabs = TABS;
  readonly advanced = signal((() => { try { return localStorage.getItem(ADV_KEY) === '1'; } catch { return false; } })());
  readonly shownTabs = computed(() => TABS.filter((t) => this.advanced() || t.group !== 'advanced'));
  setAdvanced(on: boolean) {
    this.advanced.set(on);
    try { localStorage.setItem(ADV_KEY, on ? '1' : '0'); } catch {}
    if (!on && isAdv(this.tab())) this.show('common');
  }
  readonly stage = STAGE;
  readonly tab = signal(tabOf());
  private dialog = inject(MatDialog);
  readonly slotGroups = slotGroups(this.ed.model);
  readonly slot = signal(0);
  copyLog() { navigator.clipboard.writeText(this.ed.logLines().join('\n')).catch((e) => this.ed.fail(e)); }
  tipOff(tip: string) { return this.ed.connected() ? tip : `${tip}\n\nConnect the synth first.`; }
  private ask(title: string, text: string, ok: string) { return confirmBox(this.dialog, title, text + this.ed.unsavedNote(), ok); }
  async read() { if (!this.ed.unsaved() || await this.ask("Read the synth's current sound?", 'This replaces what you see here with the sound playing on the synth.', 'Read')) this.ed.read(); }
  async load() {
    const f = this.ed.model.factory.find((x: any) => x.n === this.slot());
    if (await this.ask(`Load "${f.slot} ${f.name}"?`, "It replaces the sound you're editing and the synth starts playing it (the stored copy is only read, never changed).", 'Load')) this.ed.loadSlot(this.slot());
  }
  async newPatch() { if (await this.ask('Start from a blank sound (INIT)?', "Replaces the sound you're editing with a plain starting sound and sends it to the synth.", 'New sound')) this.ed.newPatch(); }
  // a refused or unchanged name: the field shows the stored name again
  rename(e: Event) { const box = e.target as HTMLInputElement; this.ed.rename(box.value); box.value = this.ed.patch.name(); }
  store() { this.dialog.open(StoreDialog, { width: '620px', autoFocus: 'dialog' }); }
  // "Start here" (public/help.html, copied from app/index.html by scripts/sync-assets.mjs; our own text)
  readonly helpHtml = signal<any>('');
  private san = inject(DomSanitizer);
  readonly dark = signal(document.documentElement.classList.contains('dark'));
  readonly name = computed(() => (this.ed.version(), this.ed.patch.name()));
  readonly panel = computed(() => this.ed.model.panels.find((p: any) => p.id === this.tab()));
  // sections of a generic panel (Matrix: the tone switches come after them, as tone columns)
  // Common as cards in two columns (user 2026-12-14): Play | Quick adjustments, then Portamento | Tuning; 'order' = the
  // one-column order below 1200 px. Pitch bend range is on the Controllers tab (Ribbon card), not here.
  readonly commonCols = [['common.play', 'common.portamento'], ['common.offset', 'common.voices']].map((col) =>
    col.map((id) => ({ ...this.ed.model.panels.find((p: any) => p.id === 'common').sections.find((s: any) => s.id === id),
      order: ['common.play', 'common.offset', 'common.portamento', 'common.voices'].indexOf(id) })));
  readonly sections = computed(() => {
    const pan = this.panel();
    if (!pan) return [];
    return pan.sections.filter((s: any) => s.params.length && !(pan.id === 'matrix' && s.params[0].startsWith('fm.pat.tone[')));
  });

  constructor() {
    addEventListener('scroll', () => this.hideHelp(), { passive: true, capture: true }); // any scroll, also inside a scroll box
    if (isAdv(this.tab())) this.advanced.set(true); // opened as #tmt / #matrix
    if (location.hash === '#store') queueMicrotask(() => this.store()); // shortcut (app.js)
    if (new URLSearchParams(location.search).has('selftest')) import('./selftest').then((t) => t.runSelftest(this.ed));
    fetch('help.html').then((r) => r.text()).then((t) => this.helpHtml.set(this.san.bypassSecurityTrustHtml(t)));
    // sticky Tones header sits under the page header, whatever its height
    queueMicrotask(() => { const h = document.querySelector('header'); if (h) new ResizeObserver(() => document.documentElement.style.setProperty('--hdr', `${h.offsetHeight}px`)).observe(h); });
  }
  // keyboard help (app.js #focushelp): a setting focused from the keyboard shows its explanation under (or over) its row
  readonly focusHelp = signal<{ text: string; left: number; top: number | null; bottom: number | null; rowTop: number } | null>(null);
  // a long help text that runs off the bottom goes above its row instead (measured once drawn, as app.js)
  private flipHelp = afterRenderEffect(() => {
    const h = this.focusHelp(), el = document.getElementById('focushelp');
    if (h && el && h.top !== null && el.getBoundingClientRect().bottom > innerHeight - 40) this.focusHelp.set({ ...h, top: null, bottom: innerHeight - h.rowTop + 6 });
  });
  @HostListener('window:focusin', ['$event']) onFocus(e: FocusEvent) {
    const t = e.target as Element, row = t.closest?.('ax-setting'), p = row && this.ed.model.params[row.getAttribute('data-path')!];
    if (!p?.help || !t.matches(':focus-visible') || t.matches('.qbtn')) { this.focusHelp.set(null); return; }
    const r = row!.getBoundingClientRect();
    this.focusHelp.set({ text: p.help, left: Math.max(8, Math.min(r.left, innerWidth - 420)), top: r.bottom + 6, bottom: null, rowTop: r.top });
  }
  @HostListener('window:focusout') hideHelp() { this.focusHelp.set(null); }
  @HostListener('window:hashchange') onHash() { this.tab.set(tabOf()); if (isAdv(this.tab())) this.advanced.set(true); }
  show(id: string) { this.tab.set(id); history.replaceState(null, '', `#${id}`); }
  toggleTheme() {
    this.dark.set(!this.dark());
    document.documentElement.classList.toggle('dark', this.dark());
    try { localStorage.setItem('axsynth.theme', this.dark() ? 'dark' : 'light'); } catch {}
  }
  async open(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    try {
      const bytes = new Uint8Array(await f.arrayBuffer()), p = Patch.fromA8e(this.ed.model, bytes);
      if (await this.ask(`Open "${f.name}"?`, `Replaces the sound you're editing with "${p.name()}" and sends it to the synth.`, 'Open')) this.ed.openA8e(bytes);
    } catch (err: any) { this.ed.status.set({ text: err.message, kind: 'err' }); }
    (e.target as HTMLInputElement).value = '';
  }
  save() {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(this.ed.saveA8e()), download: `${this.name().replace(/[^\w.-]+/g, '_') || 'patch'}.a8e` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  @HostListener('window:keydown', ['$event'])
  keys(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.target as HTMLElement).matches?.('input[type=text], input:not([type]), textarea') || document.querySelector('.cdk-overlay-pane')) return; // text fields keep their own undo
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); this.ed.undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); this.ed.redo(); }
  }
}
