// EchoBridge v2 pure logic: sentence strip, speech settings, guided practice progress.
// Zero dependencies. Zero network. Everything persists only in local browser storage.

export const STRIP_MAX_WORDS = 12;
export const SPEAK_MODES = Object.freeze(["instant", "build"]);

export const SPEECH_DEFAULTS = Object.freeze({
  voiceURI: "",
  rate: 0.95,
  pitch: 1.0,
  mode: "instant",
  echoWords: true,
});

export const RATE_MIN = 0.6;
export const RATE_MAX = 1.3;
export const PITCH_MIN = 0.8;
export const PITCH_MAX = 1.2;

function round2(n) {
  return Math.round(n * 100) / 100;
}

export function clampRate(value) {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n)) return SPEECH_DEFAULTS.rate;
  return round2(Math.max(RATE_MIN, Math.min(RATE_MAX, n)));
}

export function clampPitch(value) {
  const n = Number(value);
  if (value === null || value === undefined || value === "" || !Number.isFinite(n)) return SPEECH_DEFAULTS.pitch;
  return round2(Math.max(PITCH_MIN, Math.min(PITCH_MAX, n)));
}

export function normalizeSpeechSettings(input) {
  const src = input && typeof input === "object" ? input : {};
  return {
    voiceURI: typeof src.voiceURI === "string" ? src.voiceURI.slice(0, 200) : "",
    rate: src.rate === undefined ? SPEECH_DEFAULTS.rate : clampRate(src.rate),
    pitch: src.pitch === undefined ? SPEECH_DEFAULTS.pitch : clampPitch(src.pitch),
    mode: SPEAK_MODES.includes(src.mode) ? src.mode : SPEECH_DEFAULTS.mode,
    echoWords: typeof src.echoWords === "boolean" ? src.echoWords : SPEECH_DEFAULTS.echoWords,
  };
}

export function loadSpeechSettings(storage, key) {
  try {
    const raw = storage.getItem(key);
    return normalizeSpeechSettings(raw ? JSON.parse(raw) : {});
  } catch {
    return normalizeSpeechSettings({});
  }
}

export function saveSpeechSettings(storage, key, settings) {
  const clean = normalizeSpeechSettings(settings);
  try {
    storage.setItem(key, JSON.stringify(clean));
  } catch {
    // Storage unavailable. Settings still apply for this session.
  }
  return clean;
}

// Scale a stage-specific model rate (for example a slow echo model) by the saved user rate,
// keeping the result inside the allowed 0.6x to 1.3x range.
export function scaledRate(userRate, stageRate = 1) {
  const stage = Number(stageRate);
  const factor = Number.isFinite(stage) && stage > 0 ? stage : 1;
  return clampRate(clampRate(userRate) * factor);
}

// Sentence strip entries: { label, spoken }
export function makeStripEntry(label, spoken = "") {
  const cleanLabel = String(label || "").trim().slice(0, 40);
  const cleanSpoken = String(spoken || "").trim().slice(0, 120) || cleanLabel;
  return { label: cleanLabel, spoken: cleanSpoken };
}

export function appendStrip(strip, entry, maxWords = STRIP_MAX_WORDS) {
  const list = Array.isArray(strip) ? strip.map((e) => ({ ...e })) : [];
  const clean = makeStripEntry(entry && entry.label, entry && entry.spoken);
  if (!clean.label) return list;
  if (list.length >= maxWords) return [...list.slice(1), clean];
  return [...list, clean];
}

export function backspaceStrip(strip) {
  return (Array.isArray(strip) ? strip : []).slice(0, -1).map((e) => ({ ...e }));
}

export function stripLabels(strip) {
  return (Array.isArray(strip) ? strip : []).map((e) => e.label);
}

export function stripSpeech(strip) {
  return (Array.isArray(strip) ? strip : []).map((e) => e.spoken || e.label).filter(Boolean).join(" ");
}

// Decide what a tapped word does under the current speak mode.
export function tapOutcome(mode, echoWords) {
  if (mode === "build") return { append: true, speak: echoWords ? "soft" : "none" };
  return { append: true, speak: "full" };
}

// Caregiver Guided Practice: generic early Verbal Behaviour progression.
export const PRACTICE_DECKS = Object.freeze([
  {
    id: "mands",
    title: "1. Requesting (Mands)",
    goal: "The learner asks for something they want. Honour every clear request quickly so asking pays off.",
    cards: [
      { id: "mand-more", cue: "More", model: "More", tip: "Pause with a favourite item in view. Model \"More\" and wait up to 5 seconds before helping." },
      { id: "mand-help", cue: "Help", model: "Help please", tip: "Offer a closed container the learner cannot open alone. Model \"Help please\" and respond as soon as they try." },
      { id: "mand-want", cue: "I want", model: "I want", tip: "Hold two choices. Model \"I want\" plus the item name, then give the chosen item." },
      { id: "mand-open", cue: "Open", model: "Open", tip: "Place a snack in a clear box. Model \"Open\" and open it right after any attempt." },
      { id: "mand-break", cue: "Break", model: "Break please", tip: "During a busy activity, model \"Break please\" and give a short, calm pause when requested." },
    ],
  },
  {
    id: "echoics",
    title: "2. Sound Imitation (Echoics)",
    goal: "The learner copies a sound or word right after hearing it. Keep models short, slow, and face to face.",
    cards: [
      { id: "echo-ah", cue: "Ah", model: "Ah", tip: "Say \"Ah\" once, clearly. Praise any sound that comes close, then model again." },
      { id: "echo-mm", cue: "Mm", model: "Mm", tip: "Show your closed lips for \"Mm\". Wait, then reward any lip or voice attempt." },
      { id: "echo-ba", cue: "Ba", model: "Ba", tip: "Model \"Ba\" with a small bounce of a toy. Keep sessions to a few minutes." },
      { id: "echo-water", cue: "Water", model: "Water", tip: "Model \"Water\" slowly, syllable by syllable, then at normal speed." },
      { id: "echo-more", cue: "More", model: "More", tip: "Model \"More\" and pause. Accept an approximation first, then shape closer copies." },
    ],
  },
  {
    id: "tacts",
    title: "3. Naming (Tacts)",
    goal: "The learner names something they see, hear, or touch, without being asked for it as a request.",
    cards: [
      { id: "tact-ball", cue: "Ball", model: "Ball", tip: "Hold up a ball and ask \"What is this?\" Model \"Ball\" if needed, then fade the model." },
      { id: "tact-dog", cue: "Dog", model: "Dog", tip: "Point to a dog or picture. Ask \"What do you see?\" Praise the name, not a request." },
      { id: "tact-cup", cue: "Cup", model: "Cup", tip: "Show a cup during a calm moment, not while the learner is thirsty, so naming stays separate from asking." },
      { id: "tact-shoe", cue: "Shoe", model: "Shoe", tip: "Touch a shoe and ask \"What is this?\" Give a short pause before modelling." },
      { id: "tact-car", cue: "Car", model: "Car", tip: "Use a toy car or a car outside. Model once, then wait for the learner to name it." },
    ],
  },
  {
    id: "turntaking",
    title: "4. Turn-Taking & Responses",
    goal: "The learner answers simple questions and takes turns with a partner.",
    cards: [
      { id: "turn-your", cue: "Your turn", model: "Your turn", tip: "Roll a ball back and forth. Say \"Your turn\" and wait for the learner to roll it back." },
      { id: "turn-my", cue: "My turn", model: "My turn", tip: "Take a block, say \"My turn\", place it, then hand the next block over." },
      { id: "turn-yes", cue: "Yes", model: "Yes", tip: "Offer something the learner likes and ask \"Do you want it?\" Accept a nod, sign, or word." },
      { id: "turn-no", cue: "No", model: "No", tip: "Offer something neutral and ask \"Do you want it?\" Honour \"No\" right away." },
      { id: "turn-ready", cue: "Ready", model: "Ready, set, go", tip: "Pause before a fun action and say \"Ready, set...\" Wait for a look, sound, or word before \"Go\"." },
    ],
  },
]);

export const PRACTICE_KINDS = Object.freeze(["practiced", "independent"]);
export const PRACTICE_VERSION = 1;

const PRACTICE_CARD_IDS = new Set(PRACTICE_DECKS.flatMap((d) => d.cards.map((c) => c.id)));

export function emptyPracticeProgress() {
  return { version: PRACTICE_VERSION, cards: {} };
}

function cleanCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0;
}

export function normalizePracticeProgress(input) {
  const out = emptyPracticeProgress();
  const cards = input && typeof input === "object" && input.cards && typeof input.cards === "object" ? input.cards : {};
  for (const [id, counts] of Object.entries(cards)) {
    if (!PRACTICE_CARD_IDS.has(id) || !counts || typeof counts !== "object") continue;
    const practiced = cleanCount(counts.practiced);
    const independent = cleanCount(counts.independent);
    if (practiced || independent) out.cards[id] = { practiced, independent };
  }
  return out;
}

export function bumpPractice(progress, cardId, kind) {
  if (!PRACTICE_CARD_IDS.has(cardId)) throw new Error("Unknown practice card.");
  if (!PRACTICE_KINDS.includes(kind)) throw new Error("Unknown practice count.");
  const next = normalizePracticeProgress(progress);
  const current = next.cards[cardId] || { practiced: 0, independent: 0 };
  next.cards[cardId] = { ...current, [kind]: Math.min(current[kind] + 1, 100000) };
  return next;
}

export function practiceTotals(progress) {
  const clean = normalizePracticeProgress(progress);
  let practiced = 0;
  let independent = 0;
  for (const counts of Object.values(clean.cards)) {
    practiced += counts.practiced;
    independent += counts.independent;
  }
  return { practiced, independent };
}

export function loadPracticeProgress(storage, key) {
  try {
    const raw = storage.getItem(key);
    return normalizePracticeProgress(raw ? JSON.parse(raw) : {});
  } catch {
    return emptyPracticeProgress();
  }
}

export function savePracticeProgress(storage, key, progress) {
  const clean = normalizePracticeProgress(progress);
  try {
    storage.setItem(key, JSON.stringify(clean));
  } catch {
    // Storage unavailable.
  }
  return clean;
}

export function exportPracticeProgress(progress, exportedAt = new Date().toISOString()) {
  return JSON.stringify(
    { app: "EchoBridge", kind: "guided-practice-progress", exportedAt, ...normalizePracticeProgress(progress) },
    null,
    2
  );
}
