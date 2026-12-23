// Arcade Web Audio API synthesizer for 5-second microgame relay
window.CoupleAudio = (() => {
  let ctx = null;
  let enabled = true;

  function ensureCtx() {
    if (!enabled) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone(freq, duration = 0.1, type = 'sine', volume = 0.14, delay = 0) {
    const audio = ensureCtx();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  return {
    isEnabled: () => enabled,
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    stageStart() {
      tone(392, 0.07, 'triangle', 0.15, 0);
      tone(523.25, 0.07, 'triangle', 0.15, 0.08);
      tone(659.25, 0.12, 'triangle', 0.17, 0.16);
    },
    success() {
      tone(523.25, 0.08, 'triangle', 0.16, 0);
      tone(659.25, 0.08, 'triangle', 0.16, 0.06);
      tone(783.99, 0.08, 'triangle', 0.16, 0.12);
      tone(1046.5, 0.18, 'triangle', 0.18, 0.18);
    },
    fail() {
      tone(220, 0.14, 'sawtooth', 0.13, 0);
      tone(164.81, 0.24, 'sawtooth', 0.13, 0.1);
    },
    speedUp() {
      [440, 554, 659, 880, 1108].forEach((f, i) => {
        tone(f, 0.1, 'square', 0.1, i * 0.055);
      });
    },
    pop() {
      tone(520, 0.06, 'sine', 0.13, 0);
    },
    jump() {
      tone(340, 0.07, 'triangle', 0.12, 0);
      tone(540, 0.09, 'triangle', 0.12, 0.04);
    },
    bump() {
      tone(260, 0.07, 'square', 0.09, 0);
      tone(360, 0.07, 'square', 0.09, 0.04);
    },
    fanfare() {
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      notes.forEach((f, i) => tone(f, 0.22, 'triangle', 0.18, i * 0.1));
    }
  };
})();
