import {
  CORE_WORDS,
  AMMT_PHRASES,
  DTTC_STAGES,
  AROUSAL_STATES,
  ATTEMPT_OUTCOMES,
  createLogEntry,
  computeReadinessStats,
  exportLogsToCsv,
  validateImportPayload,
} from "./core.js";
import { QUICK_PHRASES, quickPhraseById, slowEchoSource } from "./v51.js";
import { playAmMtTone, speakText, startMicMonitor, stopMicMonitor } from "./audio.js";
import {
  CUSTOM_COLORS,
  CUSTOM_CONTOURS,
  addCustomWord,
  updateCustomWord,
  deleteCustomWord,
  exportCustomPack,
  importCustomPack,
  loadCustomPack,
  saveCustomPack,
  defaultCustomPack,
  contourToPitches,
} from "./packs.js";
import {
  createScanState,
  toggleScan,
  pauseScan,
  advanceScan,
  selectScan,
  setScanInterval,
  setScanCount,
  moveFocus,
} from "./scan.js";
import {
  PRACTICE_DECKS,
  appendStrip,
  backspaceStrip,
  stripLabels,
  stripSpeech,
  tapOutcome,
  loadSpeechSettings,
  saveSpeechSettings,
  scaledRate,
  bumpPractice,
  practiceTotals,
  loadPracticeProgress,
  savePracticeProgress,
  exportPracticeProgress,
  emptyPracticeProgress,
} from "./v2.js";
import {
  loadAccessSettings,
  saveAccessSettings,
  normalizeDwellMs,
  dwellApplies,
  buildPracticeSummary,
  BACKUP_MAX_CHARS,
} from "./v3.js";
import {
  CUSTOM_TILES_KEY,
  MAX_CUSTOM_TILES,
  TILE_CATEGORIES,
  TILE_ACCENTS,
  TILE_ICONS,
  PACE_PRESETS,
  loadCustomTiles,
  saveCustomTiles,
  addCustomTile,
  updateCustomTile,
  deleteCustomTile,
  normalizeTileIcon,
  paceForRate,
  rateForPace,
  slowEchoRate,
  exportBackupV4,
  parseBackupAny,
} from "./v4.js";
import {
  V5_KEY,
  CAREGIVER_HOLD_MS,
  coreRef,
  customRef,
  firstThenChoices,
  loadV5Settings,
  saveV5Settings,
  pruneFirstThen,
  setFirstThenSlot,
  swapFirstThen,
  markFirstDone,
  resolveFirstThen,
  firstThenSpeech,
  holdProgress,
  buildLowTechBoard,
  exportBackupV5,
  parseBackupV5,
} from "./v5.js";
import { setSpeechPrefs, listVoices, onVoicesChanged } from "./audio.js";

const STORAGE_KEY = "echobridge_local_logs_v1";
const CUSTOM_KEY = "echobridge_custom_words_v1";
const PREFS_KEY = "echobridge_prefs_v1";
const SPEECH_KEY = "echobridge_speech_v2";
const PRACTICE_KEY = "echobridge_practice_v2";
const ACCESS_KEY = "echobridge_access_v3";
const SOFT_ECHO_VOLUME = 0.35;

const state = {
  phrase: [],
  lastSpoken: "",
  slowEchoPreferLast: false,
  speech: loadSpeechSettings(localStorage, SPEECH_KEY),
  practice: loadPracticeProgress(localStorage, PRACTICE_KEY),
  practiceDeck: PRACTICE_DECKS[0].id,
  arousal: "calm",
  activeAmMt: AMMT_PHRASES[0],
  amMtBpm: AMMT_PHRASES[0].bpm,
  dttcStage: DTTC_STAGES[0],
  micOn: false,
  logs: loadLogs(),
  customWords: loadCustomPack(localStorage, CUSTOM_KEY),
  prefs: loadPrefs(),
  access: loadAccessSettings(localStorage, ACCESS_KEY),
  editingCustomId: null,
  customTiles: loadCustomTiles(localStorage, CUSTOM_TILES_KEY),
  editingTileId: null,
  v5: null,
  ftPick: null,
  caregiverOpen: false,
  tileIcon: "",
  scan: createScanState({ count: 24, intervalMs: 1800 }),
  scanTimer: null,
};

function loadLogs() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLogs() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.logs));
  } catch {
    // Storage full or unavailable
  }
}


function loadPrefs() {
  const fallback = { theme: "dark", contrast: "normal", motion: "full", scanIntervalMs: 1800 };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      theme: parsed.theme === "light" ? "light" : "dark",
      contrast: parsed.contrast === "high" ? "high" : "normal",
      motion: parsed.motion === "reduce" ? "reduce" : "full",
      scanIntervalMs: [1200, 1800, 2500].includes(Number(parsed.scanIntervalMs)) ? Number(parsed.scanIntervalMs) : 1800,
    };
  } catch {
    return fallback;
  }
}

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
  } catch {
    // Storage unavailable
  }
}

function applyPrefs() {
  const root = document.documentElement;
  root.setAttribute("data-theme", state.prefs.theme);
  root.setAttribute("data-contrast", state.prefs.contrast);
  root.setAttribute("data-motion", state.prefs.motion);
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) themeBtn.textContent = state.prefs.theme === "dark" ? "Light Mode" : "Dark Mode";
  const contrastBtn = document.getElementById("contrast-toggle");
  if (contrastBtn) {
    contrastBtn.setAttribute("aria-pressed", String(state.prefs.contrast === "high"));
    contrastBtn.textContent = state.prefs.contrast === "high" ? "Normal Contrast" : "High Contrast";
  }
  const motionBtn = document.getElementById("motion-toggle");
  if (motionBtn) {
    motionBtn.setAttribute("aria-pressed", String(state.prefs.motion === "reduce"));
    motionBtn.textContent = state.prefs.motion === "reduce" ? "Allow Motion" : "Reduce Motion";
  }
  const intervalSel = document.getElementById("scan-interval");
  if (intervalSel) intervalSel.value = String(state.prefs.scanIntervalMs);
  root.setAttribute("data-calm", state.access.calm ? "on" : "off");
  const calmBtn = document.getElementById("calm-toggle");
  if (calmBtn) {
    calmBtn.setAttribute("aria-pressed", String(state.access.calm));
    calmBtn.textContent = state.access.calm ? "Calm Mode On" : "Calm Mode";
  }
}

function persistAccess() {
  state.access = saveAccessSettings(localStorage, ACCESS_KEY, state.access);
}

function setCalm(on) {
  state.access = { ...state.access, calm: Boolean(on) };
  persistAccess();
  applyPrefs();
}

function persistCustomWords() {
  try {
    state.customWords = saveCustomPack(localStorage, CUSTOM_KEY, state.customWords);
  } catch {
    showToast("Could not save custom words locally.");
  }
}

function showToast(msg) {
  const el = document.getElementById("toast-area");
  if (!el) return;
  el.textContent = msg;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => {
    el.textContent = "";
  }, 3200);
}

function recordAttempt(target, mode, outcome) {
  const sleepHours = document.getElementById("ctx-sleep")?.value ?? "";
  const hoursSinceMed = document.getElementById("ctx-med")?.value ?? "";
  const note = document.getElementById("ctx-note")?.value ?? "";
  const entry = createLogEntry({
    target,
    mode,
    outcome,
    arousal: state.arousal,
    sleepHours,
    hoursSinceMed,
    note,
  });
  state.logs.unshift(entry);
  saveLogs();
  renderLogs();
  showToast(`Logged ${outcome} for "${entry.target}" locally.`);
}

function initTopbar() {
  const arousalSel = document.getElementById("global-arousal");
  AROUSAL_STATES.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.label;
    arousalSel.appendChild(opt);
  });
  arousalSel.value = state.arousal;
  arousalSel.addEventListener("change", () => {
    state.arousal = arousalSel.value;
  });

  initSpeechControls();

  applyPrefs();
  document.getElementById("theme-toggle").addEventListener("click", () => {
    state.prefs.theme = state.prefs.theme === "dark" ? "light" : "dark";
    savePrefs();
    applyPrefs();
  });
  document.getElementById("contrast-toggle").addEventListener("click", () => {
    state.prefs.contrast = state.prefs.contrast === "high" ? "normal" : "high";
    savePrefs();
    applyPrefs();
  });
  document.getElementById("motion-toggle").addEventListener("click", () => {
    state.prefs.motion = state.prefs.motion === "reduce" ? "full" : "reduce";
    savePrefs();
    applyPrefs();
  });
  document.getElementById("btn-print-board").addEventListener("click", () => {
    printKind = "board";
    buildPrintBoard();
    window.print();
  });
  document.getElementById("calm-toggle").addEventListener("click", () => {
    setCalm(!state.access.calm);
    showToast(state.access.calm ? "Calm mode on. Muted colours, no motion." : "Calm mode off.");
  });
}

function initTabs() {
  const tabs = document.querySelectorAll(".tab");
  const panels = document.querySelectorAll(".panel");
  tabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabs.forEach((t) => {
        const active = t === btn;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", String(active));
      });
      panels.forEach((p) => {
        p.classList.toggle("active", p.id === `panel-${target}`);
      });
      if (target !== "dttc" && state.micOn) {
        stopMicMonitor();
        state.micOn = false;
        document.getElementById("btn-toggle-mic").textContent = "Enable Visual Voice Wave (Local Only)";
        document.getElementById("mic-meter-fill").style.width = "0%";
      }
    });
  });
}

function renderPhrase() {
  const wrap = document.getElementById("phrase-tokens");
  wrap.innerHTML = "";
  if (state.phrase.length === 0) {
    wrap.innerHTML = '<span class="phrase-placeholder">Tap core words below to speak or build a phrase...</span>';
    return;
  }
  stripLabels(state.phrase).forEach((word) => {
    const chip = document.createElement("span");
    chip.className = "phrase-chip";
    chip.textContent = word;
    wrap.appendChild(chip);
  });
}

function initCoreGrid() {
  const grid = document.getElementById("core-grid");
  CORE_WORDS.forEach((word) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "core-tile";
    btn.dataset.cat = word.cat;
    btn.dataset.scan = "core";
    btn.dataset.coreId = word.id;
    btn.dataset.row = String(word.row);
    btn.dataset.col = String(word.col);
    btn.setAttribute("aria-label", word.label);
    btn.tabIndex = word.row === 0 && word.col === 0 ? 0 : -1;
    btn.innerHTML = `<span>${word.label}</span><span class="tile-cat">${word.cat}</span>`;
    bindDwellTile(btn, () => {
      btn.classList.add("pressed");
      setTimeout(() => btn.classList.remove("pressed"), 140);
      if (assignFirstThenPick(coreRef(word.id))) return;
      handleWordTap(word.label, word.label);
    });
    grid.appendChild(btn);
  });

  document.getElementById("btn-speak-phrase").addEventListener("click", () => {
    const full = stripSpeech(state.phrase);
    if (!full) return;
    speak(full);
    recordAttempt(full, "core", "aac");
  });

  document.getElementById("btn-repeat-last").addEventListener("click", () => {
    if (!state.lastSpoken) {
      showToast("Nothing spoken yet.");
      return;
    }
    speak(state.lastSpoken);
  });

  document.getElementById("btn-slow-echo").addEventListener("click", () => {
    const text = slowEchoSource(stripSpeech(state.phrase), state.lastSpoken, state.slowEchoPreferLast);
    if (!text) {
      showToast("Nothing to echo yet. Tap a tile first.");
      return;
    }
    // Fixed slow modeling pace. The saved speech rate is not changed.
    speak(text, { rate: slowEchoRate(), slowEcho: true });
  });

  document.getElementById("btn-send-echo").addEventListener("click", () => {
    const full = stripLabels(state.phrase).join(" ") || "Water";
    document.getElementById("dttc-target-input").value = full;
    document.querySelector('.tab[data-tab="dttc"]').click();
  });

  document.getElementById("btn-backspace").addEventListener("click", () => {
    state.phrase = backspaceStrip(state.phrase);
    renderPhrase();
    state.slowEchoPreferLast = false;
  });

  initSpeakMode();

  document.getElementById("btn-clear-phrase").addEventListener("click", () => {
    state.phrase = [];
    renderPhrase();
    state.slowEchoPreferLast = false;
  });
}

function renderAmMtActive() {
  const p = state.activeAmMt;
  document.getElementById("ammt-active-title").textContent = p.text;
  document.getElementById("ammt-bpm").value = String(state.amMtBpm);
  document.getElementById("ammt-bpm-readout").textContent = `${state.amMtBpm} BPM`;

  const strip = document.getElementById("ammt-syllable-strip");
  strip.innerHTML = "";
  p.syllables.forEach((syl, idx) => {
    const pill = document.createElement("div");
    pill.className = "syl-pill";
    pill.id = `ammt-syl-${idx}`;
    pill.textContent = `${syl} (${p.contour[idx]})`;
    strip.appendChild(pill);
  });

  const highIdx = p.contour.indexOf("H");
  const lowIdx = p.contour.indexOf("L");
  document.getElementById("pad-high-syl").textContent = highIdx >= 0 ? p.syllables[highIdx] : "High";
  document.getElementById("pad-low-syl").textContent = lowIdx >= 0 ? p.syllables[lowIdx] : "Low";
}

function initAmMt() {
  const list = document.getElementById("ammt-phrase-list");
  AMMT_PHRASES.forEach((phrase) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ammt-item" + (phrase.id === state.activeAmMt.id ? " active" : "");
    btn.innerHTML = `<span>${phrase.text}</span><span class="contour-badge">${phrase.contour.join("-")}</span>`;
    btn.addEventListener("click", () => {
      state.activeAmMt = phrase;
      state.amMtBpm = phrase.bpm;
      list.querySelectorAll(".ammt-item").forEach((el) => el.classList.remove("active"));
      btn.classList.add("active");
      renderAmMtActive();
    });
    list.appendChild(btn);
  });

  const bpmInput = document.getElementById("ammt-bpm");
  bpmInput.addEventListener("input", () => {
    state.amMtBpm = Number(bpmInput.value);
    document.getElementById("ammt-bpm-readout").textContent = `${state.amMtBpm} BPM`;
  });

  const flashPad = (id) => {
    const el = document.getElementById(id);
    el.classList.add("lit");
    setTimeout(() => el.classList.remove("lit"), 220);
  };

  document.getElementById("pad-high").addEventListener("click", () => {
    playAmMtTone("H");
    flashPad("pad-high");
  });
  document.getElementById("pad-low").addEventListener("click", () => {
    playAmMtTone("L");
    flashPad("pad-low");
  });

  document.getElementById("btn-ammt-play").addEventListener("click", () => {
    const p = state.activeAmMt;
    const beatMs = Math.round((60 / state.amMtBpm) * 1000);
    p.contour.forEach((pitch, idx) => {
      setTimeout(() => {
        playAmMtTone(pitch, beatMs / 1000);
        flashPad(pitch === "H" ? "pad-high" : "pad-low");
        const pill = document.getElementById(`ammt-syl-${idx}`);
        if (pill) {
          pill.classList.add("lit");
          setTimeout(() => pill.classList.remove("lit"), beatMs * 0.85);
        }
      }, idx * beatMs);
    });
    setTimeout(() => {
      speak(p.text, { rate: Math.min(state.speech.rate, 0.8) });
    }, p.contour.length * beatMs + 160);
  });

  document.getElementById("btn-ammt-log-approx").addEventListener("click", () => {
    recordAttempt(state.activeAmMt.text, "ammt", "approx");
  });
  document.getElementById("btn-ammt-log-spoken").addEventListener("click", () => {
    recordAttempt(state.activeAmMt.text, "ammt", "spoken");
  });

  renderAmMtActive();
}

function initDttc() {
  const stageWrap = document.getElementById("dttc-stage-buttons");
  const instrEl = document.getElementById("dttc-instruction");

  const setStage = (stageObj) => {
    state.dttcStage = stageObj;
    instrEl.textContent = stageObj.instruction;
    stageWrap.querySelectorAll(".stage-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.stage === stageObj.id);
    });
  };

  DTTC_STAGES.forEach((s) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn stage-btn";
    btn.dataset.stage = s.id;
    btn.textContent = s.label;
    btn.addEventListener("click", () => setStage(s));
    stageWrap.appendChild(btn);
  });
  setStage(DTTC_STAGES[0]);

  const outcomeWrap = document.getElementById("dttc-outcome-buttons");
  ATTEMPT_OUTCOMES.forEach((o) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = o.id === "spoken" ? "btn btn-success" : o.id === "approx" ? "btn btn-accent" : "btn";
    btn.textContent = o.label;
    btn.addEventListener("click", () => {
      const target = document.getElementById("dttc-target-input").value.trim() || "Water";
      recordAttempt(target, `dttc-${state.dttcStage.id}`, o.id);
    });
    outcomeWrap.appendChild(btn);
  });

  const ring = document.getElementById("breath-ring");
  const label = document.getElementById("breath-label");

  document.getElementById("btn-dttc-run").addEventListener("click", () => {
    const target = document.getElementById("dttc-target-input").value.trim() || "Water";
    const stageObj = state.dttcStage;

    ring.className = "breath-ring inhale";
    label.textContent = "Calm Breath...";
    playAmMtTone("L", 0.35);

    setTimeout(() => {
      if (stageObj.id === "independent") {
        ring.className = "breath-ring echo";
        label.textContent = `Your turn: "${target}"`;
        playAmMtTone("H", 0.3);
        setTimeout(() => {
          ring.className = "breath-ring";
          label.textContent = "Nice effort";
        }, stageObj.pauseMs);
      } else {
        ring.className = "breath-ring listen";
        label.textContent = stageObj.id === "simultaneous" ? `Together: "${target}"` : `Listen: "${target}"`;
        speak(target, {
          rate: scaledRate(state.speech.rate, stageObj.rate),
          onEnd: () => {
            ring.className = "breath-ring echo";
            label.textContent = "Your Echo Window";
            setTimeout(() => {
              ring.className = "breath-ring";
              label.textContent = "Nice effort";
            }, stageObj.pauseMs);
          },
        });
      }
    }, 1100);
  });

  const micBtn = document.getElementById("btn-toggle-mic");
  const micFill = document.getElementById("mic-meter-fill");
  const micStatus = document.getElementById("mic-status");

  micBtn.addEventListener("click", async () => {
    if (state.micOn) {
      stopMicMonitor();
      state.micOn = false;
      micBtn.textContent = "Enable Visual Voice Wave (Local Only)";
      micFill.style.width = "0%";
      micStatus.textContent = "Visual voice wave paused. Zero audio recorded.";
      return;
    }
    const res = await startMicMonitor((level) => {
      micFill.style.width = `${Math.round(level * 100)}%`;
    });
    if (res.ok) {
      state.micOn = true;
      micBtn.textContent = "Disable Visual Voice Wave";
      micStatus.textContent = "Live local wave active (in RAM only, never saved or sent).";
    } else {
      micStatus.textContent = res.reason;
    }
  });
}

function downloadBlob(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderLogs() {
  const stats = computeReadinessStats(state.logs);
  document.getElementById("stats-summary").textContent =
    `Total Attempts: ${stats.total} | Vocal (Spoken + Approx): ${stats.totalVocal} (${stats.overallVocalRatePct}%)`;

  const bars = document.getElementById("stats-bars");
  bars.innerHTML = "";
  AROUSAL_STATES.forEach((s) => {
    const b = stats.byArousal[s.id];
    const row = document.createElement("div");
    row.className = "stat-row";
    row.innerHTML = `
      <div class="stat-row-head">
        <span>${b.label}</span>
        <span>${b.vocalCount}/${b.total} vocal (${b.vocalRatePct}%)</span>
      </div>
      <div class="stat-bar-bg">
        <div class="stat-bar-fill" style="width:${b.vocalRatePct}%"></div>
      </div>
    `;
    bars.appendChild(row);
  });

  const tbody = document.getElementById("log-tbody");
  tbody.innerHTML = "";
  state.logs.slice(0, 40).forEach((e) => {
    const tr = document.createElement("tr");
    const t = new Date(e.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    [t, e.target, e.mode, e.outcome, e.arousal, e.sleepHours ?? "", e.hoursSinceMed ?? "", e.note ?? ""].forEach((value) => {
      const td = document.createElement("td");
      td.textContent = String(value);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
}

function initLogControls() {
  document.getElementById("btn-export-csv").addEventListener("click", () => {
    const csv = exportLogsToCsv(state.logs);
    downloadBlob(`echobridge-log-${new Date().toISOString().slice(0, 10)}.csv`, csv, "text/csv");
    showToast("Exported CSV locally.");
  });

  document.getElementById("btn-export-json").addEventListener("click", () => {
    const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), entries: state.logs }, null, 2);
    downloadBlob(`echobridge-backup-${new Date().toISOString().slice(0, 10)}.json`, payload, "application/json");
    showToast("Exported JSON backup locally.");
  });

  document.getElementById("file-import-json").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const entries = validateImportPayload(text);
      state.logs = [...entries, ...state.logs];
      saveLogs();
      renderLogs();
      showToast(`Imported ${entries.length} local entries.`);
    } catch (err) {
      showToast(err?.message || "Import failed.");
    }
    ev.target.value = "";
  });

  document.getElementById("btn-clear-logs").addEventListener("click", () => {
    if (!confirm("Clear all local EchoBridge logs from this browser?")) return;
    state.logs = [];
    saveLogs();
    renderLogs();
    showToast("Cleared local logs.");
  });

  renderLogs();
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}


function speak(text, opts = {}) {
  const clean = String(text || "").trim();
  if (!clean) return;
  speakText(clean, opts);
  if (!opts.soft) {
    state.lastSpoken = clean;
    // Any new full utterance other than a Quick Phrase returns Slow Echo to its usual strip-first choice.
    if (!opts.quickPhrase && !opts.slowEcho) state.slowEchoPreferLast = false;
  }
}

// Core and Fringe taps share one rule: Instant Speak speaks every word, Build Phrase adds it to the strip.
function handleWordTap(label, spoken, contour = null) {
  state.phrase = appendStrip(state.phrase, { label, spoken });
  state.slowEchoPreferLast = false;
  renderPhrase();
  const outcome = tapOutcome(state.speech.mode, state.speech.echoWords);
  if (outcome.speak === "none") return;
  const soft = outcome.speak === "soft";
  const say = () => speak(spoken || label, soft ? { volume: SOFT_ECHO_VOLUME, soft: true } : {});
  const pitches = contourToPitches(contour);
  if (pitches && !soft) {
    pitches.forEach((pitch, idx) => {
      setTimeout(() => playAmMtTone(pitch, 0.28), idx * 320);
    });
    setTimeout(say, pitches.length * 320 + 80);
  } else {
    say();
  }
}

function speakCustomWord(word) {
  handleWordTap(word.label, word.spoken || word.label, word.contour);
}

function persistSpeech() {
  state.speech = saveSpeechSettings(localStorage, SPEECH_KEY, state.speech);
  setSpeechPrefs(state.speech);
}

function renderSpeechControls() {
  const rateInput = document.getElementById("speech-rate");
  const pitchInput = document.getElementById("speech-pitch");
  rateInput.value = String(state.speech.rate);
  pitchInput.value = String(state.speech.pitch);
  document.getElementById("rate-readout").textContent = `${state.speech.rate.toFixed(2)}x`;
  document.getElementById("pitch-readout").textContent = state.speech.pitch.toFixed(2);
}

function renderVoicePicker() {
  const picker = document.getElementById("voice-picker");
  const voices = listVoices();
  picker.innerHTML = "";
  const fallback = document.createElement("option");
  fallback.value = "";
  fallback.textContent = voices.length ? "System default voice" : "System default voice (no voices listed)";
  picker.appendChild(fallback);
  voices.forEach((voice) => {
    const opt = document.createElement("option");
    opt.value = voice.voiceURI;
    opt.textContent = voice.lang ? `${voice.name} (${voice.lang})` : voice.name;
    picker.appendChild(opt);
  });
  const known = voices.some((v) => v.voiceURI === state.speech.voiceURI);
  picker.value = known ? state.speech.voiceURI : "";
  picker.disabled = voices.length === 0;
}

function initSpeechControls() {
  persistSpeech();
  renderSpeechControls();
  renderVoicePicker();
  onVoicesChanged(renderVoicePicker);

  document.getElementById("speech-rate").addEventListener("input", (ev) => {
    state.speech = { ...state.speech, rate: Number(ev.target.value) };
    persistSpeech();
    renderSpeechControls();
  });
  document.getElementById("speech-pitch").addEventListener("input", (ev) => {
    state.speech = { ...state.speech, pitch: Number(ev.target.value) };
    persistSpeech();
    renderSpeechControls();
  });
  document.getElementById("voice-picker").addEventListener("change", (ev) => {
    state.speech = { ...state.speech, voiceURI: ev.target.value };
    persistSpeech();
  });
  document.getElementById("btn-test-voice").addEventListener("click", () => {
    speak("Hello, this is my voice.");
  });
}

function renderSpeakMode() {
  const build = state.speech.mode === "build";
  const instantBtn = document.getElementById("btn-mode-instant");
  const buildBtn = document.getElementById("btn-mode-build");
  instantBtn.setAttribute("aria-pressed", String(!build));
  buildBtn.setAttribute("aria-pressed", String(build));
  instantBtn.classList.toggle("active", !build);
  buildBtn.classList.toggle("active", build);
  document.getElementById("echo-words").checked = state.speech.echoWords;
  document.getElementById("echo-toggle-wrap").hidden = !build;
  document.getElementById("strip-mode-note").textContent = build
    ? "Build Phrase: tapped Core and Fringe words join the strip. Use Speak Strip to say it."
    : "Instant Speak: each tapped word is spoken right away.";
}

function initSpeakMode() {
  document.getElementById("btn-mode-instant").addEventListener("click", () => {
    state.speech = { ...state.speech, mode: "instant" };
    persistSpeech();
    renderSpeakMode();
  });
  document.getElementById("btn-mode-build").addEventListener("click", () => {
    state.speech = { ...state.speech, mode: "build" };
    persistSpeech();
    renderSpeakMode();
  });
  document.getElementById("echo-words").addEventListener("change", (ev) => {
    state.speech = { ...state.speech, echoWords: Boolean(ev.target.checked) };
    persistSpeech();
  });
  renderSpeakMode();
}

function persistPractice() {
  state.practice = savePracticeProgress(localStorage, PRACTICE_KEY, state.practice);
}

function renderPracticeDecks() {
  const wrap = document.getElementById("practice-deck-tabs");
  wrap.innerHTML = "";
  PRACTICE_DECKS.forEach((deck) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn deck-btn" + (deck.id === state.practiceDeck ? " active" : "");
    btn.dataset.deck = deck.id;
    btn.setAttribute("aria-pressed", String(deck.id === state.practiceDeck));
    btn.textContent = deck.title;
    btn.addEventListener("click", () => {
      state.practiceDeck = deck.id;
      renderPracticeDecks();
      renderPracticeCards();
    });
    wrap.appendChild(btn);
  });
}

function renderPracticeCards() {
  const deck = PRACTICE_DECKS.find((d) => d.id === state.practiceDeck) || PRACTICE_DECKS[0];
  document.getElementById("practice-deck-goal").textContent = deck.goal;
  const wrap = document.getElementById("practice-cards");
  wrap.innerHTML = "";
  deck.cards.forEach((card) => {
    const counts = state.practice.cards[card.id] || { practiced: 0, independent: 0 };
    const article = document.createElement("article");
    article.className = "card practice-card";
    article.dataset.card = card.id;

    const model = document.createElement("button");
    model.type = "button";
    model.className = "practice-model";
    model.setAttribute("aria-label", "Hear model: " + card.model);
    const cue = document.createElement("span");
    cue.className = "practice-cue";
    cue.textContent = card.cue;
    const hint = document.createElement("span");
    hint.className = "practice-hint";
    hint.textContent = "Tap to hear the model";
    model.append(cue, hint);
    model.addEventListener("click", () => speak(card.model));

    const tip = document.createElement("p");
    tip.className = "practice-tip";
    tip.textContent = card.tip;

    const counter = document.createElement("div");
    counter.className = "practice-counts";
    [["practiced", "Practiced"], ["independent", "Independent"]].forEach(([kind, label]) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = kind === "independent" ? "btn btn-success" : "btn btn-accent";
      btn.dataset.kind = kind;
      btn.textContent = `${label}: ${counts[kind]}`;
      btn.setAttribute("aria-label", `${label} count for ${card.cue}: ${counts[kind]}. Tap to add one.`);
      btn.addEventListener("click", () => {
        state.practice = bumpPractice(state.practice, card.id, kind);
        persistPractice();
        renderPracticeCards();
        renderPracticeTotals();
        const again = document.querySelector(`.practice-card[data-card="${card.id}"] [data-kind="${kind}"]`);
        if (again) again.focus();
      });
      counter.appendChild(btn);
    });

    article.append(model, tip, counter);
    wrap.appendChild(article);
  });
}

function renderPracticeTotals() {
  const totals = practiceTotals(state.practice);
  document.getElementById("practice-totals").textContent =
    `Practiced: ${totals.practiced} | Independent: ${totals.independent}`;
}

function initPractice() {
  renderPracticeDecks();
  renderPracticeCards();
  renderPracticeTotals();
  document.getElementById("btn-practice-export").addEventListener("click", () => {
    downloadBlob(`echobridge-practice-${new Date().toISOString().slice(0, 10)}.json`, exportPracticeProgress(state.practice), "application/json");
    showToast("Exported practice progress locally.");
  });
  document.getElementById("btn-practice-reset").addEventListener("click", () => {
    if (!confirm("Reset all guided practice counts on this device?")) return;
    state.practice = emptyPracticeProgress();
    persistPractice();
    renderPracticeCards();
    renderPracticeTotals();
    showToast("Practice progress reset.");
  });
}

// Touch dwell: with a delay set, a pointer tap must be held on the tile for the delay before it activates.
// Early release, sliding off, or cancellation drops the tap. Keyboard and switch activations stay instant.
function bindDwellTile(btn, activate) {
  let timer = null;
  let armed = false;
  let completed = false;
  let startX = 0;
  let startY = 0;

  const stopTimer = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    btn.classList.remove("dwell-holding");
  };

  btn.addEventListener("pointerdown", (ev) => {
    if (state.access.dwellMs <= 0) return;
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    stopTimer();
    armed = true;
    completed = false;
    startX = ev.clientX;
    startY = ev.clientY;
    btn.classList.add("dwell-holding");
    const delay = state.access.dwellMs;
    timer = setTimeout(() => {
      timer = null;
      completed = true;
      armed = false;
      btn.classList.remove("dwell-holding");
      activate();
    }, delay);
  });

  btn.addEventListener("pointermove", (ev) => {
    if (!armed) return;
    if (Math.abs(ev.clientX - startX) > 12 || Math.abs(ev.clientY - startY) > 12) {
      armed = false;
      stopTimer();
    }
  });

  const cancelHold = () => {
    if (armed) {
      armed = false;
      stopTimer();
    }
  };
  btn.addEventListener("pointerup", cancelHold);
  btn.addEventListener("pointercancel", cancelHold);
  btn.addEventListener("pointerleave", cancelHold);

  btn.addEventListener("click", (ev) => {
    if (dwellApplies(state.access.dwellMs, ev.detail) && !scanSelecting) {
      // Pointer click: activation already happened when the hold completed, or the hold was released early.
      completed = false;
      return;
    }
    activate();
  });
}

function renderDwellControl() {
  const sel = document.getElementById("dwell-select");
  if (sel) sel.value = String(state.access.dwellMs);
  const note = document.getElementById("dwell-note");
  if (note) {
    note.textContent = state.access.dwellMs === 0
      ? "Instant: tiles activate on tap."
      : "Hold a tile for " + state.access.dwellMs + " ms to activate it. Early release cancels the tap.";
  }
}

function setBackupStatus(message, kind) {
  const el = document.getElementById("backup-status");
  if (!el) return;
  el.textContent = message;
  el.dataset.state = kind || "";
}

function refreshAfterRestore() {
  setSpeechPrefs(state.speech);
  applyPrefs();
  renderSpeechControls();
  renderVoicePicker();
  renderSpeakMode();
  renderDwellControl();
  renderFringe();
  renderPracticeCards();
  renderPracticeTotals();
  renderCustomTiles();
  renderCustomTileManager();
  renderPacePresets();
  renderFirstThen();
  renderCaregiverLock();
}

function initCaregiverSettings() {
  renderDwellControl();
  document.getElementById("dwell-select").addEventListener("change", (ev) => {
    state.access = { ...state.access, dwellMs: normalizeDwellMs(ev.target.value) };
    persistAccess();
    renderDwellControl();
  });

  document.getElementById("btn-backup-export").addEventListener("click", () => {
    const payload = exportBackupV5({
      customTiles: state.customTiles,
      customWords: state.customWords,
      practice: state.practice,
      speech: state.speech,
      calm: state.access.calm,
      dwellMs: state.access.dwellMs,
      firstThen: state.v5.firstThen,
      caregiverLock: state.v5.caregiverLock,
    });
    downloadBlob("echobridge-settings-backup-" + new Date().toISOString().slice(0, 10) + ".json", payload, "application/json");
    setBackupStatus("Backup exported locally.", "ok");
    showToast("Exported settings backup locally.");
  });

  document.getElementById("file-backup-import").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!file) return;
    try {
      if (file.size > BACKUP_MAX_CHARS) throw new Error("Backup file is too large (limit 512 KB).");
      const restored = parseBackupV5(await file.text());
      state.customWords = restored.customWords;
      persistCustomWords();
      state.practice = restored.practice;
      persistPractice();
      state.speech = restored.speech;
      persistSpeech();
      state.access = { calm: restored.calm, dwellMs: restored.dwellMs };
      persistAccess();
      if (Array.isArray(restored.customTiles)) {
        state.customTiles = restored.customTiles;
        persistCustomTiles();
      }
      if (restored.firstThen) state.v5.firstThen = restored.firstThen;
      if (typeof restored.caregiverLock === "boolean") state.v5.caregiverLock = restored.caregiverLock;
      state.v5.firstThen = pruneFirstThen(state.v5.firstThen, state.customTiles);
      persistV5();
      state.caregiverOpen = false;
      refreshAfterRestore();
      setBackupStatus(
        restored.version === 5
          ? "Backup restored locally. Custom words, custom tiles, practice counts, speech pace, calm mode, dwell delay, First-Then board, and caregiver lock updated."
          : restored.version === 4
            ? "Version 4 backup restored locally. Custom words, custom tiles, practice counts, speech pace, calm mode, and dwell delay updated. First-Then board and caregiver lock on this device were kept."
            : "Version 3 backup restored locally. Custom words, practice counts, speech, calm mode, and dwell delay updated. Custom tiles, First-Then board, and caregiver lock on this device were kept.",
        "ok"
      );
      showToast("Restored settings backup locally.");
    } catch (err) {
      setBackupStatus("Import rejected. " + ((err && err.message) || "Backup could not be read.") + " Nothing was changed.", "error");
    }
  });

  document.getElementById("btn-print-summary").addEventListener("click", () => {
    printKind = "summary";
    buildPrintSummary();
    window.print();
  });
}

function summaryTable(headers, rows) {
  const table = document.createElement("table");
  table.className = "print-summary-table";
  const thead = document.createElement("thead");
  const hr = document.createElement("tr");
  headers.forEach((text, i) => {
    const th = document.createElement("th");
    th.textContent = text;
    if (i > 0 && headers.length > 2) th.className = "num";
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  const tbody = document.createElement("tbody");
  rows.forEach((cells) => {
    const tr = document.createElement("tr");
    cells.forEach((value, i) => {
      const td = document.createElement("td");
      td.textContent = String(value);
      if (i > 0 && cells.length > 2) td.className = "num";
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.append(thead, tbody);
  return table;
}

function buildPrintSummary() {
  const root = document.getElementById("print-board");
  root.innerHTML = "";
  document.body.dataset.print = "summary";
  const summary = buildPracticeSummary({
    practice: state.practice,
    customWords: state.customWords,
    speech: state.speech,
    calm: state.access.calm,
    dwellMs: state.access.dwellMs,
  });
  const page = document.createElement("section");
  page.className = "print-page print-summary-page";
  const h1 = document.createElement("h1");
  h1.className = "print-title";
  h1.textContent = summary.title;
  const sub = document.createElement("p");
  sub.className = "print-sub";
  sub.textContent = "Date: " + summary.date + ". Local practice counts and settings only.";
  const deckHeading = document.createElement("h2");
  deckHeading.className = "print-summary-heading";
  deckHeading.textContent = "Guided Practice Deck Progress";
  const deckRows = summary.decks.map((d) => [d.title, d.cardsStarted + " of " + d.cardCount, d.practiced, d.independent]);
  deckRows.push(["Total", "", summary.totals.practiced, summary.totals.independent]);
  const settingsHeading = document.createElement("h2");
  settingsHeading.className = "print-summary-heading";
  settingsHeading.textContent = "Current Settings";
  const settingsRows = [["Custom Fringe words", summary.customWordCount], ...summary.settings];
  const foot = document.createElement("p");
  foot.className = "print-summary-foot";
  foot.textContent = "Generated on this device by EchoBridge. Contains no names or personal details.";
  page.append(
    h1,
    sub,
    deckHeading,
    summaryTable(["Deck", "Cards started", "Practiced", "Independent"], deckRows),
    settingsHeading,
    summaryTable(["Item", "Value"], settingsRows),
    foot
  );
  root.appendChild(page);
}

function renderFringe() {
  const grid = document.getElementById("fringe-grid");
  const empty = document.getElementById("fringe-empty");
  const list = document.getElementById("fringe-manage-list");
  grid.innerHTML = "";
  list.innerHTML = "";
  empty.hidden = state.customWords.length > 0;

  state.customWords.forEach((word, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "fringe-tile";
    btn.dataset.color = word.color;
    btn.dataset.scan = "fringe";
    btn.tabIndex = idx === 0 ? 0 : -1;
    btn.setAttribute("aria-label", word.spoken || word.label);
    if (word.icon) {
      const icon = document.createElement("span");
      icon.className = "tile-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = word.icon;
      btn.appendChild(icon);
    }
    const label = document.createElement("span");
    label.textContent = word.label;
    btn.appendChild(label);
    if (word.contour) {
      const contour = document.createElement("span");
      contour.className = "tile-contour";
      contour.textContent = word.contour;
      btn.appendChild(contour);
    }
    bindDwellTile(btn, () => speakCustomWord(word));
    grid.appendChild(btn);

    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = (word.icon ? word.icon + " " : "") + word.label;
    const actions = document.createElement("span");
    actions.className = "fringe-manage-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn btn-ghost";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => beginEditCustom(word));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-danger";
    del.textContent = "Delete";
    del.addEventListener("click", () => {
      if (!confirm('Delete custom word "' + word.label + '"?')) return;
      state.customWords = deleteCustomWord(state.customWords, word.id);
      persistCustomWords();
      renderFringe();
      showToast("Deleted custom word.");
    });
    actions.append(edit, del);
    li.append(name, actions);
    list.appendChild(li);
  });
  if (scanIsOnFringe()) refreshScanTargets();
}

function beginEditCustom(word) {
  state.editingCustomId = word.id;
  document.getElementById("fringe-edit-id").value = word.id;
  document.getElementById("fringe-label").value = word.label;
  document.getElementById("fringe-icon").value = word.icon || "";
  document.getElementById("fringe-spoken").value = word.spoken || "";
  document.getElementById("fringe-color").value = word.color;
  document.getElementById("fringe-contour").value = word.contour || "";
  document.getElementById("fringe-form-title").textContent = "Edit Custom Word";
  document.getElementById("btn-fringe-cancel").hidden = false;
  document.getElementById("fringe-label").focus();
}

function resetFringeForm() {
  state.editingCustomId = null;
  document.getElementById("fringe-form").reset();
  document.getElementById("fringe-edit-id").value = "";
  document.getElementById("fringe-form-title").textContent = "Add a Custom Word";
  document.getElementById("btn-fringe-cancel").hidden = true;
}

function initFringe() {
  document.getElementById("fringe-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const input = {
      label: document.getElementById("fringe-label").value,
      icon: document.getElementById("fringe-icon").value,
      spoken: document.getElementById("fringe-spoken").value,
      color: document.getElementById("fringe-color").value,
      contour: document.getElementById("fringe-contour").value || null,
    };
    try {
      if (state.editingCustomId) {
        state.customWords = updateCustomWord(state.customWords, state.editingCustomId, input);
        showToast("Updated custom word.");
      } else {
        state.customWords = addCustomWord(state.customWords, input);
        showToast("Added custom word.");
      }
      persistCustomWords();
      resetFringeForm();
      renderFringe();
    } catch (err) {
      showToast(err?.message || "Could not save custom word.");
    }
  });

  document.getElementById("btn-fringe-cancel").addEventListener("click", resetFringeForm);

  document.getElementById("btn-fringe-export").addEventListener("click", () => {
    downloadBlob("echobridge-custom-words.json", exportCustomPack(state.customWords), "application/json");
    showToast("Exported custom words locally.");
  });

  document.getElementById("file-fringe-import").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const merge = confirm("OK merges imported words into the current pack. Cancel replaces the current pack.");
      state.customWords = importCustomPack(state.customWords, text, merge ? "merge" : "replace");
      persistCustomWords();
      renderFringe();
      showToast("Imported custom words locally.");
    } catch (err) {
      showToast(err?.message || "Custom word import failed.");
    }
    ev.target.value = "";
  });

  document.getElementById("btn-fringe-reset").addEventListener("click", () => {
    if (!confirm("Reset custom words to the default pack? This replaces the current custom words on this device.")) return;
    state.customWords = defaultCustomPack();
    persistCustomWords();
    resetFringeForm();
    renderFringe();
    showToast("Custom words reset to defaults.");
  });

  renderFringe();
}

function activePanelName() {
  const panel = document.querySelector(".panel.active");
  return panel ? panel.id.replace("panel-", "") : "core";
}

function scanIsOnFringe() {
  return activePanelName() === "fringe";
}

// A collapsed details board hides its controls, but Chrome can still report an offsetParent for them.
function scanVisible(el) {
  if (typeof el.checkVisibility === "function") return el.checkVisibility();
  return el.offsetParent !== null;
}

function scanTargets() {
  const name = activePanelName();
  if (name === "fringe") return [...document.querySelectorAll("#fringe-grid .fringe-tile")];
  if (name === "core") {
    return [
      ...document.querySelectorAll("#core-grid .core-tile"),
      ...document.querySelectorAll("#custom-tile-grid .custom-tile"),
      ...[...document.querySelectorAll("#quick-phrases-list .quick-phrase")].filter(scanVisible),
      ...document.querySelectorAll("#panel-core [data-scan='strip']"),
      ...[...document.querySelectorAll("#first-then-board [data-scan='first-then']")].filter(scanVisible),
    ];
  }
  return [];
}

function paintScanHighlight() {
  document.querySelectorAll(".scan-highlight").forEach((el) => el.classList.remove("scan-highlight"));
  if (!state.scan.running) return;
  const targets = scanTargets();
  const el = targets[state.scan.index];
  if (el) el.classList.add("scan-highlight");
}

function stopScanTimer() {
  if (state.scanTimer) {
    clearInterval(state.scanTimer);
    state.scanTimer = null;
  }
}

function startScanTimer() {
  stopScanTimer();
  state.scanTimer = setInterval(() => {
    state.scan = advanceScan(state.scan);
    paintScanHighlight();
  }, state.scan.intervalMs);
}

function refreshScanTargets() {
  const targets = scanTargets();
  state.scan = setScanCount(state.scan, targets.length);
  paintScanHighlight();
}

function updateScanUi() {
  const btn = document.getElementById("btn-scan-toggle");
  const status = document.getElementById("scan-status");
  btn.setAttribute("aria-pressed", String(state.scan.running));
  btn.textContent = state.scan.running ? "Pause 1-Switch Scan" : "Start 1-Switch Scan";
  document.body.classList.toggle("scan-active", state.scan.running);
  status.textContent = state.scan.running
    ? "Scanning. Press Space, Enter, or click anywhere to select the highlighted tile."
    : "Scan paused. Arrow keys move between tiles. Space or Enter selects the focused tile.";
  paintScanHighlight();
}

let scanSelecting = false;

function activateScanSelection() {
  const targets = scanTargets();
  if (!targets.length) return;
  state.scan = selectScan(state.scan);
  const el = targets[state.scan.lastSelected];
  if (!el) return;
  scanSelecting = true;
  try {
    el.click();
  } finally {
    scanSelecting = false;
  }
}

function initScanAndKeyboard() {
  state.scan = setScanInterval(state.scan, state.prefs.scanIntervalMs);
  const toggleBtn = document.getElementById("btn-scan-toggle");
  toggleBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    state.scan = setScanCount(state.scan, scanTargets().length || CORE_WORDS.length);
    state.scan = toggleScan(state.scan);
    if (state.scan.running) startScanTimer();
    else stopScanTimer();
    updateScanUi();
  });

  document.getElementById("scan-interval").addEventListener("change", (ev) => {
    const ms = Number(ev.target.value);
    state.prefs.scanIntervalMs = ms;
    savePrefs();
    state.scan = setScanInterval(state.scan, ms);
    if (state.scan.running) startScanTimer();
  });

  document.addEventListener("click", (ev) => {
    if (!state.scan.running || scanSelecting) return;
    if (ev.target.closest(".scan-bar, .topbar, .tabs, input, select, textarea, label, .fringe-editor")) return;
    ev.preventDefault();
    ev.stopPropagation();
    activateScanSelection();
  }, true);

  document.addEventListener("keydown", (ev) => {
    const tag = (ev.target && ev.target.tagName) || "";
    const typing = tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA";
    if (state.scan.running && (ev.key === " " || ev.key === "Enter") && !typing) {
      ev.preventDefault();
      activateScanSelection();
      return;
    }
    if (typing) return;
    const arrows = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];
    if (!arrows.includes(ev.key)) return;
    const panel = activePanelName();
    if (panel !== "fringe" && panel !== "core") return;
    const narrow = window.innerWidth <= 720;
    const groups = panel === "fringe"
      ? [{ tiles: [...document.querySelectorAll("#fringe-grid button")], cols: narrow ? 2 : 4 }]
      : [
          { tiles: [...document.querySelectorAll("#core-grid .core-tile")], cols: narrow ? 3 : 6 },
          { tiles: [...document.querySelectorAll("#custom-tile-grid .custom-tile")], cols: narrow ? 3 : 6 },
        ];
    const live = groups.filter((g) => g.tiles.length > 0);
    if (!live.length) return;
    let gi = live.findIndex((g) => g.tiles.includes(document.activeElement));
    let current = gi < 0 ? 0 : live[gi].tiles.indexOf(document.activeElement);
    if (gi < 0) gi = 0;
    const group = live[gi];
    let target = null;
    const row = Math.floor(current / group.cols);
    const lastRow = Math.floor((group.tiles.length - 1) / group.cols);
    if (ev.key === "ArrowDown" && row === lastRow && gi < live.length - 1) {
      const below = live[gi + 1];
      target = below.tiles[Math.min(current % group.cols, below.tiles.length - 1)];
    } else if (ev.key === "ArrowUp" && row === 0 && gi > 0) {
      const above = live[gi - 1];
      const aboveLastRow = Math.floor((above.tiles.length - 1) / above.cols);
      const idx = aboveLastRow * above.cols + (current % group.cols);
      target = above.tiles[Math.min(idx, above.tiles.length - 1)];
    } else {
      const next = moveFocus(current, ev.key, group.cols, group.tiles.length);
      target = group.tiles[next];
    }
    if (!target) return;
    ev.preventDefault();
    for (const g of live) g.tiles.forEach((tile) => { tile.tabIndex = tile === target ? 0 : -1; });
    target.focus();
  });

  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (state.scan.running) {
        state.scan = pauseScan(state.scan);
        stopScanTimer();
        updateScanUi();
      }
    });
  });
}

let printKind = "board";

function buildPrintBoard() {
  const root = document.getElementById("print-board");
  root.innerHTML = "";
  document.body.dataset.print = "board";

  const page1 = document.createElement("section");
  page1.className = "print-page";
  const h1 = document.createElement("h1");
  h1.className = "print-title";
  h1.textContent = "EchoBridge Backup Board";
  const sub = document.createElement("p");
  sub.className = "print-sub";
  sub.textContent = "Core words stay in their locked motor-plan positions.";
  const grid = document.createElement("div");
  grid.className = "print-core-grid";
  const ordered = [...CORE_WORDS].sort((a, b) => a.row - b.row || a.col - b.col);
  ordered.forEach((word) => {
    const cell = document.createElement("div");
    cell.className = "print-cell";
    cell.style.gridRow = String(word.row + 1);
    cell.style.gridColumn = String(word.col + 1);
    const label = document.createElement("span");
    label.textContent = word.label;
    const cat = document.createElement("span");
    cat.className = "print-cat";
    cat.textContent = word.cat;
    cell.append(label, cat);
    grid.appendChild(cell);
  });
  page1.append(h1, sub, grid);
  root.appendChild(page1);

  const page2 = document.createElement("section");
  page2.className = "print-page";
  const h2 = document.createElement("h1");
  h2.className = "print-title";
  h2.textContent = "Custom Words";
  const grid2 = document.createElement("div");
  grid2.className = "print-fringe-grid";
  if (state.customWords.length === 0) {
    const empty = document.createElement("p");
    empty.className = "print-sub";
    empty.textContent = "No custom words saved.";
    page2.append(h2, empty);
  } else {
    state.customWords.forEach((word) => {
      const cell = document.createElement("div");
      cell.className = "print-cell";
      if (word.icon) {
        const icon = document.createElement("span");
        icon.className = "print-icon";
        icon.textContent = word.icon;
        cell.appendChild(icon);
      }
      const label = document.createElement("span");
      label.textContent = word.label;
      cell.appendChild(label);
      grid2.appendChild(cell);
    });
    page2.append(h2, grid2);
  }
  root.appendChild(page2);
}


// v4 caregiver custom tiles. Rendered below the locked core grid with textContent only.
function persistCustomTiles() {
  state.customTiles = saveCustomTiles(localStorage, CUSTOM_TILES_KEY, state.customTiles);
}

function categoryLabel(id) {
  const hit = TILE_CATEGORIES.find((c) => c.id === id);
  return hit ? hit.label : "My Words";
}

function renderCustomTiles() {
  const section = document.getElementById("custom-tiles-section");
  const grid = document.getElementById("custom-tile-grid");
  if (!section || !grid) return;
  grid.textContent = "";
  section.hidden = state.customTiles.length === 0;
  state.customTiles.forEach((tile, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "core-tile custom-tile";
    btn.dataset.cat = tile.category === "my-words" ? "control" : tile.category;
    btn.dataset.accent = tile.accent;
    btn.dataset.scan = "custom";
    btn.dataset.tileId = tile.id;
    btn.tabIndex = idx === 0 ? 0 : -1;
    btn.setAttribute("aria-label", tile.spoken || tile.label);
    if (tile.icon) {
      const icon = document.createElement("span");
      icon.className = "tile-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.textContent = tile.icon;
      btn.appendChild(icon);
    }
    const label = document.createElement("span");
    label.textContent = tile.label;
    const cat = document.createElement("span");
    cat.className = "tile-cat";
    cat.textContent = categoryLabel(tile.category);
    btn.append(label, cat);
    bindDwellTile(btn, () => {
      btn.classList.add("pressed");
      setTimeout(() => btn.classList.remove("pressed"), 140);
      if (assignFirstThenPick(customRef(tile.id))) return;
      handleWordTap(tile.label, tile.spoken || tile.label);
    });
    grid.appendChild(btn);
  });
  if (activePanelName() === "core") refreshScanTargets();
}

function setCustomTileStatus(message, kind) {
  const el = document.getElementById("custom-tile-status");
  if (!el) return;
  el.textContent = message;
  el.dataset.state = kind || "";
}

function renderIconPicker() {
  const wrap = document.getElementById("custom-tile-icons");
  if (!wrap) return;
  wrap.textContent = "";
  const none = document.createElement("button");
  none.type = "button";
  none.className = "icon-choice";
  none.dataset.icon = "";
  none.textContent = "None";
  wrap.appendChild(none);
  TILE_ICONS.forEach((icon) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "icon-choice";
    b.dataset.icon = icon;
    b.textContent = icon;
    b.setAttribute("aria-label", "Icon " + icon);
    wrap.appendChild(b);
  });
  wrap.addEventListener("click", (ev) => {
    const choice = ev.target.closest(".icon-choice");
    if (!choice) return;
    state.tileIcon = choice.dataset.icon || "";
    document.getElementById("custom-tile-symbol").value = "";
    paintIconPicker();
  });
  paintIconPicker();
}

function paintIconPicker() {
  const symbol = document.getElementById("custom-tile-symbol").value.trim();
  document.querySelectorAll("#custom-tile-icons .icon-choice").forEach((b) => {
    const on = !symbol && (b.dataset.icon || "") === state.tileIcon;
    b.setAttribute("aria-pressed", String(on));
    b.classList.toggle("active", on);
  });
}

function fillSelect(id, items) {
  const sel = document.getElementById(id);
  sel.textContent = "";
  items.forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item.id;
    opt.textContent = item.label;
    sel.appendChild(opt);
  });
}

function resetCustomTileForm() {
  state.editingTileId = null;
  state.tileIcon = "";
  document.getElementById("custom-tile-form").reset();
  document.getElementById("custom-tile-edit-id").value = "";
  document.getElementById("custom-tile-form-title").textContent = "Custom Tiles";
  document.getElementById("btn-custom-tile-save").textContent = "Add Tile";
  document.getElementById("btn-custom-tile-cancel").hidden = true;
  paintIconPicker();
}

function beginEditTile(tile) {
  state.editingTileId = tile.id;
  state.tileIcon = TILE_ICONS.includes(tile.icon) ? tile.icon : "";
  document.getElementById("custom-tile-edit-id").value = tile.id;
  document.getElementById("custom-tile-label").value = tile.label;
  document.getElementById("custom-tile-spoken").value = tile.spoken === tile.label ? "" : tile.spoken;
  document.getElementById("custom-tile-category").value = tile.category;
  document.getElementById("custom-tile-accent").value = tile.accent;
  document.getElementById("custom-tile-symbol").value = tile.icon && !TILE_ICONS.includes(tile.icon) ? tile.icon : "";
  document.getElementById("custom-tile-form-title").textContent = "Edit Custom Tile";
  document.getElementById("btn-custom-tile-save").textContent = "Save Tile";
  document.getElementById("btn-custom-tile-cancel").hidden = false;
  paintIconPicker();
  document.getElementById("custom-tile-label").focus();
}

function renderCustomTileManager() {
  const list = document.getElementById("custom-tile-manage-list");
  if (!list) return;
  list.textContent = "";
  if (state.customTiles.length === 0) {
    const li = document.createElement("li");
    li.className = "micro-note";
    li.textContent = "No custom tiles yet.";
    list.appendChild(li);
    return;
  }
  state.customTiles.forEach((tile) => {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = (tile.icon ? tile.icon + " " : "") + tile.label + " (" + categoryLabel(tile.category) + ")";
    const actions = document.createElement("span");
    actions.className = "fringe-manage-actions";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn btn-ghost";
    edit.textContent = "Edit";
    edit.setAttribute("aria-label", "Edit custom tile " + tile.label);
    edit.addEventListener("click", () => beginEditTile(tile));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "btn btn-danger";
    del.textContent = "Delete";
    del.setAttribute("aria-label", "Delete custom tile " + tile.label);
    del.addEventListener("click", () => {
      if (!confirm('Delete custom tile "' + tile.label + '"?')) return;
      state.customTiles = deleteCustomTile(state.customTiles, tile.id);
      persistCustomTiles();
      if (state.editingTileId === tile.id) resetCustomTileForm();
      renderCustomTiles();
      renderCustomTileManager();
      pruneFirstThenAfterTileChange();
      setCustomTileStatus("Deleted custom tile.", "ok");
    });
    actions.append(edit, del);
    li.append(name, actions);
    list.appendChild(li);
  });
}

function renderPacePresets() {
  const active = paceForRate(state.speech.rate);
  document.querySelectorAll("#pace-presets .pace-btn").forEach((btn) => {
    const on = btn.dataset.pace === active;
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("active", on);
  });
  const note = document.getElementById("pace-note");
  if (note) {
    const hit = PACE_PRESETS.find((p) => p.id === active);
    note.textContent = hit
      ? hit.label + " pace, " + hit.rate.toFixed(2) + "x."
      : "Custom pace " + state.speech.rate.toFixed(2) + "x from the rate slider.";
  }
}

function initCustomTiles() {
  fillSelect("custom-tile-category", TILE_CATEGORIES);
  fillSelect("custom-tile-accent", TILE_ACCENTS);
  renderIconPicker();
  renderCustomTiles();
  renderCustomTileManager();
  renderPacePresets();

  document.getElementById("custom-tile-symbol").addEventListener("input", paintIconPicker);

  document.getElementById("custom-tile-form").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const symbolRaw = document.getElementById("custom-tile-symbol").value.trim();
    let icon = state.tileIcon;
    if (symbolRaw) {
      icon = normalizeTileIcon(symbolRaw);
      if (!icon) {
        setCustomTileStatus("Plain text symbol must be up to 4 characters with no markup.", "error");
        return;
      }
    }
    const input = {
      label: document.getElementById("custom-tile-label").value,
      spoken: document.getElementById("custom-tile-spoken").value,
      category: document.getElementById("custom-tile-category").value,
      accent: document.getElementById("custom-tile-accent").value,
      icon,
    };
    try {
      if (state.editingTileId) {
        state.customTiles = updateCustomTile(state.customTiles, state.editingTileId, input);
        setCustomTileStatus("Saved custom tile.", "ok");
      } else {
        state.customTiles = addCustomTile(state.customTiles, input);
        setCustomTileStatus("Added custom tile. It now shows below the core grid.", "ok");
      }
    } catch (err) {
      setCustomTileStatus((err && err.message) || "Custom tile could not be saved.", "error");
      return;
    }
    persistCustomTiles();
    resetCustomTileForm();
    renderCustomTiles();
    renderCustomTileManager();
    renderFirstThen();
  });

  document.getElementById("btn-custom-tile-cancel").addEventListener("click", () => {
    resetCustomTileForm();
    setCustomTileStatus("Edit cancelled.", "");
  });

  document.querySelectorAll("#pace-presets .pace-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rate = rateForPace(btn.dataset.pace);
      if (rate === null) return;
      state.speech = { ...state.speech, rate };
      persistSpeech();
      renderSpeechControls();
      renderPacePresets();
    });
  });
  document.getElementById("speech-rate").addEventListener("input", renderPacePresets);
}

initTopbar();
initTabs();
initCoreGrid();
initFringe();
initAmMt();
initDttc();
initLogControls();
initPractice();
initCaregiverSettings();
initCustomTiles();
initV5();
initQuickPhrases();
initScanAndKeyboard();
window.addEventListener("beforeprint", () => {
  if (printKind === "summary") buildPrintSummary();
  else if (printKind === "lowtech") buildLowTechPrint();
  else buildPrintBoard();
});
window.addEventListener("afterprint", () => {
  printKind = "board";
});
registerServiceWorker();


// v5 First-Then visual transition board, caregiver settings lock, and low-tech print board.

function persistV5() {
  state.v5 = saveV5Settings(localStorage, state.v5, state.customTiles, V5_KEY);
}

function pruneFirstThenAfterTileChange() {
  if (!state.v5) return;
  state.v5.firstThen = pruneFirstThen(state.v5.firstThen, state.customTiles);
  persistV5();
  renderFirstThen();
}

function setFirstThenStatus(message) {
  const el = document.getElementById("ft-status");
  if (el) el.textContent = message;
}

function fillFirstThenSelect(select, choices, value) {
  select.textContent = "";
  const none = document.createElement("option");
  none.value = "";
  none.textContent = "None";
  select.appendChild(none);
  const groups = [
    ["Core words", choices.filter((c) => c.source === "core")],
    ["Custom tiles", choices.filter((c) => c.source === "custom")],
  ];
  for (const [label, items] of groups) {
    if (!items.length) continue;
    const group = document.createElement("optgroup");
    group.label = label;
    for (const item of items) {
      const opt = document.createElement("option");
      opt.value = item.ref;
      opt.textContent = item.label;
      group.appendChild(opt);
    }
    select.appendChild(group);
  }
  select.value = value || "";
}

function paintFirstThenSlot(slot, choice, done) {
  const label = document.getElementById("ft-" + slot + "-label");
  const icon = document.getElementById("ft-" + slot + "-icon");
  const box = document.getElementById("ft-slot-" + slot);
  label.textContent = choice ? choice.label : "Choose a tile";
  icon.textContent = choice && choice.icon ? choice.icon : "";
  box.classList.toggle("filled", Boolean(choice));
  if (slot === "first") {
    box.classList.toggle("done", Boolean(done));
    document.getElementById("ft-first-check").hidden = !done;
  }
}

function renderFirstThen() {
  if (!state.v5) return;
  const r = resolveFirstThen(state.v5.firstThen, state.customTiles);
  state.v5.firstThen = { firstId: r.firstId, thenId: r.thenId, firstDone: r.firstDone };
  const choices = firstThenChoices(state.customTiles);
  fillFirstThenSelect(document.getElementById("ft-first-select"), choices, r.firstId);
  fillFirstThenSelect(document.getElementById("ft-then-select"), choices, r.thenId);
  paintFirstThenSlot("first", r.first, r.firstDone);
  paintFirstThenSlot("then", r.then, false);
  const doneBtn = document.getElementById("btn-ft-done");
  doneBtn.setAttribute("aria-pressed", String(r.firstDone));
  doneBtn.textContent = r.firstDone ? "First Done (checked)" : "First Done";
  for (const slot of ["first", "then"]) {
    const btn = document.getElementById("btn-ft-pick-" + slot);
    btn.setAttribute("aria-pressed", String(state.ftPick === slot));
    btn.classList.toggle("active", state.ftPick === slot);
  }
  document.getElementById("first-then-board").classList.toggle("picking", Boolean(state.ftPick));
  refreshScanTargets();
}

function assignFirstThenPick(ref) {
  if (!state.ftPick || !state.v5) return false;
  const slot = state.ftPick;
  state.ftPick = null;
  state.v5.firstThen = setFirstThenSlot(state.v5.firstThen, slot, ref, state.customTiles);
  persistV5();
  renderFirstThen();
  const r = resolveFirstThen(state.v5.firstThen, state.customTiles);
  const choice = slot === "first" ? r.first : r.then;
  setFirstThenStatus((slot === "first" ? "First" : "Then") + " set to " + (choice ? choice.label : "none") + ".");
  return true;
}

function toggleFirstThenPick(slot) {
  state.ftPick = state.ftPick === slot ? null : slot;
  renderFirstThen();
  setFirstThenStatus(state.ftPick
    ? "Tap a Core or Custom tile to set " + (state.ftPick === "first" ? "First" : "Then") + "."
    : "Pick cancelled.");
}

function initFirstThen() {
  document.getElementById("ft-first-select").addEventListener("change", (ev) => {
    state.ftPick = null;
    state.v5.firstThen = setFirstThenSlot(state.v5.firstThen, "first", ev.target.value || null, state.customTiles);
    persistV5();
    renderFirstThen();
  });
  document.getElementById("ft-then-select").addEventListener("change", (ev) => {
    state.ftPick = null;
    state.v5.firstThen = setFirstThenSlot(state.v5.firstThen, "then", ev.target.value || null, state.customTiles);
    persistV5();
    renderFirstThen();
  });
  document.getElementById("btn-ft-pick-first").addEventListener("click", () => toggleFirstThenPick("first"));
  document.getElementById("btn-ft-pick-then").addEventListener("click", () => toggleFirstThenPick("then"));
  document.getElementById("btn-ft-clear-first").addEventListener("click", () => {
    state.v5.firstThen = setFirstThenSlot(state.v5.firstThen, "first", null, state.customTiles);
    persistV5();
    renderFirstThen();
    setFirstThenStatus("First cleared.");
  });
  document.getElementById("btn-ft-clear-then").addEventListener("click", () => {
    state.v5.firstThen = setFirstThenSlot(state.v5.firstThen, "then", null, state.customTiles);
    persistV5();
    renderFirstThen();
    setFirstThenStatus("Then cleared.");
  });
  document.getElementById("btn-ft-swap").addEventListener("click", () => {
    state.v5.firstThen = swapFirstThen(state.v5.firstThen, state.customTiles);
    persistV5();
    renderFirstThen();
    setFirstThenStatus("First and Then swapped.");
  });
  document.getElementById("btn-ft-speak").addEventListener("click", () => {
    const text = firstThenSpeech(state.v5.firstThen, state.customTiles);
    if (!text) {
      setFirstThenStatus("Choose both a First tile and a Then tile to speak.");
      return;
    }
    // Saved speech rate applies through the shared speak path.
    speak(text);
    setFirstThenStatus("Speaking: " + text);
  });
  document.getElementById("btn-ft-done").addEventListener("click", () => {
    if (!state.v5.firstThen.firstId) {
      setFirstThenStatus("Choose a First tile before marking it done.");
      return;
    }
    state.v5.firstThen = markFirstDone(state.v5.firstThen, state.customTiles);
    persistV5();
    renderFirstThen();
    setFirstThenStatus("First is done. Now it is time for Then.");
  });
  document.getElementById("first-then-board").addEventListener("toggle", () => refreshScanTargets());
  renderFirstThen();
}

// Caregiver settings lock. When on, the settings body stays hidden until the Settings button is held for 2 seconds.
const hold = { timer: null, raf: null, start: 0, active: false, key: null };

function setHoldVisual(progress) {
  const btn = document.getElementById("btn-caregiver-settings");
  const fill = document.getElementById("caregiver-hold-fill");
  btn.style.setProperty("--hold", String(progress));
  fill.style.width = Math.round(progress * 100) + "%";
  btn.classList.toggle("holding", progress > 0 && progress < 1);
}

function cancelHold() {
  if (hold.timer) clearTimeout(hold.timer);
  if (hold.raf) cancelAnimationFrame(hold.raf);
  hold.timer = null;
  hold.raf = null;
  hold.active = false;
  hold.key = null;
  setHoldVisual(0);
}

function tickHold() {
  if (!hold.active) return;
  setHoldVisual(holdProgress(performance.now() - hold.start));
  hold.raf = requestAnimationFrame(tickHold);
}

function startHold(key) {
  if (hold.active || state.caregiverOpen) return;
  hold.active = true;
  hold.key = key;
  hold.start = performance.now();
  setHoldVisual(0.001);
  hold.timer = setTimeout(() => {
    hold.timer = null;
    hold.active = false;
    if (hold.raf) cancelAnimationFrame(hold.raf);
    hold.raf = null;
    setHoldVisual(1);
    openCaregiverSettings();
  }, CAREGIVER_HOLD_MS);
  hold.raf = requestAnimationFrame(tickHold);
}

function openCaregiverSettings() {
  state.caregiverOpen = true;
  renderCaregiverLock();
  const body = document.getElementById("caregiver-settings-body");
  const focusable = body.querySelector("select, button, input");
  if (focusable) focusable.focus();
}

function renderCaregiverLock() {
  if (!state.v5) return;
  const locked = state.v5.caregiverLock;
  const bar = document.getElementById("caregiver-lock-bar");
  const body = document.getElementById("caregiver-settings-body");
  const btn = document.getElementById("btn-caregiver-settings");
  const toggle = document.getElementById("caregiver-lock-toggle");
  const close = document.getElementById("btn-caregiver-close");
  toggle.checked = locked;
  const showBody = !locked || state.caregiverOpen;
  body.hidden = !showBody;
  bar.hidden = !locked || state.caregiverOpen;
  close.hidden = !(locked && state.caregiverOpen);
  btn.setAttribute("aria-expanded", String(showBody));
  if (!locked) state.caregiverOpen = false;
}

function initCaregiverLock() {
  const btn = document.getElementById("btn-caregiver-settings");
  btn.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    ev.preventDefault();
    startHold("pointer");
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) {
    btn.addEventListener(type, () => {
      if (hold.active && hold.key === "pointer") cancelHold();
    });
  }
  btn.addEventListener("click", (ev) => {
    // A plain click never opens locked settings.
    ev.preventDefault();
  });
  btn.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    if (ev.repeat) return;
    startHold("key");
  });
  btn.addEventListener("keyup", (ev) => {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    ev.preventDefault();
    if (hold.active && hold.key === "key") cancelHold();
  });
  btn.addEventListener("blur", () => {
    if (hold.active) cancelHold();
  });
  btn.addEventListener("contextmenu", (ev) => ev.preventDefault());

  document.getElementById("caregiver-lock-toggle").addEventListener("change", (ev) => {
    state.v5.caregiverLock = ev.target.checked === true;
    persistV5();
    // Keep settings open for this visit so the caregiver can finish. The lock applies on the next visit or reload.
    state.caregiverOpen = state.v5.caregiverLock;
    renderCaregiverLock();
    showToast(state.v5.caregiverLock ? "Caregiver lock on. Settings will need a 2-second hold." : "Caregiver lock off.");
  });

  document.getElementById("btn-caregiver-close").addEventListener("click", () => {
    state.caregiverOpen = false;
    renderCaregiverLock();
    document.getElementById("btn-caregiver-settings").focus();
  });

  // Leaving the Guided Practice tab closes unlocked-by-hold settings, so the next visit needs the hold again.
  document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.tab === "practice") return;
      if (state.v5 && state.v5.caregiverLock && state.caregiverOpen) {
        state.caregiverOpen = false;
        renderCaregiverLock();
      }
    });
  });
  renderCaregiverLock();
}

function buildLowTechPrint() {
  const root = document.getElementById("print-board");
  root.textContent = "";
  document.body.dataset.print = "lowtech";
  const model = buildLowTechBoard(state.customTiles);
  const page = document.createElement("section");
  page.className = "print-page print-lowtech-page";
  const h1 = document.createElement("h1");
  h1.className = "print-title";
  h1.textContent = model.title;
  const sub = document.createElement("p");
  sub.className = "print-sub";
  sub.textContent = model.subtitle;
  const grid = document.createElement("div");
  grid.className = "print-core-grid print-lowtech-core";
  for (const word of model.core) {
    const cell = document.createElement("div");
    cell.className = "print-cell";
    cell.style.gridRow = String(word.row + 1);
    cell.style.gridColumn = String(word.col + 1);
    const label = document.createElement("span");
    label.textContent = word.label;
    const cat = document.createElement("span");
    cat.className = "print-cat";
    cat.textContent = word.cat;
    cell.append(label, cat);
    grid.appendChild(cell);
  }
  page.append(h1, sub, grid);
  if (model.custom.length) {
    const h2 = document.createElement("h2");
    h2.className = "print-summary-heading";
    h2.textContent = model.customHeading;
    const grid2 = document.createElement("div");
    grid2.className = "print-lowtech-custom";
    for (const tile of model.custom) {
      const cell = document.createElement("div");
      cell.className = "print-cell print-lowtech-cell";
      if (tile.icon) {
        const icon = document.createElement("span");
        icon.className = "print-icon";
        icon.textContent = tile.icon;
        cell.appendChild(icon);
      }
      const label = document.createElement("span");
      label.textContent = tile.label;
      cell.appendChild(label);
      grid2.appendChild(cell);
    }
    page.append(h2, grid2);
  }
  root.appendChild(page);
}

function initV5() {
  state.v5 = loadV5Settings(localStorage, state.customTiles, V5_KEY);
  state.caregiverOpen = false;
  initFirstThen();
  initCaregiverLock();
  document.getElementById("btn-print-lowtech").addEventListener("click", () => {
    printKind = "lowtech";
    buildLowTechPrint();
    window.print();
  });
}

// v5.1 Quick Phrases: each button speaks its fixed phrase at the saved speech rate.
function speakQuickPhrase(id) {
  const phrase = quickPhraseById(id);
  if (!phrase) return;
  speak(phrase.text, { quickPhrase: true });
  state.slowEchoPreferLast = true;
}

function initQuickPhrases() {
  const list = document.getElementById("quick-phrases-list");
  if (!list) return;
  for (const phrase of QUICK_PHRASES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quick-phrase";
    btn.dataset.quickPhrase = phrase.id;
    btn.dataset.scan = "quick";
    btn.textContent = phrase.text;
    bindDwellTile(btn, () => speakQuickPhrase(phrase.id));
    list.appendChild(btn);
  }
  const board = document.getElementById("quick-phrases");
  if (board) board.addEventListener("toggle", () => refreshScanTargets());
}
