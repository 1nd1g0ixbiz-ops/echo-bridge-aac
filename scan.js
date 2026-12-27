// EchoBridge 1-switch auto-scan state machine.
// Pure transitions. The UI owns the timer and calls these functions.

export const SCAN_INTERVALS_MS = Object.freeze([1200, 1800, 2500]);
export const DEFAULT_SCAN_INTERVAL_MS = 1800;

export function normalizeInterval(ms) {
  const n = Number(ms);
  return SCAN_INTERVALS_MS.includes(n) ? n : DEFAULT_SCAN_INTERVAL_MS;
}

export function createScanState({ count = 0, intervalMs = DEFAULT_SCAN_INTERVAL_MS } = {}) {
  return Object.freeze({
    count: Math.max(0, Math.floor(Number(count) || 0)),
    index: 0,
    running: false,
    intervalMs: normalizeInterval(intervalMs),
    selections: 0,
    lastSelected: null,
  });
}

export function startScan(state) {
  if (state.count === 0) return state;
  return Object.freeze({ ...state, running: true });
}

export function pauseScan(state) {
  return Object.freeze({ ...state, running: false });
}

export function toggleScan(state) {
  return state.running ? pauseScan(state) : startScan(state);
}

export function advanceScan(state) {
  if (!state.running || state.count === 0) return state;
  return Object.freeze({ ...state, index: (state.index + 1) % state.count });
}

export function selectScan(state) {
  if (state.count === 0) return state;
  return Object.freeze({ ...state, selections: state.selections + 1, lastSelected: state.index });
}

export function setScanInterval(state, ms) {
  return Object.freeze({ ...state, intervalMs: normalizeInterval(ms) });
}

export function setScanCount(state, count) {
  const next = Math.max(0, Math.floor(Number(count) || 0));
  const index = next === 0 ? 0 : Math.min(state.index, next - 1);
  return Object.freeze({ ...state, count: next, index, running: next === 0 ? false : state.running });
}

export function moveFocus(index, key, cols, count) {
  if (count <= 0) return 0;
  const clamp = (n) => Math.max(0, Math.min(count - 1, n));
  switch (key) {
    case "ArrowRight": return clamp(index + 1);
    case "ArrowLeft": return clamp(index - 1);
    case "ArrowDown": return clamp(index + cols);
    case "ArrowUp": return clamp(index - cols);
    case "Home": return 0;
    case "End": return count - 1;
    default: return index;
  }
}
