"""Generate app/model.json: everything the web editor needs, from the
existing research outputs (no hand-typed parameter data, CLAUDE.md rule 5).

Sources
  - axsynth.schema (Script.xml extraction + doc cross-check): addresses,
    types, ranges, defaults, enum labels, display offsets, effect unions
  - research/script-schema.json: ui_bindings (control types), wave names,
    MFX type -> Control Assign table (parsed from Script.xml MFXDestination
    panels, line numbers kept), MFX display names
  - knowledge/knowledge.json: Editor-manual labels, groups, meanings, and
    per-effect parameter labels (Editor manual Effects List)
  - original-roland-files/Script/A8EE/InitialData.a8e (INIT patch, .a8e
    template), axsynth.factory (Tone list for the slot picker)

Usage: py -3 research/tools/build_web_model.py   (writes app/model.json)
"""
from __future__ import annotations

import base64
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT / "research" / "tools"))
from axsynth import factory, sysex  # noqa: E402
from axsynth.schema import Schema, addr_to_int  # noqa: E402

OUT = ROOT / "app" / "model.json"
SCRIPT = ROOT / "original-roland-files/Script/A8EE/Script.xml"
INITIAL = ROOT / "original-roland-files/Script/A8EE/InitialData.a8e"
GENERIC = re.compile(r"^(mfxParameter|chorusParameter|reverbParameter)\d+$")
UNION_KIND = {"PatchCommonMFX": "mfx", "PatchCommonChorus": "chorus", "PatchCommonReverb": "reverb"}
BLOCK_OF_STRUCT = {"PatchCommon": "common", "PatchCommonMFX": "mfx", "PatchCommonChorus": "cho",
                   "PatchCommonReverb": "rev", "PatchTMT": "tmt"}
READONLY_AREAS = [  # System/Setup: shown read-only (user decision 2026-09-28)
    {"name": "setup", "struct": "Setup", "address": "01 00 00 00", "size": 0x34},
    {"name": "system.common", "struct": "SystemCommon", "address": "02 00 00 00", "size": 0x1E},
    {"name": "system.controller", "struct": "SystemController", "address": "02 00 40 00", "size": 0x50},
]

# Simple mode = the settings the user picked as easy to grasp (2026-09-28):
# all of Common, MFX (not MFX control), chorus and reverb units with their
# type parameters, and per tone: coarse/fine tune, random pitch, wave L/R,
# tone delay mode/time, filter type + cutoff, TVA level + pan, all outputs/sends.
PLAY = [f"fm.pat.common.{n}" for n in ("patchLevel", "patchPan", "octaveShift", "monoPoly", "legatoSwitch", "legatoRetrigger")]
SIMPLE_GROUPS = {"common", "common.bend", "common.offset", "common.portamento",
                 "fx.mfx", "fx.chorus", "fx.reverb", "tone.output"}
# Section leads in plain words (critique 2026-12-13, F8). The Editor manual's description (EM p.15-43) stays
# available as "more", shown from the heading's "?". [I] wording; the facts follow the manual's text.
PLAIN_HELP = {
    "common.bend": "How far the ribbon bends the pitch, in semitones up (slide right) and down (slide left).",
    "common.portamento": "Glide from one note's pitch to the next instead of jumping.",
    "tmt.structure": "Which tones are on, and how tones 1 + 2 and tones 3 + 4 are combined: side by side (type 1) or one shaping the other. "
                     "The booster (structure types 3 and 4) adds distortion.",
    "tmt.velocity": "Per tone: how hard you must play for it to sound, so you can split or crossfade tones by touch; "
                    "and whether a matrix control may switch tones on and off (TMT control switch).",
    "common.matrix": "Let the mod bar, the aftertouch knob, the D-Beam or another controller change up to four settings each while you play, by the amount you set.",
    "common.matrix.tone": "Which tones each matrix control acts on: ON, OFF, or REV (the other way).",
    "fx.mfx_control": "Let the mod bar, the aftertouch knob or another controller change up to four multi-effect settings while you play.",
}

SIMPLE_IDS = {"tone.coarse_tune", "tone.fine_tune", "tone.wave_number",
              "tone.delay_mode", "tone.delay_time", "tone.filter_type", "tone.cutoff",
              "tone.level", "tone.pan",
              # user 2026-12-12: the classic synth controls
              "tone.resonance", "tone.fenv_depth", "tone.tva_vel_sens",
              "tone.lfo_waveform", "tone.lfo_rate", "tone.lfo_depth_pitch", "tone.lfo_depth_tvf",
              "tone.lfo_depth_tva", "tone.lfo_depth_pan"}
# user 2026-12-12: each envelope's attack/decay/sustain/release = T1, T3, L3, T4
# (Roland's SUMMARY view mapping, Editor manual p.7; KB concept editing.summary_adsr)
SIMPLE_PATH = re.compile(r"\.tv[af]Env(Time[134]|Level3)$")
EXPERT_IDS = {"common.category", "common.priority", "common.output_assign",   # user 2026-12-11 (critique F1/F3)
              # user 2026-12-12: technical details, and settings that only matter when an expert one is set
              "common.portamento_type", "common.portamento_start", "common.stretch_tune", "tone.random_pitch",
              "tone.output_assign", "tone.chorus_send_direct", "tone.reverb_send_direct"}
# Not shown at all (user 2026-12-12): output assigns with one real value ('A') that the synth
# ignores on reception (MIDI Implementation), and the fixed wave bank (INT / 23 on every tone
# that plays; KB tone.wave_group_type). The values stay in the patch and are sent unchanged.
HIDDEN_IDS = {"mfx.output_assign", "chorus.output_assign", "reverb.output_assign",
              "tone.wave_group_type", "tone.wave_group_id"}
# Effect members that stay expert (user 2026-12-12): technical switches. Every other documented
# member is simple; the undocumented tempo-sync variants (schemaOnly) are hidden.
# Also every NORMAL/INVERSE switch (the delays' 'Phase'); on chorus/flanger 'Phase' is the modulation phase in degrees: simple.
EXPERT_EFFECT_LABEL = re.compile(r"^(Feedback Mode|Input Sync Sw|Polarity|Output Mode|Mic Setting)$")
# Shown as level faders (graphically distinct): tone outputs/sends + the other volume-like levels.
LEVEL_IDS = {"common.level", "tone.level", "mfx.output_level", "mfx.chorus_send", "mfx.reverb_send",
             "chorus.level", "reverb.level"}

# Wave categories for the two-step wave picker (UI only; the wave number is
# unchanged). Roland publishes no categories for these 313 waves: the groups
# are our reading of the names, which the list keeps together by instrument
# [I]. (name, [(first, last), ...]); every wave 1-313 is in exactly one group
# (tests/test_web.py). 0 = OFF.
WAVE_CATEGORIES = [
    ("OFF (no wave)", [(0, 0)]),
    ("Piano & electric piano", [(1, 16), (254, 257)]),
    ("Clav, harpsichord & celesta", [(17, 25)]),
    ("Organ", [(26, 48), (258, 281), (309, 313)]),
    ("Guitar", [(49, 62)]),
    ("Harp, sitar & dulcimer", [(63, 68)]),
    ("Bass", [(69, 98)]),
    ("Woodwind, sax & reed", [(99, 112), (164, 164), (282, 296)]),
    ("Brass", [(113, 118), (297, 300)]),
    ("Strings & orchestra", [(119, 120), (301, 304)]),
    ("Synth pads & big saws", [(121, 127)]),
    ("Voices & choir", [(128, 137), (305, 308)]),
    ("Mallets & bells", [(138, 155)]),
    ("Digital & synth textures", [(156, 163), (165, 173)]),
    ("Synth saw", [(174, 193)]),
    ("Synth square & pulse", [(194, 212)]),
    ("Synth triangle, sine & other", [(213, 221)]),
    ("Noise & atmosphere", [(222, 233)]),
    ("Formant & vox", [(234, 241)]),
    ("Attacks & clicks", [(242, 253)]),
]
# MFX groups for the two-step type picker: Roland's own categories from the
# Editor manual's Effects List (knowledge/mfx-*.toml `category`) with
# plain-English names. A Roland category with a single type goes to
# "Miscellaneous" (user request 2026-09-29); 0 THROUGH is its own group.
MFX_CATEGORY_NAMES = {"FILTER": "Filter & EQ", "MODULATION": "Modulation (phaser, tremolo, pan…)",
                      "CHORUS": "Chorus & flanger", "DYNAMICS": "Drive & dynamics", "DELAY": "Delay",
                      "LO-FI": "Lo-fi", "PITCH": "Pitch shift", "REVERB": "Reverb",
                      "COMBINATION": "Combinations (two effects in series)"}


def enum_explanations(labels, meaning: str):
    """Per-value explanations from an Editor-manual meaning text written as
    'LPF (low pass): reduces … . BPF (band pass): …' (knowledge.json). Returns
    [{short, text}] in enum order, or None unless every label is explained."""
    if not labels or len(labels) < 2:
        return None
    out = []
    for lab in labels:
        m = re.search(r"(?:^|[.;]\s+)" + re.escape(lab) + r"(?:\s*\(([^)]*)\))?:\s*([^.;]*)", meaning)
        if not m:
            return None
        out.append({"short": m.group(1) or "", "text": m.group(2).strip()})
    return out


def readable_help(text: str, concepts: dict) -> str:
    """Group texts in knowledge.json are written for LLMs and point to other
    entries ('See concept X', 'knowledge/*.toml', 'Schema arrays'). For the
    UI, inline the referenced concept's first sentences and drop file refs."""
    def concept(m):
        c = concepts.get(m.group(1).rstrip("."))
        if not c:
            return ""
        first = re.split(r"(?<=\.)\s+", c["text"])
        return " ".join(first[:2])
    text = re.sub(r"Type-specific parameters: knowledge/[\w.-]+\.toml\.?", "Choose a type; its own settings appear below.", text)
    text = re.sub(r"\s*See knowledge/[\w.-]+ for [^.]*\.", "", text)
    text = re.sub(r"\s*\([^)]*knowledge/[^)]*\),?", "", text)
    text = re.sub(r"[;,]?\s*[Ss]ee concept ([a-z_]+\.[a-z_]+)(?: for [^.]*)?\.", lambda m: ". " + concept(m), text)
    text = " ".join(s for s in re.split(r"(?<=\.)\s+", text) if "Schema" not in s)
    return user_text(re.sub(r"\s*\.\s*\.", ".", text).strip(" .") + ".")


def user_text(text: str) -> str:
    """Drop research-only markup from KB text: sentences that are inference
    notes ([I]) and evidence tags such as [D MI], [F], [3P]."""
    text = " ".join(s for s in re.split(r"(?<=\.)\s+", text) if "[I]" not in s)
    return re.sub(r"\s*\[(?:D|F|3P)[^\]]*\]", "", text).strip()


def short_label(label: str):
    """A shorter on-screen name where the Editor-manual label is an
    abbreviation plus explanation: 'CHO (Chorus Send), OUTPUT ASSIGN = MFX'
    -> 'Chorus Send · via MFX'; 'RES (Resonance)' -> 'Resonance'. None if
    the label is fine as it is (the full label stays in the tooltip)."""
    m = re.match(r"^(\S{1,4})\s*\(([^)]+)\)(.*)$", label)
    if not m:
        return None
    head, paren, tail = m.groups()
    route = " · via MFX" if re.search(r"= MFX\b", tail) else " · direct" if "non MFX" in tail else ""
    extra = re.sub(r",?\s*OUTPUT ASSIGN = (non )?MFX", "", tail).strip()
    return f"{paren}{(' ' + extra) if extra else ''}{route}"


def fold_parens(label: str) -> str:
    """Fold a trailing parenthesis that repeats or spells out the label (UI
    wording only; Roland's full label stays in the tooltip):
    'MFX CHORUS SEND LEVEL (CHO)' -> 'MFX CHORUS SEND LEVEL' (abbreviation of a word),
    'RCV HOLD-1 (Receive Hold-1)', 'VEL SENS (Cutoff Velocity Sens)' -> the parenthesis
    (every word is in it, or abbreviates one of its words),
    'LEGATO SW (Switch)' -> 'LEGATO Switch' (expands the last word),
    'T1–T4 (Time 1–4) 2' -> 'Time 2' (an array element: the range becomes the index)."""
    r = re.match(r"^(.*\S)\s+\d+–\d+\s+(\d+)$", label)  # 'STEP 1–16 4' -> 'STEP 4': the range becomes the index
    if r:
        return f"{r.group(1)} {r.group(2)}"
    m = re.match(r"^(.*\S)\s*\(([^()]+)\)(?:\s+(\d+))?$", label)
    if not m:
        return label
    head, paren, idx = m.groups()
    if idx:
        paren = re.sub(r"\s*\d+\s*[–-]\s*\d+$", f" {idx}", paren)       # 'Time 1–4' -> 'Time 2'
        head = re.sub(r"\s*\S*\d\s*[–-]\s*\S*\d+$", "", head)
        if not head:                                  # 'T1–T4' is only the range itself
            return paren
    words = lambda x: [w for w in re.split(r"[\s/.-]+", x.lower()) if w]
    hw, pw, last = words(head), words(paren), head.split()[-1]
    abbrev = lambda a, w: a[0] == w[0] and re.search(".*".join(map(re.escape, a)), w)   # 'rcv' in 'receive'
    # no range to put the index in ('DELAY (DELAY TIME) 2'): keep it after the folded label
    tail = f" {idx}" if idx and not paren.endswith(idx) else ""
    if re.fullmatch(r"[A-Z]{2,}", paren) and any(w.startswith(paren.lower()) for w in hw):
        return head + tail
    if hw and all(any(abbrev(a, w) for w in pw) for a in hw):
        return paren + tail
    if len(pw) == 1 and re.fullmatch(r"[A-Z]{2,}", last) and pw[0].startswith(last.lower()[:2]):
        return head[: -len(last)] + paren + tail
    return label


DOC_NAMES = {"EM": "Roland AX-Synth Editor manual", "OM": "Roland AX-Synth Owner's Manual", "MI": "Roland AX-Synth MIDI Implementation"}


def explain_index(kb: dict) -> dict:
    """The '?' help panels (user request 2026-12-12): per KB id, the Roland
    concept texts that cover it [D], the sound-design principles that mention it
    with their AX-Synth hint (rule = [3P] Synth Secrets, hint = [I]), and the
    Synth Secrets digest lines that name it (knowledge/sound-design/digests)."""
    ids = {p["id"]: p for p in kb["params"]}
    labels = {i: fold_parens(short_label(p["label"]) or p["label"]) for i, p in ids.items()}   # as on screen
    labels = {i: re.sub(r"^[A-Z0-9 –/&+-]+ \(([^)]+)\)$", r"\1", l) for i, l in labels.items()}   # 'T1–T4 (Time 1–4)' -> 'Time 1–4'
    out = {i: {"concepts": [], "tips": [], "examples": []} for i in ids}
    for c in kb["concepts"]:
        if c["id"].startswith("editing."):   # Roland Editor screens (SUMMARY view, copy menus) this app doesn't have
            continue
        # a concept covers a param whose path is, or lies under, one of its schema paths
        rel = set(c.get("related") or [])     # related = KB group or param ids; params can also point back
        hit = [i for i, p in ids.items()
               if any(sp == sc or sp.startswith(sc + ".") for sp in p["schema"] for sc in c.get("schema", []))
               or p["group"] in rel or i in rel or c["id"] in (p.get("related") or [])]
        if len(hit) <= 25:                     # broader ones (the whole tone, the whole patch) explain nothing specific
            for i in hit:
                out[i]["concepts"].append(c["id"])
    principles = kb["sound_design"]["principles"]
    for pr in principles:
        for a in pr.get("ax", []):
            if a["ref"] in out:
                out[a["ref"]]["tips"].append([pr["id"], a["do"]])
    ref = re.compile(r"`([a-z_]+\.[a-z0-9_]+)`")
    for a in kb["sound_design"]["synth_secrets"]:
        for line in (ROOT / a["digest"]).read_text(encoding="utf-8").splitlines():
            named = [i for i in ref.findall(line) if i in out]
            body = line.strip()[1:].strip()
            # whole statements only: a sub-bullet fragment ('then LEVEL and …') makes no sense alone
            if not named or not line.lstrip().startswith("-") or not re.match(r"[A-Z`*\d]", body) or len(body.split()) < 6:
                continue
            uniq = list(dict.fromkeys(named))
            # skip what can't stand alone: an intro to dropped sub-bullets, research pointers or
            # unresolved ids, an unverified claim, two settings with one on-screen label (TVA/TVF/pitch envelopes)
            if (body.rstrip().endswith(":") or re.search(r"knowledge\.md|\.toml\b|\[I[^\]]*(?:check|unverified)", body)
                    or len(ref.findall(line)) != len(named) or len({labels[i] for i in uniq}) < len(uniq)):
                continue
            text = ref.sub(lambda m: labels[m.group(1)], body).replace("**", "").replace("`", "")
            text = re.sub(r"\s*\[(?:I|D|F|3P)[^\]]*\]", "", text)
            text = re.sub(r"see SS\d+ \(([^)]*)\)", r"\1", text)
            text = re.sub(r";? see SS\d+\b|\bthe SS\d+ |\bSS\d+ ", lambda m: "the " if m.group().startswith("the") else "", text)   # no article numbers in the help (user 2026-12-12)
            text = re.sub(r"\b(\S+(?: \S+)?) \1\b", r"\1", re.sub(r"^Rule \d+:\s*", "", text))   # 'FXM ON ON' -> 'FXM ON'
            for i in uniq:
                if len(out[i]["examples"]) < 6:
                    out[i]["examples"].append([a["part"], text])
    def source(e):
        pages = ", ".join(map(str, e.get("pages") or []))
        return f"{DOC_NAMES.get(e.get('doc'), e.get('doc') or '')}{f' p.{pages}' if pages else ''}".strip()
    used_c = {c for v in out.values() for c in v["concepts"]}
    used_p = {t[0] for v in out.values() for t in v["tips"]}
    return {
        "kb": {i: dict(v, source=source(ids[i])) for i, v in out.items()},
        "concepts": {c["id"]: {"title": c["title"], "text": user_text(c["text"]),
                               "source": source(c)}
                     for c in kb["concepts"] if c["id"] in used_c},
        "principles": {p["id"]: {"title": p["title"], "rule": p["rule"].strip(), "ss": p["ss"]} for p in principles if p["id"] in used_p},
    }


def split_label(label: str, n_schema: int, index: int) -> str:
    """'Wave Group Type / Wave Group ID' with two schema paths -> the part for
    this path; a short part ('R') borrows the first part's stem ('WAVE NUMBER R')."""
    parts = [x.strip() for x in label.split(" / ")]
    if n_schema < 2 or len(parts) != n_schema or "(" in label.split(" / ")[-1] and ")" not in parts[-1]:
        return label
    part = parts[index]
    if len(part) <= 3:
        part = re.sub(r"\s+\S{1,3}(\s*\(.*\))?$", "", parts[0]) + " " + part
    return part


def kb_path(path: str) -> str:
    """fm.pat.tone[2].lfoRate[1] -> fm.pat.tone[].lfoRate[] (knowledge.json form)."""
    return re.sub(r"\[\d+\]", "[]", path)


def suffix(path: str, drop_tone: bool) -> str:
    """Distinguishing part for multi-instance KB entries: name digits and
    array indices, e.g. matrixControl2Destination3 -> '2-3', lfoRate[1] -> '2'."""
    p = re.sub(r"^fm\.pat\.tone\[\d+\]\.", "", path) if drop_tone else path
    name = p.rsplit(".", 1)[-1]
    parts = re.findall(r"\d+", re.sub(r"\[\d+\]", "", name))
    parts += [str(int(i) + 1) for i in re.findall(r"\[(\d+)\]", name)]
    return "-".join(parts)


def shown_max(e: dict) -> int:
    """Largest number a slider shows for this value (0 for labelled values)."""
    if e["enum"] or e["control"] != "slider" or not e["range"]:
        return 0
    off = e["displayOffset"] or 0
    return max(abs(e["range"][0] + off), abs(e["range"][1] + off))


# Roland's abbreviations keep their capitals in section headings (UI wording only).
HEADING_ACRONYMS = {"MFX", "TVF", "TVA", "LFO", "LFO1", "LFO2", "TMT", "WG", "SW", "MIDI"}


def heading_case(title: str) -> str:
    """One casing for section headings (impeccable finish review 2026-12-08):
    the manual's ALL-CAPS words become lower case except Roland's
    abbreviations, then the first letter is capitalised. 'TONE DELAY' ->
    'Tone delay', 'MFX CONTROL (Multi-Effect Control 1-4)' -> 'MFX control (...)'."""
    out = re.sub(r"\b[A-Z][A-Z0-9]+\b", lambda m: m.group(0) if m.group(0) in HEADING_ACRONYMS else m.group(0).lower(), title)
    return out[:1].upper() + out[1:]


def split_part(text: str, n: int, i: int) -> str:
    """Editor-manual value text that covers several values ('200, 400 Hz /
    -15-+15 dB'): the part for value i if it splits into exactly n parts."""
    parts = [x.strip() for x in text.split(" / ")]
    return parts[i] if n > 1 and len(parts) == n else text


def split_effect_label(label: str, n: int, i: int) -> str:
    """Editor-manual rows that name several values: the name of value i.
    Shortened parts borrow the shared words: a longer last part lends its last
    word ('Left / Right / Center Level' -> 'Right Level'), and the first part
    lends its leading words ('Delay Left / Right' -> 'Delay Right',
    'Pre Amp Bass / Middle' -> 'Pre Amp Middle', 'Tweeter Slow Speed / Fast
    Speed / Level' -> 'Tweeter Level')."""
    if n < 2:
        return label
    # a numbered series: 'Step 01–16' -> 'Step 05', 'Delay 1–4 Time' -> 'Delay 2 Time',
    # 'Band1 (250 Hz) … Band8 (8000 Hz)' -> 'Band3' (in-between frequencies aren't printed)
    m = re.fullmatch(r"(.*?)(\d+)–(\d+)(.*)", label) or re.fullmatch(r"(\D+?)(\d+) \([^)]*\) [–…] \1(\d+) \([^)]*\)()", label)
    if m and int(m.group(3)) - int(m.group(2)) + 1 == n:
        return f"{m.group(1)}{int(m.group(2)) + i:0{len(m.group(2))}d}{m.group(4)}"
    parts = [x.strip().split() for x in label.split(" / ")]
    if len(parts) != n:
        return label
    last = parts[-1]
    if n > 2 and len(last) > 1 and all(len(x) < len(last) and last[-1] not in x for x in parts[1:-1]) and last[-1] not in parts[0]:
        parts = [x + [last[-1]] for x in parts[:-1]] + [last]
    head = None
    for x in parts[1:]:
        if len(x) < len(parts[0]):
            head = head or parts[0][:len(parts[0]) - len(x)]
            if x[:len(head)] != head:
                x[:0] = head
    return " ".join(parts[i])


def value_list(text: str) -> list:
    """'200, 400 Hz' -> ['200 Hz', '400 Hz'] (a trailing unit applies to every
    bare number); 'OFF, ON' -> ['OFF', 'ON']. [] if the text isn't a list."""
    items = [x.strip() for x in text.split(",")]
    if len(items) < 2 or not all(items) or any(re.search(r"[–~]|\d-[+\-]?\d", x) for x in items):
        return []
    unit = re.fullmatch(r"(-?[\d.]+) (\S+)", items[-1])
    if unit and all(re.fullmatch(r"-?[\d.]+", x) for x in items[:-1]):
        items = [f"{x} {unit.group(2)}" for x in items[:-1]] + [items[-1]]
    return items


def raw_values_display(e: dict, values: str) -> None:
    """Effect values stored around 32768 with neither labels nor a display
    offset would show raw numbers (32768, 32769, ...). Give them what Roland's
    Editor shows, without changing the stored values (user request 2026-12-08).
    Script.xml string tables (e.g. the MFX pans' panTable) are already applied
    by axsynth.schema; this adds:
      1. the Editor manual's value list when its length equals the range
         size ('200, 400 Hz', 'OFF, ON', 'LPF, BPF') [D];
      2. otherwise (the tempo-sync members, which no manual documents) plain
         0..n-1, i.e. a display offset of -range start."""
    if e["enum"] or e["control"] != "slider" or not e["range"] or e["displayOffset"] is not None:
        return
    lo, hi = e["range"]
    if hi <= 32000:
        return
    n = hi - lo + 1
    listed = value_list(values)
    if len(listed) == n:
        e["enum"], e["control"], e["enumSource"] = listed, "select", "knowledge"
    else:
        e["displayOffset"] = -lo


def mfx_categories(types: list) -> list:
    """[{name, roland, types}] in type-number order (see MFX_CATEGORY_NAMES)."""
    count: dict = {}
    for t in types:
        count[t["category"]] = count.get(t["category"], 0) + 1
    out: dict = {}
    for t in types:
        c = t["category"]
        name = ("No effect (THROUGH)" if t["number"] == 0 else
                MFX_CATEGORY_NAMES[c] if count[c] > 1 else "Miscellaneous")
        out.setdefault(name, {"name": name, "roland": [], "types": []})
        if c and c not in out[name]["roland"]:
            out[name]["roland"].append(c)
        out[name]["types"].append(t["number"])
    misc = out.pop("Miscellaneous", None)
    return list(out.values()) + ([misc] if misc else [])


def mfx_assign_tables(schema_json) -> dict[int, dict]:
    text = SCRIPT.read_text(encoding="ascii", errors="replace")
    out = {}
    for m in re.finditer(r"<type>MFXDestination</type>\s*<name>mfxType(\d+)</name>\s*<mfx>\$mfx</mfx>\s*"
                         r"<table>([^<]+)</table>", text):
        table = schema_json["stringTables"][m.group(2)]
        out[int(m.group(1))] = {"table": m.group(2), "labels": table["items"],
                                "line": text.count("\n", 0, m.start()) + 1}
    return out


def build() -> dict:
    S = Schema.load()
    sj = json.loads((ROOT / "research/script-schema.json").read_text(encoding="utf-8"))
    kb = json.loads((ROOT / "knowledge/knowledge.json").read_text(encoding="utf-8"))
    ui = sj["ui_bindings"]
    concepts = {c["id"]: c for c in kb["concepts"]}
    waves = [w.strip() for w in sj["stringTables"]["internalWaveNameTableA"]["items"]]
    child = S.child_types("Patch")

    blocks, block_base = [], {}
    for name, off in sysex.PATCH_BLOCKS:
        st = child[name.split("[")[0]][0]
        blocks.append({"name": name, "offset": off, "size": S.struct_size(st), "struct": st})
        block_base[name] = off

    def control_of(path: str, prm) -> str:
        b = ui.get(path) or ui.get(kb_path(path)) or ui.get("$tone." + prm.name) or {}
        types = b.get("control_types", [])
        if prm.type == "string":
            return "text"
        if "a8eWaveIndexSelect" in types:
            return "wave"
        if prm.enum:
            return "select"
        return "slider"

    # --- every editable patch value ------------------------------------------------
    params, ntab = {}, {}
    for prm in S.parameters("fm"):
        if not prm.path.startswith("fm.pat."):
            continue
        if (prm.structure, prm.name) in S.unreachable:
            continue
        rel = prm.path[len("fm.pat."):]
        block = rel.split(".")[0]
        base = sysex.TEMPORARY_PATCH + block_base[block]
        um = S.union_membership.get((prm.structure, prm.name))
        ntab[prm.path] = S.value(prm.structure, prm.name).number_table
        params[prm.path] = {
            "block": block, "offset": addr_to_int(prm.address) - base, "size": prm.size, "type": prm.type,
            "range": prm.range, "default": prm.default, "displayOffset": prm.display_offset,
            "enum": prm.enum, "enumValues": prm.enum_values, "control": control_of(prm.path, prm),
            "label": None, "help": prm.description or "",
            "union": [UNION_KIND[prm.structure], um[1]] if um else None,
            "line": prm.source["line"],
            "hidden": bool(GENERIC.match(prm.name)) or "reserve" in prm.name,
        }

    # --- labels, help and panel layout from the knowledge base ----------------------
    groups = {g["id"]: g for g in kb["groups"]}
    sections: dict[str, list] = {}
    for kp in kb["params"]:
        concrete = []
        for sp in kp["schema"]:
            for path, e in params.items():
                if kb_path(path) == sp:
                    concrete.append(path)
        for path in concrete:
            e = params[path]
            tone = path.startswith("fm.pat.tone[")
            idx = kp["schema"].index(kb_path(path))
            own = split_label(kp["label"], len(kp["schema"]), idx)
            if own != kp["label"]:
                e["label"] = own
                e["help"] = readable_help((kp.get("meaning") or "") + (f" Values: {kp['values']}." if kp.get("values") else ""), concepts)
                e["kb"] = kp["id"]
                sections.setdefault(kp["group"], []).append(path)
                long = enum_explanations(e["enum"], kp.get("meaning") or "")
                if long:
                    e["enumLong"] = long
                continue
            sfx = suffix(path, drop_tone=True) if len(concrete) > (4 if tone else 1) else ""
            base_label = re.sub(r"\s*\d–\d\s*$", "", kp["label"]) if sfx else kp["label"]
            e["label"] = base_label + (f" {sfx}" if sfx else "")
            e["help"] = readable_help((kp.get("meaning") or "") + (f" Values: {kp['values']}." if kp.get("values") else ""), concepts)
            e["kb"] = kp["id"]
            sections.setdefault(kp["group"], []).append(path)
            # Editor-manual value list as labels where the script has none
            # (e.g. CHORUS OUTPUT SELECT "MAIN, MAIN+REV, REV"): only when the
            # list length equals the raw range size [D].
            items = [x.strip() for x in (kp.get("values") or "").split(",")]
            if (not e["enum"] and e["range"] and e["control"] == "slider"
                    and len(items) == e["range"][1] - e["range"][0] + 1 > 1 and all(items)):
                e["enum"], e["control"], e["enumSource"] = items, "select", "knowledge"
                if ntab.get(path):
                    # The Editor's vertical slider maps positions bottom-up to the numberTable,
                    # while the manual lists its labels top-down, so label i = table[-1 - i].
                    # CHORUS OUTPUT SELECT: table 1,2,0 (Script.xml l.16194) -> MAIN 0, MAIN+REV 2, REV 1,
                    # = MIDI Implementation '0 MAIN, 1 REV, 2 MAIN+REV' and the chorusChorus.bmp labels [F][D].
                    e["enumValues"] = S.data["numberTables"][ntab[path]]["items"][::-1]
            long = enum_explanations(e["enum"], kp.get("meaning") or "")
            if long:
                e["enumLong"] = long

    # --- simple mode (user's selection, 2026-09-28) and level styling ----------------
    for path, e in params.items():
        if e["label"]:
            short = fold_parens(short_label(e["label"]) or e["label"])
            if (sw := re.search(r"toneControl(\d)Switch(\d)$", path)):   # one row per matrix control/destination [I: KB note]
                short = f"Matrix control {sw[1]} · destination {sw[2]}"
            if (adsr := SIMPLE_PATH.search(path)):   # Roland's ADSR names for T1/T3/L3/T4 (Editor manual p.7)
                short += {"Time1": " (attack)", "Time3": " (decay)", "Time4": " (release)", "Level3": " (sustain)"}[adsr[1]]
            if short != e["label"]:
                e["short"] = short
        kb_id, group = e.get("kb"), next((g for g, ps in sections.items() if path in ps), None)
        e["simple"] = ((group in SIMPLE_GROUPS or kb_id in SIMPLE_IDS or bool(SIMPLE_PATH.search(path))
                        or bool(e["union"] and e["union"][1] > 0))      # MFX/chorus/reverb type parameters
                       and kb_id not in EXPERT_IDS)
        e["level"] = group == "tone.output" or kb_id in LEVEL_IDS
        if kb_id in HIDDEN_IDS:
            e["hidden"], e["simple"] = True, False

    def order(paths):
        return sorted((p for p in dict.fromkeys(paths) if not params[p]["hidden"]), key=lambda p: (params[p]["block"], params[p]["offset"]))

    def sec(gid, paths):
        g = groups[gid]
        return {"id": gid, "title": heading_case(g["title"]), "help": readable_help(g["text"], concepts), "params": order(paths)}

    tone_groups = [g for g in groups if g.startswith("tone.")]
    # Common: the settings reached for most while playing first, in larger rows (critique 2026-12-11)
    common = sec("common", sections.get("common", []))
    play = [p for p in PLAY if p in common["params"]]
    panels = [
        {"id": "common", "title": "Common", "sections": [
            {"id": "common.play", "title": "Play", "params": play,
             "help": "What you reach for most while playing: volume, position, octave, and how overlapping notes behave."},
            dict(common, id="common.voices", title="Tuning and voices", help="Tuning of the whole sound and how its voices are handled.",
                 params=[p for p in common["params"] if p not in play]),
            sec("common.bend", sections.get("common.bend", [])),
            dict(sec("common.offset", sections.get("common.offset", [])), title="Quick adjustments (all tones)",
                 help="Shift all four tones at once: their filter cutoff and resonance, a slower or faster attack and release, "
                      "more or less response to how hard you play. 0 = as the tones are set."),
            sec("common.portamento", sections.get("common.portamento", []))]},
    ]
    for t in range(4):
        panels.append({"id": f"tone{t + 1}", "title": f"Tone {t + 1}", "tone": t,
                       "sections": [sec(g, [p for p in sections.get(g, []) if p.startswith(f"fm.pat.tone[{t}].")])
                                    for g in tone_groups]})
    panels.append({"id": "tmt", "title": "TMT / Structure",
                   "sections": [sec(g, sections.get(g, [])) for g in ("tmt.structure", "tmt.velocity", "tmt.key")]})
    matrix = sections.get("common.matrix", [])
    panels.append({"id": "matrix", "title": "Matrix Control",
                   "sections": [sec("common.matrix", [p for p in matrix if not p.startswith("fm.pat.tone[")])] +
                               [dict(sec("common.matrix", [p for p in matrix if p.startswith(f"fm.pat.tone[{t}].")]),
                                     id=f"common.matrix.tone{t + 1}", title=f"Tone {t + 1}: matrix control switches")
                                for t in range(4)]})
    panels.append({"id": "effects", "title": "Effects",
                   "sections": [sec("fx.routing", sections.get("fx.routing", [])),
                                sec("fx.mfx", sections.get("fx.mfx", [])),
                                # one row per control: source · what it controls · amount
                                dict(sec("fx.mfx_control", []), params=[p for k in range(1, 5) for p in
                                     (f"fm.pat.mfx.mfxControl{k}Source", f"fm.pat.mfx.mfxControlAssign{k}", f"fm.pat.mfx.mfxControl{k}Sens")
                                     if p in sections.get("fx.mfx_control", [])]),
                                dict(sec("fx.chorus", sections.get("fx.chorus", [])),
                                     title=re.sub(r"^Chorus\b", "Chorus/Delay", heading_case(groups["fx.chorus"]["title"]))),
                                sec("fx.reverb", sections.get("fx.reverb", []))]})

    # plain-words section leads (critique 2026-12-13, F8); the manual's text moves to the heading's "?" ("more")
    for pan in panels:
        for sc in pan["sections"]:
            lead = PLAIN_HELP.get(sc["id"]) or (PLAIN_HELP["common.matrix.tone"] if sc["id"].startswith("common.matrix.tone") else None)
            if lead:
                sc["more"], sc["help"] = sc["help"], lead

    # --- effect types: per-type parameter lists with Editor-manual labels ------------
    assign = mfx_assign_tables(sj)
    effects = {}
    for kind, key, disc in (("mfx", "mfx", "fm.pat.mfx.mfxType"), ("chorus", "chorus", "fm.pat.cho.chorusType"),
                            ("reverb", "reverb", "fm.pat.rev.reverbType")):
        union = sj["effect_unions"][kind]
        names = union.get("display_names", {}).get("names")
        types = []
        for g in union["groups"]:
            n = g["index"]
            entry = next((x for x in kb[key] if x["number"] == n), None)
            label = {}
            if entry:
                for ep in entry["params"]:
                    for i, m in enumerate(ep["model"]):
                        label[m["path"]] = (split_effect_label(ep["label"], len(ep["model"]), i),
                                            readable_help((ep.get("meaning") or "") +
                                                          (f" Values: {ep['values']}." if ep.get("values") else ""), concepts),
                                            split_part(ep.get("values") or "", len(ep["model"]), i))
            plist = []
            if n > 0:
                for m in g["members"]:
                    path = "fm.pat." + m["path"]
                    if path not in params:
                        continue
                    lab, hlp, vals = label.get(path, (None, None, ""))
                    params[path]["label"] = lab or m["name"].split("-", 1)[-1]
                    params[path]["help"] = hlp or ("Tempo-sync variant; not in the AX-Synth manual "
                                                   "(leave at its default)." if lab is None else params[path]["help"])
                    params[path]["schemaOnly"] = lab is None
                    e = params[path]
                    raw_values_display(e, vals)
                    if lab is None:                       # tempo-sync variant, not in the manual: not shown
                        e["hidden"], e["simple"] = True, False
                    elif EXPERT_EFFECT_LABEL.match(params[path]["label"]) or "INVERSE" in (e["enum"] or []):
                        e["simple"] = False
                    if not e["hidden"]:
                        plist.append(path)
            t = {"number": n, "name": (names[n] if names else (entry["name"] if entry else ("OFF" if n == 0 else str(n)))),
                 "category": entry.get("category") if entry else None, "description": entry.get("description") if entry else None,
                 "params": plist}
            if kind == "mfx":
                t["assign"] = assign.get(n)
            types.append(t)
        effects[kind] = {"discriminator": disc, "types": types}
        params[disc]["enum"] = [t["name"] for t in types]
        params[disc]["control"] = "effectType"
    effects["mfx"]["categories"] = mfx_categories(effects["mfx"]["types"])

    # --- read-only System/Setup ------------------------------------------------------
    ro_params = []
    for area in READONLY_AREAS:
        for prm in S.parameters("fm"):
            if prm.structure != area["struct"]:
                continue
            kp = next((k for k in kb["params"] if prm.path in k["schema"] or kb_path(prm.path) in k["schema"]), None)
            if kp is None:
                continue
            ro_params.append({"path": prm.path, "area": area["name"], "offset": addr_to_int(prm.address) - addr_to_int(area["address"]),
                              "size": prm.size, "type": prm.type, "label": kp["label"], "displayOffset": prm.display_offset,
                              "enum": prm.enum, "enumValues": prm.enum_values, "range": prm.range})

    # --- .a8e template: leaf struct order and sizes -----------------------------------
    a8e_layout, pos = [], 0x100
    for path, st in S.leaf_structs("fm"):
        a8e_layout.append({"path": path, "struct": st, "offset": pos, "size": S.struct_size(st)})
        pos += S.struct_size(st)

    missing_labels = [p for p, e in params.items() if e["label"] is None and not e["hidden"]]
    return {
        "meta": {"generator": "research/tools/build_web_model.py",
                 "sources": ["research/script-schema.json", "research/generated/crosscheck.json",
                             "knowledge/knowledge.json", "original-roland-files/Script/A8EE/Script.xml",
                             "original-roland-files/Script/A8EE/InitialData.a8e"],
                 "temporaryPatch": sysex.TEMPORARY_PATCH, "unlabelled": missing_labels},
        "blocks": blocks, "params": params, "panels": panels, "effects": effects, "waves": waves,
        "waveCategories": [{"name": n, "waves": [w for a, b in r for w in range(a, b + 1)]} for n, r in WAVE_CATEGORIES],
        "readonly": {"areas": READONLY_AREAS, "params": ro_params},
        "a8e": {"layout": a8e_layout, "size": pos, "initial": base64.b64encode(INITIAL.read_bytes()).decode()},
        "factory": [{"n": t.user_patch_index, "slot": t.librarian_slot, "family": t.group, "name": t.name}
                    for t in factory.tones() if t.user_patch_index is not None],
        "identityReply": list(sysex.IDENTITY_REPLY_DOC),
        "explain": explain_index(kb),
    }


def main():
    model = build()
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(model, separators=(",", ":")), encoding="utf-8")
    p = model["params"]
    print(f"wrote {OUT.relative_to(ROOT)}: {len(p)} params, {len(model['panels'])} panels, "
          f"{sum(len(t['params']) for t in model['effects']['mfx']['types'])} MFX members, "
          f"unlabelled {len(model['meta']['unlabelled'])}")
    for u in model["meta"]["unlabelled"][:20]:
        print("  unlabelled:", u)


if __name__ == "__main__":
    main()
