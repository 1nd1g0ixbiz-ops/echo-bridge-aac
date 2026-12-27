// EchoBridge v3 pure logic: calm mode, touch dwell delay, local backup and restore, practice summary.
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
  practiceTotals,
} from "./v2.js";

export const ACCESS_KEY = "echobridge_access_v3";

// Calm / low-sensory mode. Off by default so existing views stay unchanged.
export function normalizeCalm(value) {
  return value === true;
}

// Touch dwell / hold-to-activate delay. 0 ms (instant) is the default.
export const DWELL_OPTIONS_MS = Object.freeze([0, 200, 400, 700]);
export const DWELL_DEFAULT_MS = 0;

export function normalizeDwellMs(value) {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return DWELL_OPTIONS_MS.includes(n) ? n : DWELL_DEFAULT_MS;
}

export function normalizeAccessSettings(input) {
  const src = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  return { calm: normalizeCalm(src.calm), dwellMs: normalizeDwellMs(src.dwellMs) };
}

export function loadAccessSettings(storage, key = ACCESS_KEY) {
  try {
    const raw = storage.getItem(key);
    return normalizeAccessSettings(raw ? JSON.parse(raw) : {});
  } catch {
    return normalizeAccessSettings({});
  }
}

export function saveAccessSettings(storage, key, settings) {
  const clean = normalizeAccessSettings(settings);
  try {
    storage.setItem(key, JSON.stringify(clean));
  } catch {
    // Storage unavailable. Settings still apply for this session.
  }
  return clean;
}

// Decide whether a tile activation waits for a hold.
// Keyboard, switch scan, and assistive click() activations carry detail 0 and always stay instant.
export function dwellApplies(dwellMs, clickDetail) {
  return normalizeDwellMs(dwellMs) > 0 && Number(clickDetail) > 0;
}

// Local-only backup file.
export const BACKUP_VERSION = 3;
export const BACKUP_KIND = "settings-backup";
export const BACKUP_MAX_CHARS = 512 * 1024;
const PRACTICE_COUNT_MAX = 100000;
const PRACTICE_CARD_IDS = new Set(PRACTICE_DECKS.flatMap((d) => d.cards.map((c) => c.id)));

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function buildBackup(snapshot, exportedAt = new Date().toISOString()) {
  const src = isPlainObject(snapshot) ? snapshot : {};
  const access = normalizeAccessSettings(src);
  return {
    app: "EchoBridge",
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt: String(exportedAt),
    customWords: validateCustomPack({ words: Array.isArray(src.customWords) ? src.customWords : [] }),
    practice: normalizePracticeProgress(src.practice),
    speech: normalizeSpeechSettings(src.speech),
    calm: access.calm,
    dwellMs: access.dwellMs,
  };
}

export function exportBackup(snapshot, exportedAt) {
  return JSON.stringify(buildBackup(snapshot, exportedAt), null, 2);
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

// Strict validation. Returns clean state or throws an Error with a clear, user-facing message.
export function parseBackup(raw) {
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
  if (parsed.version !== BACKUP_VERSION) fail("Backup version is not supported.");
  if (typeof parsed.calm !== "boolean") fail("Backup calm mode setting is invalid.");
  if (typeof parsed.dwellMs !== "number" || !DWELL_OPTIONS_MS.includes(parsed.dwellMs)) {
    fail("Backup dwell delay must be 0, 200, 400, or 700 ms.");
  }
  return {
    customWords: checkCustomWords(parsed.customWords),
    practice: checkPractice(parsed.practice),
    speech: checkSpeech(parsed.speech),
    calm: parsed.calm,
    dwellMs: parsed.dwellMs,
  };
}

// Printable 1-page practice summary. Counts and settings only. No names or personal details.
export function buildPracticeSummary(snapshot, date = new Date()) {
  const src = isPlainObject(snapshot) ? snapshot : {};
  const practice = normalizePracticeProgress(src.practice);
  const decks = PRACTICE_DECKS.map((deck) => {
    let practiced = 0;
    let independent = 0;
    let cardsStarted = 0;
    for (const card of deck.cards) {
      const counts = practice.cards[card.id] || { practiced: 0, independent: 0 };
      practiced += counts.practiced;
      independent += counts.independent;
      if (counts.practiced || counts.independent) cardsStarted += 1;
    }
    return { id: deck.id, title: deck.title, cardCount: deck.cards.length, cardsStarted, practiced, independent };
  });
  const speech = normalizeSpeechSettings(src.speech);
  const access = normalizeAccessSettings(src);
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return {
    title: "EchoBridge Practice Summary",
    date: d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()),
    decks,
    totals: practiceTotals(practice),
    customWordCount: Array.isArray(src.customWords) ? src.customWords.length : 0,
    settings: [
      ["Speak mode", speech.mode === "build" ? "Build Phrase" : "Instant Speak"],
      ["Soft echo in Build Phrase", speech.echoWords ? "On" : "Off"],
      ["Speech voice", speech.voiceURI ? "Saved device voice" : "System default voice"],
      ["Speech rate", speech.rate.toFixed(2) + "x"],
      ["Speech pitch", speech.pitch.toFixed(2)],
      ["Touch dwell delay", access.dwellMs === 0 ? "0 ms (Instant)" : access.dwellMs + " ms"],
      ["Calm mode", access.calm ? "On" : "Off"],
    ],
  };
}
