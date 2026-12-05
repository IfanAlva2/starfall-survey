// The Kestrel's voice: every sound is synthesized with WebAudio, no files.
// Thrust is looped noise through a low-pass filter; scans, discoveries and
// docks are short oscillator phrases. Nothing here loads anything, and the
// audio context is only created after a first key or click (browsers insist).

export function createAudio() {
  return {
    ctx: null,
    master: null,
    thrustGain: null,
    thrustSource: null,
    muted: false,
    alarmOn: false,
    alarmTimer: 0,
  };
}

/** Build the context on the first gesture; safe to call any time. */
export function ensureAudio(audio) {
  if (audio.ctx) {
    if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
    return true;
  }
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);
    return true;
  } catch {
    return false;
  }
}

/** Mute or unmute everything. */
export function toggleMute(audio) {
  audio.muted = !audio.muted;
  if (audio.master) audio.master.gain.value = audio.muted ? 0 : 0.5;
  return audio.muted;
}

/** A short tone: frequency, seconds, kind of wave, and how loud. */
function tone(audio, freq, duration, type = 'sine', volume = 0.2, when = 0) {
  if (!audio.ctx || !audio.master) return;
  const t0 = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

/** A rising sweep, the sound of a scan leaving the ship. */
export function playScan(audio) {
  if (!audio.ctx || !audio.master) return;
  const t0 = audio.ctx.currentTime;
  const osc = audio.ctx.createOscillator();
  const gain = audio.ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(420, t0);
  osc.frequency.exponentialRampToValueAtTime(980, t0 + 0.35);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(0.22, t0 + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.5);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t0);
  osc.stop(t0 + 0.55);
  tone(audio, 1240, 0.18, 'sine', 0.1, 0.32);
}

/** Two notes, a fifth apart: something worth writing down. */
export function playDiscovery(audio) {
  tone(audio, 659.25, 0.35, 'sine', 0.22);
  tone(audio, 987.77, 0.5, 'sine', 0.2, 0.12);
}

/** A soft major chord for docking home. */
export function playDock(audio) {
  tone(audio, 523.25, 0.6, 'triangle', 0.16);
  tone(audio, 659.25, 0.6, 'triangle', 0.14, 0.05);
  tone(audio, 783.99, 0.8, 'triangle', 0.14, 0.1);
}

/** A small arpeggio for a finished survey. */
export function playWin(audio) {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(audio, f, 0.5, 'triangle', 0.18, i * 0.13));
}

/** A slow descent for a run that ends adrift. */
export function playLose(audio) {
  tone(audio, 392, 0.7, 'sawtooth', 0.1);
  tone(audio, 311.13, 0.9, 'sawtooth', 0.1, 0.25);
  tone(audio, 233.08, 1.2, 'sawtooth', 0.1, 0.55);
}

/**
 * The thrust loop: start it while burning, stop it while coasting. The
 * gain follows the burn, so the engines sound like they are working.
 */
export function setThrustSound(audio, on) {
  if (!audio.ctx || !audio.master) return;
  if (on && !audio.thrustSource) {
    try {
      const length = audio.ctx.sampleRate * 1;
      const buffer = audio.ctx.createBuffer(1, length, audio.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      const source = audio.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = audio.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      const gain = audio.ctx.createGain();
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.14, audio.ctx.currentTime + 0.12);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(audio.master);
      source.start();
      audio.thrustSource = source;
      audio.thrustGain = gain;
    } catch {
      audio.thrustSource = null;
    }
  } else if (!on && audio.thrustSource) {
    const source = audio.thrustSource;
    const gain = audio.thrustGain;
    audio.thrustSource = null;
    audio.thrustGain = null;
    try {
      gain.gain.linearRampToValueAtTime(0, audio.ctx.currentTime + 0.15);
      source.stop(audio.ctx.currentTime + 0.2);
    } catch {
      try {
        source.stop();
      } catch {
        /* already stopped */
      }
    }
  }
}

/** A low pulse while the tank is nearly empty; call it every frame. */
export function updateAlarm(audio, lowFuel, dt) {
  if (!audio.ctx || !audio.master || audio.muted) return;
  if (!lowFuel) {
    audio.alarmOn = false;
    return;
  }
  audio.alarmTimer -= dt;
  if (audio.alarmTimer <= 0) {
    audio.alarmTimer = 0.9;
    tone(audio, 196, 0.22, 'square', 0.07);
  }
}
