---
name: AX-Synth Web Editor
description: A browser sound editor for the Roland AX-Synth, drawn as a live type specimen on paper.
colors:
  foundry-orange: "#ff4f00"
  orange-ink: "#b03600"
  ink: "#0d0d0d"
  muted-ink: "#57564f"
  paper: "#fafaf8"
  white-field: "#ffffff"
  expert-tint: "#ebeae5"
  hairline: "#d8d8d6"
  edge: "#8a8984"
  idle-arrow: "#a9a8a2"
  ok-ink: "#1f6b3a"
  bad-ink: "#a32a1f"
typography:
  display:
    fontFamily: "Archivo, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "84px"
    fontWeight: 400
    fontVariation: "\"wght\" 200-900, follows the value"
    lineHeight: 0.95
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Archivo, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    letterSpacing: "-0.015em"
  title:
    fontFamily: "Archivo, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title-sm:
    fontFamily: "Archivo, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 650
  numeral:
    fontFamily: "Archivo, Segoe UI Variable Display, Segoe UI, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 450
    fontVariation: "\"wght\" 370-800, follows the value"
    lineHeight: 1
    fontFeature: "tnum"
  body:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  body-sm:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
  label:
    fontFamily: "Segoe UI Variable Text, Segoe UI, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "0.12em"
  mono:
    fontFamily: "ui-monospace, Cascadia Mono, Consolas, monospace"
    fontSize: "12px"
    lineHeight: 1.5
rounded:
  r: "2px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "20px"
components:
  button:
    backgroundColor: "{colors.white-field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "5px 14px"
    height: "32px"
  button-primary:
    backgroundColor: "{colors.foundry-orange}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "5px 14px"
    height: "32px"
  button-danger:
    backgroundColor: "{colors.bad-ink}"
    textColor: "{colors.white-field}"
    rounded: "{rounded.r}"
    padding: "7px 18px"
  button-disabled:
    backgroundColor: "{colors.expert-tint}"
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.r}"
  input:
    backgroundColor: "{colors.white-field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "5px 10px"
    height: "32px"
  setting-simple:
    backgroundColor: "{colors.white-field}"
    textColor: "{colors.ink}"
    rounded: "{rounded.r}"
    padding: "4px 8px 4px 12px"
    height: "38px"
  setting-expert:
    backgroundColor: "{colors.expert-tint}"
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.r}"
    padding: "4px 8px 4px 12px"
    height: "38px"
  tab:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    padding: "8px 12px 10px"
  tab-expert:
    backgroundColor: "{colors.expert-tint}"
    textColor: "{colors.muted-ink}"
    padding: "8px 12px 10px"
  status-pill-on:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.white-field}"
    rounded: "{rounded.pill}"
    padding: "4px 10px"
  readout:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.display}"
    rounded: "{rounded.r}"
    padding: "12px 16px 14px"
    width: "300px"
---

# Design System: AX-Synth Web Editor

## Overview

**Creative North Star: "The Live Specimen"**

The editor is a variable-font specimen sheet that happens to play a synthesizer. Every setting is a live axis: drag it and the hairline fills with orange, the numeral beside it gains weight, a poster-size readout shows the same value, and the keytar sounds different, all at once. The page is paper and ink by default, not a dark plugin panel; it reads like a printed parameter sheet in normal room light, next to an instrument.

**Optional dark theme** (user request 2026-12-09): a Dark/Light button swaps the colour tokens (`:root[data-theme="dark"]` at the end of style.css; choice kept in localStorage `axsynth.theme`). Light stays the default and the reference; dark keeps the same rules: one orange for live states, Simple raised on lighter fields with a border, Expert recessed on a tint.

Density is high and deliberate: about 1,840 parameters live in tabs, grids and four side-by-side tone columns, so the system stays quiet (hairlines, small tracked captions, system sans labels) and saves its voice for the value. One foundry orange owns everything that is live or changed; ink owns structure and the current selection; a warm grey tint marks Expert-only settings so Simple and Expert stay distinguishable in both modes (a binding product commitment).

The direction is the user-chosen "Live specimen" (variable-font-specimen challenger, 2026-12-08). It replaced the earlier beige and leaf-green look completely; nothing of that look belongs to this system.

**Key Characteristics:**
- Paper ground, ink structure, one orange for live state.
- Archivo variable for headings and numerals; numeral weight follows the value.
- White fields for Simple settings, warm grey tint for Expert settings.
- Hairline dividers and ink rules instead of boxes and shadows; 2px corners.
- A single signature: the poster-size live readout.

## Colors

A near-monochrome print palette with one hot foundry orange that means "live".

### Stage colours (user 2026-12-13)
One hue per stage of the signal path, so a colour always names a part of the sound: **Pitch** #3451c7 (wave and pitch, tone delay, pitch envelope, bend, portamento), **Filter** #23803f, **Amp** #6d43c9, **LFO** #0a7f93 (LFOs, step LFO), **Effects** #b02a7d (outputs and sends, the Effects tab). Dark theme: #8299ff, #5fca7e, #b493ff, #45c8d8, #f074c2. A section with a stage (`data-stage`, app.js `STAGE`) gets a 3 px rule and a 96 px wash in its hue, a hue square before its heading, its hue in slider fills and thumbs, a hue dot on its Jump-to button (filled in the hue when current) and, on the Tones tab, a **Shape** row: schematic live drawings of each tone's envelope (times in proportion to their values, dashed line = key released), filter response (textbook 2-pole curve for the type, cutoff and resonance) and LFO waveforms (the step pattern for STEP). The header's top edge carries all five as one gradient. **Header bands (user 2026-12-13):** row 1 (title, connection, name, Start from, Keep) is a dark indigo instrument panel (#15142a → #252244 → #1b2a40) in both themes, with scoped dark tokens; row 2 (tabs, sending) is a strip tinted through the pitch, amp and effects hues at about 10 %, and the current tab is a paper tab that opens into the page. The tab groups carry no captions (user 2026-12-13); each is its own segment: Sound on a light panel, Advanced on a grey panel, Tools outlined with a dashed line, "?" alone. Sections without a stage (Play, Voices, offsets, Matrix, TMT, Controllers, control switches) fill their sliders in ink (user 2026-12-13), so orange never marks a slider. Orange still means changed: the changed border and label stay orange everywhere. Never use a stage hue for decoration away from its stage.

### Primary
- **Foundry Orange** (#ff4f00): the live state. The readout's axis, the changed-setting border, the active tab underline, and the primary actions (Connect, Send whole sound + check, dialog OK). Ink text sits on it (about 6:1). Never used as text on paper.
- **Orange Ink** (#b03600): the orange when it has to be text: a changed setting's label, the "Now" column in Changes, routing warnings, the reset glyph, the warning triangle on a tab, the busy verify line, the text caret.

### Neutral
- **Ink** (#0d0d0d): all primary text, header and section rules, focus outline, the connected status pill, the selected diagram node, and the diagram's flowing arrows (the diagram's flow colour is ink by design).
- **Muted Ink** (#57564f): Expert setting labels, help text, captions, disabled text, "Before" values.
- **Paper** (#fafaf8): page ground, header, footer, dialogs, popovers, the readout.
- **White Field** (#ffffff): Simple settings, inputs and buttons, tone column heads, notes, the log.
- **Expert Tint** (#ebeae5): Expert-only settings and tabs, button pressed and disabled states, the disconnected status pill.
- **Hairline** (#d8d8d6): dividers, Simple setting borders, group separators in the header, Changes table rows.
- **Edge** (#8a8984): default control borders, the unfilled slider track, the hovered tab underline, scrollbar thumb.
- **Idle Arrow** (#a9a8a2): diagram arrows that carry no sound (drawn dotted at value 0).

### Semantic
- **OK Ink** (#1f6b3a): a successful read-back check, led by a drawn check mark.
- **Bad Ink** (#a32a1f): a failed check (led by a drawn cross), the error status pill, and the one destructive action (Store in slot).

### Named Rules
**The One Live Colour Rule.** Foundry orange marks only what is live or changed: a value's extent, a changed setting, the current target, the action that sends sound. If it is not live, it is ink or grey.

**The Simple-on-White Rule.** A Simple setting is a white field with a hairline border; an Expert setting is the warm grey tint with no border and a muted label. Never swap or merge the two; when a section shows its expert settings both are visible side by side and the difference must still read.

## Typography

**Display Font:** Archivo variable, 100-900 (self-hosted `fonts/archivo-latin-var.woff2`, OFL), with Segoe UI Variable Display, Segoe UI, system-ui
**Body Font:** Segoe UI Variable Text (with Segoe UI, system-ui)
**Label/Mono Font:** body font for tracked labels; ui-monospace / Cascadia Mono / Consolas for the MIDI log only

**Character:** A grotesque with a live weight axis carries headings and every number; the system sans stays out of the way for Roland's parameter names and plain-English help.

### Hierarchy
- **Display** (200-900, 84px, 0.95): only the live readout's value. Weight = 200 + 700 x the value's position in its range.
- **Headline** (700, 28px): Start-here page title.
- **Title** (650, 20px, 1.2): section headings and dialog headings; the app name in the header is 20px/700. Headings are sentence case (generated by `heading_case()` in the model build).
- **Title small** (650, 15-17px): section h3s, tone column heads (17px), the sound name field (600, 15px).
- **Numeral** (370-800, 15px, tabular): every setting's value. Weight = 370 + 430 x the value's position (the 370 floor keeps a 0 from looking disabled; critique 2026-12-13).
- **Body** (400, 14px, 1.45): labels and running text; help text 12.5px in muted ink, at most 100ch; Start-here page 15px/1.6 at 760px.
- **Label** (600, 12px, 0.12em, uppercase): header group captions (Start from, Keep), Jump-to caption, the Changes table head, the readout's setting name.

### Named Rules
**The Weight-Is-Value Rule.** Archivo's weight axis encodes the value: numerals and the readout get heavier as the value rises. Do not use weight on values for emphasis or state; it is data.

**The Caption-Names-Controls Rule.** Small tracked uppercase captions name a group of controls or a table column. They never sit above a heading as a decorative kicker.

## Layout

A sticky two-row header (paper, closed by a 1px ink rule): row one is connection, sound name, Start from, Keep, separated by hairline group dividers; row two is the grouped tabs and, right-aligned, live toggle, verify line and the orange Send. Content runs full width with a 20px gutter; each section opens with a 1px ink top rule (the first section omits it, the header rule already opens the page) and 14px/22px vertical padding. Settings sit in an auto-fill grid (minimum 290px columns, 6px row / 12px column gap); each setting is a four-track row: label, control, value, reset. The Tones tab is a 200px label column plus four equal tone columns under a sticky column header; the Controllers grid is two columns, max 960px. A fixed paper status bar closes the page: MIDI OUT/IN lights (8px dots, rule grey, orange for 90ms on activity), the last change and whether it was sent, undo/redo buttons (drawn undo arrow, mirrored for redo), the last change (undo names what came back), the send-and-check result, a one-line safety note (full text in its tooltip; ellipsized when narrow) and the Light/Dark button; content keeps 80px bottom padding above it.

Responsive: at 1100px or below (or under 820px tall) the tone header stays pinned but compact (no hint text, 34px heads), the tone label column is 150px and cell values size to their digits. Below 1600px the header's group captions (Name, Start from, Keep) hide like the tab captions, so the header keeps two rows down to about 1100px. The working range is 1280-1920px and it stays usable around 900px. Spacing rhythm is 4 / 8 / 12 / 20px with 6px and 10px used inside dense rows.

## Elevation & Depth

Flat. Depth is made by ink rules, hairlines and the white-versus-tint field difference, not by shadows. One shadow exists, and only on things that float above the page: the diagram value popover, dialogs and the live readout.

### Shadow Vocabulary
- **Pop** (`box-shadow: 0 10px 30px rgba(13,13,13,.16), 0 2px 6px rgba(13,13,13,.08)`): floating layers only (popover, dialog, readout). Dialog backdrop is ink at 35%.

### Named Rules
**The Only-Floats-Cast Rule.** A surface casts a shadow only if it floats over content. Cards, settings, tabs and buttons never do.

## Shapes

Nearly square: every field, button, panel, dialog and popover has a 2px corner. Round forms are reserved for things that are a point or a token: the slider thumb, the reset button and the popover close button are circles; status, tone ON/OFF and Jump-to buttons are full pills (999px); levels and sends are faders: a 4px axis instead of 2px. Lines are 1px (ink for structure, hairline for division, edge for control borders); the active tab is a 3px inset underline. Icons are drawn SVG masks in currentColor (undo arrow, warning triangle, send arrow, check, cross, select chevron), never font glyphs. The signal-path diagram's boxes follow the same 2px corner.

## Components

### Buttons
Plain and printed: white with an edge border, weight 600.
- **Shape:** 2px corners, min height 32px (30px in the header bar).
- **Default:** white field, ink text, edge border; hover turns the border ink; pressed fills with the tint.
- **Primary:** foundry orange fill and border, ink text (Connect, OK). Hover adds an ink border.
- **Send:** the primary style at weight 700 with a drawn up-arrow mask; larger (16px, 10px 22px) in the Changes send box.
- **Danger:** bad-ink fill, white text; only for the final Store in slot.
- **Disabled:** tint fill, muted text, hairline border, default cursor (Send, Store, Danger alike). Store in synth slot gets an ink border once enabled.
- **Focus:** 2px ink outline, 2px offset, plus a 5px orange halo (`0 0 0 5px rgba(255,79,0,.35)`), on every focusable control.

### Inputs / Fields
- **Style:** white field, 1px edge border, 2px corners, 32px min height. Selects drop the native arrow for a drawn ink chevron. Checkboxes use ink as the accent colour. The caret is orange ink.
- **Hover:** border turns ink.
- **Two-step picker:** a smaller category select (12.5px, 600, muted, on paper) above the item select.

### Navigation
- **Tabs:** plain words, weight 600, no box; hover shows a 3px edge underline, the active tab a 3px orange underline. Tabs without everyday settings (TMT, Matrix, System, MIDI log) sit on the tint in muted ink. Tabs are grouped under tracked captions (Sound, Advanced, Tools); the help tab is a bold "?". A tab with a routing problem carries the drawn warning triangle in orange ink.
- **Show expert settings (user 2026-12-12):** each section with expert settings has a small button under its description, "Show expert settings (n)" on the tint, "Hide expert settings" plain when open. It replaced the global Simple/Expert switch; every tab is always visible, and a section with only expert settings (TMT, Matrix) shows its heading, description and the button.
- **Jump-to bar:** pill buttons with hairline borders; the current target is filled in ink (critique 2026-12-13: orange stays for live and changed).

### Setting row (signature control)
- **Simple:** white field, hairline border, ink label. **Expert:** tint, no border, muted label. Schema-only members are italic.
- **Slider:** a 2px hairline axis filled orange from its zero to the value (the left end, or the middle for bipolar settings such as pan, tune and offsets, so a setting at 0 shows no orange); long numeric value lists (pan, ±dB, note names) are sliders too, with the label as value; a 14px orange thumb ringed in 1.5px ink that grows 1.25x on hover and drag.
- **Value:** Archivo numeral, right-aligned, weight following the value (for bipolar settings, the distance from 0). Click it to type a value (an inline field in the same slot).
- **Labels:** Roland's ALL-CAPS names in sentence case (acronyms such as MFX, TVF, LFO stay); the exact name is in the tooltip.
- **Tone columns:** a switched-off tone's cells fade to 60% and come back on hover or focus.
- **Changed:** orange border, label bold in orange ink, and a circular reset button (orange ring, drawn undo arrow) that fills orange on hover. The reset slot is always reserved so rows do not jump.
- **Level/send settings:** a fader: the axis is 4px instead of 2px.
- **Play group (Common):** the six settings reached for most (Level, Pan, Octave shift, Mono/poly, Legato, Legato retrigger) come first in larger rows (58px, 15px labels, 24px numerals, longer axes); the rest of PATCH COMMON follows as "Tuning and voices".
- **Help "?" (user 2026-12-12):** a drawn question-mark icon (muted, ink on hover/open) after each setting's name, one per row on the Tones tab. It opens one help panel at a time (paper, 1px ink border, 2px corners, popover shadow, max 460px wide, scrolls): the plain name as heading with Roland's name below it in small caps, the explanation, the manual page in muted small type, then, only where the knowledge base has more, sections separated by hairlines: the values, Roland's concept text, sound-design tips (explanation, then "On the AX-Synth: …" in semibold) and Synth Secrets examples, with a muted note on where the advice comes from. Esc, the close button or a click outside closes it; focus returns to the "?".
- **Tab row:** below 1600px the group captions (SOUND/ADVANCED/TOOLS) give way to thin dividers and tighter tabs; below 1000px the tabs take their own full-width row. The row scrolls sideways rather than wrapping, and the active tab scrolls into view.
- **Plain names:** Tones sections are headed in plain words ("Filter", "Amp envelope") with Roland's title after them in small muted type; the patch-wide offsets read Filter cutoff, Resonance, Attack, Release, Touch response; list items drop Roland's number prefixes except wave and MFX numbers (Roland's lists use them).

### Live readout (signature)
A paper card (300px, ink border, pop shadow) fixed bottom-right that appears while a setting is dragged: the setting name as a tracked caption (with "Tone N" prefix), the value at 84px Archivo with weight tracking the value, and a 2px axis filled orange to the value. It fades in over 180ms, rises 8px, and fades out 1.6s after the last change. When the control being changed sits under its spot, it moves to the left and docks just above that control's row (below it if there is no room above), so it never covers the control. It hides on a tab change and is hidden from assistive tech (the control carries the value).

### Tone columns
Column heads are white cards (min 48px, 17px Archivo, hairline border, ink on hover) with an ON/OFF pill (ink when on, white when off). Selected columns for "edit together" get a 2px ink border on the head and a 1px dashed ink outline on their cells: orange stays reserved for changed settings (critique 2026-12-13).
The label column is a white field closed by a 1px ink rule; tone columns 2 and 4 sit on a faint band (--stripe, 4%) that runs through each section, lighter than the Expert tint so Expert cells stay distinguishable (user 2026-12-12, critique 2026-12-13). LFO 1 and LFO 2 are two subcolumns inside each tone column.

### Signal-path diagram
White node boxes (2px corners) with an edge stroke (ink when active, half opacity when off; the node whose settings are shown gets a 3px orange frame, never a fill, so selection never reads as "on"). A one-line legend under the diagram explains the arrows (drawn line samples). Arrows carrying sound are ink, solid, 1.2 + 5.3 x value/127 wide; arrows at 0 are idle grey and dotted. Editable values are underlined and turn orange ink on hover.

### Changes table
Full-width rows with hairline separators under a sticky ink head (tracked white captions). Before is muted, Now is bold orange ink.

### Dialogs and popover
Paper, 1px ink border, 2px corners, pop shadow, 22px 26px padding, right-aligned buttons. Warnings inside are orange-ink text in an orange-bordered box, the drawn triangle sitting in the box's left padding (34px) so the text keeps block layout.

## Do's and Don'ts

### Do:
- **Do** use foundry orange (#ff4f00) only for live or changed state and the actions that send sound; use orange ink (#b03600) whenever orange must be text.
- **Do** put Simple settings on white with a hairline border and Expert settings on the warm tint (#ebeae5) with a muted label.
- **Do** let numeral weight follow the value (370-800 in rows, 200-900 in the readout) and keep numerals tabular.
- **Do** open sections with a 1px ink rule and an Archivo sentence-case heading.
- **Do** draw icons, including status marks (check, cross, warning), as SVG masks in currentColor.
- **Do** keep corners at 2px, except points and tokens (circles, pills).
- **Do** give every focusable control the ink outline plus orange halo.

### Don't:
- **Don't** turn the editor into a dark plugin panel; it is paper and ink (the optional dark theme keeps the same structure, only the tokens change).
- **Don't** bring back the old beige and leaf-green look, or any second accent colour.
- **Don't** put orange text on paper at #ff4f00; it fails contrast.
- **Don't** add shadows to anything that does not float over content.
- **Don't** use weight on values for emphasis; weight is the value.
- **Don't** use tracked uppercase captions as kickers above headings.
- **Don't** use font glyphs or emoji as icons.
