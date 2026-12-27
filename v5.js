// EchoBridge v5 pure logic: First-Then visual transition board, caregiver settings lock, low-tech print board, and version 5 backups.
// Zero dependencies. Zero network. Everything persists only in local browser storage.

import { CORE_WORDS } from "./core.js";
import { normalizeCustomTiles } from "./v4.js";
import { parseBackupAny, BACKUP_KIND, BACKUP_MAX_CHARS, buildBackupV4 } from "./v4.js";

export const V5_KEY = "echobridge_v5";
export const BACKUP_VERSION_V5 = 5;
export const CAREGIVER_HOLD_MS = 2000;
export const CORE_REF_PREFIX = "core:";
export const CUSTOM_REF_PREFIX = "custom:";

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function emptyFirstThen() {
  return { firstId: null, thenId: null, firstDone: false };
}

export function coreRef(id) {
  return CORE_REF_PREFIX + String(id);
}

export function customRef(id) {
  return CUSTOM_REF_PREFIX + String(id);
}

const CORE_REFS = new Set(CORE_WORDS.map((w) => coreRef(w.id)));

// Every tile that First-Then can point at: the 24 locked core words, then caregiver custom tiles.
export function firstThenChoices(customTiles) {
  const core = CORE_WORDS.map((w) => ({ ref: coreRef(w.id), label: w.label, spoken: w.label, icon: "", source: "core" }));
  const custom = normalizeCustomTiles(Array.isArray(customTiles) ? customTiles : []).map((t) => ({
    ref: customRef(t.id),
    label: t.label,
    spoken: t.spoken || t.label,
    icon: t.icon || "",
    source: "custom",
  }));
  return [...core, ...custom];
}

function knownRefs(customTiles) {
  const set = new Set(CORE_REFS);
  for (const t of normalizeCustomTiles(Array.isArray(customTiles) ? customTiles : [])) set.add(customRef(t.id));
  return set;
}

function cleanRef(value, known) {
  if (typeof value !== "string") return null;
  const s = value.trim();
  if (!s || s.length > 80) return null;
  return known.has(s) ? s : null;
}

// Lenient normalization for stored state. Unknown or deleted tile references fall back to empty.
export function normalizeFirstThen(input, customTiles) {
  if (!isPlainObject(input)) return emptyFirstThen();
  const known = knownRefs(customTiles);
  const firstId = cleanRef(input.firstId, known);
  const thenId = cleanRef(input.thenId, known);
  return { firstId, thenId, firstDone: Boolean(firstId) && input.firstDone === true };
}

export function normalizeCaregiverLock(value) {
  return value === true;
}

export function normalizeV5Settings(input, customTiles) {
  const src = isPlainObject(input) ? input : {};
  return {
    firstThen: normalizeFirstThen(src.firstThen, customTiles),
    caregiverLock: normalizeCaregiverLock(src.caregiverLock),
  };
}

export function loadV5Settings(storage, customTiles, key = V5_KEY) {
  try {
    const raw = storage.getItem(key);
    if (raw === null || raw === undefined) return normalizeV5Settings({}, customTiles);
    return normalizeV5Settings(JSON.parse(raw), customTiles);
  } catch {
    return normalizeV5Settings({}, customTiles);
  }
}

export function saveV5Settings(storage, settings, customTiles, key = V5_KEY) {
  const clean = normalizeV5Settings(settings, customTiles);
  try {
    storage.setItem(key, JSON.stringify({ version: 1, firstThen: clean.firstThen, caregiverLock: clean.caregiverLock }));
  } catch {
    // Storage unavailable. Settings still apply for this session.
  }
  return clean;
}

// Drop references to custom tiles that no longer exist. Returns a new state.
export function pruneFirstThen(firstThen, customTiles) {
  return normalizeFirstThen(firstThen, customTiles);
}

export function setFirstThenSlot(firstThen, slot, ref, customTiles) {
  const current = normalizeFirstThen(firstThen, customTiles);
  const known = knownRefs(customTiles);
  const clean = ref === null ? null : cleanRef(ref, known);
  if (slot === "first") return { firstId: clean, thenId: current.thenId, firstDone: false };
  if (slot === "then") return { ...current, thenId: clean };
  return current;
}

export function swapFirstThen(firstThen, customTiles) {
  const current = normalizeFirstThen(firstThen, customTiles);
  return { firstId: current.thenId, thenId: current.firstId, firstDone: false };
}

export function clearFirstThen() {
  return emptyFirstThen();
}

export function markFirstDone(firstThen, customTiles) {
  const current = normalizeFirstThen(firstThen, customTiles);
  if (!current.firstId) return current;
  return { ...current, firstDone: true };
}

export function resetFirstDone(firstThen, customTiles) {
  return { ...normalizeFirstThen(firstThen, customTiles), firstDone: false };
}

export function resolveFirstThen(firstThen, customTiles) {
  const current = normalizeFirstThen(firstThen, customTiles);
  const choices = firstThenChoices(customTiles);
  const find = (ref) => (ref ? choices.find((c) => c.ref === ref) || null : null);
  return { ...current, first: find(current.firstId), then: find(current.thenId) };
}

// Spoken model: "First <label>, then <label>". Uses spoken phrases for custom tiles.
export function firstThenSpeech(firstThen, customTiles) {
  const r = resolveFirstThen(firstThen, customTiles);
  if (!r.first || !r.then) return "";
  return "First " + r.first.spoken + ", then " + r.then.spoken;
}

// Hold progress for the caregiver lock, 0 to 1.
export function holdProgress(elapsedMs, holdMs = CAREGIVER_HOLD_MS) {
  const e = Number(elapsedMs);
  if (!Number.isFinite(e) || e <= 0) return 0;
  return Math.min(1, e / holdMs);
}

// Low-tech print board model. Plain text only; the renderer writes it with textContent.
export function buildLowTechBoard(customTiles) {
  const core = [...CORE_WORDS]
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((w) => ({ label: w.label, cat: w.cat, row: w.row, col: w.col }));
  const custom = normalizeCustomTiles(Array.isArray(customTiles) ? customTiles : []).map((t) => ({
    label: t.label,
    icon: t.icon || "",
  }));
  return {
    title: "EchoBridge Low-Tech Backup Board",
    subtitle: "Core words stay in their locked motor-plan positions.",
    core,
    customHeading: "Custom Tiles",
    custom,
  };
}

// Version 5 backup adds firstThen and caregiverLock on top of the version 4 payload.
export function buildBackupV5(snapshot, exportedAt = new Date().toISOString()) {
  const src = isPlainObject(snapshot) ? snapshot : {};
  const base = buildBackupV4(src, exportedAt);
  const v5 = normalizeV5Settings(src, base.customTiles);
  return { ...base, version: BACKUP_VERSION_V5, firstThen: v5.firstThen, caregiverLock: v5.caregiverLock };
}

export function exportBackupV5(snapshot, exportedAt) {
  return JSON.stringify(buildBackupV5(snapshot, exportedAt), null, 2);
}

function fail(message) {
  throw new Error(message);
}

function checkFirstThen(value, customTiles) {
  if (!isPlainObject(value)) fail("Backup First-Then board is invalid.");
  for (const key of ["firstId", "thenId"]) {
    const v = value[key];
    if (v !== null && v !== undefined && typeof v !== "string") fail("Backup First-Then board is invalid.");
    if (typeof v === "string" && v.length > 80) fail("Backup First-Then board is invalid.");
  }
  if (typeof value.firstDone !== "boolean") fail("Backup First-Then board is invalid.");
  // References to tiles that are not in this backup fall back to empty.
  return normalizeFirstThen(value, customTiles);
}

// Strict validation for version 3, 4, and 5 backups.
// customTiles is null for version 3 (keep tiles on this device).
// firstThen and caregiverLock are null for versions 3 and 4 (keep the v5 settings on this device).
export function parseBackupV5(raw) {
  if (typeof raw !== "string") fail("Backup must be a JSON text file.");
  if (raw.length > BACKUP_MAX_CHARS) fail("Backup file is too large (limit 512 KB).");
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    fail("Backup file is not valid JSON.");
  }
  if (isPlainObject(parsed) && parsed.app === "EchoBridge" && parsed.kind === BACKUP_KIND && parsed.version === BACKUP_VERSION_V5) {
    // Reuse the strict version 4 checks by presenting the file as version 4.
    const asV4 = parseBackupAny(JSON.stringify({ ...parsed, version: 4 }));
    return {
      ...asV4,
      version: BACKUP_VERSION_V5,
      firstThen: checkFirstThen(parsed.firstThen, asV4.customTiles),
      caregiverLock: typeof parsed.caregiverLock === "boolean" ? parsed.caregiverLock : fail("Backup caregiver lock setting is invalid."),
    };
  }
  const older = parseBackupAny(raw);
  return { ...older, firstThen: null, caregiverLock: null };
}
