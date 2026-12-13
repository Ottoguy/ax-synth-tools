"""Web editor (app/): its JavaScript codec must produce exactly the bytes of
the Python library, which the other tests tie to Roland's own bytes
(exports, live edits, synth replies). Runs app modules in Node; skipped if
Node isn't installed. No MIDI involved."""
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "research" / "tools")]

from axsynth import sysex  # noqa: E402
from axsynth.schema import Schema, addr_to_int, encode_value  # noqa: E402

S = Schema.load()
P = {p.path: p for p in S.parameters("fm")}
MODEL = json.loads((ROOT / "app/model.json").read_text(encoding="utf-8"))
NODE = shutil.which("node")
BACKUP = ROOT / "captures/backup/ax-synth-backup-2026-09-26.mid"
hexs = lambda b: bytes(b).hex(" ").upper()  # noqa: E731


class WebModel(unittest.TestCase):
    def test_model_is_current(self):
        import build_web_model
        self.assertEqual(json.loads(json.dumps(build_web_model.build(), separators=(",", ":"))), MODEL)

    def test_every_patch_value_is_in_the_model(self):
        expected = {p for p, prm in P.items() if p.startswith("fm.pat.")
                    and (prm.structure, prm.name) not in S.unreachable}
        self.assertEqual(set(MODEL["params"]), expected)

    def test_every_visible_value_has_a_control_and_label(self):
        placed = {p for pan in MODEL["panels"] for s in pan["sections"] for p in s["params"]}
        members = {p for k in MODEL["effects"].values() for t in k["types"] for p in t["params"]}
        for path, e in MODEL["params"].items():
            if e["hidden"]:
                continue
            self.assertTrue(e["label"], path)
            self.assertTrue(path in placed or path in members, path)

    def test_help_panels(self):
        """'?' help (user 2026-12-12): per KB id, Roland concepts [D], sound-design tips and
        Synth Secrets examples; a simple setting has nothing beyond its explanation."""
        ex = MODEL["explain"]
        self.assertLessEqual({p["kb"] for p in MODEL["params"].values() if p.get("kb")}, set(ex["kb"]))
        fxm = ex["kb"]["tone.fxm_depth"]
        self.assertIn("wave.fxm", fxm["concepts"])
        self.assertIn("fm.fxm_explained", [t[0] for t in fxm["tips"]])
        self.assertTrue(fxm["examples"])
        lvl = ex["kb"]["common.level"]
        self.assertEqual((lvl["concepts"], lvl["tips"], lvl["examples"]), ([], [], []))
        for v in ex["kb"].values():
            for c in v["concepts"]:
                self.assertIn(c, ex["concepts"])
            for pid, _ in v["tips"]:
                self.assertIn(pid, ex["principles"])
            for part, text in v["examples"]:
                self.assertNotRegex(text, r"\bSS\d+|Synth Secrets")   # no article references in the help (user 2026-12-12)
                self.assertNotIn("`", text)            # KB ids replaced by on-screen labels
                self.assertNotRegex(text, r"\[(I|F|D|3P)\b")   # evidence tags dropped

    def test_help_examples_read_alone(self):
        """'?' help examples (user 2026-12-12) are shown on their own, so each must make
        sense alone: no research pointers (knowledge.md, *.toml) or KB/concept/principle
        ids such as '(structure.ring_modulator)', no bullet that ends in ':' (its sub-bullets
        are dropped), and no two different settings rendered as the same on-screen label
        side by side ('Time Keyfollow, Time Keyfollow, Time Keyfollow' from digest 07)."""
        kb = json.loads((ROOT / "knowledge" / "knowledge.json").read_text(encoding="utf-8"))
        ids = ({c["id"] for c in kb["concepts"]} | {p["id"] for p in kb["params"]}
               | {p["id"] for p in kb["sound_design"]["principles"]})
        bad = set()
        for v in MODEL["explain"]["kb"].values():
            for part, text in v["examples"]:
                if (re.search(r"knowledge\.md|\.toml\b", text) or text.rstrip().endswith(":")
                        or any(re.search(r"(?<![\w.])" + re.escape(i) + r"(?!\w)", text) for i in ids)
                        or re.search(r"\b([A-Z][A-Za-z0-9 ]{3,}?)( \+)?(, |/| and )\1(?= \+|[,.)]| and| \(|$)", text)):
                    bad.add(f"part {part}: {text[:70]}")
        self.maxDiff = None
        self.assertEqual(sorted(bad), [])

    def test_fixed_and_ignored_values_are_hidden(self):
        """Not shown (user 2026-12-12), still stored and sent unchanged: Wave Group Type/ID (MI p.13 [D];
        every switched-on tone in the user's backup uses INT / 23 [F]) and the MFX/chorus/reverb output
        assigns (one real value 'A', ignored on reception per the MIDI Implementation [D])."""
        hidden = {k for k, p in MODEL["params"].items() if p["hidden"] and p.get("kb")}
        self.assertEqual(hidden, {f"fm.pat.tone[{t}].{n}" for t in range(4) for n in ("waveGroupID", "waveGroupType")}
                         | {"fm.pat.mfx.mfxOutputAssign", "fm.pat.cho.chorusOutputAssign", "fm.pat.rev.reverbOutputAssign"})
        placed = {p for pan in MODEL["panels"] for s in pan["sections"] for p in s["params"]}
        self.assertFalse(hidden & placed)
        gt = MODEL["params"]["fm.pat.tone[0].waveGroupType"]
        self.assertEqual((gt["enum"], gt["default"]), (["---", "INT", "---", "---"], 1))
        self.assertEqual(MODEL["params"]["fm.pat.tone[0].waveGroupID"]["default"], 23)

    def test_every_section_param_is_placed_once(self):
        """No panel section repeats a setting placed elsewhere (common.play/voices are
        split from one KB group, fx.mfx_control is re-ordered: neither may drop or duplicate)."""
        placed = [p for pan in MODEL["panels"] for s in pan["sections"] for p in s["params"]]
        self.assertEqual(len(placed), len(set(placed)))

    def test_fold_parens(self):
        """On-screen labels fold a parenthesis that only repeats, abbreviates or spells
        out the label; one that adds information stays. Inputs are Editor-manual labels
        (knowledge/patch.toml, e.g. 'RCV HOLD-1 (Receive Hold-1)', 'BOOSTER (TONE 1 & 2)')."""
        from build_web_model import fold_parens
        for label, short in [
                ("MFX CHORUS SEND LEVEL (CHO)", "MFX CHORUS SEND LEVEL"),     # abbreviation of a word
                ("RCV HOLD-1 (Receive Hold-1)", "Receive Hold-1"),            # the parenthesis spells it out
                ("VEL SENS (Cutoff Velocity Sens)", "Cutoff Velocity Sens"),  # ... and adds a word
                ("OUTPUT ASSIGN (PATCH OUTPUT ASSIGN)", "PATCH OUTPUT ASSIGN"),
                ("LEGATO SW (Switch)", "LEGATO Switch"),                      # expands the last word
                ("TONE SWITCH (SW) 3", "TONE SWITCH 3"),                      # array index kept
                ("T1–T4 (Time 1–4) 2", "Time 2"),                             # range -> index
                ("L0–L4 (Level 0–4) 0", "Level 0"),
                ("RATE (RATE VALUE) 1", "RATE VALUE 1"),
                ("DELAY KEYFOLLOW (Delay Time Keyfollow) 2", "Delay Time Keyfollow 2"),
                # adds information: kept as it is
                ("BOOSTER (TONE 1 & 2)", "BOOSTER (TONE 1 & 2)"),
                ("WAVE NUMBER L (Mono)", "WAVE NUMBER L (Mono)"),
                ("MFX OUTPUT LEVEL (SEND LEVEL OUT)", "MFX OUTPUT LEVEL (SEND LEVEL OUT)"),
                ("SEND LEVEL OUT (Output Level / TONE OUTPUT LEVEL)", "SEND LEVEL OUT (Output Level / TONE OUTPUT LEVEL)"),
                ("TONE 1–4 (Tone Switch 1–4) 1-1", "TONE 1–4 (Tone Switch 1–4) 1-1"),  # not a plain index
                ("CUTOFF", "CUTOFF")]:
            self.assertEqual(fold_parens(label), short, label)

    def test_generated_short_labels(self):
        """The model's `short` names: folded parentheses (examples from the Editor-manual
        labels in knowledge/patch.toml), matrix tone switches named by control and
        destination (KB matrix.tone_switch note [I]), and no two different settings of
        one section end up with the same on-screen name."""
        P2 = MODEL["params"]
        short = lambda p: P2[p].get("short", P2[p]["label"])
        self.assertEqual(short("fm.pat.common.legatoSwitch"), "LEGATO Switch")
        self.assertEqual(short("fm.pat.tone[0].toneReceiveHold-1"), "Receive Hold-1")
        self.assertEqual(short("fm.pat.tone[2].tvfEnvTime3"), "Time 3 (decay)")   # ADSR names, Editor manual p.7 (user 2026-12-12)
        self.assertEqual(short("fm.pat.tone[2].tvfEnvTime2"), "Time 2")
        self.assertEqual(short("fm.pat.tone[0].tvfCutoffVelocitySens"), "Cutoff Velocity Sens")
        self.assertEqual(short("fm.pat.tone[0].tvfEnvVelocitySens"), "Velocity Sens")
        self.assertEqual(short("fm.pat.tone[1].toneControl2Switch3"), "Matrix control 2 · destination 3")
        self.assertEqual(short("fm.pat.tmt.booster12"), "BOOSTER (TONE 1 & 2)")   # the tone pair stays
        for pan in MODEL["panels"]:
            for s in pan["sections"]:
                names = {}
                for p in s["params"]:
                    names.setdefault(short(p), set()).add(P2[p]["label"])
                self.assertFalse({n: l for n, l in names.items() if len(l) > 1}, s["id"])

    def test_common_and_mfx_control_layout(self):
        """Common tab: 'Play' (the PLAY settings, larger rows) then 'Tuning and voices'
        (the rest of the KB 'common' group), offsets as 'Quick adjustments (all tones)';
        MFX control one row per control (source, destination, sens); user 2026-12-11."""
        import build_web_model
        common = next(pan for pan in MODEL["panels"] if pan["id"] == "common")
        self.assertEqual([s["id"] for s in common["sections"]],
                         ["common.play", "common.voices", "common.bend", "common.offset", "common.portamento"])
        play, voices = common["sections"][0]["params"], common["sections"][1]["params"]
        self.assertEqual(play, build_web_model.PLAY)
        self.assertTrue({"fm.pat.common.patchCoarseTune", "fm.pat.common.analogFeel"} <= set(voices))
        self.assertEqual(common["sections"][3]["title"], "Quick adjustments (all tones)")
        fx = {s["id"]: s for pan in MODEL["panels"] if pan["id"] == "effects" for s in pan["sections"]}
        self.assertEqual(fx["fx.mfx_control"]["params"], [p for k in range(1, 5) for p in (
            f"fm.pat.mfx.mfxControl{k}Source", f"fm.pat.mfx.mfxControlAssign{k}", f"fm.pat.mfx.mfxControl{k}Sens")])
        self.assertTrue(fx["fx.chorus"]["title"].startswith("Chorus/Delay"))

    def test_editor_manual_value_lists_become_labels(self):
        cos = MODEL["params"]["fm.pat.cho.chorusOutputSelect"]   # manual order; raw values per the MIDI Implementation
        self.assertEqual((cos["enum"], cos["enumValues"]), (["MAIN", "MAIN+REV", "REV"], [0, 2, 1]))
        self.assertEqual(MODEL["params"]["fm.pat.common.monoPoly"]["enum"], ["MONO", "POLY"])   # forum 'mono' patch stores 0

    def test_simple_mode_is_the_users_selection(self):
        P2 = MODEL["params"]
        tone0 = sorted(p.split(".", 3)[-1] for p, e in P2.items() if e["simple"] and p.startswith("fm.pat.tone[0]."))
        self.assertEqual(tone0, sorted([
            "toneLevel", "tonePan", "toneCoarseTune", "toneFineTune", "waveNumberL", "waveNumberR",
            "toneDelayMode", "toneDelayTime", "tvfFilterType", "tvfCutoffFrequency", "toneDrySendLevel",
            "toneChorusSendLevelMFX", "toneReverbSendLevelMFX",
            # user 2026-12-12: resonance, filter env depth, amp velocity, the ADSR of both envelopes (T1/T3/L3/T4), LFO basics
            "tvfResonance", "tvfEnvDepth", "tvaLevelVelocitySens",
            "tvfEnvTime1", "tvfEnvTime3", "tvfEnvTime4", "tvfEnvLevel3", "tvaEnvTime1", "tvaEnvTime3", "tvaEnvTime4", "tvaEnvLevel3",
            *(f"{n}[{i}]" for n in ("lfoWaveForm", "lfoRate", "lfoPitchDepth", "lfoTvfDepth", "lfoTvaDepth", "lfoPanDepth") for i in (0, 1))]))
        common_tab = [p for pan in MODEL["panels"] if pan["id"] == "common" for s in pan["sections"] for p in s["params"]]
        expert_common = {"fm.pat.common.patchCategory", "fm.pat.common.patchPriority", "fm.pat.common.patchOutputAssign",  # user 2026-12-11
                         "fm.pat.common.portamentoType", "fm.pat.common.portamentoStart", "fm.pat.common.stretchTuneDepth"}  # user 2026-12-12
        self.assertEqual({p for p in common_tab if not P2[p]["simple"]}, expert_common)   # the rest of the Common tab is simple
        matrix_tab = [p for pan in MODEL["panels"] if pan["id"] == "matrix" for s in pan["sections"] for p in s["params"]]
        self.assertFalse(any(P2[p]["simple"] for p in matrix_tab))
        self.assertFalse(any(P2[p]["simple"] for p in P2 if "mfxControl" in p))      # MFX control: expert only
        self.assertTrue(P2["fm.pat.mfx.equalizer-loGain"]["simple"] and P2["fm.pat.rev.srvHall-tm"]["simple"])
        self.assertTrue(all(P2[f"fm.pat.tone[0].{n}"]["level"] for n in ("toneDrySendLevel", "toneReverbSendLevelMFX", "toneLevel")))
        # user 2026-12-12: documented effect settings are simple except technical switches; the
        # undocumented tempo-sync variants are hidden (not in any type's list) but still sent unchanged
        members = [(p, e) for p, e in P2.items() if e["union"] and e["union"][1] > 0]
        listed = {p for k in MODEL["effects"].values() for t in k["types"] for p in t["params"]}
        self.assertTrue(all(e["hidden"] and p not in listed for p, e in members if e.get("schemaOnly")))
        self.assertEqual(sorted({e["label"] for p, e in members if not e["simple"] and not e["hidden"]}),
                         ["Feedback Mode", "Input Sync Sw", "Mic Setting", "Output Mode", "Phase", "Phase Left", "Phase Right", "Polarity"])
        self.assertTrue(P2["fm.pat.mfx.equalizer-loFreq"]["simple"] and P2["fm.pat.mfx.chorus-phs"]["simple"])   # degrees: simple
        self.assertFalse(P2["fm.pat.mfx.longDelay-phs"]["simple"])                                          # NORMAL/INVERSE
        self.assertTrue(P2["fm.pat.mfx.superFilter-rateNote"]["hidden"])     # tempo-sync, not in the manual
        for k, fx in MODEL["effects"].items():                                # every type keeps simple settings
            for t in fx["types"]:
                self.assertTrue(not t["params"] or any(P2[p]["simple"] for p in t["params"]), (k, t["number"]))

    def test_no_effect_value_shows_raw_32768_numbers(self):
        """User 2026-12-08: values stored around 32768 show what they mean;
        the stored range (what goes to the synth) is unchanged."""
        import build_web_model
        P2 = MODEL["params"]
        self.assertFalse([p for p, e in P2.items() if not e["hidden"] and build_web_model.shown_max(e) > 32000])
        for p, e in P2.items():
            if e["union"] and e["enum"]:
                self.assertEqual(len(e["enum"]), e["range"][1] - e["range"][0] + 1, p)
        self.assertEqual(P2["fm.pat.mfx.guitarAmpSimulator-pan"]["enum"][64], "0")                 # panTable, Script.xml l.21478
        self.assertEqual(P2["fm.pat.mfx.guitarAmpSimulator-pan"]["range"], [32768, 32895])
        self.assertEqual(P2["fm.pat.mfx.equalizer-loFreq"]["enum"], ["200 Hz", "400 Hz"])          # Editor manual
        self.assertEqual(P2["fm.pat.mfx.reverb-type"]["enum"], ["ROOM1", "ROOM2", "STAGE1", "STAGE2", "HALL1", "HALL2"])
        self.assertEqual(P2["fm.pat.mfx.sympatheticResonance-hiFreq"]["enum"], ["2000 Hz", "4000 Hz", "8000 Hz"])
        self.assertEqual(P2["fm.pat.mfx.superFilter-rateNote"]["displayOffset"], -32768)          # undocumented: 0..21
        # one manual row naming several values -> one name each
        self.assertEqual(P2["fm.pat.mfx.delay-phsR"]["label"], "Phase Right")
        self.assertEqual(P2["fm.pat.mfx.3tapPanDelay-levelL"]["label"], "Left Level")
        self.assertEqual(P2["fm.pat.mfx.tapeEcho-panM"]["label"], "Head M Pan")
        self.assertEqual(P2["fm.pat.mfx.rotary-twLevel"]["label"], "Tweeter Level")
        self.assertEqual(P2["fm.pat.mfx.guitarAmpSimulator-ampMiddle"]["label"], "Pre Amp Middle")

    def test_effect_values_bound_to_a_longer_script_table_show_its_items(self):
        """BUG (test-reviewer 2026-12-08): Script.xml binds these effect sliders
        to a string table that is longer than the range (freq200-BypassTable
        l.14015 has 18 items for 17 values, degreeTable 181 for 91, panTable 129
        for 128, integerTable 9 for 4/6), so Schema.parameters gives no labels
        and the editor shows 0..n-1. The Editor indexes these tables from the
        range start (rateHz-10.00Table l.14306 has exactly 200 items for raw
        32769..32968), and the Editor manual agrees: 'Mid1 Freq 200–8000 Hz',
        'Phase 0–180 deg', 'Step 01–16 L64–63R', infinite phaser 'Mode 1, 2, 3, 4'."""
        import re as _re
        ui, tables = S.data["ui_bindings"], S.data["stringTables"]
        unlabelled = []
        for path, e in MODEL["params"].items():
            if e["enum"] or e["hidden"] or not e["range"]:
                continue
            refs = [r for r in (ui.get(_re.sub(r"\[\d+\]", "[]", path)) or {}).get("stringTableRefs", []) if r in tables]
            if len(refs) == 1 and len([x for x in tables[refs[0]]["items"] if x]) >= e["range"][1] - e["range"][0] + 1:
                unlabelled.append(path)
        self.assertEqual(unlabelled, [])
        P2 = MODEL["params"]
        self.assertEqual((P2["fm.pat.mfx.equalizer-mid1Freq"]["enum"] or [None])[-1], "8000 Hz")
        self.assertEqual((P2["fm.pat.mfx.autoWah-phs"]["enum"] or [None])[-1], "180")
        self.assertEqual((P2["fm.pat.mfx.stepPan-step01"]["enum"] or [None] * 128)[64], "0")
        self.assertEqual(P2["fm.pat.mfx.infinitePhaser-mode"]["enum"], ["1", "2", "3", "4"])

    def test_long_table_labels_span_the_editor_manual_ranges(self):
        """Both ends of the newly labelled long-table values match the Editor
        manual's printed range (editor-manual.pdf.txt l.2418 'Mid1 Freq
        200–8000 Hz', l.3340 'Phase 0–180 deg', l.3111 'Step 01–16 L64–63R'):
        the table is indexed from the range start and cut at the range end."""
        P2 = MODEL["params"]
        for path, first, last, n in (("fm.pat.mfx.equalizer-mid1Freq", "200 Hz", "8000 Hz", 17),
                                     ("fm.pat.mfx.autoWah-phs", "0", "180", 91),
                                     ("fm.pat.mfx.stepPan-step01", "L64", "63R", 128),
                                     ("fm.pat.mfx.stepPan-step16", "L64", "63R", 128)):
            e = P2[path]["enum"]
            self.assertEqual((e[0], e[-1], len(e)), (first, last, n), path)
            self.assertEqual(P2[path]["range"][1] - P2[path]["range"][0] + 1, n, path)

    def test_effect_members_of_one_type_have_distinct_labels(self):
        """BUG (test-reviewer 2026-12-08): an Editor-manual row naming a range
        of values ('Step 01–16', editor-manual.pdf.txt l.2626/3024/3111/3147/5286;
        'Delay 1–4 Time') labels all 16 (4) sliders identically, so the user
        can't tell the steps apart (Effects tab, Changes table)."""
        P2 = MODEL["params"]
        dup = {}
        for k, fx in MODEL["effects"].items():
            for t in fx["types"]:
                labels = [P2[p]["label"] for p in t["params"] if not P2[p].get("schemaOnly")]
                d = sorted({x for x in labels if labels.count(x) > 1})
                if d:
                    dup[f"{k} {t['number']} {t['name']}"] = d
        self.assertEqual(dup, {})

    def test_picker_categories(self):
        """Wave and MFX pickers: every value in exactly one category (UI only)."""
        waves = [w for c in MODEL["waveCategories"] for w in c["waves"]]
        named = [i + 1 for i, w in enumerate(MODEL["waves"]) if w]              # the table ends with one blank item
        self.assertEqual(sorted(waves), [0] + named)                            # 0 OFF + 1-313, no duplicates
        self.assertEqual(named, list(range(1, 314)))
        cats = MODEL["effects"]["mfx"]["categories"]
        self.assertEqual(sorted(n for c in cats for n in c["types"]), list(range(79)))
        by = {c["name"]: c for c in cats}
        self.assertEqual(by["Delay"]["types"], list(range(43, 56)))             # Roland's DELAY category
        self.assertEqual(by["No effect (THROUGH)"]["types"], [0])
        self.assertEqual(cats[-1]["name"], "Miscellaneous")
        self.assertEqual(by["Miscellaneous"]["types"], [78])                    # PIANO: a category of one
        types = {t["number"]: t for t in MODEL["effects"]["mfx"]["types"]}
        for c in cats:                                                          # one Roland category per group, except Misc
            if c["name"] != "Miscellaneous":
                self.assertEqual({types[n]["category"] for n in c["types"]}, {c["roland"][0]} if c["roland"] else {None})

    def test_ui_texts_explain_values_and_hide_research_markup(self):
        import re as _re
        ft = MODEL["params"]["fm.pat.tone[0].tvfFilterType"]["enumLong"]
        self.assertEqual([x["short"] for x in ft[1:5]], ["low pass", "band pass", "high pass", "peaking"])
        self.assertEqual(MODEL["params"]["fm.pat.tone[0].toneReverbSendLevelNonMFX"]["short"], "Reverb Send · direct")
        self.assertEqual(MODEL["params"]["fm.pat.tone[0].waveNumberR"]["label"], "WAVE NUMBER R")
        texts = [e["help"] for e in MODEL["params"].values()] + [s["help"] for p in MODEL["panels"] for s in p["sections"]]
        self.assertFalse([t for t in texts if _re.search(r"\[(I|D |F\]|3P)|See concept|knowledge/", t)])

    def test_effect_types_and_members(self):
        fx = MODEL["effects"]
        self.assertEqual([len(fx[k]["types"]) for k in ("mfx", "chorus", "reverb")], [79, 3, 5])
        self.assertEqual(fx["mfx"]["types"][63]["name"], "STEP PITCH SHIFTER")
        self.assertEqual(fx["mfx"]["types"][1]["assign"]["labels"], ["OFF", "LOW GAIN", "HIGH GAIN", "LEVEL"])
        for kind, t in ((k, t) for k in fx for t in fx[k]["types"]):
            for path in t["params"]:
                self.assertEqual(MODEL["params"][path]["union"][1], t["number"], path)

    def test_address_offsets_match_the_schema(self):
        for path, e in MODEL["params"].items():
            block = next(b for b in MODEL["blocks"] if b["name"] == e["block"])
            self.assertEqual(sysex.TEMPORARY_PATCH + block["offset"] + e["offset"], addr_to_int(P[path].address), path)

    def test_dark_theme_wiring(self):
        """Optional dark look (user request 2026-12-09): index.html's head script, app.js setTheme
        and style.css agree on the storage key and the data-theme value, and the button exists."""
        html = (ROOT / "app/index.html").read_text(encoding="utf-8")
        js = (ROOT / "app/app.js").read_text(encoding="utf-8")
        css = (ROOT / "app/style.css").read_text(encoding="utf-8")
        head = html.split("</head>")[0]
        self.assertIn('localStorage.getItem("axsynth.theme") === "dark"', head)
        self.assertIn('dataset.theme = "dark"', head)
        self.assertIn('<button id="theme"', html)
        self.assertIn('localStorage.setItem("axsynth.theme"', js)
        self.assertIn(':root[data-theme="dark"]', css)

    def test_per_section_expert_wiring(self):
        """'Show expert settings' per section (user 2026-12-12) replaced the global
        Simple/Expert switch: nothing may still use the removed #expert box or the
        body.simple/body.expert classes, and the CSS hides non-simple rows only in
        sections without .xopen."""
        html = (ROOT / "app/index.html").read_text(encoding="utf-8")
        js = (ROOT / "app/app.js").read_text(encoding="utf-8")
        css = (ROOT / "app/style.css").read_text(encoding="utf-8")
        self.assertNotIn('id="expert"', html)
        self.assertNotRegex(js, r'\$\("expert"\)|getElementById\("expert"\)|classList\.toggle\("(simple|expert)"')
        self.assertNotRegex(css, r"body\.(simple|expert)\b|\.modeswitch")
        self.assertIn(".sec:not(.xopen) .grid > .ctl:not(.simple)", css)
        self.assertIn(".sec:not(.xopen) .trow:not(.simple)", css)

    def test_section_titles_are_unique_expert_keys(self):
        """An open/closed expert state is stored per section title (app.js section():
        dataset.key = title, localStorage axsynth.xopen), so two sections with the same
        title would share one state. Tone panels are rendered once (tone 1 as columns)."""
        titles = [s["title"] for pan in MODEL["panels"] if pan["id"] not in ("tone2", "tone3", "tone4")
                  for s in pan["sections"] if s["params"]]
        self.assertEqual(sorted(t for t in set(titles) if titles.count(t) > 1), [])
        self.assertFalse([t for t in titles if t.startswith("effect:")])  # reserved for the effect views

    def test_plain_section_leads(self):
        """Critique 2026-12-13 (F8): sections whose description was the manual's wording lead with
        plain words; the manual's text stays available as "more" (the heading's '?'), unchanged
        and without research markup."""
        import re as _re
        secs = {s["id"]: s for p in MODEL["panels"] for s in p["sections"]}
        for sid in ("common.bend", "common.portamento", "tmt.structure", "tmt.velocity", "common.matrix",
                    "common.matrix.tone1", "fx.mfx_control"):
            self.assertIn("more", secs[sid], sid)
            self.assertNotEqual(secs[sid]["help"], secs[sid]["more"], sid)
            self.assertNotRegex(secs[sid]["help"], r"\b(SOURCE|DESTINATION|SENS|TYPE 01)\b", sid)
        self.assertIn("Instead of system exclusive messages", secs["fx.mfx_control"]["more"])
        self.assertFalse([s["id"] for s in secs.values() if _re.search(r"\[(I|D |F\]|3P)|See concept|knowledge/", s.get("more", ""))])

    def test_plain_names_point_at_real_settings(self):
        """app.js PLAIN (on-screen names) and PLAIN_VALUES (plain-word lists) are keyed by KB id:
        a typo would silently fall back to Roland's name. The ribbon labels follow the Editor
        manual p.24 (BEND RANGE UP = touch controller all the way right, DOWN = left)."""
        import re as _re
        js = (ROOT / "app/app.js").read_text(encoding="utf-8")
        kbs = {p.get("kb") for p in MODEL["params"].values()}
        plain = _re.search(r"const PLAIN = \{(.*?)\};", js, _re.S).group(1)
        names = dict(_re.findall(r'"([\w.]+)":\s*"([^"]+)"', plain))
        self.assertGreaterEqual(len(names), 8)
        self.assertEqual([k for k in names if k not in kbs], [])
        values = _re.search(r"const PLAIN_VALUES = new Set\(\[(.*?)\]\)", js, _re.S).group(1)
        self.assertEqual([k for k in _re.findall(r'"([\w.]+)"', values) if k not in kbs], [])
        self.assertIn("right", names["common.bend_up"])
        self.assertIn("left", names["common.bend_down"])

    def test_matrix_section_is_four_rows_of_nine(self):
        """The Matrix tab draws common.matrix as one row per Matrix Control by slicing its
        params in nines (app.js renderPanels: source + 4 x (destination, sens)); this holds
        only while the section lists them in that order (Script.xml PatchCommon order)."""
        s = next(s for p in MODEL["panels"] for s in p["sections"] if s["id"] == "common.matrix")
        expect = [f"fm.pat.common.matrixControl{c}{n}" for c in range(1, 5)
                  for n in ["Source"] + [f"{k}{d}" for d in range(1, 5) for k in ("Destination", "Sens")]]
        self.assertEqual(s["params"], expect)

    def test_help_has_no_article_numbers(self):
        """'?' help (user 2026-12-12): Synth Secrets is credited once in a footnote; no
        part numbers or 'SSnn' in the tips, principles or concepts shown in the panel."""
        ex = MODEL["explain"]
        self.assertNotIn("articles", ex)
        texts = [h for v in ex["kb"].values() for _, h in v["tips"]]
        texts += [json.dumps(p) for p in ex["principles"].values()]
        texts += [c["title"] + " " + c["text"] for c in ex["concepts"].values()]
        self.assertEqual([t[:80] for t in texts if re.search(r"\bSS ?\d+|Synth Secrets|\bpart \d+\b", t)], [])


@unittest.skipUnless(NODE, "node not installed")
class WebCodec(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        visible = [p for p, e in MODEL["params"].items() if e["type"] != "string"]
        cls.dt1_cases = [[p, (P[p].range[1] if P[p].range else 1)] for p in visible] + \
                        [["fm.pat.common.patchName", "Test Name   "]]
        cls.live = cls.captured_patch_edits()
        cls.dt1_cases += [[p, v] for p, v, _ in cls.live]
        cls.rt_cases = [[p, v] for p in visible if P[p].range
                        for v in {P[p].range[0], P[p].range[1], P[p].default if isinstance(P[p].default, int) else P[p].range[0]}]
        cls.cases = {
            "dt1": cls.dt1_cases, "roundtrip": cls.rt_cases,
            "a8e": ["patches/guitar01.a8e", "patches/guitar.a8e", "original-roland-files/Script/A8EE/InitialData.a8e"],
            "reply": "captures/rq1/reply.syx", "users": [0, 96, 255], "mfxType": 63,
            "guard": [["30 00 00 00", 1], ["31 7F 26 00", 154], ["0F 00 10 00", 1], ["02 00 40 0A", 1],
                      ["01 00 00 04", 1], ["1F 00 00 00", 79], ["1F 00 26 00", 154], ["1F 00 26 00", 155],
                      ["1F 00 20 49", 1], ["1E 7F 7F 7F", 2]],
            "display": [["fm.pat.tone[0].tvfCutoffFrequency", 127], ["fm.pat.tone[0].waveNumberL", 61],
                        ["fm.pat.mfx.equalizer-loGain", 32783], ["fm.pat.mfx.mfxType", 63],
                        ["fm.pat.common.pitchBendRangeDown", 24], ["fm.pat.tone[0].tvfFilterType", 1],
                        # effect values stored around 32768 (raw stays, display is readable)
                        ["fm.pat.mfx.guitarAmpSimulator-pan", 32768], ["fm.pat.mfx.guitarAmpSimulator-pan", 32832],
                        ["fm.pat.mfx.guitarAmpSimulator-pan", 32895], ["fm.pat.mfx.equalizer-loFreq", 32769],
                        ["fm.pat.mfx.phaser-mode", 32770], ["fm.pat.mfx.superFilter-rateNote", 32780]],
        }
        cls.cases["guard"] = [[list(bytes.fromhex(a)), n] for a, n in cls.cases["guard"]]
        tmp = []
        if BACKUP.exists():   # the user's backup (git-ignored): routing over all 256 factory patches
            with tempfile.NamedTemporaryFile("wb", suffix=".syx", delete=False) as fb:
                fb.write(b"".join(sysex.smf_sysex(BACKUP.read_bytes())))
            cls.cases["backup"] = fb.name
            tmp.append(fb.name)
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(cls.cases, f)
        tmp.append(f.name)
        run = subprocess.run([NODE, str(ROOT / "tests/web_vectors.mjs"), f.name], capture_output=True, text=True)
        for name in tmp:
            Path(name).unlink()
        if run.returncode:
            raise RuntimeError(run.stderr)
        cls.out = json.loads(run.stdout)

    def py_dt1(self, path, value):
        prm = P[path]
        return hexs(sysex.build_dt1(addr_to_int(prm.address), encode_value(S.value(prm.structure, prm.name), value, check_range=False)))

    def test_every_value_edit_equals_the_python_dt1(self):
        for (path, value), got in zip(self.dt1_cases, self.out["dt1"]):
            self.assertEqual(got, self.py_dt1(path, value), path)

    @staticmethod
    def captured_patch_edits():
        """Every single-value DT1 the Roland Editor sent to the Temporary Patch
        in captures/live (cutoff, name, STEP PITCH SHIFTER values)."""
        import midiox_log
        from axsynth.schema import decode_value
        by_addr = {addr_to_int(prm.address): prm for prm in P.values()
                   if prm.path in MODEL["params"] and not MODEL["params"][prm.path]["hidden"]}
        out = []
        for f in sorted((ROOT / "captures/live").glob("0*.txt")):
            for _, _, _, m in midiox_log.read_log(f):
                r = sysex.parse(bytes(m)) if m[1] == sysex.ROLAND else None
                if not r or r.command != sysex.DT1 or len(r.payload) > 12:
                    continue
                prm = by_addr.get(addr_to_int(r.address))
                if prm and prm.size == len(r.payload):
                    out.append([prm.path, decode_value(S.value(prm.structure, prm.name), r.payload), hexs(m)])
        return out

    def test_captured_editor_edits_are_reproduced_byte_for_byte(self):
        self.assertGreaterEqual(len(self.live), 10)
        self.assertEqual(self.out["dt1"][-len(self.live):], [h for _, _, h in self.live])

    def test_roundtrip(self):
        self.assertEqual(self.out["roundtrip"], [v for _, v in self.rt_cases])

    def test_a8e_to_temporary_dt1s_equal_the_python_tool(self):
        files = {"patches/guitar01.a8e": "research/generated/guitar01-temporary.syx",
                 "patches/guitar.a8e": "research/generated/guitar-temporary.syx"}
        for a8e, syx in files.items():
            expected = [hexs(m) for m in sysex.split_sysex((ROOT / syx).read_bytes())]
            self.assertEqual(self.out["a8e"][a8e], expected, a8e)
        editor_export = [hexs(m) for m in sysex.smf_sysex((ROOT / "dumps/AX-Synth Editor clean export.mid").read_bytes())]
        self.assertEqual(self.out["a8e"]["original-roland-files/Script/A8EE/InitialData.a8e"], editor_export)

    def test_a8e_save_roundtrip(self):
        self.assertTrue(all(self.out["a8eRoundtrip"].values()))

    def test_synth_reply_decodes_to_the_same_blocks(self):
        tmp = sysex.patch_blocks(sysex.split_sysex((ROOT / "captures/rq1/reply.syx").read_bytes()))["temporary"]
        self.assertEqual(self.out["replyBlocks"], {k: hexs(v) for k, v in tmp.items()})

    def test_read_requests_equal_our_rq1_file_and_the_librarian(self):
        ours = [hexs(m) for m in sysex.split_sysex((ROOT / "research/generated/experiment-rq1-temporary-patch.syx").read_bytes())]
        self.assertEqual(self.out["rq1"], ours[:9])
        self.assertEqual(self.out["rq1User"], [hexs(sysex.build_rq1(sysex.user_patch_address(n), 79)) for n in (0, 96, 255)])
        import midiox_log
        lib = [bytes(m) for _, p, _, m in midiox_log.read_log(ROOT / "captures/mitm/01-librarian-read-selected.txt") if str(p) == "1"]
        self.assertEqual(self.out["rq1User"][0], hexs(lib[2]))   # Librarian's RQ1 for slot 1-1 Common

    def test_mfx_type_change_equals_the_roland_editor(self):
        import midiox_log
        msgs = [bytes(m) for _, _, _, m in midiox_log.read_log(ROOT / "captures/live/03-steppitch.txt")]
        self.assertEqual(self.out["mfxChange"], [hexs(msgs[0]), hexs(msgs[1])])
        self.assertTrue(all(p.startswith("fm.pat.mfx.stepPitchShifter-") for p in self.out["mfxChangeParams"]))

    def test_only_the_temporary_patch_is_writable(self):
        self.assertEqual(self.out["guard"], ["refused", "refused", "refused", "refused", "refused",
                                             "allowed", "allowed", "refused", "allowed", "refused"])

    def test_display(self):
        self.assertEqual(self.out["display"][:4], ["127", "61: Overdrive Gt", "0 dB", "STEP PITCH SHIFTER"])
        # factory GUITAR AMP SIMULATOR patches store pan 32832 = centre (captures/backup)
        self.assertEqual(self.out["display"][6:], ["L64", "0", "63R", "400 Hz", "12-STAGE", "12"])


    def test_list_labels_without_number_prefix(self):
        """Roland's list items keep their words but lose the 'NN:' prefix (raw = that number, critique
        2026-12-11): Script.xml source table '00:OFF' -> 'OFF', 'CC01:MODULATION' -> 'CC01 MODULATION',
        unnamed 'CC03:' -> 'CC03', '97:AFTERTOUCH' -> 'AFTERTOUCH'; options() shows the same text,
        raw values unchanged. Ratios such as '2:1' (limiter, Editor manual Effects List) are not
        prefixes and stay; wave 0 reads 'OFF'."""
        c = self.out["clean"]
        # Roland's table has several OFF slots (0, 32, 98…): those keep their number so they stay distinct
        self.assertEqual(c["src"], ["00:OFF", "CC01 MODULATION", "CC03", "32:OFF", "AFTERTOUCH", "98:OFF"])
        self.assertEqual(c["opts"], [[0, "00:OFF"], [1, "CC01 MODULATION"], [97, "AFTERTOUCH"]])
        self.assertEqual(c["wave0"], "OFF")
        self.assertEqual(c["ratio"], ["1.5:1", "2:1", "100:1"])

    def test_slider_helpers(self):
        """DAW-style sliders (user 2026-12-10): long numeric value lists become sliders, bipolar
        settings fill from their 0, typed values map to raw values, labels in sentence case."""
        h = self.out["helpers"]
        self.assertEqual(h["scale"], [True, True, False, False])
        self.assertEqual(h["centre"], [64, 64, None, None])
        self.assertEqual(h["typed"], [44, 44, 64, 76, 112, 5, None])
        self.assertEqual(h["nice"], ["Tune coarse", "Legato switch", "Receive hold-1", "RCV EXP", "Low gain", "Mono/poly"])

    def test_slider_helpers_whole_model(self):
        """Every value list shown as a slider (user 2026-12-10) keeps its raw range: each label typed
        back gives exactly its own raw value (so what is sent is unchanged, 32768-based effect values
        included), each list runs in one direction, and every bipolar fill starts at a value labelled 0
        (labels from app/model.json, i.e. Script.xml panTable / Editor manual value lists)."""
        h = self.out["helpers"]
        self.assertGreater(h["scaleCount"], 300)
        self.assertEqual(h["typedRoundTripBad"], [])
        self.assertEqual(h["scaleNonMonotonic"], [])
        self.assertEqual(h["centreNotZero"], [])
        self.assertEqual(h["centreExamples"], [[32783, "0 dB"], [32792, "+0 semi"], [32817, "0%"], [64, "0"]])

    def test_midi_activity_lights(self):
        """Status-bar MIDI lights: Active Sensing (FE) and clock (F8) don't light IN, a played note and
        a SysEx reply do; every message sent lights OUT."""
        self.assertEqual(self.out["activity"], ["in", "in", "out"])

    def test_diff_lists_exactly_the_changes(self):
        d = self.out["diff"]
        self.assertEqual(sorted(map(tuple, d["d1"])), [("fm.pat.common.patchLevel", 127, 100),
                                                       ("fm.pat.tone[0].tvfCutoffFrequency", 127, 40)])
        self.assertIn("fm.pat.rev.reverbType", d["d2"])
        self.assertTrue(all(p.startswith(("fm.pat.rev.", "fm.pat.common.patchLevel", "fm.pat.tone[0].tvf")) for p in d["d2"]))
        self.assertEqual(d["origUntouched"], 127)   # clone is independent

    def test_linked_tones(self):
        lk = self.out["linked"]
        self.assertEqual(lk["values"], [33, 44, 33, 127])   # tone 2 isn't linked: only itself changes
        self.assertEqual(lk["dt1"], [self.py_dt1(f"fm.pat.tone[{t}].tvfCutoffFrequency", v) for t, v in ((0, 33), (2, 33), (1, 44))])

    def test_routing_rules(self):
        rc = self.out["routingCases"]
        self.assertEqual(rc["silent"], ["warn"])     # reverb on, nothing sent to it
        self.assertEqual(rc["toneFed"], ["ok"])      # tone REV send
        self.assertEqual(rc["choFed"], ["ok"])       # chorus -> reverb (OUTPUT SELECT raw 2 = MAIN+REV)
        # raw 0 MAIN, 1 REV, 2 MAIN+REV (MIDI Implementation; Script.xml chorusOutputSelectTable 1,2,0)
        self.assertEqual(rc["choWhere"], [[True, False], [False, True], [True, True]])
        self.assertEqual(rc["setupOff"], ["ok", "warn"])
        init = self.out["routing"]["original-roland-files/Script/A8EE/InitialData.a8e"]
        self.assertEqual({r["level"] for r in init if r["unit"] in ("mfx", "chorus", "reverb")}, {"info"})

    def test_hidden_values_still_stored_sent_and_reset(self):
        """Hidden settings (user 2026-12-12: tempo-sync members, output assigns, wave group) are
        only left out of the screen: an MFX type change resets a hidden tempo-sync member to its
        Script.xml default inside the block it sends (captures/live/03-steppitch behaviour),
        .a8e save keeps hidden values, and Send whole sound carries them. The Changes diff
        leaves them out (user decision: not shown). CHORUS OUTPUT SELECT shows raw 0/1/2 as
        MAIN/REV/MAIN+REV (MIDI Implementation l.1972-1973 [D]) in lists, Changes and diagram."""
        h = self.out["hiddenValues"]
        self.assertEqual(h["tempoSyncReset"], [True, True, True])
        self.assertEqual(h["savedInA8e"], [0, 1])
        self.assertTrue(h["inWholeSend"])
        self.assertEqual(h["diffOfHiddenOnly"], [])
        self.assertEqual(h["chorusSelect"], [["MAIN", "REV", "MAIN+REV"], [[0, "MAIN"], [2, "MAIN+REV"], [1, "REV"]]])

    @unittest.skipUnless(BACKUP.exists(), "user's backup not present")
    def test_chorus_output_select_values_in_factory_backup(self):
        """Raw CHORUS OUTPUT SELECT values with the chorus unit on, over the 256 patches of the
        user's backup [F]: 32+28 raw 0 (MAIN), 42+14 raw 1 (REV), 19+48 raw 2 (MAIN+REV), as
        stated in research/REPORT.md (2026-12-12). Only 0..2 occur (range 0-2, Script.xml l.9713)."""
        blocks = sysex.patch_blocks(sysex.smf_sysex(BACKUP.read_bytes()))
        off = P["fm.pat.cho.chorusOutputSelect"]
        seen = {}
        for b in blocks.values():
            if b["cho"][0]:
                seen[b["cho"][3]] = seen.get(b["cho"][3], 0) + 1
        self.assertEqual(seen, {0: 60, 1: 56, 2: 67})
        self.assertEqual(addr_to_int(off.address) - addr_to_int("1F 00 04 00"), 3)

    @unittest.skipUnless(BACKUP.exists(), "user's backup not present")
    def test_routing_on_all_factory_patches(self):
        """Factory patches with reverb on and level > 0: only the 4 with an
        unused reverb (no sends, no chorus->reverb) are flagged; the other
        reverb warnings are patches whose REVERB LEVEL is 0."""
        b = self.out["backupRouting"]
        self.assertEqual(b["reverbOn"], 193)
        self.assertEqual(b["reverbWarn"], [71, 101, 137, 182])   # Acdg Bass, Dist.Fingerz, Octa Brass, …
        self.assertEqual(b["reverbLevel0"], [154, 165, 170, 176, 184, 187, 189, 191])

    def test_signal_path_matches_the_python_decode(self):
        import a8_files
        res = a8_files.parse(ROOT / "patches/guitar01.a8e", S)
        v = {x["path"]: x["value"] for b in res["blocks"] for x in b["values"]}
        sp = self.out["signalPath"]
        self.assertEqual([t["on"] for t in sp["tones"]], [bool(v[f"fm.pat.tmt.tmtToneSwitch[{i}]"]) for i in range(4)])
        self.assertEqual(sp["mfx"]["type"], v["fm.pat.mfx.mfxType"])
        self.assertEqual(sp["mfx"]["name"], "GUITAR AMP SIMULATOR")
        self.assertEqual(sp["reverb"]["level"], v["fm.pat.rev.reverbLevel"])
        self.assertEqual(sp["mfx"]["rev"], v["fm.pat.mfx.mfxReverbSendLevel"])

    def test_store_in_slot_writes_exactly_like_rolands_librarian(self):
        """The Librarian's 'Export SMF' (dumps/) holds INIT PATCH for all 256
        slots as 9 whole-block DT1s each: our slot write must be identical."""
        lib = [hexs(m) for m in sysex.smf_sysex((ROOT / "dumps/AX-Synth Librarian Clean export.mid").read_bytes())]
        for n, msgs in zip((0, 96, 255), self.out["userWrite"]):
            self.assertEqual(msgs, lib[9 * n:9 * n + 9], n)
        self.assertEqual([list(x) for x in self.out["userLayout"]], [[b["offset"], b["size"]] for b in MODEL["blocks"]])
        self.assertEqual(self.out["userGuard"], ["refused", "refused", "refused", "allowed", "refused"])

    def test_copy_tone(self):
        c = self.out["copyTone"]
        self.assertTrue(c["blockEqual"])
        self.assertEqual(c["blockAddr"], "1F 00 26 00")                  # Tone 4 block
        self.assertTrue(all(a == b for a, b in c["tmt"]))                   # key/velocity range copied
        self.assertTrue(c["switchKept"])
        self.assertEqual(c["nChanges"], 8)                                  # 9 TMT fields per tone minus the switch

    def test_mfx_type_change_keeps_control_assign_inside_the_new_types_table(self):
        """MFX CONTROL ASSIGN indexes the destination table of the current MFX
        type (Script.xml MFXDestination tables, model.effects.mfx.types[].assign).
        app/patch.js changeEffectType says Control Assign is reset [I]; after
        SUPER FILTER (assign 4 = ATTACK) -> THROUGH (table: OFF only) no assign
        may point past the new table."""
        through = next(t for t in MODEL["effects"]["mfx"]["types"] if t["number"] == 0)
        n = len(through["assign"]["labels"]) if through.get("assign") else 1
        for v in self.out["assignAfterTypeChange"]:
            self.assertLess(v, n)

    def test_effect_undo_restores_type_and_members_but_keeps_levels(self):
        """Patch.restoreEffect (the per-row undo of an effect member or type,
        app/app.js resetOne), on guitar01.a8e (MFX 39 GUITAR AMP SIMULATOR):
        after editing a member AND MFX Dry Send, the undo brings the member
        back and keeps the dry send (levels/sends/output/sources are not part of
        the effect's 'type'); it returns the whole MFX block then the type byte
        (the Editor's pattern, captures/live/03-steppitch)."""
        r = self.out["restoreMember"]
        self.assertTrue(r["memberBack"], r["member"])
        self.assertTrue(r["dryKept"])
        self.assertTrue(r["blockMsg"] and r["blockAddr"])
        self.assertEqual(r["typeMsg"], [True, [39]])
        self.assertEqual(r["diff"], ["fm.pat.mfx.mfxDrySendLevel"])

    def test_effect_type_change_shows_only_the_type_row_and_undo_brings_it_all_back(self):
        """After an effect type change the Changes list (Patch.diff) shows the
        type row but none of the union members (their bytes mean different
        things per type); undoing the type (restoreEffect) restores the whole
        block byte for byte, incl. MFX Control Assign that changeEffectType
        reset (guitar01.a8e: Control Assign 1 = 4), so nothing is left to list."""
        for case, r in self.out["restoreType"].items():
            with self.subTest(case):
                self.assertTrue(r["diffTypeRow"])
                self.assertEqual(r["diffMembers"], [])
                self.assertTrue(r["blockBack"])
                self.assertEqual(r["diffAfterUndo"], 0)

    def test_wave_selection_sets_the_internal_wave_group(self):
        self.assertEqual(self.out["wave"], [2, 1, 23])


# Sweep of the Tones tab "Shape" drawings (app.js envShape/filterShape/lfoShape, user 2026-12-13): the
# functions are cut out of app.js between "const pathD" and "// Column headers" and run on a fake patch.
SHAPE_SWEEP = r"""
const [app, modelFile] = process.argv.slice(2);
const fs = await import("fs");
const src = fs.readFileSync(app, "utf8"), model = JSON.parse(fs.readFileSync(modelFile, "utf8"));
const vals = {}, patch = { get: (p) => (p in vals ? vals[p] : model.params[p].default) };
const f = new Function("model", "patch", src.slice(src.indexOf("const pathD"), src.indexOf("// Column headers")) +
  "; return { envShape, filterShape, lfoShape };")(model, patch);
const T = (n) => `fm.pat.tone[0].${n}`, out = { bad: [], svgs: {} };
const check = (what, svg) => {
  out.svgs[what] = svg;
  const [, w, h] = svg.match(/viewBox="0 0 (\d+) (\d+)"/).map(Number);
  if (/NaN|undefined|Infinity/.test(svg)) out.bad.push(`${what}: NaN/undefined`);
  for (const d of svg.matchAll(/ d="([^"]+)"/g)) for (const [, x, y] of d[1].matchAll(/[ML]([-\d.]+) ([-\d.]+)/g))
    if (x < 0 || x > w || y < 0 || y > h) { out.bad.push(`${what}: point ${x},${y} outside 0 0 ${w} ${h}`); break; }
};
for (const pre of ["pitchEnv", "tvfEnv", "tvaEnv"]) for (const end of [0, 1]) {
  for (const n of ["Level0", "Level1", "Level2", "Level3", "Level4", "Time1", "Time2", "Time3", "Time4"])
    if (model.params[T(pre + n)]) vals[T(pre + n)] = model.params[T(pre + n)].range[end];
  check(`${pre}/${end}`, f.envShape(0, pre, pre === "pitchEnv"));
}
const types = model.params[T("tvfFilterType")].enum;
for (let ty = 0; ty < types.length; ty++) for (const c of [0, 64, 127]) for (const r of [0, 127]) {
  Object.assign(vals, { [T("tvfFilterType")]: ty, [T("tvfCutoffFrequency")]: c, [T("tvfResonance")]: r });
  check(`${types[ty]}/${c}/${r}`, f.filterShape(0));
}
const waves = model.params[T("lfoWaveForm[0]")].enum;
for (let w = 0; w < waves.length; w++) for (const st of [0, 1]) for (const lo of [28, 100]) {
  vals[T("lfoWaveForm[0]")] = w; vals[T("lfoStepType")] = st; vals[T("lfoKeyTrigger[0]")] = 1; // BEND-UP/DW draw flat without KEY TRIGGER
  for (let k = 1; k <= 16; k++) vals[T(`lfoStep${k}`)] = k % 2 ? lo : 128 - lo;
  check(`${waves[w]}/${st}/${lo}`, f.lfoShape(0, 0));
}
console.log(JSON.stringify(out));
"""


@unittest.skipUnless(NODE, "node not installed")
class WebShapes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        run = subprocess.run([NODE, "--input-type=module", "-", str(ROOT / "app/app.js"), str(ROOT / "app/model.json")],
                             input=SHAPE_SWEEP, capture_output=True, text=True)
        if run.returncode:
            raise RuntimeError(run.stderr)
        cls.out = json.loads(run.stdout)

    def test_every_waveform_filter_type_and_range_end_draws_inside_its_box(self):
        """Envelopes at both range ends of every level/time (TVA has no Level0/Level4),
        all 7 filter types (model enum) at cutoff 0/64/127 x resonance 0/127, all 13 LFO
        waveforms x both STEP TYPEs x extreme steps (28/100 = -36/+36, EM p.39): no NaN,
        every point inside the viewBox."""
        self.assertEqual(self.out["bad"], [])
        self.assertEqual(len(self.out["svgs"]), 3 * 2 + 7 * 6 + 13 * 4)  # every case ran

    def test_lpf2_and_lpf3_ignore_resonance(self):
        """'With LPF2/LPF3 the RES setting is ignored' (knowledge/patch.toml tone.filter_type, EM p.22):
        their drawing doesn't change with resonance; LPF/BPF/HPF/PKG do."""
        svg = self.out["svgs"]
        for ty in ["LPF", "BPF", "HPF", "PKG"]:
            self.assertNotEqual(svg[f"{ty}/64/0"], svg[f"{ty}/64/127"], ty)
        for ty in ["LPF2", "LPF3"]:
            self.assertEqual(svg[f"{ty}/64/0"], svg[f"{ty}/64/127"], ty)

    def test_every_lfo_waveform_has_its_own_drawing(self):
        """All 13 WAVEFORM values (KB tone.lfo_waveform, EM p.20) draw differently, so none
        falls back to the sine silently; STEP TYPE changes only the STEP drawing (EM p.39:
        TYPE1 stair-step, TYPE2 linear)."""
        svg = self.out["svgs"]
        waves = MODEL["params"]["fm.pat.tone[0].lfoWaveForm[0]"]["enum"]
        paths = {w: re.findall(r' d="([^"]+)"', svg[f"{w}/0/28"])[0] for w in waves}
        self.assertEqual(len(set(paths.values())), 13)
        for w in waves:
            (self.assertNotEqual if w == "STEP" else self.assertEqual)(svg[f"{w}/0/28"], svg[f"{w}/1/28"], w)


if __name__ == "__main__":
    unittest.main()
