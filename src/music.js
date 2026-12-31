// The music, played live from notes instead of a recording, so it can follow the
// game: faster as you speed up, fuller as your streak grows, calm in a break.

const AHEAD = 0.2; // seconds of notes to line up in advance
const STEPS = 16; // to a bar
const MUFFLED = 520; // Hz, while paused
const OPEN = 17000;

// `key` is the lowest bass note in Hz. Chords are semitones above it, one a bar.
// Tunes step through the notes of the chord being played, so they always fit.
// -1 is a rest.
const _ = -1;
const SONGS = {
  city: {
    tempo: 118, key: 55, chords: [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]],
    bass: [0, _, _, 0, _, _, 12, _, 0, _, 0, _, _, 12, _, _],
    tunes: [[3, _, _, 4, _, _, 5, _, 4, _, _, 3, _, _, _, _], [2, _, 3, _, 4, _, _, 3, _, _, 2, _, 1, _, _, _]],
    kick: 'x...x...x...x...', clap: '....x.......x...', hat: '..x...x...x...xx',
  },
  park: {
    tempo: 112, key: 65.4, chords: [[0, 4, 7], [-5, -1, 2], [-3, 0, 4], [5, 9, 12]],
    bass: [0, _, _, _, 7, _, _, _, 0, _, _, 7, _, _, 12, _],
    tunes: [[3, _, 4, _, 5, _, 4, _, 3, _, _, _, 4, _, _, _], [5, _, _, 4, _, _, 3, _, 2, _, 3, _, _, _, _, _]],
    kick: 'x.......x.x.....', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.',
  },
  beach: {
    tempo: 120, key: 73.4, chords: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]],
    bass: [0, _, _, 0, _, _, 0, _, 7, _, _, 7, _, _, 12, _],
    tunes: [[4, _, _, 5, _, _, 4, _, _, _, 3, _, 4, _, _, _], [3, _, _, 3, _, _, 4, _, 5, _, _, 4, _, _, 3, _]],
    kick: 'x..x..x.x..x..x.', clap: '....x.......x..x', hat: '..x...x...x...x.',
  },
};
const FASTER = 34; // beats a minute gained over a long run

export function createMusic(audio, out, noise) {
  const filter = audio.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = OPEN;
  const master = audio.createGain();
  master.gain.value = 0;
  filter.connect(master).connect(out);

  // A soft echo behind the tune.
  const echo = audio.createDelay(1);
  echo.delayTime.value = 0.3;
  const again = audio.createGain();
  again.gain.value = 0.3;
  const wet = audio.createGain();
  wet.gain.value = 0.3;
  echo.connect(again).connect(echo);
  echo.connect(wet).connect(filter);

  let step = 0;
  let nextAt = 0;
  let nextBeat = 0;
  let scene = 'off';
  let route = 'city';

  function note({ type, hz, at, length, volume, cut = 0, attack = 0.006, detune = 0, send = false }) {
    const osc = audio.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    osc.detune.value = detune;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(attack + 0.02, length));
    let from = osc;
    if (cut) {
      const low = audio.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.setValueAtTime(cut, at);
      low.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.35), at + length);
      from = osc.connect(low);
    }
    from.connect(gain).connect(filter);
    if (send) gain.connect(echo);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }

  function drum({ type, from, length, volume, at }) {
    const source = audio.createBufferSource();
    source.buffer = noise;
    const band = audio.createBiquadFilter();
    band.type = type;
    band.frequency.value = from;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(band).connect(gain).connect(filter);
    source.start(at, Math.random() * 0.5);
    source.stop(at + length + 0.02);
  }

  function thump(at, volume, high = 150) {
    const osc = audio.createOscillator();
    osc.frequency.setValueAtTime(high, at);
    osc.frequency.exponentialRampToValueAtTime(44, at + 0.11);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.24);
    osc.connect(gain).connect(filter);
    osc.start(at);
    osc.stop(at + 0.26);
  }

  const pitch = (key, semitones) => key * 2 ** (semitones / 12);

  function playStep(at, seconds, streak) {
    const song = SONGS[route];
    const s = step % STEPS;
    const bar = Math.floor(step / STEPS);
    const chord = song.chords[bar % song.chords.length];
    const tone = (i, octave) => pitch(song.key * 2 ** octave, chord[i % 3] + 12 * Math.floor(i / 3));

    if (scene === 'menu') {
      // Just enough to set the mood while you get ready.
      if (s === 0) chord.forEach((_n, i) => note({ type: 'triangle', hz: tone(i, 2), at, length: seconds * 15, volume: 0.07, attack: 0.25 }));
      if (s % 4 === 2) note({ type: 'triangle', hz: tone([0, 2, 1, 2][Math.floor(s / 4)], 3), at, length: 0.3, volume: 0.09, send: true });
      if (s === 0 || s === 8) note({ type: 'triangle', hz: tone(0, 0), at, length: seconds * 6, volume: 0.24 });
      return;
    }
    if (song.kick[s] === 'x') thump(at, 0.46);
    if (song.clap[s] === 'x') drum({ type: 'bandpass', from: 1700, length: 0.13, volume: 0.42, at });
    if (song.hat[s] === 'x') drum({ type: 'highpass', from: 7500, length: 0.04, volume: 0.13, at });
    if (song.bass[s] !== _) note({ type: 'sawtooth', hz: pitch(song.key, chord[0] + song.bass[s]), at, length: seconds * 1.9, volume: 0.32, cut: 620 });
    // Chords bounce between the beats.
    if (s % 8 === 2 || s % 8 === 6) {
      for (let i = 0; i < 3; i += 1) for (const detune of [-7, 7]) note({ type: 'sawtooth', hz: tone(i, 2), at, length: 0.16, volume: 0.045, cut: 2400, detune });
    }
    // The tune comes in after four bars and rests now and then.
    const phrase = Math.floor(bar / 4) % 4;
    const play = bar >= 4 && phrase !== 3 ? song.tunes[(bar + (phrase === 2 ? 1 : 0)) % 2][s] : _;
    if (play !== _) note({ type: 'square', hz: tone(play, 2), at, length: seconds * 2.4, volume: 0.075, cut: 3200, send: true });
    // A good streak earns sparkle on top, and a full one earns more.
    if (streak >= 3 && (streak >= 5 || s % 2 === 0)) {
      note({ type: 'triangle', hz: tone([0, 1, 2, 3, 4, 3, 2, 1][s % 8], 3), at, length: 0.11, volume: 0.06, send: s % 4 === 0 });
      if (s % 4 === 2) drum({ type: 'highpass', from: 6000, length: 0.12, volume: 0.09, at });
    }
  }

  function fade(volume, seconds) {
    const now = audio.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(volume, now, seconds);
  }

  function muffle(hz, seconds) {
    const now = audio.currentTime;
    filter.frequency.cancelScheduledValues(now);
    filter.frequency.setTargetAtTime(hz, now, seconds);
  }

  let muffled = false;
  return {
    // Call every frame. `ran` is how far the game has sped up, `heart` beats a minute.
    update({ scene: next, route: road = 'city', ran = 0, streak = 0, heart = 0, paused = false }) {
      if (next !== scene) {
        const louder = { off: 0, menu: 0.5, run: 0.52, rest: 0.45 }[next];
        fade(louder, next === 'run' ? 0.08 : 0.35);
        if (next === 'run' || scene === 'off') {
          step = 0;
          nextAt = audio.currentTime + 0.05;
        }
        nextBeat = audio.currentTime + 0.1;
        scene = next;
      }
      if (scene === 'off') return;
      if (road !== route) {
        route = road;
        step = 0;
      }
      if (paused !== muffled) {
        muffled = paused;
        muffle(paused ? MUFFLED : OPEN, 0.12);
      }
      const now = audio.currentTime;
      if (scene === 'rest') {
        // In a break the band stops. You hear your heart slow down over one long chord.
        while (nextBeat < now + AHEAD) {
          nextBeat = Math.max(nextBeat, now);
          thump(nextBeat, 0.4, 90);
          thump(nextBeat + 0.17, 0.22, 75);
          nextBeat += 60 / Math.max(50, heart);
        }
        while (nextAt < now + AHEAD) {
          nextAt = Math.max(nextAt, now);
          const { key, chords } = SONGS[route];
          chords[Math.floor(step / STEPS) % 4].forEach((n) => {
            note({ type: 'triangle', hz: pitch(key * 4, n), at: nextAt, length: 4.2, volume: 0.09, attack: 1.3 });
            note({ type: 'sine', hz: pitch(key * 2, n), at: nextAt, length: 4.2, volume: 0.09, attack: 1.1 });
          });
          nextAt += 3.6;
          step += STEPS;
        }
        return;
      }
      const tempo = scene === 'menu' ? 92 : SONGS[route].tempo + FASTER * (1 - Math.exp(-ran / 130));
      const seconds = 60 / tempo / 4;
      if (nextAt < now) nextAt = now + 0.02; // after a stall, carry on instead of catching up
      while (nextAt < now + AHEAD) {
        playStep(nextAt, seconds, streak);
        nextAt += seconds;
        step += 1;
      }
    },
    // The music goes dull for a moment when you're hit.
    stun() {
      if (muffled) return;
      muffle(380, 0.02);
      filter.frequency.setTargetAtTime(OPEN, audio.currentTime + 0.35, 0.4);
    },
  };
}
