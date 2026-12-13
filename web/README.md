# AX-Synth Editor (Angular, in progress)

The Angular + Angular Material rebuild of the web editor, built next to `../app` (still the product).
`npm start` serves it at http://localhost:4200; `npm run build` writes `dist/`.
`app/model.json` and the bundled font are copied in by `scripts/sync-assets.mjs` before both;
the patch model, SysEx (with its Temporary-only guard) and MIDI code are `../app/*.js`, imported unchanged.
