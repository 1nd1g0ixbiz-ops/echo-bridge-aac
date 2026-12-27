import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CORE_WORDS,
  AMMT_PHRASES,
  DTTC_STAGES,
  appendToPhrase,
  createLogEntry,
  computeReadinessStats,
  exportLogsToCsv,
  validateImportPayload,
} from "./core.js";
import {
  DEFAULT_CUSTOM_WORDS,
  defaultCustomPack,
  addCustomWord,
  updateCustomWord,
  deleteCustomWord,
  exportCustomPack,
  importCustomPack,
  validateCustomPack,
  loadCustomPack,
  saveCustomPack,
  contourToPitches,
} from "./packs.js";
import {
  createScanState,
  startScan,
  pauseScan,
  toggleScan,
  advanceScan,
  selectScan,
  setScanInterval,
  setScanCount,
  moveFocus,
  SCAN_INTERVALS_MS,
} from "./scan.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) { return map.has(key) ? map.get(key) : null; },
    setItem(key, value) { map.set(key, String(value)); },
  };
}

function coreSnapshot() {
  return JSON.stringify(CORE_WORDS.map((w) => ({ id: w.id, label: w.label, row: w.row, col: w.col, cat: w.cat })));
}

test("CORE_WORDS has 24 unique words locked to unique (row, col) coordinates", () => {
  assert.equal(CORE_WORDS.length, 24);
  const ids = new Set(CORE_WORDS.map((w) => w.id));
  const coords = new Set(CORE_WORDS.map((w) => w.row + "," + w.col));
  assert.equal(ids.size, 24);
  assert.equal(coords.size, 24);
  assert.equal(Object.isFrozen(CORE_WORDS), true);
});

test("AMMT_PHRASES have matching syllable and pitch contour lengths", () => {
  assert.ok(AMMT_PHRASES.length >= 8);
  for (const p of AMMT_PHRASES) {
    assert.equal(p.syllables.length, p.contour.length, "Contour mismatch for " + p.id);
    for (const pitch of p.contour) assert.ok(pitch === "H" || pitch === "L");
  }
});

test("DTTC_STAGES progress from slower rate to independent rate", () => {
  assert.equal(DTTC_STAGES.length, 3);
  assert.ok(DTTC_STAGES[0].rate < DTTC_STAGES[1].rate);
  assert.ok(DTTC_STAGES[1].rate < DTTC_STAGES[2].rate);
});

test("appendToPhrase caps cleanly at maxWords", () => {
  let phrase = [];
  for (let i = 1; i <= 10; i++) phrase = appendToPhrase(phrase, "W" + i, 8);
  assert.equal(phrase.length, 8);
  assert.equal(phrase[0], "W3");
  assert.equal(phrase[7], "W10");
});

test("computeReadinessStats correlates vocalization rates by arousal state", () => {
  const entries = [
    createLogEntry({ target: "Water", mode: "ammt", outcome: "spoken", arousal: "calm", sleepHours: 9 }),
    createLogEntry({ target: "Open", mode: "ammt", outcome: "approx", arousal: "calm", sleepHours: 9 }),
    createLogEntry({ target: "Help", mode: "core", outcome: "aac", arousal: "overloaded", hoursSinceMed: 1 }),
    createLogEntry({ target: "Stop", mode: "dttc", outcome: "skipped", arousal: "overloaded", hoursSinceMed: 1 }),
  ];
  const stats = computeReadinessStats(entries);
  assert.equal(stats.total, 4);
  assert.equal(stats.totalVocal, 2);
  assert.equal(stats.overallVocalRatePct, 50);
  assert.equal(stats.byArousal.calm.vocalRatePct, 100);
  assert.equal(stats.byArousal.overloaded.vocalRatePct, 0);
});

test("CSV export and JSON import round-trip cleanly", () => {
  const entries = [
    createLogEntry({ target: "More please", mode: "ammt", outcome: "approx", arousal: "alert", sleepHours: 8, hoursSinceMed: 3, note: 'Clear "more"' }),
  ];
  const csv = exportLogsToCsv(entries);
  assert.match(csv, /^timestamp,target,mode,outcome,arousal,sleep_hours,hours_since_med,note/m);
  assert.match(csv, /"Clear ""more"""/);
  const imported = validateImportPayload(JSON.stringify({ version: 1, entries }));
  assert.equal(imported.length, 1);
  assert.equal(imported[0].target, "More please");
  assert.equal(imported[0].sleepHours, 8);
});

test("custom word pack supports add, edit, delete without moving core slots", () => {
  const before = coreSnapshot();
  let pack = defaultCustomPack();
  assert.equal(pack.length, DEFAULT_CUSTOM_WORDS.length);
  pack = addCustomWord(pack, { label: "Garden", icon: "G", spoken: "Go to the garden", color: "places", contour: "low-high" });
  const added = pack[pack.length - 1];
  assert.equal(added.label, "Garden");
  assert.equal(added.spoken, "Go to the garden");
  assert.equal(added.color, "places");
  assert.equal(added.contour, "low-high");
  pack = updateCustomWord(pack, added.id, { label: "Yard", contour: "level", color: "things" });
  const edited = pack.find((w) => w.id === added.id);
  assert.equal(edited.label, "Yard");
  assert.equal(edited.contour, "level");
  assert.equal(edited.spoken, "Go to the garden");
  pack = deleteCustomWord(pack, added.id);
  assert.equal(pack.some((w) => w.id === added.id), false);
  assert.equal(coreSnapshot(), before);
  assert.throws(() => addCustomWord(pack, { label: "   " }), /label/);
  assert.throws(() => updateCustomWord(pack, "missing", { label: "Nope" }), /not found/);
  assert.throws(() => deleteCustomWord(pack, "missing"), /not found/);
});

test("custom word JSON export and import validate schema and reject bad payloads", () => {
  const before = coreSnapshot();
  let pack = addCustomWord(defaultCustomPack(), { label: "Swing", icon: "S", spoken: "Swing", color: "things", contour: "high-low" });
  const exported = exportCustomPack(pack);
  const parsed = JSON.parse(exported);
  assert.equal(parsed.kind, "custom-word-pack");
  assert.equal(parsed.words.length, pack.length);
  const replaced = importCustomPack(defaultCustomPack(), exported, "replace");
  assert.deepEqual(replaced.map((w) => w.label), pack.map((w) => w.label));
  const merged = importCustomPack(defaultCustomPack(), JSON.stringify([{ label: "Kite", color: "nope", contour: "sideways" }]), "merge");
  assert.equal(merged.length, defaultCustomPack().length + 1);
  const kite = merged[merged.length - 1];
  assert.equal(kite.color, "fringe");
  assert.equal(kite.contour, null);
  assert.throws(() => validateCustomPack("{"), /JSON/);
  assert.throws(() => validateCustomPack({ nope: true }), /words list/);
  assert.throws(() => validateCustomPack({ words: [{ label: "" }] }), /label/);
  assert.equal(coreSnapshot(), before);
  assert.deepEqual(contourToPitches("low-high"), ["L", "H"]);
  assert.deepEqual(contourToPitches("high-low"), ["H", "L"]);
  assert.deepEqual(contourToPitches("level"), ["H", "H"]);
});

test("custom word pack persists locally and falls back to defaults on corrupt storage", () => {
  const storage = memoryStorage();
  const key = "echobridge_custom_words_v1";
  assert.deepEqual(loadCustomPack(storage, key).map((w) => w.id), defaultCustomPack().map((w) => w.id));
  const pack = addCustomWord([], { label: "Cup", spoken: "Cup", color: "things", contour: "level" });
  saveCustomPack(storage, key, pack);
  const loaded = loadCustomPack(storage, key);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].label, "Cup");
  storage.setItem(key, "{bad");
  assert.equal(loadCustomPack(storage, key).length, defaultCustomPack().length);
});

test("switch scanning advances, wraps, selects, and pauses or resumes", () => {
  let scan = createScanState({ count: 3, intervalMs: 1800 });
  assert.equal(scan.running, false);
  assert.equal(advanceScan(scan).index, 0);
  scan = startScan(scan);
  assert.equal(scan.running, true);
  scan = advanceScan(scan);
  assert.equal(scan.index, 1);
  scan = advanceScan(scan);
  assert.equal(scan.index, 2);
  scan = advanceScan(scan);
  assert.equal(scan.index, 0);
  scan = selectScan(scan);
  assert.equal(scan.lastSelected, 0);
  assert.equal(scan.selections, 1);
  scan = pauseScan(scan);
  assert.equal(scan.running, false);
  assert.equal(advanceScan(scan).index, 0);
  scan = toggleScan(scan);
  assert.equal(scan.running, true);
  scan = setScanInterval(scan, 2500);
  assert.equal(scan.intervalMs, 2500);
  scan = setScanInterval(scan, 999);
  assert.equal(scan.intervalMs, 1800);
  assert.deepEqual([...SCAN_INTERVALS_MS], [1200, 1800, 2500]);
  scan = setScanCount(scan, 2);
  assert.equal(scan.count, 2);
  assert.ok(scan.index < 2);
  assert.equal(moveFocus(0, "ArrowRight", 6, 24), 1);
  assert.equal(moveFocus(0, "ArrowDown", 6, 24), 6);
  assert.equal(moveFocus(0, "ArrowLeft", 6, 24), 0);
  assert.equal(moveFocus(23, "End", 6, 24), 23);
  assert.equal(moveFocus(5, "Home", 6, 24), 0);
});

test("print stylesheet hides interactive chrome and lays out a landscape backup board", () => {
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  assert.match(css, /@media print/);
  assert.match(css, /size:\s*letter landscape/);
  assert.match(css, /body > \*:not\(\.print-board\)/);
  assert.match(css, /\.print-core-grid/);
  assert.match(css, /\.print-page/);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="btn-print-board"/);
  assert.match(html, /id="print-board"/);
  assert.match(html, /id="panel-fringe"/);
  assert.match(html, /id="btn-scan-toggle"/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /gridRow/);
  assert.match(app, /word\.row \+ 1/);
  assert.match(app, /word\.col \+ 1/);
});

test("service worker precaches every runtime file and every listed asset exists", () => {
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /echobridge-v4/);
  const listed = [...sw.matchAll(/"(\.\/?[^"]*)"/g)].map((m) => m[1]);
  assert.ok(listed.length >= 8);
  for (const asset of listed) {
    if (asset === "./") continue;
    const rel = asset.replace(/^\.\//, "");
    assert.equal(fs.existsSync(path.join(__dirname, rel)), true, "Missing precache asset " + asset);
  }
  const runtime = fs.readdirSync(__dirname).filter((name) => {
    if (name.startsWith(".")) return false;
    if (name === "test.mjs" || name === "README.md") return false;
    return fs.statSync(path.join(__dirname, name)).isFile();
  });
  for (const name of runtime) {
    assert.equal(listed.includes("./" + name), true, "Runtime file not precached: " + name);
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, "manifest.json"), "utf8"));
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  for (const icon of manifest.icons) {
    const rel = icon.src.replace(/^\.\//, "");
    assert.equal(fs.existsSync(path.join(__dirname, rel)), true, "Missing icon " + icon.src);
  }
});

test("PRIVACY GATE: every project file stays free of personal, case, medical, dash, and external URL strings", () => {
  const forbidden = [
    ["na", "dia"], ["ch", "ris"], ["lap", "ointe"], ["sey", "ler"], ["mc", "fd"], ["cen", "4gen"],
    ["22", "q13"], ["phe", "lan"], ["mc", "dermid"], ["mt", "hfr"], ["co", "mt"], ["sh", "ank3"],
    ["bch", "rt"], ["cps", "bc"], ["bcc", "sw"], ["sert", "raline"], ["ati", "van"], ["lora", "zepam"],
    ["star", "light"],
  ].map((parts) => parts.join(""));
  const dash = new RegExp("[" + String.fromCharCode(0x2014) + String.fromCharCode(0x2013) + "]");
  const external = /https?:\/\//i;
  const cdn = new RegExp(["//"+"cdn", "un"+"pkg.com", "js"+"delivr", "fonts."+"googleapis", "fonts."+"gstatic"].join("|"));
  const recorder = new RegExp("Media" + "Recorder|get" + "DisplayMedia");

  function walk(dir) {
    const out = [];
    for (const name of fs.readdirSync(dir)) {
      if (name === ".git") continue;
      const full = path.join(dir, name);
      const stat = fs.statSync(full);
      if (stat.isDirectory()) out.push(...walk(full));
      else out.push(full);
    }
    return out;
  }

  const files = walk(__dirname);
  assert.ok(files.length >= 10);
  for (const file of files) {
    if (/\.png$/i.test(file)) continue;
    const content = fs.readFileSync(file, "utf8");
    const lower = content.toLowerCase();
    for (const term of forbidden) {
      const re = new RegExp("\\b" + term + "\\b", "i");
      assert.equal(re.test(lower), false, "Forbidden term found in " + path.basename(file));
    }
    assert.equal(dash.test(content), false, "Em or en dash found in " + path.basename(file));
    assert.equal(external.test(content), false, "External URL found in " + path.basename(file));
    assert.equal(cdn.test(content), false, "CDN reference found in " + path.basename(file));
    assert.equal(recorder.test(content), false, "Audio recording API found in " + path.basename(file));
  }
  const audio = fs.readFileSync(path.join(__dirname, "audio.js"), "utf8");
  assert.match(audio, /createAnalyser/);
});

import {
  PRACTICE_DECKS,
  STRIP_MAX_WORDS,
  SPEECH_DEFAULTS,
  appendStrip,
  backspaceStrip,
  stripLabels,
  stripSpeech,
  tapOutcome,
  clampRate,
  clampPitch,
  scaledRate,
  normalizeSpeechSettings,
  loadSpeechSettings,
  saveSpeechSettings,
  bumpPractice,
  practiceTotals,
  loadPracticeProgress,
  savePracticeProgress,
  exportPracticeProgress,
  emptyPracticeProgress,
} from "./v2.js";

test("sentence strip appends core and fringe words, speaks spoken phrases, and caps length", () => {
  const before = coreSnapshot();
  let strip = [];
  strip = appendStrip(strip, { label: "I" });
  strip = appendStrip(strip, { label: "Want" });
  strip = appendStrip(strip, { label: "Garden", spoken: "Go to the garden" });
  assert.deepEqual(stripLabels(strip), ["I", "Want", "Garden"]);
  assert.equal(stripSpeech(strip), "I Want Go to the garden");
  strip = appendStrip(strip, { label: "   " });
  assert.equal(strip.length, 3);
  strip = backspaceStrip(strip);
  assert.deepEqual(stripLabels(strip), ["I", "Want"]);
  assert.deepEqual(backspaceStrip([]), []);
  let long = [];
  for (let i = 1; i <= STRIP_MAX_WORDS + 2; i++) long = appendStrip(long, { label: "W" + i });
  assert.equal(long.length, STRIP_MAX_WORDS);
  assert.equal(long[0].label, "W3");
  assert.equal(coreSnapshot(), before);
});

test("speak modes: Instant Speak says every word, Build Phrase appends with optional soft echo", () => {
  assert.deepEqual(tapOutcome("instant", true), { append: true, speak: "full" });
  assert.deepEqual(tapOutcome("instant", false), { append: true, speak: "full" });
  assert.deepEqual(tapOutcome("build", true), { append: true, speak: "soft" });
  assert.deepEqual(tapOutcome("build", false), { append: true, speak: "none" });
  assert.equal(normalizeSpeechSettings({}).mode, "instant");
  assert.equal(normalizeSpeechSettings({ mode: "loud" }).mode, "instant");
});

test("speech settings clamp rate 0.6 to 1.3 and pitch 0.8 to 1.2 and persist locally", () => {
  assert.equal(SPEECH_DEFAULTS.rate, 0.95);
  assert.equal(SPEECH_DEFAULTS.pitch, 1.0);
  assert.equal(clampRate(0.1), 0.6);
  assert.equal(clampRate(4), 1.3);
  assert.equal(clampRate("nope"), 0.95);
  assert.equal(clampPitch(0.2), 0.8);
  assert.equal(clampPitch(3), 1.2);
  assert.equal(clampPitch(undefined), 1.0);
  assert.equal(scaledRate(0.95, 0.7), 0.66);
  assert.equal(scaledRate(1.3, 1.2), 1.3);

  const storage = memoryStorage();
  const key = "echobridge_speech_v2";
  assert.deepEqual(loadSpeechSettings(storage, key), { ...SPEECH_DEFAULTS });
  const saved = saveSpeechSettings(storage, key, { voiceURI: "local-voice", rate: 1.25, pitch: 0.9, mode: "build", echoWords: false });
  assert.deepEqual(saved, { voiceURI: "local-voice", rate: 1.25, pitch: 0.9, mode: "build", echoWords: false });
  assert.deepEqual(loadSpeechSettings(storage, key), saved);
  saveSpeechSettings(storage, key, { rate: 9, pitch: -1 });
  const clamped = loadSpeechSettings(storage, key);
  assert.equal(clamped.rate, 1.3);
  assert.equal(clamped.pitch, 0.8);
  storage.setItem(key, "{bad");
  assert.deepEqual(loadSpeechSettings(storage, key), { ...SPEECH_DEFAULTS });
});

test("every speech call routes through the saved voice, rate, and pitch", () => {
  const audio = fs.readFileSync(path.join(__dirname, "audio.js"), "utf8");
  assert.match(audio, /speechSynthesis\.getVoices\(\)/);
  assert.match(audio, /utter\.voice = match/);
  assert.match(audio, /speechPrefs\.rate/);
  assert.match(audio, /speechPrefs\.pitch/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const direct = [...app.matchAll(/speakText\(/g)].length;
  assert.equal(direct, 1, "app.js should call speakText only through the speak() wrapper");
  assert.match(app, /setSpeechPrefs\(state\.speech\)/);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  for (const id of ["voice-picker", "speech-pitch", "btn-test-voice", "btn-repeat-last", "btn-mode-instant", "btn-mode-build"]) {
    assert.match(html, new RegExp('id="' + id + '"'), "Missing " + id);
  }
  assert.match(html, /id="speech-rate" type="range" min="0.6" max="1.3"/);
  assert.match(html, /Speak Strip/);
});

test("guided practice has 4 generic decks with model, cue, tip, and local counters", () => {
  assert.equal(PRACTICE_DECKS.length, 4);
  assert.deepEqual(PRACTICE_DECKS.map((d) => d.title), [
    "1. Requesting (Mands)",
    "2. Sound Imitation (Echoics)",
    "3. Naming (Tacts)",
    "4. Turn-Taking & Responses",
  ]);
  const ids = new Set();
  for (const deck of PRACTICE_DECKS) {
    assert.ok(deck.cards.length >= 4, deck.id);
    for (const card of deck.cards) {
      assert.ok(card.cue && card.model && card.tip, card.id);
      assert.equal(ids.has(card.id), false);
      ids.add(card.id);
    }
  }
  let progress = emptyPracticeProgress();
  progress = bumpPractice(progress, "mand-more", "practiced");
  progress = bumpPractice(progress, "mand-more", "practiced");
  progress = bumpPractice(progress, "mand-more", "independent");
  assert.deepEqual(progress.cards["mand-more"], { practiced: 2, independent: 1 });
  assert.deepEqual(practiceTotals(progress), { practiced: 2, independent: 1 });
  assert.throws(() => bumpPractice(progress, "missing", "practiced"), /Unknown practice card/);
  assert.throws(() => bumpPractice(progress, "mand-more", "other"), /Unknown practice count/);

  const storage = memoryStorage();
  const key = "echobridge_practice_v2";
  savePracticeProgress(storage, key, progress);
  assert.deepEqual(loadPracticeProgress(storage, key).cards["mand-more"], { practiced: 2, independent: 1 });
  const exported = JSON.parse(exportPracticeProgress(progress, "2026-01-01T00:00:00.000Z"));
  assert.equal(exported.kind, "guided-practice-progress");
  assert.equal(exported.cards["mand-more"].practiced, 2);
  storage.setItem(key, "{bad");
  assert.deepEqual(loadPracticeProgress(storage, key), emptyPracticeProgress());
  storage.setItem(key, JSON.stringify({ cards: { "mand-more": { practiced: -4, independent: "x" }, bogus: { practiced: 3 } } }));
  assert.deepEqual(loadPracticeProgress(storage, key), emptyPracticeProgress());

  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="panel-practice"/);
  assert.match(html, /id="btn-practice-export"/);
  assert.match(html, /id="btn-practice-reset"/);
});

test("sentence strip controls join the core 1-switch scan order and the core grid stays 6 columns on wide screens", () => {
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /#panel-core \[data-scan='strip'\]/);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.equal([...html.matchAll(/data-scan="strip"/g)].length, 7);
  const stripAt = html.indexOf('class="sentence-strip"');
  const gridAt = html.indexOf('id="core-grid"');
  assert.ok(stripAt > 0 && stripAt < gridAt, "Sentence strip must sit above the core grid");
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  assert.match(css, /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/);
});

import {
  ACCESS_KEY,
  DWELL_OPTIONS_MS,
  normalizeCalm,
  normalizeDwellMs,
  normalizeAccessSettings,
  loadAccessSettings,
  saveAccessSettings,
  dwellApplies,
  exportBackup,
  parseBackup,
  buildPracticeSummary,
  BACKUP_MAX_CHARS,
} from "./v3.js";

function sampleSnapshot() {
  return {
    customWords: addCustomWord(defaultCustomPack(), { label: "Swing", icon: "S", spoken: "Swing", color: "things", contour: "high-low" }),
    practice: bumpPractice(bumpPractice(emptyPracticeProgress(), "mand-more", "practiced"), "tact-ball", "independent"),
    speech: { voiceURI: "local-voice", rate: 0.8, pitch: 1.1, mode: "build", echoWords: false },
    calm: true,
    dwellMs: 400,
  };
}

test("calm mode defaults off, persists locally, and falls back safely on corrupt storage", () => {
  assert.equal(normalizeCalm(true), true);
  assert.equal(normalizeCalm("true"), false);
  assert.equal(normalizeCalm(undefined), false);
  assert.deepEqual(normalizeAccessSettings(null), { calm: false, dwellMs: 0 });
  const storage = memoryStorage();
  assert.deepEqual(loadAccessSettings(storage, ACCESS_KEY), { calm: false, dwellMs: 0 });
  saveAccessSettings(storage, ACCESS_KEY, { calm: true, dwellMs: 200 });
  assert.deepEqual(loadAccessSettings(storage, ACCESS_KEY), { calm: true, dwellMs: 200 });
  storage.setItem(ACCESS_KEY, "{bad");
  assert.deepEqual(loadAccessSettings(storage, ACCESS_KEY), { calm: false, dwellMs: 0 });

  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="calm-toggle"/);
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  assert.match(css, /:root\[data-calm="on"\]/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /setAttribute\("data-calm"/);
});

test("dwell delay accepts only 0, 200, 400, 700 ms and defaults to instant", () => {
  assert.deepEqual([...DWELL_OPTIONS_MS], [0, 200, 400, 700]);
  for (const ms of DWELL_OPTIONS_MS) {
    assert.equal(normalizeDwellMs(ms), ms);
    assert.equal(normalizeDwellMs(String(ms)), ms);
  }
  for (const bad of [100, -200, 701, "abc", "", null, undefined, NaN, {}, 400.5]) {
    assert.equal(normalizeDwellMs(bad), 0, "Bad dwell should fall back to instant: " + String(bad));
  }
  assert.equal(dwellApplies(0, 1), false);
  assert.equal(dwellApplies(400, 1), true);
  assert.equal(dwellApplies(400, 0), false, "Keyboard and switch activations stay instant");
  assert.equal(dwellApplies(700, undefined), false);

  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const select = html.slice(html.indexOf('id="dwell-select"'), html.indexOf("</select>", html.indexOf('id="dwell-select"')));
  for (const ms of DWELL_OPTIONS_MS) assert.match(select, new RegExp('value="' + ms + '"'));
  assert.match(select, /value="0" selected/);
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  assert.match(css, /\.dwell-holding::after/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.equal([...app.matchAll(/bindDwellTile\(btn, \(\) =>/g)].length, 2, "Core and Fringe tiles use dwell");
});

test("settings backup exports a versioned file and restores it exactly", () => {
  const snap = sampleSnapshot();
  const text = exportBackup(snap, "2026-01-01T00:00:00.000Z");
  const parsed = JSON.parse(text);
  assert.equal(parsed.app, "EchoBridge");
  assert.equal(parsed.kind, "settings-backup");
  assert.equal(parsed.version, 3);
  assert.equal(parsed.exportedAt, "2026-01-01T00:00:00.000Z");
  const restored = parseBackup(text);
  assert.deepEqual(restored.customWords.map((w) => w.label), snap.customWords.map((w) => w.label));
  assert.deepEqual(restored.practice.cards, snap.practice.cards);
  assert.deepEqual(restored.speech, snap.speech);
  assert.equal(restored.calm, true);
  assert.equal(restored.dwellMs, 400);
  const empty = parseBackup(exportBackup({ customWords: [], practice: emptyPracticeProgress(), speech: {}, calm: false, dwellMs: 0 }));
  assert.equal(empty.customWords.length, 0);
  assert.deepEqual(empty.practice.cards, {});
});

test("settings backup import rejects malformed and out-of-boundary payloads with clear messages", () => {
  const good = JSON.parse(exportBackup(sampleSnapshot()));
  const mutate = (fn) => { const copy = JSON.parse(JSON.stringify(good)); fn(copy); return JSON.stringify(copy); };
  assert.throws(() => parseBackup("{"), /not valid JSON/);
  assert.throws(() => parseBackup(""), /not valid JSON/);
  assert.throws(() => parseBackup(null), /JSON text/);
  assert.throws(() => parseBackup("[]"), /JSON object/);
  assert.throws(() => parseBackup("null"), /JSON object/);
  assert.throws(() => parseBackup(mutate((b) => { b.kind = "custom-word-pack"; })), /not an EchoBridge settings backup/);
  assert.throws(() => parseBackup(mutate((b) => { b.app = "Other"; })), /not an EchoBridge settings backup/);
  assert.throws(() => parseBackup(mutate((b) => { b.version = 2; })), /version/);
  assert.throws(() => parseBackup(mutate((b) => { b.version = "3"; })), /version/);
  assert.throws(() => parseBackup(mutate((b) => { b.calm = "yes"; })), /calm/);
  assert.throws(() => parseBackup(mutate((b) => { delete b.calm; })), /calm/);
  assert.throws(() => parseBackup(mutate((b) => { b.dwellMs = 300; })), /dwell/);
  assert.throws(() => parseBackup(mutate((b) => { b.dwellMs = "400"; })), /dwell/);
  assert.throws(() => parseBackup(mutate((b) => { delete b.customWords; })), /custom words/);
  assert.throws(() => parseBackup(mutate((b) => { b.customWords = [{ label: "" }]; })), /custom words/);
  assert.throws(() => parseBackup(mutate((b) => { b.customWords = ["Swing"]; })), /custom words/);
  assert.throws(() => parseBackup(mutate((b) => { b.customWords = Array.from({ length: 121 }, (_, i) => ({ label: "W" + i })); })), /custom words/);
  assert.throws(() => parseBackup(mutate((b) => { delete b.practice; })), /practice/);
  assert.throws(() => parseBackup(mutate((b) => { b.practice.cards["mand-more"] = { practiced: -1, independent: 0 }; })), /counters/);
  assert.throws(() => parseBackup(mutate((b) => { b.practice.cards["mand-more"] = { practiced: 1.5, independent: 0 }; })), /counters/);
  assert.throws(() => parseBackup(mutate((b) => { b.practice.cards["mand-more"] = { practiced: 100001, independent: 0 }; })), /counters/);
  assert.throws(() => parseBackup(mutate((b) => { b.practice.cards["unknown-card"] = { practiced: 1, independent: 0 }; })), /unknown practice card/);
  assert.throws(() => parseBackup(mutate((b) => { delete b.speech; })), /speech/);
  assert.throws(() => parseBackup(mutate((b) => { b.speech.rate = 2; })), /rate/);
  assert.throws(() => parseBackup(mutate((b) => { b.speech.rate = "0.9"; })), /rate/);
  assert.throws(() => parseBackup(mutate((b) => { b.speech.pitch = 0.5; })), /pitch/);
  assert.throws(() => parseBackup(mutate((b) => { b.speech.mode = "other"; })), /speak mode/);
  assert.throws(() => parseBackup(mutate((b) => { b.speech.echoWords = 1; })), /echo/);
  assert.throws(() => parseBackup(mutate((b) => { b.speech.voiceURI = 5; })), /voice/);
  const big = JSON.stringify(good) + " ".repeat(BACKUP_MAX_CHARS);
  assert.throws(() => parseBackup(big), /too large/);
  const boundary = mutate((b) => {
    b.dwellMs = 700;
    b.speech.rate = 1.3;
    b.speech.pitch = 0.8;
    b.practice.cards["mand-more"] = { practiced: 100000, independent: 0 };
  });
  const ok = parseBackup(boundary);
  assert.equal(ok.dwellMs, 700);
  assert.equal(ok.practice.cards["mand-more"].practiced, 100000);

  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="btn-backup-export"/);
  assert.match(html, /id="file-backup-import"/);
  assert.match(html, /id="backup-status"/);
  assert.match(html, /id="caregiver-settings"/);
});

test("practice summary lists deck counts, custom word count, settings, and date without personal details", () => {
  const snap = sampleSnapshot();
  const summary = buildPracticeSummary(snap, new Date(2026, 0, 5));
  assert.equal(summary.title, "EchoBridge Practice Summary");
  assert.equal(summary.date, "2026-01-05");
  assert.equal(summary.decks.length, 4);
  const mands = summary.decks.find((d) => d.id === "mands");
  assert.equal(mands.practiced, 1);
  assert.equal(mands.cardsStarted, 1);
  assert.equal(mands.cardCount, 5);
  assert.deepEqual(summary.totals, { practiced: 1, independent: 1 });
  assert.equal(summary.customWordCount, snap.customWords.length);
  const settings = Object.fromEntries(summary.settings);
  assert.equal(settings["Speak mode"], "Build Phrase");
  assert.equal(settings["Touch dwell delay"], "400 ms");
  assert.equal(settings["Calm mode"], "On");
  assert.equal(settings["Speech rate"], "0.80x");
  const defaults = buildPracticeSummary({}, new Date(2026, 11, 27));
  assert.equal(Object.fromEntries(defaults.settings)["Touch dwell delay"], "0 ms (Instant)");
  assert.equal(defaults.customWordCount, 0);

  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="btn-print-summary"/);
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  assert.match(css, /body\[data-print="summary"\]/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /function buildPrintSummary/);
});

test("v3 service worker cache is echobridge-v4 and precaches v3.js", () => {
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /echobridge-v4/);
  assert.doesNotMatch(sw, /echobridge-v3/);
  assert.match(sw, /"\.\/v3\.js"/);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.doesNotMatch(html, /<script[^>]+src="(?!\.\/)/);
});
