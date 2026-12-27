// EchoBridge caregiver custom word packs (fringe vocabulary).
// Pure functions. The locked 24-word core grid is never read for writing and never mutated.

export const CUSTOM_COLORS = Object.freeze(["fringe", "people", "places", "food", "things", "feelings"]);
export const CUSTOM_CONTOURS = Object.freeze(["low-high", "high-low", "level"]);
export const CUSTOM_PACK_VERSION = 1;
export const MAX_CUSTOM_WORDS = 120;

export const DEFAULT_CUSTOM_WORDS = Object.freeze([
  Object.freeze({ id: "cw-home", label: "Home", icon: "\u{1F3E0}", spoken: "Home", color: "places", contour: "level" }),
  Object.freeze({ id: "cw-outside", label: "Outside", icon: "\u{1F333}", spoken: "Outside", color: "places", contour: "high-low" }),
  Object.freeze({ id: "cw-book", label: "Book", icon: "\u{1F4D6}", spoken: "Book", color: "things", contour: "level" }),
  Object.freeze({ id: "cw-ball", label: "Ball", icon: "\u26BD", spoken: "Ball", color: "things", contour: "level" }),
  Object.freeze({ id: "cw-apple", label: "Apple", icon: "\u{1F34E}", spoken: "Apple", color: "food", contour: "high-low" }),
  Object.freeze({ id: "cw-snack", label: "Snack", icon: "\u{1F36A}", spoken: "Snack", color: "food", contour: "level" }),
  Object.freeze({ id: "cw-hug", label: "Hug", icon: "\u{1F917}", spoken: "Hug", color: "people", contour: "level" }),
  Object.freeze({ id: "cw-friend", label: "Friend", icon: "\u{1F9D1}", spoken: "Friend", color: "people", contour: "high-low" }),
]);

const LIMITS = Object.freeze({ label: 32, icon: 16, spoken: 80, id: 64 });

function cleanText(value, max) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function makeId() {
  return "cw-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

export function normalizeCustomWord(input, { keepId = true } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Custom word must be an object.");
  }
  const label = cleanText(input.label, LIMITS.label);
  if (!label) throw new Error("Custom word needs a label.");
  const spoken = cleanText(input.spoken, LIMITS.spoken) || label;
  const icon = cleanText(input.icon, LIMITS.icon);
  const color = CUSTOM_COLORS.includes(input.color) ? input.color : "fringe";
  const contour = CUSTOM_CONTOURS.includes(input.contour) ? input.contour : null;
  const rawId = keepId ? cleanText(input.id, LIMITS.id) : "";
  const id = /^[A-Za-z0-9_-]+$/.test(rawId) ? rawId : makeId();
  return { id, label, icon, spoken, color, contour };
}

export function defaultCustomPack() {
  return DEFAULT_CUSTOM_WORDS.map((w) => ({ ...w }));
}

function dedupeIds(words) {
  const seen = new Set();
  return words.map((w) => {
    if (!seen.has(w.id)) {
      seen.add(w.id);
      return w;
    }
    const fresh = { ...w, id: makeId() };
    seen.add(fresh.id);
    return fresh;
  });
}

export function validateCustomPack(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error("Custom word file is not valid JSON.");
    }
  }
  const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.words) ? parsed.words : null;
  if (!list) throw new Error("Custom word file is missing a words list.");
  if (list.length > MAX_CUSTOM_WORDS) {
    throw new Error("Custom word file has more than " + MAX_CUSTOM_WORDS + " words.");
  }
  return dedupeIds(list.map((w) => normalizeCustomWord(w)));
}

export function loadCustomPack(storage, key) {
  try {
    const raw = storage.getItem(key);
    if (raw === null || raw === undefined) return defaultCustomPack();
    return validateCustomPack(raw);
  } catch {
    return defaultCustomPack();
  }
}

export function saveCustomPack(storage, key, words) {
  const clean = validateCustomPack({ words });
  storage.setItem(key, JSON.stringify({ version: CUSTOM_PACK_VERSION, words: clean }));
  return clean;
}

export function addCustomWord(words, input) {
  if (words.length >= MAX_CUSTOM_WORDS) throw new Error("Custom word limit reached.");
  const word = normalizeCustomWord({ ...input, id: undefined });
  return [...words.map((w) => ({ ...w })), word];
}

export function updateCustomWord(words, id, patch) {
  const index = words.findIndex((w) => w.id === id);
  if (index < 0) throw new Error("Custom word not found.");
  const merged = normalizeCustomWord({ ...words[index], ...patch, id });
  return words.map((w, i) => (i === index ? merged : { ...w }));
}

export function deleteCustomWord(words, id) {
  if (!words.some((w) => w.id === id)) throw new Error("Custom word not found.");
  return words.filter((w) => w.id !== id).map((w) => ({ ...w }));
}

export function exportCustomPack(words) {
  return JSON.stringify(
    { app: "EchoBridge", kind: "custom-word-pack", version: CUSTOM_PACK_VERSION, words: validateCustomPack({ words }) },
    null,
    2
  );
}

export function importCustomPack(words, raw, mode = "replace") {
  const incoming = validateCustomPack(raw);
  if (mode === "merge") {
    const merged = dedupeIds([...words.map((w) => ({ ...w })), ...incoming]);
    if (merged.length > MAX_CUSTOM_WORDS) throw new Error("Merged pack would exceed " + MAX_CUSTOM_WORDS + " words.");
    return merged;
  }
  return incoming;
}

export function contourToPitches(contour) {
  if (contour === "low-high") return ["L", "H"];
  if (contour === "high-low") return ["H", "L"];
  if (contour === "level") return ["H", "H"];
  return null;
}
