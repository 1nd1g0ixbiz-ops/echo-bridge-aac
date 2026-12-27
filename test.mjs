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
  assert.match(sw, /echobridge-v7/);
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
  assert.equal([...html.matchAll(/data-scan="strip"/g)].length, 8);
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
  assert.equal([...app.matchAll(/bindDwellTile\(btn, \(\) =>/g)].length, 4, "Core, Fringe, custom tiles, and Quick Phrases use dwell");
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

test("service worker cache is echobridge-v7 and precaches v3.js and v5.js", () => {
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /echobridge-v7/);
  assert.doesNotMatch(sw, /echobridge-v3/);
  assert.match(sw, /"\.\/v3\.js"/);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.doesNotMatch(html, /<script[^>]+src="(?!\.\/)/);
});

import {
  CUSTOM_TILES_KEY,
  MAX_CUSTOM_TILES,
  TILE_CATEGORIES,
  TILE_ACCENTS,
  TILE_ICONS,
  TILE_LIMITS,
  PACE_PRESETS,
  SLOW_ECHO_RATE,
  normalizeCustomTile,
  normalizeCustomTiles,
  normalizeTileIcon,
  loadCustomTiles,
  saveCustomTiles,
  addCustomTile,
  updateCustomTile,
  deleteCustomTile,
  paceForRate,
  rateForPace,
  slowEchoRate,
  slowEchoText,
  buildBackupV4,
  exportBackupV4,
  parseBackupAny,
} from "./v4.js";

function v4MemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

test("v4 custom tiles support add, edit, delete with bounded count", () => {
  assert.equal(MAX_CUSTOM_TILES, 48);
  let tiles = [];
  tiles = addCustomTile(tiles, { label: "Juice", spoken: "I want juice", category: "need", icon: TILE_ICONS[0], accent: "amber" });
  tiles = addCustomTile(tiles, { label: "Grandma" });
  assert.equal(tiles.length, 2);
  assert.deepEqual(
    { label: tiles[0].label, spoken: tiles[0].spoken, category: tiles[0].category, icon: tiles[0].icon, accent: tiles[0].accent },
    { label: "Juice", spoken: "I want juice", category: "need", icon: TILE_ICONS[0], accent: "amber" }
  );
  assert.equal(tiles[1].spoken, "Grandma", "Spoken phrase defaults to the label");
  assert.equal(tiles[1].category, "my-words");
  assert.equal(tiles[1].accent, "auto");
  const id = tiles[0].id;
  tiles = updateCustomTile(tiles, id, { label: "Apple juice", category: "verb", accent: "green" });
  assert.equal(tiles[0].id, id);
  assert.equal(tiles[0].label, "Apple juice");
  assert.equal(tiles[0].spoken, "I want juice", "Edit keeps fields not in the patch");
  assert.equal(tiles[0].category, "verb");
  tiles = deleteCustomTile(tiles, id);
  assert.deepEqual(tiles.map((t) => t.label), ["Grandma"]);
  assert.throws(() => deleteCustomTile(tiles, "missing"), /not found/);
  assert.throws(() => updateCustomTile(tiles, "missing", { label: "x" }), /not found/);
  assert.throws(() => addCustomTile(tiles, { label: "   " }), /label/);

  let full = [];
  for (let i = 0; i < MAX_CUSTOM_TILES; i++) full = addCustomTile(full, { label: "Tile " + i });
  assert.equal(full.length, 48);
  assert.throws(() => addCustomTile(full, { label: "One too many" }), /limit/);

  assert.ok(TILE_CATEGORIES.some((c) => c.id === "my-words" && c.label === "My Words"));
  for (const cat of ["pronoun", "verb", "social", "need", "state", "control"]) {
    assert.ok(TILE_CATEGORIES.some((c) => c.id === cat), "Category matches core category " + cat);
  }
  assert.ok(TILE_ACCENTS.length >= 4);
  assert.ok(TILE_ICONS.length >= 12);
});

test("v4 custom tiles bound lengths, fall back on unknown category or accent, and persist locally", () => {
  const long = normalizeCustomTile({
    label: "L".repeat(100),
    spoken: "S".repeat(200),
    category: "unknown",
    accent: "neon",
    id: "bad id!",
  });
  assert.equal(long.label.length, TILE_LIMITS.label);
  assert.equal(long.spoken.length, TILE_LIMITS.spoken);
  assert.equal(long.category, "my-words");
  assert.equal(long.accent, "auto");
  assert.match(long.id, /^[A-Za-z0-9_-]+$/);

  const storage = v4MemoryStorage();
  assert.deepEqual(loadCustomTiles(storage), []);
  const saved = saveCustomTiles(storage, CUSTOM_TILES_KEY, addCustomTile([], { label: "Park", category: "social" }));
  assert.deepEqual(loadCustomTiles(storage, CUSTOM_TILES_KEY), saved);
  storage.setItem(CUSTOM_TILES_KEY, "{not json");
  assert.deepEqual(loadCustomTiles(storage, CUSTOM_TILES_KEY), []);
  const many = Array.from({ length: 80 }, (_, i) => ({ label: "T" + i }));
  storage.setItem(CUSTOM_TILES_KEY, JSON.stringify({ tiles: [...many, { label: "" }, null, 7] }));
  assert.equal(loadCustomTiles(storage, CUSTOM_TILES_KEY).length, 48);
  const dup = normalizeCustomTiles([{ id: "same", label: "A" }, { id: "same", label: "B" }]);
  assert.notEqual(dup[0].id, dup[1].id);
});

test("v4 custom tile text and icons are sanitized against HTML injection", () => {
  const tile = normalizeCustomTile({
    label: "<img src=x onerror=alert(1)>",
    spoken: "<script>alert(1)</script>",
    icon: "<b>",
  });
  assert.equal(/[<>]/.test(tile.label), false);
  assert.equal(/[<>]/.test(tile.spoken), false);
  assert.equal(tile.icon, "");
  assert.equal(normalizeTileIcon(TILE_ICONS[3]), TILE_ICONS[3]);
  assert.equal(normalizeTileIcon("Ab"), "Ab", "Short plain text symbols are allowed");
  assert.equal(normalizeTileIcon("toolong"), "");
  assert.equal(normalizeTileIcon('"x'), "");
  assert.equal(normalizeTileIcon(42), "");
  const ctrl = normalizeCustomTile({ label: "Hi\u0000\u202Ethere" });
  assert.equal(ctrl.label, "Hi there");

  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const render = app.slice(app.indexOf("function renderCustomTiles"), app.indexOf("function setCustomTileStatus"));
  assert.ok(render.length > 100);
  assert.equal(/innerHTML/.test(render), false, "Custom tiles render with textContent only");
  assert.match(render, /bindDwellTile\(btn,/);
  assert.match(app, /#custom-tile-grid \.custom-tile/);
});

test("v4 backup exports version 4 with custom tiles and speech pace, and imports version 3", () => {
  const tiles = addCustomTile(addCustomTile([], { label: "Juice", category: "need" }), { label: "Swing", icon: "Sw", accent: "blue" });
  const snap = { ...sampleSnapshot(), customTiles: tiles };
  const text = exportBackupV4(snap, "2026-01-01T00:00:00.000Z");
  const parsed = JSON.parse(text);
  assert.equal(parsed.version, 4);
  assert.equal(parsed.kind, "settings-backup");
  assert.equal(parsed.speechRate, 0.8);
  assert.equal(parsed.customTiles.length, 2);
  const restored = parseBackupAny(text);
  assert.equal(restored.version, 4);
  assert.deepEqual(restored.customTiles, tiles);
  assert.equal(restored.speech.rate, 0.8);
  assert.equal(restored.calm, true);
  assert.equal(restored.dwellMs, 400);
  assert.deepEqual(restored.customWords.map((w) => w.label), snap.customWords.map((w) => w.label));

  const v3 = exportBackup(sampleSnapshot(), "2026-01-01T00:00:00.000Z");
  const fromV3 = parseBackupAny(v3);
  assert.equal(fromV3.version, 3);
  assert.equal(fromV3.customTiles, null, "Version 3 import keeps custom tiles already on the device");
  assert.equal(fromV3.speech.rate, 0.8);
  assert.deepEqual(fromV3.practice.cards, snap.practice.cards);

  const paced = JSON.parse(text);
  paced.speechRate = 1.1;
  assert.equal(parseBackupAny(JSON.stringify(paced)).speech.rate, 1.1, "speechRate is the saved pace");
  assert.deepEqual(buildBackupV4({}).customTiles, []);
});

test("v4 backup import rejects bad versions, oversized files, and invalid custom tiles", () => {
  const base = JSON.parse(exportBackupV4({ ...sampleSnapshot(), customTiles: addCustomTile([], { label: "Juice" }) }));
  const mutate = (fn) => {
    const copy = JSON.parse(JSON.stringify(base));
    fn(copy);
    return JSON.stringify(copy);
  };
  assert.throws(() => parseBackupAny(mutate((b) => { b.version = 5; })), /version/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.version = 2; })), /version/);
  assert.throws(() => parseBackupAny(mutate((b) => { delete b.customTiles; })), /custom tiles/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles = {}; })), /custom tiles/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles = Array.from({ length: 49 }, (_, i) => ({ id: "t" + i, label: "T" })); })), /more than 48/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].label = "<b>x</b>"; })), /disallowed/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].label = "L".repeat(33); })), /too long/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].label = ""; })), /invalid/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].category = "secret"; })), /category/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].accent = "neon"; })), /accent/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].icon = "way too long symbol"; })), /icon/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles[0].spoken = 5; })), /invalid/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.customTiles.push({ ...b.customTiles[0] }); })), /duplicate/);
  assert.throws(() => parseBackupAny(mutate((b) => { delete b.speechRate; })), /pace/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.speechRate = 2; })), /pace/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.speechRate = "0.9"; })), /pace/);
  assert.throws(() => parseBackupAny(mutate((b) => { b.dwellMs = 123; })), /dwell/);
  assert.throws(() => parseBackupAny("x".repeat(BACKUP_MAX_CHARS + 1)), /too large/);
  assert.throws(() => parseBackupAny("{bad"), /not valid JSON/);
  assert.throws(() => parseBackupAny(JSON.stringify({ app: "Other" })), /not an EchoBridge/);

  const v3bad = JSON.parse(exportBackup(sampleSnapshot()));
  v3bad.speech.rate = 9;
  assert.throws(() => parseBackupAny(JSON.stringify(v3bad)), /rate/);
});

test("v4 speech pace presets and Slow Echo stay inside safe rate bounds", () => {
  assert.deepEqual(PACE_PRESETS.map((p) => [p.id, p.rate]), [["slow", 0.75], ["normal", 0.95], ["brisk", 1.1]]);
  assert.equal(paceForRate(0.75), "slow");
  assert.equal(paceForRate(0.95), "normal");
  assert.equal(paceForRate(1.1), "brisk");
  assert.equal(paceForRate(1.0), null);
  assert.equal(rateForPace("slow"), 0.75);
  assert.equal(rateForPace("nope"), null);
  assert.equal(SLOW_ECHO_RATE, 0.72);
  assert.equal(slowEchoRate(), 0.72);
  assert.ok(slowEchoRate() >= 0.6 && slowEchoRate() <= 1.3);
  assert.equal(slowEchoText("I want more", "Water"), "I want more");
  assert.equal(slowEchoText("", "Water"), "Water");
  assert.equal(slowEchoText("", ""), "");
  assert.equal(slowEchoText(null, undefined), "");

  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="btn-slow-echo"[^>]*data-scan="strip"/);
  assert.match(html, /data-pace="slow"/);
  assert.match(html, /data-pace="normal"/);
  assert.match(html, /data-pace="brisk"/);
  assert.match(html, /id="custom-tile-builder"/);
  assert.match(html, /id="custom-tile-grid"/);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const slow = app.slice(app.indexOf('getElementById("btn-slow-echo")'), app.indexOf('getElementById("btn-send-echo")'));
  assert.match(slow, /rate: slowEchoRate\(\)/);
  assert.equal(/persistSpeech|state\.speech\s*=/.test(slow), false, "Slow Echo never changes the saved rate");
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /\.\/v4\.js/);
});

import {
  V5_KEY,
  CAREGIVER_HOLD_MS,
  coreRef,
  customRef,
  firstThenChoices,
  normalizeFirstThen,
  loadV5Settings,
  saveV5Settings,
  pruneFirstThen,
  setFirstThenSlot,
  swapFirstThen,
  markFirstDone,
  firstThenSpeech,
  holdProgress,
  buildLowTechBoard,
  buildBackupV5,
  exportBackupV5,
  parseBackupV5,
} from "./v5.js";
import { buildBackupV4 as buildV4ForV5Test } from "./v4.js";
import { buildBackup as buildV3ForV5Test } from "./v3.js";

test("v5 First-Then state validates references and falls back safely when a custom tile is deleted", () => {
  const tiles = [{ id: "ct-park", label: "Park", spoken: "Go to the park" }];
  const choices = firstThenChoices(tiles);
  assert.equal(choices.length, 25);
  assert.equal(choices[0].ref, "core:i");
  let ft = setFirstThenSlot(null, "first", coreRef("eat"), tiles);
  ft = setFirstThenSlot(ft, "then", customRef("ct-park"), tiles);
  assert.deepEqual(ft, { firstId: "core:eat", thenId: "custom:ct-park", firstDone: false });
  assert.equal(firstThenSpeech(ft, tiles), "First Eat, then Go to the park");
  ft = markFirstDone(ft, tiles);
  assert.equal(ft.firstDone, true);
  const swapped = swapFirstThen(ft, tiles);
  assert.deepEqual(swapped, { firstId: "custom:ct-park", thenId: "core:eat", firstDone: false });
  // Orphan cleanup after the custom tile is deleted.
  const pruned = pruneFirstThen(ft, []);
  assert.deepEqual(pruned, { firstId: "core:eat", thenId: null, firstDone: true });
  assert.equal(firstThenSpeech(pruned, []), "");
  // Unknown refs, wrong types, and done without a First tile all fall back.
  assert.deepEqual(normalizeFirstThen({ firstId: "custom:gone", thenId: 7, firstDone: true }, tiles), { firstId: null, thenId: null, firstDone: false });
  assert.deepEqual(normalizeFirstThen("junk", tiles), { firstId: null, thenId: null, firstDone: false });
  assert.deepEqual(setFirstThenSlot(ft, "then", "core:nope", tiles).thenId, null);
  assert.equal(markFirstDone({ firstId: null, thenId: "core:eat", firstDone: false }, tiles).firstDone, false);
});

test("v5 First-Then and caregiver lock persist locally and default to unlocked", () => {
  const storage = v4MemoryStorage();
  const fresh = loadV5Settings(storage, []);
  assert.deepEqual(fresh, { firstThen: { firstId: null, thenId: null, firstDone: false }, caregiverLock: false });
  const saved = saveV5Settings(storage, { firstThen: { firstId: "core:play", thenId: "core:rest", firstDone: true }, caregiverLock: true }, []);
  assert.equal(saved.caregiverLock, true);
  assert.deepEqual(loadV5Settings(storage, []), saved);
  const corrupt = v4MemoryStorage({ [V5_KEY]: "{not json" });
  assert.equal(loadV5Settings(corrupt, []).caregiverLock, false);
  const truthy = v4MemoryStorage({ [V5_KEY]: JSON.stringify({ caregiverLock: "yes" }) });
  assert.equal(loadV5Settings(truthy, []).caregiverLock, false);
  assert.equal(CAREGIVER_HOLD_MS, 2000);
  assert.equal(holdProgress(1000), 0.5);
  assert.equal(holdProgress(5000), 1);
  assert.equal(holdProgress(-3), 0);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="btn-caregiver-settings"/);
  assert.match(html, /id="caregiver-lock-toggle"/);
  assert.match(html, /id="first-then-board"/);
});

test("v5 backup exports version 5 and imports version 5, 4, and 3 backups", () => {
  const snapshot = {
    customWords: [],
    practice: {},
    speech: { voiceURI: "", rate: 0.75, pitch: 1, mode: "instant", echoWords: true },
    calm: true,
    dwellMs: 200,
    customTiles: [{ id: "ct-park", label: "Park" }],
    firstThen: { firstId: "core:eat", thenId: "custom:ct-park", firstDone: true },
    caregiverLock: true,
  };
  const text = exportBackupV5(snapshot, "2026-01-01T00:00:00.000Z");
  const obj = JSON.parse(text);
  assert.equal(obj.version, 5);
  assert.equal(obj.caregiverLock, true);
  const restored = parseBackupV5(text);
  assert.equal(restored.version, 5);
  assert.deepEqual(restored.firstThen, snapshot.firstThen);
  assert.equal(restored.caregiverLock, true);
  assert.equal(restored.customTiles.length, 1);
  assert.equal(restored.speech.rate, 0.75);
  assert.equal(restored.calm, true);
  assert.equal(restored.dwellMs, 200);

  const v4 = parseBackupV5(JSON.stringify(buildV4ForV5Test(snapshot)));
  assert.equal(v4.version, 4);
  assert.equal(v4.customTiles.length, 1);
  assert.equal(v4.firstThen, null);
  assert.equal(v4.caregiverLock, null);

  const v3 = parseBackupV5(JSON.stringify(buildV3ForV5Test(snapshot)));
  assert.equal(v3.version, 3);
  assert.equal(v3.customTiles, null);
  assert.equal(v3.firstThen, null);
  assert.equal(v3.caregiverLock, null);

  // Orphan reference inside a valid v5 file falls back to empty.
  const orphan = parseBackupV5(JSON.stringify({ ...obj, firstThen: { firstId: "custom:missing", thenId: "core:eat", firstDone: true } }));
  assert.deepEqual(orphan.firstThen, { firstId: null, thenId: "core:eat", firstDone: false });

  assert.throws(() => parseBackupV5(JSON.stringify({ ...obj, caregiverLock: "on" })), /caregiver lock/);
  assert.throws(() => parseBackupV5(JSON.stringify({ ...obj, firstThen: { firstId: 3, thenId: null, firstDone: false } })), /First-Then/);
  assert.throws(() => parseBackupV5(JSON.stringify({ ...obj, firstThen: { firstId: null, thenId: null, firstDone: "yes" } })), /First-Then/);
  assert.throws(() => parseBackupV5(JSON.stringify({ ...obj, version: 6 })), /version/);
  assert.throws(() => parseBackupV5("x".repeat(512 * 1024 + 1)), /too large/);
  assert.equal(buildBackupV5({}).caregiverLock, false);
});

test("v5 low-tech print board keeps the locked core layout and lists custom tiles as plain text", () => {
  const board = buildLowTechBoard([{ id: "ct-a", label: "<b>Park</b>", icon: "" }, { id: "ct-b", label: "Snack" }]);
  assert.equal(board.core.length, 24);
  assert.deepEqual(board.core.map((c) => c.label).slice(0, 6), ["I", "You", "Want", "More", "Help", "Stop"]);
  assert.deepEqual(board.core[23], { label: "Love", cat: "social", row: 3, col: 5 });
  assert.deepEqual(board.custom.map((t) => t.label), ["bPark/b", "Snack"]);
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const fn = app.slice(app.indexOf("function buildLowTechPrint"), app.indexOf("function initV5"));
  assert.ok(fn.length > 100);
  assert.doesNotMatch(fn, /innerHTML/);
  assert.match(fn, /textContent/);
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  assert.match(html, /id="btn-print-lowtech"[^>]*>Print Low-Tech Board</);
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  assert.match(css, /size: letter landscape/);
  assert.match(css, /body\[data-print="lowtech"\]/);
});

import { QUICK_PHRASES, quickPhraseById, slowEchoSource } from "./v51.js";

test("v5.1 Quick Phrases define the six fixed self-advocacy phrases in order", () => {
  assert.deepEqual(QUICK_PHRASES.map((p) => p.text), [
    "I need a break",
    "Too loud",
    "All done",
    "Help please",
    "Water please",
    "Wait please",
  ]);
  assert.equal(new Set(QUICK_PHRASES.map((p) => p.id)).size, 6);
  assert.ok(Object.isFrozen(QUICK_PHRASES));
  assert.ok(QUICK_PHRASES.every((p) => Object.isFrozen(p)));
  assert.equal(quickPhraseById("water").text, "Water please");
  assert.equal(quickPhraseById("missing"), null);
  assert.equal(quickPhraseById(null), null);
  assert.equal(quickPhraseById("__proto__"), null);
});

test("v5.1 Slow Echo replays a tapped Quick Phrase, then returns to the strip after the strip changes", () => {
  assert.equal(slowEchoSource("I want", "Water please", true), "Water please");
  assert.equal(slowEchoSource("", "Too loud", true), "Too loud");
  assert.equal(slowEchoSource("I want", "", true), "I want");
  assert.equal(slowEchoSource("I want", "Water please", false), "I want");
  assert.equal(slowEchoSource("", "Help", false), "Help");
  assert.equal(slowEchoSource("", "", false), "");
  assert.equal(slowEchoSource("I want", "Water please", "yes"), "I want");
});

test("v5.1 Quick Phrases strip sits below the locked core grid and joins dwell and scan", () => {
  const html = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const gridAt = html.indexOf('id="core-grid"');
  const quickAt = html.indexOf('id="quick-phrases"');
  assert.ok(gridAt > 0 && quickAt > gridAt, "Quick Phrases must come after the core grid");
  const app = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  assert.match(app, /btn\.dataset\.scan = "quick"/);
  assert.match(app, /bindDwellTile\(btn, \(\) => speakQuickPhrase\(phrase\.id\)\)/);
  assert.match(app, /#quick-phrases-list \.quick-phrase/);
  const sw = fs.readFileSync(path.join(__dirname, "sw.js"), "utf8");
  assert.match(sw, /"\.\/v51\.js"/);
});

test("v5.1 First-Then slots stay in one equal-width row at every width", () => {
  const css = fs.readFileSync(path.join(__dirname, "styles.css"), "utf8");
  const block = css.slice(css.indexOf(".first-then-slots {"));
  const rule = block.slice(0, block.indexOf("}"));
  assert.match(rule, /display: grid/);
  assert.match(rule, /grid-template-columns: minmax\(0, 1fr\) auto minmax\(0, 1fr\)/);
  assert.doesNotMatch(rule, /flex-wrap/);
});
