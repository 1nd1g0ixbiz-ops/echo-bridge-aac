// EchoBridge v4 pure logic: caregiver custom tiles, speech pace presets, and Slow Echo modeling.
// Zero dependencies. Zero network. Everything persists only in local browser storage.

import { validateCustomPack } from "./packs.js";
import {
  PRACTICE_DECKS,
  SPEAK_MODES,
  RATE_MIN,
  RATE_MAX,
  PITCH_MIN,
  PITCH_MAX,
  normalizeSpeechSettings,
  normalizePracticeProgress,
} from "./v2.js";
import { DWELL_OPTIONS_MS, normalizeAccessSettings } from "./v3.js";

export const CUSTOM_TILES_KEY = "echobridge_custom_tiles_v4";
export const MAX_CUSTOM_TILES = 48;
export const TILE_LIMITS = Object.freeze({ label: 32, spoken: 80, icon: 8, id: 64 });

// Categories match the locked core grid categories, plus "My Words" for tiles that fit none of them.
export const TILE_CATEGORIES = Object.freeze([
  Object.freeze({ id: "my-words", label: "My Words" }),
  Object.freeze({ id: "pronoun", label: "Pronoun" }),
  Object.freeze({ id: "verb", label: "Verb" }),
  Object.freeze({ id: "social", label: "Social" }),
  Object.freeze({ id: "need", label: "Need" }),
  Object.freeze({ id: "state", label: "State" }),
  Object.freeze({ id: "control", label: "Control" }),
]);
const CATEGORY_IDS = new Set(TILE_CATEGORIES.map((c) => c.id));

export const TILE_ACCENTS = Object.freeze([
  Object.freeze({ id: "auto", label: "Match category" }),
  Object.freeze({ id: "blue", label: "Blue" }),
  Object.freeze({ id: "green", label: "Green" }),
  Object.freeze({ id: "amber", label: "Amber" }),
  Object.freeze({ id: "rose", label: "Rose" }),
  Object.freeze({ id: "violet", label: "Violet" }),
  Object.freeze({ id: "slate", label: "Slate" }),
]);
const ACCENT_IDS = new Set(TILE_ACCENTS.map((a) => a.id));

// Built-in offline icon set. No image files and no network.
export const TILE_ICONS = Object.freeze([
  "\u2B50", "\u2764\uFE0F", "\u{1F600}", "\u{1F622}", "\u{1F620}", "\u{1F634}",
  "\u{1F34E}", "\u{1F34C}", "\u{1F35E}", "\u{1F95B}", "\u{1F4A7}", "\u{1F36A}",
  "\u{1F3E0}", "\u{1F333}", "\u{1F697}", "\u{1F68C}", "\u{1F3EB}", "\u{1F6CF}\uFE0F",
  "\u{1F4D6}", "\u26BD", "\u{1F3B5}", "\u{1F9F8}", "\u{1F3A8}", "\u{1F9E9}",
  "\u{1F469}", "\u{1F468}", "\u{1F9D2}", "\u{1F436}", "\u{1F431}", "\u{1F91D}",
  "\u2705", "\u274C", "\u{1F44D}", "\u{1F64F}", "\u23F8\uFE0F", "\u{1F6BB}",
]);
const ICON_SET = new Set(TILE_ICONS);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

// Strip angle brackets, control characters, and collapse whitespace. Rendering also uses textContent only.
function cleanText(value, max) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value)
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

// A plain text symbol is a short run with no letters-as-markup and no angle brackets.
export function isPlainSymbol(value) {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (!s || [...s].length > 4) return false;
  return !/[<>&"'\u0000-\u001F\u007F]/.test(s);
}

export function normalizeTileIcon(value) {
  if (typeof value !== "string") return "";
  const s = value.trim();
  if (!s) return "";
  if (ICON_SET.has(s)) return s;
  return isPlainSymbol(s) ? s : "";
}

function makeId() {
  return "ct-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

// Custom tile shape: { id, label, spoken, category, icon, accent }
export function normalizeCustomTile(input) {
  if (!isPlainObject(input)) throw new Error("Custom tile must be an object.");
  const label = cleanText(input.label, TILE_LIMITS.label);
  if (!label) throw new Error("Custom tile needs a label.");
  const spoken = cleanText(input.spoken, TILE_LIMITS.spoken) || label;
  const category = CATEGORY_IDS.has(input.category) ? input.category : "my-words";
  const accent = ACCENT_IDS.has(input.accent) ? input.accent : "auto";
  const icon = normalizeTileIcon(input.icon);
  const rawId = cleanText(input.id, TILE_LIMITS.id);
  const id = /^[A-Za-z0-9_-]+$/.test(rawId) ? rawId : makeId();
  return { id, label, spoken, category, icon, accent };
}

function dedupeIds(tiles) {
  const seen = new Set();
  return tiles.map((t) => {
    if (!seen.has(t.id)) {
      seen.add(t.id);
      return t;
    }
    const fresh = { ...t, id: makeId() };
    seen.add(fresh.id);
    return fresh;
  });
}

// Lenient read for local storage: drops bad entries, caps the count.
export function normalizeCustomTiles(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  const list = Array.isArray(parsed) ? parsed : isPlainObject(parsed) && Array.isArray(parsed.tiles) ? parsed.tiles : [];
  const out = [];
  for (const item of list) {
    if (out.length >= MAX_CUSTOM_TILES) break;
    try {
      out.push(normalizeCustomTile(item));
    } catch {
      // Skip invalid stored tiles.
    }
  }
  return dedupeIds(out);
}

export function loadCustomTiles(storage, key = CUSTOM_TILES_KEY) {
  try {
    const raw = storage.getItem(key);
    return raw === null || raw === undefined ? [] : normalizeCustomTiles(raw);
  } catch {
    return [];
  }
}

export function saveCustomTiles(storage, key, tiles) {
  const clean = normalizeCustomTiles(Array.isArray(tiles) ? tiles : []);
  try {
    storage.setItem(key, JSON.stringify({ version: 1, tiles: clean }));
  } catch {
    // Storage unavailable. Tiles still apply for this session.
  }
  return clean;
}

export function addCustomTile(tiles, input) {
  const list = Array.isArray(tiles) ? tiles : [];
  if (list.length >= MAX_CUSTOM_TILES) throw new Error("Custom tile limit reached (" + MAX_CUSTOM_TILES + ").");
  const tile = normalizeCustomTile({ ...(isPlainObject(input) ? input : {}), id: undefined });
  return [...list.map((t) => ({ ...t })), tile];
}

export function updateCustomTile(tiles, id, patch) {
  const index = tiles.findIndex((t) => t.id === id);
  if (index < 0) throw new Error("Custom tile not found.");
  const merged = normalizeCustomTile({ ...tiles[index], ...(isPlainObject(patch) ? patch : {}), id });
  return tiles.map((t, i) => (i === index ? merged : { ...t }));
}

export function deleteCustomTile(tiles, id) {
  if (!tiles.some((t) => t.id === id)) throw new Error("Custom tile not found.");
  return tiles.filter((t) => t.id !== id).map((t) => ({ ...t }));
}

// Speech pace presets. They set the same persisted speech rate as the slider.
export const PACE_PRESETS = Object.freeze([
  Object.freeze({ id: "slow", label: "Slow", rate: 0.75 }),
  Object.freeze({ id: "normal", label: "Normal", rate: 0.95 }),
  Object.freeze({ id: "brisk", label: "Brisk", rate: 1.1 }),
]);

export function paceForRate(rate) {
  const n = Number(rate);
  const hit = PACE_PRESETS.find((p) => Math.abs(p.rate - n) < 0.001);
  return hit ? hit.id : null;
}

export function rateForPace(id) {
  const hit = PACE_PRESETS.find((p) => p.id === id);
  return hit ? hit.rate : null;
}

// Slow Echo modeling pace. Fixed, and never written back to the saved rate.
export const SLOW_ECHO_RATE = 0.72;

export function slowEchoRate() {
  return Math.max(RATE_MIN, Math.min(RATE_MAX, SLOW_ECHO_RATE));
}

// The phrase Slow Echo replays: the sentence strip if it has words, otherwise the last spoken phrase.
export function slowEchoText(stripSpeechText, lastSpoken) {
  const strip = typeof stripSpeechText === "string" ? stripSpeechText.trim() : "";
  if (strip) return strip.slice(0, 400);
  const last = typeof lastSpoken === "string" ? lastSpoken.trim() : "";
  return last.slice(0, 400);
}

// Local-only backup, version 4. Version 3 files stay importable.
export const BACKUP_VERSION_V4 = 4;
export const BACKUP_VERSION_V3 = 3;
export const BACKUP_KIND = "settings-backup";
export const BACKUP_MAX_CHARS = 512 * 1024;
const PRACTICE_COUNT_MAX = 100000;
const PRACTICE_CARD_IDS = new Set(PRACTICE_DECKS.flatMap((d) => d.cards.map((c) => c.id)));

export function buildBackupV4(snapshot, exportedAt = new Date().toISOString()) {
  const src = isPlainObject(snapshot) ? snapshot : {};
  const access = normalizeAccessSettings(src);
  const speech = normalizeSpeechSettings(src.speech);
  return {
    app: "EchoBridge",
    kind: BACKUP_KIND,
    version: BACKUP_VERSION_V4,
    exportedAt: String(exportedAt),
    customWords: validateCustomPack({ words: Array.isArray(src.customWords) ? src.customWords : [] }),
    practice: normalizePracticeProgress(src.practice),
    speech,
    speechRate: speech.rate,
    calm: access.calm,
    dwellMs: access.dwellMs,
    customTiles: normalizeCustomTiles(Array.isArray(src.customTiles) ? src.customTiles : []),
  };
}

export function exportBackupV4(snapshot, exportedAt) {
  return JSON.stringify(buildBackupV4(snapshot, exportedAt), null, 2);
}

function fail(message) {
  throw new Error(message);
}

function checkSpeech(speech) {
  if (!isPlainObject(speech)) fail("Backup is missing speech settings.");
  if (typeof speech.voiceURI !== "string" || speech.voiceURI.length > 200) fail("Backup speech voice is invalid.");
  if (typeof speech.rate !== "number" || !Number.isFinite(speech.rate) || speech.rate < RATE_MIN || speech.rate > RATE_MAX) {
    fail("Backup speech rate is outside 0.6 to 1.3.");
  }
  if (typeof speech.pitch !== "number" || !Number.isFinite(speech.pitch) || speech.pitch < PITCH_MIN || speech.pitch > PITCH_MAX) {
    fail("Backup speech pitch is outside 0.8 to 1.2.");
  }
  if (!SPEAK_MODES.includes(speech.mode)) fail("Backup speak mode is invalid.");
  if (typeof speech.echoWords !== "boolean") fail("Backup echo setting is invalid.");
  return normalizeSpeechSettings(speech);
}

function checkPractice(practice) {
  if (!isPlainObject(practice) || !isPlainObject(practice.cards)) fail("Backup is missing guided practice counters.");
  for (const [id, counts] of Object.entries(practice.cards)) {
    if (!PRACTICE_CARD_IDS.has(id)) fail("Backup has an unknown practice card.");
    if (!isPlainObject(counts)) fail("Backup practice counters are invalid.");
    for (const kind of ["practiced", "independent"]) {
      const n = counts[kind];
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > PRACTICE_COUNT_MAX) {
        fail("Backup practice counters must be whole numbers from 0 to " + PRACTICE_COUNT_MAX + ".");
      }
    }
  }
  return normalizePracticeProgress(practice);
}

function checkCustomWords(words) {
  if (!Array.isArray(words)) fail("Backup is missing a custom words list.");
  for (const word of words) {
    if (!isPlainObject(word) || typeof word.label !== "string") fail("Backup custom words are invalid.");
  }
  try {
    return validateCustomPack({ words });
  } catch (err) {
    return fail("Backup custom words are invalid. " + (err && err.message ? err.message : ""));
  }
}

// Strict: any invalid tile rejects the whole file.
function checkCustomTiles(tiles) {
  if (!Array.isArray(tiles)) fail("Backup is missing a custom tiles list.");
  if (tiles.length > MAX_CUSTOM_TILES) fail("Backup has more than " + MAX_CUSTOM_TILES + " custom tiles.");
  const ids = new Set();
  return tiles.map((tile) => {
    if (!isPlainObject(tile) || typeof tile.label !== "string") fail("Backup custom tiles are invalid.");
    for (const key of ["spoken", "category", "icon", "accent", "id"]) {
      if (tile[key] !== undefined && typeof tile[key] !== "string") fail("Backup custom tiles are invalid.");
    }
    if (tile.category !== undefined && !CATEGORY_IDS.has(tile.category)) fail("Backup custom tile category is unknown.");
    if (tile.accent !== undefined && !ACCENT_IDS.has(tile.accent)) fail("Backup custom tile accent is unknown.");
    if (tile.icon !== undefined && tile.icon !== "" && normalizeTileIcon(tile.icon) !== tile.icon.trim()) {
      fail("Backup custom tile icon is not in the built-in set or a plain symbol.");
    }
    if (/[<>]/.test(tile.label) || (typeof tile.spoken === "string" && /[<>]/.test(tile.spoken))) {
      fail("Backup custom tile text contains disallowed characters.");
    }
    if (tile.label.length > TILE_LIMITS.label || (typeof tile.spoken === "string" && tile.spoken.length > TILE_LIMITS.spoken)) {
      fail("Backup custom tile text is too long.");
    }
    let clean;
    try {
      clean = normalizeCustomTile(tile);
    } catch {
      return fail("Backup custom tiles are invalid.");
    }
    if (ids.has(clean.id)) fail("Backup custom tiles have duplicate ids.");
    ids.add(clean.id);
    return clean;
  });
}

// Strict validation for version 3 and version 4 backups.
// Returns clean state. customTiles is null for a version 3 file, meaning keep the tiles already on this device.
export function parseBackupAny(raw) {
  if (typeof raw !== "string") fail("Backup must be a JSON text file.");
  if (raw.length > BACKUP_MAX_CHARS) fail("Backup file is too large (limit 512 KB).");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail("Backup file is not valid JSON.");
  }
  if (!isPlainObject(parsed)) fail("Backup must be a JSON object.");
  if (parsed.app !== "EchoBridge" || parsed.kind !== BACKUP_KIND) fail("This file is not an EchoBridge settings backup.");
  if (parsed.version !== BACKUP_VERSION_V3 && parsed.version !== BACKUP_VERSION_V4) fail("Backup version is not supported.");
  if (typeof parsed.calm !== "boolean") fail("Backup calm mode setting is invalid.");
  if (typeof parsed.dwellMs !== "number" || !DWELL_OPTIONS_MS.includes(parsed.dwellMs)) {
    fail("Backup dwell delay must be 0, 200, 400, or 700 ms.");
  }
  let speech = checkSpeech(parsed.speech);
  let customTiles = null;
  if (parsed.version === BACKUP_VERSION_V4) {
    if (typeof parsed.speechRate !== "number" || !Number.isFinite(parsed.speechRate) || parsed.speechRate < RATE_MIN || parsed.speechRate > RATE_MAX) {
      fail("Backup speech pace is outside 0.6 to 1.3.");
    }
    speech = { ...speech, rate: Math.round(parsed.speechRate * 100) / 100 };
    customTiles = checkCustomTiles(parsed.customTiles);
  }
  return {
    version: parsed.version,
    customWords: checkCustomWords(parsed.customWords),
    practice: checkPractice(parsed.practice),
    speech,
    calm: parsed.calm,
    dwellMs: parsed.dwellMs,
    customTiles,
  };
}
