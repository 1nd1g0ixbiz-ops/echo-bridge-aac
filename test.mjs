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
  assert.match(sw, /echobridge-v2/);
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
