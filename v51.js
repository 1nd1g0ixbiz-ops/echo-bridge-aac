// EchoBridge v5.1 pure logic: Quick Phrases self-advocacy strip and Slow Echo source choice.
// Zero dependencies. Zero network. Nothing is stored; phrases are fixed built-in text.

import { slowEchoText } from "./v4.js";

// Six high-frequency functional phrases. Frozen so the strip order never changes.
export const QUICK_PHRASES = Object.freeze([
  Object.freeze({ id: "break", text: "I need a break" }),
  Object.freeze({ id: "loud", text: "Too loud" }),
  Object.freeze({ id: "done", text: "All done" }),
  Object.freeze({ id: "help", text: "Help please" }),
  Object.freeze({ id: "water", text: "Water please" }),
  Object.freeze({ id: "wait", text: "Wait please" }),
]);

export function quickPhraseById(id) {
  if (typeof id !== "string") return null;
  return QUICK_PHRASES.find((p) => p.id === id) || null;
}

// Slow Echo source. Normally the sentence strip wins when it has words.
// After a Quick Phrase, the Quick Phrase is the newest utterance, so it wins until the strip changes again.
export function slowEchoSource(stripSpeechText, lastSpoken, preferLast) {
  const last = typeof lastSpoken === "string" ? lastSpoken.trim() : "";
  if (preferLast === true && last) return last.slice(0, 400);
  return slowEchoText(stripSpeechText, lastSpoken);
}
