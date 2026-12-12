# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Owners of a Roland AX-Synth keytar (2009), in general: players who are often only moderately skilled with synthesizers and editing software. Typical scene (user, 2026-12-08): at home at a desk or table, a laptop or PC screen next to them, the keytar strapped on or on the desk, playing between edits; normal room light; sessions of 15–60 minutes. Their job: take a sound (one of the 256 stored sounds, a file, or a blank one), shape it by ear, and keep it (a file, or a memory slot in the synth).

## Product Purpose

A browser-based sound editor for the AX-Synth that replaces Roland's discontinued Windows-only editor. It talks to the keytar over USB via Web MIDI: every edit is heard immediately on the synth, the whole sound can be sent and checked by reading it back, and sounds can be stored in the synth's memory. Success: a player changes a sound confidently, understands what each change does, can always undo, and never loses a stored sound by accident.

## Positioning

It exposes every parameter of Roland's own editor (decoded from Roland's data files and verified against the hardware), yet leads with the settings that matter (each section can show its expert settings), explains each setting in plain words, shows the effect routing as a live signal-path diagram, and makes every edit reversible. Free, open source, runs without installation (online or as a small download).

## Operating Context

- Edge or Chrome on Windows (also Mac/Linux); a USB cable to the keytar; the synth's own panel has only a 3-character display, so the editor is the only place to see names and values.
- Edits go to the synth's working copy (volatile); "Store in synth slot" is the only action that overwrites a stored sound, with a backup download and confirmation.
- The player alternates between the screen and playing the instrument; changes are judged by ear.

## Capabilities and Constraints

- Static web app, vanilla JavaScript ES modules, no build step, no dependencies, no network calls beyond loading the page; works offline from the download zip (Windows launcher, Python launcher).
- About 1,840 parameters generated from Roland's data (model.json); labels and help texts come from Roland's manuals.
- Existing structure decided by the user (2026-12-08): 2-row header; tabs grouped Sound (Common, Tones 1–4, Controllers, Effects) / Advanced (TMT, Matrix) / Tools (Changes, System, MIDI log) plus a "?" Start-here page; four tones shown side by side in columns with "edit together"; a Tones "Jump to" bar; an Effects signal-path diagram with clickable values; everyday settings first, a Show expert settings button per section.
- Safety behaviour is fixed: confirmations for destructive actions, backup before storing, read-back verification.

## Brand Commitments

- Name: "AX-Synth Web Editor"; not affiliated with Roland (stated in the README).
- Simple and Expert settings must stay clearly distinguishable when a section shows both (user 2026-12-08: the idea is binding, the earlier beige/leaf-green colours are not).
- Voice: plain, friendly English for non-experts; Roland's parameter names kept as labels, explained in tooltips/help.

## Evidence on Hand

- The working editor (app/), its user guide (app/README.md) and in-app help; Roland's parameter and effect explanations (knowledge/).
- No testimonials, user counts or press exist; none may be invented.

## Product Principles

1. Easy usability for moderately skilled players comes first; every parameter stays reachable for experts.
2. Hear it, see it, undo it: every change is audible at once, visible in context, and reversible.
3. Never risk a stored sound: anything permanent is explicit, confirmed and backed up.
4. Roland's facts, plain words: labels and values match Roland's sources; explanations are in everyday language.

## Accessibility & Inclusion

WCAG AA contrast for text and focus indicators; full keyboard access; works at laptop widths (about 1280–1920 px) and stays usable around 900 px.
