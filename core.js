// EchoBridge Core State & Evidence-Backed Domain Model (Zero dependencies, 100% offline)

export const CORE_WORDS = Object.freeze([
  // Row 0: Pronouns & Social Core (Locked spatial coordinates for motor-plan consistency)
  { id: "i", label: "I", row: 0, col: 0, cat: "pronoun" },
  { id: "you", label: "You", row: 0, col: 1, cat: "pronoun" },
  { id: "want", label: "Want", row: 0, col: 2, cat: "verb" },
  { id: "more", label: "More", row: 0, col: 3, cat: "control" },
  { id: "help", label: "Help", row: 0, col: 4, cat: "need" },
  { id: "stop", label: "Stop", row: 0, col: 5, cat: "control" },

  // Row 1: Action & Navigation Core
  { id: "yes", label: "Yes", row: 1, col: 0, cat: "social" },
  { id: "no", label: "No", row: 1, col: 1, cat: "social" },
  { id: "go", label: "Go", row: 1, col: 2, cat: "verb" },
  { id: "open", label: "Open", row: 1, col: 3, cat: "verb" },
  { id: "wait", label: "Wait", row: 1, col: 4, cat: "control" },
  { id: "all-done", label: "All Done", row: 1, col: 5, cat: "control" },

  // Row 2: Daily Needs & Comfort
  { id: "eat", label: "Eat", row: 2, col: 0, cat: "need" },
  { id: "water", label: "Water", row: 2, col: 1, cat: "need" },
  { id: "bathroom", label: "Bathroom", row: 2, col: 2, cat: "need" },
  { id: "rest", label: "Rest", row: 2, col: 3, cat: "need" },
  { id: "play", label: "Play", row: 2, col: 4, cat: "verb" },
  { id: "music", label: "Music", row: 2, col: 5, cat: "verb" },

  // Row 3: Sensory & Emotional Regulation
  { id: "hurt", label: "Hurt", row: 3, col: 0, cat: "state" },
  { id: "tired", label: "Tired", row: 3, col: 1, cat: "state" },
  { id: "quiet", label: "Quiet", row: 3, col: 2, cat: "state" },
  { id: "too-loud", label: "Too Loud", row: 3, col: 3, cat: "state" },
  { id: "happy", label: "Happy", row: 3, col: 4, cat: "state" },
  { id: "love", label: "Love", row: 3, col: 5, cat: "social" },
]);

// Auditory-Motor Mapping Training (AMMT) 2-pitch functional syllable contours
// Pitch H = High tone (G4, 392 Hz), Pitch L = Low tone (C4, 261.63 Hz)
export const AMMT_PHRASES = Object.freeze([
  { id: "water", text: "Water", syllables: ["Wa", "ter"], contour: ["H", "L"], bpm: 72 },
  { id: "open", text: "Open", syllables: ["O", "pen"], contour: ["H", "L"], bpm: 72 },
  { id: "more-please", text: "More please", syllables: ["More", "please"], contour: ["L", "H"], bpm: 70 },
  { id: "help-me", text: "Help me", syllables: ["Help", "me"], contour: ["H", "L"], bpm: 70 },
  { id: "all-done", text: "All done", syllables: ["All", "done"], contour: ["H", "L"], bpm: 68 },
  { id: "i-want", text: "I want", syllables: ["I", "want"], contour: ["L", "H"], bpm: 72 },
  { id: "go-out", text: "Go out", syllables: ["Go", "out"], contour: ["L", "H"], bpm: 72 },
  { id: "quiet", text: "Quiet", syllables: ["Qui", "et"], contour: ["H", "L"], bpm: 66 },
  { id: "too-loud", text: "Too loud", syllables: ["Too", "loud"], contour: ["L", "H"], bpm: 68 },
  { id: "thank-you", text: "Thank you", syllables: ["Thank", "you"], contour: ["H", "L"], bpm: 74 },
]);

// Dynamic Temporal and Tactile Cueing (DTTC) scaffolding stages
export const DTTC_STAGES = Object.freeze([
  {
    id: "simultaneous",
    label: "1. Slow Choral Model",
    rate: 0.7,
    pauseMs: 2600,
    instruction: "Breathe together, then voice the word at the same time as the slow model.",
  },
  {
    id: "delayed",
    label: "2. Delayed Echo",
    rate: 0.85,
    pauseMs: 3600,
    instruction: "Listen to the clear model, pause one beat, then try your own vocal echo.",
  },
  {
    id: "independent",
    label: "3. Independent Cue",
    rate: 1.0,
    pauseMs: 4200,
    instruction: "Use only the visual word and rhythm cue to initiate the spoken attempt.",
  },
]);

export const AROUSAL_STATES = Object.freeze([
  { id: "calm", label: "Calm / Regulated" },
  { id: "alert", label: "Alert / Engaged" },
  { id: "fatigued", label: "Fatigued / Sedated" },
  { id: "overloaded", label: "Sensory Overloaded" },
]);

export const ATTEMPT_OUTCOMES = Object.freeze([
  { id: "spoken", label: "Spoken Word" },
  { id: "approx", label: "Vocal Approximation" },
  { id: "aac", label: "Tapped AAC" },
  { id: "skipped", label: "Paused / Skipped" },
]);

export function appendToPhrase(phrase, wordLabel, maxWords = 8) {
  const clean = String(wordLabel || "").trim();
  if (!clean) return [...phrase];
  if (phrase.length >= maxWords) return [...phrase.slice(1), clean];
  return [...phrase, clean];
}

export function createLogEntry({
  target,
  mode,
  outcome,
  arousal = "calm",
  sleepHours = null,
  hoursSinceMed = null,
  note = "",
  timestamp = new Date().toISOString(),
}) {
  const validOutcome = ATTEMPT_OUTCOMES.some((o) => o.id === outcome) ? outcome : "aac";
  const validArousal = AROUSAL_STATES.some((s) => s.id === arousal) ? arousal : "calm";
  const parsedSleep =
    sleepHours === "" || sleepHours === null || sleepHours === undefined
      ? null
      : Number(sleepHours);
  const parsedMed =
    hoursSinceMed === "" || hoursSinceMed === null || hoursSinceMed === undefined
      ? null
      : Number(hoursSinceMed);

  return {
    id: `eb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
    target: String(target || "").trim() || "Unknown",
    mode: String(mode || "core"),
    outcome: validOutcome,
    arousal: validArousal,
    sleepHours: Number.isFinite(parsedSleep) ? parsedSleep : null,
    hoursSinceMed: Number.isFinite(parsedMed) ? parsedMed : null,
    note: String(note || "").trim().slice(0, 240),
  };
}

export function computeReadinessStats(entries) {
  const byArousal = {};
  for (const state of AROUSAL_STATES) {
    byArousal[state.id] = {
      id: state.id,
      label: state.label,
      total: 0,
      vocalCount: 0,
      spokenCount: 0,
      approxCount: 0,
      vocalRatePct: 0,
    };
  }

  let total = 0;
  let totalVocal = 0;
  let totalSpoken = 0;

  for (const entry of entries || []) {
    const bucket = byArousal[entry.arousal] || byArousal.calm;
    bucket.total += 1;
    total += 1;
    if (entry.outcome === "spoken") {
      bucket.spokenCount += 1;
      bucket.vocalCount += 1;
      totalSpoken += 1;
      totalVocal += 1;
    } else if (entry.outcome === "approx") {
      bucket.approxCount += 1;
      bucket.vocalCount += 1;
      totalVocal += 1;
    }
  }

  for (const state of AROUSAL_STATES) {
    const b = byArousal[state.id];
    b.vocalRatePct = b.total > 0 ? Math.round((b.vocalCount / b.total) * 100) : 0;
  }

  return {
    total,
    totalVocal,
    totalSpoken,
    overallVocalRatePct: total > 0 ? Math.round((totalVocal / total) * 100) : 0,
    byArousal,
  };
}

function csvEscape(val) {
  const str = val === null || val === undefined ? "" : String(val);
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function exportLogsToCsv(entries) {
  const header = [
    "timestamp",
    "target",
    "mode",
    "outcome",
    "arousal",
    "sleep_hours",
    "hours_since_med",
    "note",
  ];
  const rows = (entries || []).map((e) =>
    [
      e.timestamp,
      e.target,
      e.mode,
      e.outcome,
      e.arousal,
      e.sleepHours ?? "",
      e.hoursSinceMed ?? "",
      e.note ?? "",
    ]
      .map(csvEscape)
      .join(",")
  );
  return [header.join(","), ...rows].join("\n");
}

export function validateImportPayload(rawJson) {
  const parsed = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
  if (!parsed || !Array.isArray(parsed.entries)) {
    throw new Error("Invalid EchoBridge export: missing entries array.");
  }
  return parsed.entries.map((e) =>
    createLogEntry({
      target: e.target,
      mode: e.mode,
      outcome: e.outcome,
      arousal: e.arousal,
      sleepHours: e.sleepHours,
      hoursSinceMed: e.hoursSinceMed,
      note: e.note,
      timestamp: typeof e.timestamp === "string" ? e.timestamp : new Date().toISOString(),
    })
  );
}
