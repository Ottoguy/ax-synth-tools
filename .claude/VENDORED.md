# Vendored Claude Code add-ons (project-local)

User decision 2026-12-08: graphify, impeccable and ponytail are installed **only in this
project**, nothing in the user's profile (`%USERPROFILE%`, `~/.claude`, `%APPDATA%`).
So they are copied in here instead of installed as Claude Code plugins (plugins are
cached in `~/.claude/plugins` even when enabled per project). Hooks are wired in
`.claude/settings.json`; each one exits quietly if its tool is missing.

| Add-on | Source (official repo) | Version / commit | License | Files here |
|---|---|---|---|---|
| graphify | github.com/Graphify-Labs/graphify, PyPI `graphifyy` | 0.9.128 | Apache-2.0 / MIT | `.claude/skills/graphify/`, `.claude/CLAUDE.md`, section in `/CLAUDE.md`; the program is in the project `.venv` |
| impeccable | github.com/pbakaus/impeccable (`plugin/`) | plugin 4.13.1, engine 0.1.35, commit f28c803 | Apache-2.0 | `.claude/skills/impeccable/` (+ `LICENSE`), `.claude/agents/impeccable-*.md` |
| ponytail | github.com/DietrichGebert/ponytail | 5.3.3, commit ebd8654 | MIT | `.claude/skills/ponytail*/`, `.claude/ponytail-hooks/` (+ `LICENSE`) |

## Where their state goes (all git-ignored)

- graphify: `graphify-out/` (the graph). The installer was run with HOME redirected to `tmp/`.
  Query logging is off by default (`GRAPHIFY_QUERY_LOG*`). `.graphifyignore` keeps `.claude/` out of the graph.
- impeccable: `.impeccable/home/` (engine hook sessions, cache, telemetry state), `.impeccable/*.cache.json`.
  Shareable impeccable files (`.impeccable/config.json`, `design.json`) may be committed.
  The engine binary sits in `.claude/skills/impeccable/scripts/bin/windows-x64/` (25 MB, git-ignored,
  SHA-256 checked against `engine-checksums.txt`). If it is missing, the launcher downloads it into `.impeccable/home/`.
- ponytail: `.ponytail/state` (mode flags; the hooks set `CLAUDE_CONFIG_DIR` to it) and `.ponytail/config`
  (`XDG_CONFIG_HOME`), both only for the hook processes. `.ponytail/state/.ponytail-statusline-nudged`
  suppresses its offer to install a status line in the user's settings.

## Local patches (re-apply after an update)

1. `.claude/skills/impeccable/scripts/impeccable` and `impeccable.cmd`: a few lines at the top set
   `HOME`, `USERPROFILE` and `IMPECCABLE_HOME` to `<project>/.impeccable/home` **for the engine process only**.
   Reason: the engine writes `~/.impeccable/hook-sessions` and ignores `IMPECCABLE_HOME` for that.
2. ponytail: only the Claude Code hook scripts (`hooks/*.js`, statusline scripts) and the 6 skills are copied.
   Its optional "band" (a UI module that writes a per-task stats board to `~/.config/ponytail`) is **not** installed.

## Not done

- No impeccable/ponytail telemetry settings were changed. Impeccable's telemetry is anonymous: which visual
  directions were shown or picked, plus a daily update check. To turn it off, add `"telemetry": false` to
  `.impeccable/config.json`. Ponytail sends nothing unless a webhook is configured.
- graphify git hooks (`graphify hook install`) are not installed. Refresh the graph with
  `.venv/Scripts/graphify update .` (local, no AI calls), or run `/graphify .` for the full build with docs.

## Updating

Clone the repo again, copy the same paths over the vendored ones, re-apply patch 1, and update the
versions above. graphify: `.venv/Scripts/python.exe -m pip install --no-cache-dir -U graphifyy`, then
re-run `graphify install --project` with `HOME`/`USERPROFILE` pointed at `tmp/home` and check `.claude/settings.json`.
The installer writes bare `graphify` hook commands; this project calls `.venv/Scripts/graphify.exe` instead.
