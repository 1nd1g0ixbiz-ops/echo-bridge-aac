// EchoBridge Web Audio (AMMT 2-Pitch Synth + Live In-Memory Mic Meter) & Web Speech Engine
// Zero network requests. Zero audio recording or upload.

let audioCtx = null;
let micStream = null;
let micRaf = null;

function getAudioContext() {
  if (!audioCtx && typeof window !== "undefined") {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Play a warm, calm harmonic tone for AMMT bimanual/melodic mapping
// H = G4 (392.00 Hz), L = C4 (261.63 Hz) - pure fifth interval, soft attack/release
export function playAmMtTone(pitch = "H", durationSec = 0.42) {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const freq = pitch === "H" ? 392.0 : 261.63;

  const osc = ctx.createOscillator();
  const harmonic = ctx.createOscillator();
  const gain = ctx.createGain();
  const harmGain = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, now);

  harmonic.type = "triangle";
  harmonic.frequency.setValueAtTime(freq * 2, now);
  harmGain.gain.setValueAtTime(0.06, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.22, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);

  osc.connect(gain);
  harmonic.connect(harmGain);
  harmGain.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  harmonic.start(now);
  osc.stop(now + durationSec + 0.02);
  harmonic.stop(now + durationSec + 0.02);
}

// Play a calm Web Speech synthesis model with configurable rate
export function speakText(text, { rate = 0.85, pitch = 1.0, onEnd = null } = {}) {
  const clean = String(text || "").trim();
  if (!clean) return;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    if (onEnd) setTimeout(onEnd, 500);
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.rate = Math.max(0.55, Math.min(1.2, Number(rate) || 0.85));
    utter.pitch = Math.max(0.8, Math.min(1.2, Number(pitch) || 1.0));
    utter.volume = 0.95;
    if (onEnd) {
      utter.onend = () => onEnd();
      utter.onerror = () => onEnd();
    }
    window.speechSynthesis.speak(utter);
  } catch {
    if (onEnd) setTimeout(onEnd, 500);
  }
}

// Optional live in-memory microphone amplitude visualizer (NEVER records or transmits audio)
export async function startMicMonitor(onLevel) {
  stopMicMonitor();
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    return { ok: false, reason: "Microphone API unavailable in this browser." };
  }
  try {
    const ctx = getAudioContext();
    if (!ctx) return { ok: false, reason: "Web Audio unavailable." };
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    const source = ctx.createMediaStreamSource(micStream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      onLevel(Math.min(1, rms * 4.5));
      micRaf = requestAnimationFrame(tick);
    };
    tick();
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.message || "Microphone permission declined." };
  }
}

export function stopMicMonitor() {
  if (micRaf) {
    cancelAnimationFrame(micRaf);
    micRaf = null;
  }
  if (micStream) {
    micStream.getTracks().forEach((t) => t.stop());
    micStream = null;
  }
}
