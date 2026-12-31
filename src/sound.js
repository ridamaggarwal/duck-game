import { createMusic } from './music.js';

let audio = null;
let out = null;
let noise = null;
let music = null;
let volume = null; // everything goes through here, so one switch mutes it all
let muted = false;

// Browsers only allow sound after a click, so call this from a button.
export function unlockSound() {
  if (audio) {
    audio.resume();
    return;
  }
  audio = new AudioContext();
  out = audio.createDynamicsCompressor();
  volume = audio.createGain();
  volume.gain.value = muted ? 0 : 1;
  out.connect(volume).connect(audio.destination);
  noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
  music = createMusic(audio, out, noise);
}

function envelope(volume, at, length) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  return gain;
}

function tone({ type = 'triangle', from, to = from, length, volume = 0.2, delay = 0, filter }) {
  const at = audio.currentTime + delay;
  const osc = audio.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  const gain = envelope(volume, at, length);
  let node = osc;
  if (filter) {
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = filter;
    band.Q.value = 3;
    node = osc.connect(band);
  }
  node.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function hiss({ from, to, length, volume = 0.2, delay = 0 }) {
  const at = audio.currentTime + delay;
  const source = audio.createBufferSource();
  source.buffer = noise;
  const band = audio.createBiquadFilter();
  band.type = 'bandpass';
  band.Q.value = 1.2;
  band.frequency.setValueAtTime(from, at);
  band.frequency.exponentialRampToValueAtTime(to, at + length);
  source.connect(band).connect(envelope(volume, at, length)).connect(out);
  source.start(at);
  source.stop(at + length + 0.02);
}

// A long nasal note that rises and then sags.
function moo({ pitch = 1, length = 1.1, volume = 0.18, delay = 0 } = {}) {
  const at = audio.currentTime + delay;
  const osc = audio.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(118 * pitch, at);
  osc.frequency.linearRampToValueAtTime(165 * pitch, at + length * 0.3);
  osc.frequency.linearRampToValueAtTime(112 * pitch, at + length);
  const mouth = audio.createBiquadFilter();
  mouth.type = 'lowpass';
  mouth.Q.value = 5;
  mouth.frequency.setValueAtTime(260, at);
  mouth.frequency.linearRampToValueAtTime(780, at + length * 0.35);
  mouth.frequency.linearRampToValueAtTime(320, at + length);
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.linearRampToValueAtTime(volume, at + length * 0.18);
  gain.gain.setValueAtTime(volume, at + length * 0.6);
  gain.gain.linearRampToValueAtTime(0.0001, at + length);
  osc.connect(mouth).connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

const SOUNDS = {
  // One click for each photo.
  photos({ count }) {
    for (let i = 0; i < count; i += 1) {
      hiss({ from: 5200, to: 3000, length: 0.03, volume: 0.6, delay: 0.95 + i * 0.35 });
      hiss({ from: 2600, to: 1400, length: 0.05, volume: 0.6, delay: 1.02 + i * 0.35 });
    }
  },
  // Its bell clanks as it walks on.
  moo() {
    moo();
    [0, 0.32, 0.6].forEach((delay, i) => {
      tone({ type: 'sine', from: i % 2 ? 1480 : 1320, length: 0.22, volume: 0.12, delay });
      tone({ type: 'square', from: 2230, length: 0.05, volume: 0.03, delay });
    });
  },
  punch({ combo = 1 }) {
    const pitch = 1 + Math.min(combo - 1, 5) * 0.09;
    // A thud, then crumbs.
    tone({ type: 'sine', from: 210, to: 55, length: 0.16, volume: 0.8 });
    hiss({ from: 900, to: 200, length: 0.09, volume: 0.6 });
    [0.05, 0.09, 0.14].forEach((delay) => hiss({ from: 3200 - delay * 9000, to: 1500, length: 0.04, volume: 0.22, delay }));
    tone({ type: 'sawtooth', from: 330 * pitch, to: 210 * pitch, length: 0.17, volume: 0.9, delay: 0.03, filter: 1150 });
  },
  dodge() {
    hiss({ from: 500, to: 1800, length: 0.22, volume: 1.3 });
  },
  // A crunch, and a note that climbs along a row of food.
  eat({ row = 0 }) {
    [0, 0.06].forEach((delay) => hiss({ from: 2600, to: 900, length: 0.05, volume: 0.35, delay }));
    const pitch = [523, 659, 784, 1047][Math.min(row, 3)];
    tone({ from: pitch, length: 0.18, volume: 0.24, delay: 0.03 });
    tone({ type: 'sine', from: pitch * 2, length: 0.12, volume: 0.1, delay: 0.05 });
  },
  land() {
    tone({ type: 'sine', from: 120, to: 48, length: 0.14, volume: 0.5 });
    hiss({ from: 700, to: 200, length: 0.08, volume: 0.18 });
  },
  duck() {
    tone({ type: 'sine', from: 480, to: 200, length: 0.2, volume: 0.5 });
  },
  lane() {
    hiss({ from: 700, to: 2200, length: 0.16, volume: 1.6 });
  },
  golden() {
    [1047, 1319, 1568, 2093].forEach((note, i) => tone({ type: 'sine', from: note, length: 0.3, volume: 0.16, delay: i * 0.06 }));
  },
  warn() {
    [0, 0.14].forEach((delay) => tone({ type: 'square', from: 880, length: 0.07, volume: 0.07, delay }));
  },
  best() {
    [523, 659, 784, 1047, 784, 1047].forEach((note, i) => tone({ from: note, length: i === 5 ? 0.6 : 0.16, volume: 0.28, delay: 1.1 + i * 0.12 }));
  },
  cheer() {
    hiss({ from: 700, to: 1700, length: 1.1, volume: 0.28 });
    [392, 523, 659, 784].forEach((note, i) => tone({ from: note, length: 0.3, delay: i * 0.08 }));
  },
  power() {
    [440, 554, 659, 880, 1109].forEach((note, i) => tone({ from: note, length: 0.2, volume: 0.24, delay: i * 0.05 }));
    hiss({ from: 600, to: 3500, length: 0.35, volume: 0.4 });
  },
  powerDown() {
    [659, 494, 330].forEach((note, i) => tone({ from: note, length: 0.16, volume: 0.2, delay: i * 0.08 }));
  },
  blocked() {
    tone({ type: 'sine', from: 1500, to: 700, length: 0.35, volume: 0.35 });
    tone({ from: 990, to: 480, length: 0.25, volume: 0.3 });
    hiss({ from: 4200, to: 1400, length: 0.2, volume: 0.5 });
  },
  // A fanfare and a cheer.
  milestone() {
    [523, 523, 659, 784, 1047].forEach((note, i) => tone({ from: note, length: i === 4 ? 0.6 : 0.14, volume: 0.28, delay: i * 0.1 }));
    [659, 784].forEach((note) => tone({ from: note, length: 0.6, volume: 0.16, delay: 0.4 }));
    hiss({ from: 700, to: 1800, length: 1.2, volume: 0.35 });
  },
  jump() {
    tone({ type: 'sine', from: 260, to: 620, length: 0.22, volume: 0.5 });
  },
  bell() {
    [0, 0.28].forEach((delay) => {
      tone({ type: 'sine', from: 1180, length: 0.9, volume: 0.3, delay });
      tone({ type: 'sine', from: 2950, length: 0.4, volume: 0.1, delay });
    });
  },
  breatheIn() {
    hiss({ from: 350, to: 1100, length: 1.5, volume: 0.4 });
  },
  breatheOut() {
    hiss({ from: 1000, to: 260, length: 1.7, volume: 0.35 });
  },
  miss() {
    tone({ type: 'sawtooth', from: 240, to: 130, length: 0.2, volume: 1.2, filter: 700 });
  },
  // A whistle and a thud for a pit, a bonk for a bar, a crash for a
  // roadblock, and a soft boing and a surprised moo for a cow.
  hit({ kind }) {
    music.stun();
    const thud = (delay) => {
      tone({ type: 'sine', from: 170, to: 42, length: 0.4, volume: 0.9, delay });
      hiss({ from: 900, to: 250, length: 0.2, volume: 0.45, delay });
    };
    const clatter = (delays) => delays.forEach((delay, i) => {
      hiss({ from: 2600 - i * 350, to: 700, length: 0.07, volume: 0.6 - i * 0.12, delay });
      tone({ type: 'square', from: 420 - i * 50, to: 260, length: 0.06, volume: 0.12, delay });
    });
    if (kind === 'pit') {
      tone({ type: 'sine', from: 900, to: 170, length: 0.42, volume: 0.4 });
      thud(0.36);
    } else if (kind === 'bar') {
      tone({ from: 560, to: 230, length: 0.2, volume: 0.8 });
      thud(0.16);
      clatter([0.68, 0.8, 0.88]);
    } else if (kind === 'cow') {
      tone({ type: 'sine', from: 150, to: 430, length: 0.24, volume: 0.6 });
      thud(0.18);
      moo({ pitch: 1.5, length: 0.6, volume: 0.17, delay: 0.3 });
    } else {
      hiss({ from: 3200, to: 500, length: 0.3, volume: 0.5 });
      thud(0);
      clatter([0.5, 0.62, 0.7]);
    }
  },
  learned() {
    [523, 784].forEach((note, i) => tone({ from: note, length: 0.18, delay: i * 0.1 }));
  },
  heal() {
    [523, 659, 784, 1047].forEach((note, i) => tone({ from: note, length: 0.22, delay: i * 0.07 }));
  },
  level() {
    [392, 523, 659].forEach((note, i) => tone({ from: note, length: 0.2, delay: i * 0.12 }));
  },
  count() {
    tone({ from: 440, length: 0.12, volume: 0.25 });
  },
  start() {
    [262, 330, 392, 523].forEach((note, i) => tone({ from: note, length: 0.16, delay: i * 0.09 }));
  },
  over() {
    [392, 330, 262, 131].forEach((note, i) => tone({ from: note, length: 0.3, delay: 0.25 + i * 0.17 }));
  },
};

export function play(name, details = {}) {
  if (audio?.state === 'running') SOUNDS[name](details);
}

// Call every frame to keep the music in step with the game.
export function conduct(state) {
  if (audio?.state === 'running') music.update(state);
}

export function setMuted(on) {
  muted = on;
  if (audio) volume.gain.setTargetAtTime(on ? 0 : 1, audio.currentTime, 0.03);
}
