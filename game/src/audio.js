// Tiny synthesised sound effects: no audio files, just oscillators and a
// noise buffer shaped per event — a chop's thunk, a berry's pop, the low
// fall of a wolf dying. Created lazily on the first user gesture, as
// browsers require, and silent forever if audio is unavailable.

export function createAudio() {
  let context = null;
  let noiseBuffer = null;

  function unlock() {
    if (context !== null) {
      if (context.state === 'suspended') context.resume().catch(() => {});
      return;
    }
    try {
      context = new window.AudioContext();
      noiseBuffer = context.createBuffer(1, context.sampleRate * 0.3, context.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      context = null;
    }
  }

  function tone(freqFrom, freqTo, seconds, type, gain) {
    if (context === null) return;
    const osc = context.createOscillator();
    const amp = context.createGain();
    const now = context.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqTo), now + seconds);
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(amp).connect(context.destination);
    osc.start(now);
    osc.stop(now + seconds);
  }

  function noise(seconds, gain, filterFreq) {
    if (context === null || noiseBuffer === null) return;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const amp = context.createGain();
    const now = context.currentTime;
    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    source.connect(filter).connect(amp).connect(context.destination);
    source.start(now);
    source.stop(now + seconds);
  }

  const SOUNDS = {
    swing() { noise(0.09, 0.10, 2400); },
    chop() { tone(160, 70, 0.09, 'square', 0.12); noise(0.05, 0.08, 900); },
    gather() { tone(620, 940, 0.09, 'sine', 0.10); },
    eat() { tone(300, 180, 0.12, 'sine', 0.12); },
    craft() { tone(440, 440, 0.08, 'triangle', 0.10); setTimeout(() => tone(660, 660, 0.1, 'triangle', 0.10), 70); },
    hurt() { tone(220, 60, 0.25, 'sawtooth', 0.16); },
    wolfDie() { tone(500, 80, 0.4, 'sawtooth', 0.10); },
    dawn() { tone(392, 392, 0.12, 'sine', 0.08); setTimeout(() => tone(587, 587, 0.16, 'sine', 0.08), 110); },
    nightfall() { tone(330, 165, 0.5, 'sine', 0.10); },
    blocked() { tone(140, 120, 0.07, 'square', 0.06); },
  };

  return {
    unlock,
    play(name) {
      const sound = SOUNDS[name];
      if (sound) sound();
    },
  };
}
