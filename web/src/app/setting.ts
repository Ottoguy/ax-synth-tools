import { Component, ElementRef, afterRenderEffect, computed, inject, input, signal } from '@angular/core';
import { MatSliderModule } from '@angular/material/slider';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonModule } from '@angular/material/button';
import { Editor } from './editor.service';
import { choiceList, isAssign, pickerGroups, isSelect, labelOf, centre, effectKindOf, parseTyped, axisFrac, idleReason } from './core';
import { MatDialog } from '@angular/material/dialog';
import { confirmBox } from './dialogs';
import { openHelp } from './help';

// One setting: name (unless bare, i.e. a tone-column cell), a Material select or slider,
// its shown value, and a reset button while it differs from the last Read / Load / Open / New.
@Component({
  selector: 'ax-setting',
  imports: [MatSliderModule, MatSelectModule, MatTooltipModule, MatButtonModule],
  host: { class: 'setting', '[attr.data-path]': 'path()', '[class.changed]': 'changed()', '[class.simple]': 'p().simple', '[class.bare]': 'bare()', '[class.wide]': 'select()', '[attr.data-idle]': 'idle() || null' },
  template: `
    @if (!bare()) { <span class="name"><span>{{ label() }}</span><button class="qbtn" [matTooltip]="tip()" matTooltipClass="ax-tip" (click)="help($event)" [attr.aria-label]="'Help: ' + label()">?</button></span> }
    @if (twoStep()) {
      <!-- MFX type and waves in two steps (user 2026-12-14): the category first (sends nothing), then the item in it -->
      <div class="two">
        <mat-select [panelWidth]="null" [disabled]="off()" [value]="cat()" (selectionChange)="chooseCat($event.value, sel2)" [attr.aria-label]="label() + ' category'" panelClass="ax-panel">
          @for (g of groups(); track g.name) { <mat-option [value]="g.name">{{ g.name }}@if (!through(g)) { ({{ g.items.length }})}</mat-option> }
        </mat-select>
        <mat-select #sel2 [panelWidth]="null" [disabled]="off() || through(catGroup())" [value]="value()" [placeholder]="p().control === 'wave' ? 'Choose a wave…' : 'Choose a type…'" (selectionChange)="pick($event.value, sel2)" [attr.aria-label]="label()" panelClass="ax-panel">
          @for (o of catItems(); track o[0]) { <mat-option [value]="o[0]">{{ o[1] }}</mat-option> }
        </mat-select>
      </div>
    } @else if (select()) {
      <mat-select #sel [value]="value()" (selectionChange)="pick($event.value, sel)" [attr.aria-label]="label()" panelClass="ax-panel">
        @for (o of plain(); track o[0]) { <mat-option [value]="o[0]">{{ o[1] }}</mat-option> }
        @for (grp of extra(); track grp.name) {
          <mat-optgroup [label]="grp.name">@for (o of grp.items; track o[0]) { <mat-option [value]="o[0]">{{ o[1] }}</mat-option> }</mat-optgroup>
        }
      </mat-select>
    } @else {
      @if (bare()) {
        <!-- tone cells: a plain range input (user 2026-12-13); ~290 Material sliders made the Tones tab take 1.1 s to open -->
        <input type="range" class="range" [min]="p().range[0]" [max]="p().range[1]" step="1" [value]="value()" [class.bipolar]="mid() !== null"
               [style.--m]="midPct() / 100" [style.--v]="valPct() / 100" (input)="drag($event)" [attr.aria-label]="label()"
               (dblclick)="setv(p().default)" (wheel)="wheel($event)" />
      } @else {
      <mat-slider [min]="p().range[0]" [max]="p().range[1]" step="1" [class.bipolar]="mid() !== null" [style.--mid.%]="midPct()" [style.--val.%]="valPct()">
        <input matSliderThumb [value]="value()" (input)="drag($event)" [attr.aria-label]="label()"
               (dblclick)="setv(p().default)" (wheel)="wheel($event)" />
      </mat-slider>
      }
      @if (typing()) {
        <input class="typein" #box [value]="shown()" spellcheck="false" [attr.aria-label]="'Type a value for ' + label()"
               (keydown)="typeKey($event, box.value)" (blur)="typed(box.value, false)" />
      } @else {
        <output [style.--w]="weight()" tabindex="0" role="button" [attr.aria-label]="label() + ': click to type a value'"
                [title]="typeTip()" (click)="typing.set(true)" (keydown.enter)="typing.set(true)" (keydown.space)="$event.preventDefault(); typing.set(true)">{{ shown() }}</output>
      }
    }
    @if (changed()) {
      <button mat-icon-button class="reset" (click)="ed.reset(path())" [attr.aria-label]="'Reset ' + label()" matTooltip="Back to the value before your change">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6"/><path d="M3.5 15a9 9 0 1 0 2.1-9.4L3 10"/></svg>
      </button>
    } @else { <span class="reset"></span> }`,
})
export class Setting {
  readonly ed = inject(Editor);
  readonly path = input.required<string>();
  readonly bare = input(false);
  readonly off = input(false);                            // greyed out (Wave R while 'Same as L' is ticked)
  readonly name = input<string>('');                     // a different on-screen name (Controllers: "Target 1")
  readonly list = input<(() => any[]) | null>(null);      // a different value list; a 3rd item names an option group
  readonly p = computed(() => this.ed.model.params[this.path()]);
  readonly label = computed(() => this.name() || labelOf(this.p()));
  // a list shows its values itself: its tooltip leaves out the 'Values: …' sentence (the '?' panel keeps it)
  readonly tip = computed(() => `${this.p().label}\n\n${this.select() ? this.p().help.replace(/\s*Values?:[^]*$/, '') : this.p().help}`);
  readonly select = computed(() => isSelect(this.p(), this.path()));
  readonly value = computed(() => this.ed.get(this.path()));
  readonly changed = computed(() => this.ed.changed(this.path()));
  readonly idle = computed(() => idleReason((q) => this.ed.get(q), this.path())); // faded, with the reason under it
  readonly shown = computed(() => this.ed.shown(this.path(), this.value()));
  readonly mid = computed(() => centre(this.p()));
  readonly valPct = computed(() => { const [lo, hi] = this.p().range; return ((this.value() - lo) / (hi - lo)) * 100; });
  readonly midPct = computed(() => { const m = this.mid(), [lo, hi] = this.p().range; return m === null ? 0 : ((m - lo) / (hi - lo)) * 100; });
  // numerals' weight follows the value (the current design's signature, kept)
  readonly weight = computed(() => String(Math.round(370 + 430 * axisFrac(this.p(), this.value())))); // 370 floor: a 0 must not look disabled
  // only the MFX assign lists (and Controllers' target lists) depend on the patch; the rest are fixed
  readonly choices = computed(() => { if (this.list() || isAssign(this.path())) this.ed.version(); return this.list()?.() ?? choiceList(this.ed.model, this.ed.patch, this.path()); });
  readonly plain = computed(() => this.choices().filter((o: any) => !o[2]));
  readonly extra = computed(() => { const g = this.choices().filter((o: any) => o[2]); return g.length ? [{ name: g[0][2], items: g }] : []; });
  readonly groups = computed(() => {
    const g = pickerGroups(this.ed.model, this.path());
    if (!g) return null;
    const text = new Map(this.choices());
    const out = g.items.map((x: any) => ({ name: x.name, items: x.values.map((v: number) => [v, text.get(v) ?? String(v)]) }));
    const v = this.value();
    if (!g.items.some((x: any) => x.values.includes(v))) out.unshift({ name: '', items: [[v, text.get(v) ?? String(v)]] }); // e.g. OFF
    return out;
  });
  // MFX type and waves: category, then item; the chosen category holds only until the value changes (a pick, undo, Load…)
  readonly twoStep = computed(() => pickerGroups(this.ed.model, this.path()) !== null);
  readonly catSel = signal<{ v: number; name: string } | null>(null);
  readonly cat = computed(() => { const s = this.catSel(), v = this.value(); return s && s.v === v ? s.name : this.groups()?.find((g: any) => g.items.some((o: any) => o[0] === v))?.name ?? ''; });
  readonly catGroup = computed(() => this.groups()?.find((g: any) => g.name === this.cat()));
  readonly catItems = computed(() => this.catGroup()?.items ?? []);
  through(g: any) { return g?.items.length === 1 && g.items[0][0] === 0; } // 'No effect (THROUGH)' / 'OFF (no wave)': nothing to choose
  // a category change sends nothing, except 'No effect' / wave OFF, its one item
  chooseCat(name: string, sel: { value: any }) {
    const g = this.groups()?.find((x: any) => x.name === name);
    if (this.through(g)) { if (this.value() !== 0) this.pick(0, sel); } else this.catSel.set({ v: this.value(), name });
  }
  private dialog = inject(MatDialog);
  // a chorus or reverb type change replaces that unit's settings: ask first (MFX: no question, user 2026-09-29; undo is enough)
  async pick(v: number, sel: { value: any }) {
    const kind = this.p().control === 'effectType' ? effectKindOf(this.ed.model, this.path()) : null;
    if (kind && kind !== 'mfx' && !(await confirmBox(this.dialog, `Change the ${kind} type?`,
      `The new type starts from its default settings; the current ${kind} settings are replaced. (You can undo it with the reset arrow next to the type.)`, 'Change type'))) {
      sel.value = this.value(); // put the list back
      return;
    }
    this.ed.set(this.path(), v);
    const list = this.choices(), i = list.findIndex((o: any) => o[0] === v); // the readout for list choices too (app.js)
    this.ed.showReadout(this.path(), v, this.host.nativeElement, list.length > 1 ? i / (list.length - 1) : 1);
  }
  help(ev: Event) { openHelp(this.dialog, ev, { path: this.path() }); }
  drag(e: Event) { this.setv(Number((e.target as HTMLInputElement).value)); }
  // DAW habits (as app.js): double-click = default; wheel on the focused slider = one step (Shift: ten);
  // Shift+drag = fine steps; click the number to type a value
  setv(v: number) {
    const [lo, hi] = this.p().range;
    v = Math.max(lo, Math.min(hi, v));
    if (v === this.value()) return;
    this.ed.set(this.path(), v);
    this.ed.showReadout(this.path(), v, this.host.nativeElement);
  }
  wheel(e: WheelEvent) {
    if (document.activeElement !== e.target) return; // a wheel over the page keeps scrolling
    e.preventDefault();
    this.setv(this.value() + Math.sign(-(e.deltaY || e.deltaX)) * (e.shiftKey ? 10 : 1)); // Shift+wheel arrives as deltaX
  }
  private host = inject(ElementRef);
  // capture phase on the host: Material's slider must never see a Shift press, or its thumb stops following [value]
  private fineListener = this.host.nativeElement.addEventListener('pointerdown', (e: PointerEvent) => this.fine(e), true);
  fine(e: PointerEvent) {
    if (!e.shiftKey || e.button !== 0 || !(e.target as Element).closest('mat-slider, input[type=range]')) return;
    e.preventDefault(); e.stopPropagation();
    (e.target as HTMLElement).focus();
    const x0 = e.clientX, v0 = this.value(), stop = new AbortController();
    addEventListener('pointermove', (m) => this.setv(v0 + Math.round((m.clientX - x0) / 8)), { signal: stop.signal });
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => stop.abort(), { signal: stop.signal });
  }
  readonly typing = signal(false);
  readonly typeTip = computed(() => `Click to type a value${this.p().enum ? ` (as shown, e.g. ${this.p().enum[0]})` : ''}. Enter sets it, Esc cancels.`);
  private focusBox = afterRenderEffect(() => { if (this.typing()) { const b = this.host.nativeElement.querySelector('input.typein'); b?.focus(); b?.select(); } });
  typeKey(e: KeyboardEvent, text: string) {
    e.stopPropagation();
    if (e.key === 'Enter') this.typed(text, true);
    else if (e.key === 'Escape') { this.typing.set(false); this.refocus(); }
  }
  typed(text: string, refocus: boolean) {
    if (!this.typing()) return;
    this.typing.set(false);
    const top = this.p().range?.[1];
    const v = /^\s*max\s*$/i.test(text) && this.ed.shown(this.path(), top) === 'MAX' ? top : parseTyped(this.p(), text, this.ed.model.waves);
    if (v !== null) this.setv(v);
    else if (text.trim() && text.trim() !== this.shown()) this.ed.last.set(`Couldn't read "${text.trim()}" as a value for ${this.label()}: nothing changed.`);
    if (refocus) this.refocus();
  }
  private refocus() { setTimeout(() => this.host.nativeElement.querySelector('output')?.focus()); }
}
