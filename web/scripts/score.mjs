import { writeFileSync } from 'node:fs';

const rate = 48000;
const tau = 2 * Math.PI;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const ramp = (t) => Math.max(0, Math.min(1, t));

// Bass, fifth and three upper voices. The last four bars always resolve to D.
const chords = {
  G: [43, 50, 59, 66, 69],
  A: [45, 52, 59, 62, 66],
  Bm: [47, 54, 57, 62, 73],
  F: [42, 50, 57, 62, 69],
  Em: [40, 47, 55, 62, 66],
  D: [38, 45, 59, 62, 66],
};
const phrases = [
  ['G', 'A', 'Bm', 'F'],
  ['G', 'Em', 'Bm', 'A'],
  ['D', 'F', 'G', 'A'],
  ['Bm', 'G', 'A', 'D'],
];
const motif = [
  [
    [0.5, 69],
    [1.5, 74],
    [2, 76],
    [3.5, 71],
  ],
  [
    [1, 69],
    [2.5, 66],
  ],
  [
    [0.75, 74],
    [1.5, 73],
    [2.5, 69],
  ],
  [
    [1, 66],
    [2.5, 64],
    [3, 62],
  ],
  [
    [0, 71],
    [1.5, 69],
    [2.5, 74],
  ],
  [
    [0.5, 76],
    [1.5, 74],
    [3, 71],
  ],
  [
    [0, 69],
    [1, 66],
    [2.5, 64],
  ],
  [
    [0.5, 62],
    [1, 66],
    [2.5, 69],
  ],
];

/** Original stereo cue. Event times and total running time are in seconds. */
export function writeScore(path, seconds, events = []) {
  const frames = Math.round(seconds * rate);
  const left = new Float32Array(frames),
    right = new Float32Array(frames);
  const bars = 4 * Math.max(1, Math.round(seconds / 10));
  const beat = seconds / (4 * bars);
  let seed = 3251;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;

  function voice(start, length, gain, pan, sample) {
    const offset = Math.round(start * rate);
    const n = Math.min(frames - offset, Math.floor(length * rate));
    const l = gain * Math.sqrt((1 - pan) / 2),
      r = gain * Math.sqrt((1 + pan) / 2);
    for (let i = Math.max(0, -offset); i < n; i++) {
      const s = sample(i / rate) * ramp((n - 1 - i) / 360);
      left[offset + i] += s * l;
      right[offset + i] += s * r;
    }
  }

  // Soft felt attack, a slightly inharmonic tine and a short, darker reflection.
  function key(at, note, gain, pan, decay = 0.46) {
    const w = tau * hz(note);
    for (const echo of [false, true]) {
      voice(at + (echo ? beat * 0.75 : 0), decay * 8, gain * (echo ? 0.155 : 1), echo ? -pan : pan, (t) => {
        const a = w * t;
        const attack = 1 - Math.exp(-240 * t);
        const core = Math.sin(a) + 0.26 * Math.sin(2.001 * a) + 0.14 * Math.sin(0.998 * a);
        const tine = echo ? 0 : 0.21 * Math.sin(3.017 * a) * Math.exp(-10 * t);
        return attack * (core + tine) * Math.exp(-t / decay);
      });
    }
  }

  // A pair of low-pass filters shapes the air around a switch or a moving part.
  function air(at, length, gain, color, pan, attack) {
    let bright = 0,
      soft = 0;
    voice(at, length, gain, pan, (t) => {
      const u = t / length;
      bright += (noise() - bright) * color * (1 - u * 0.7);
      soft += (bright - soft) * color * 0.25;
      return (bright - soft) * ramp(u / attack) * (1 - u) ** 2;
    });
  }

  for (let bar = 0; bar < bars; bar++) {
    const at = 4 * beat * bar,
      end = bar === bars - 1;
    const phrase = bar >= bars - 4 ? 3 : Math.floor(bar / 4) % 3;
    const chord = chords[phrases[phrase][bar % 4]];
    const body = bar >= 3 && bar < bars - 2;
    const pulse = 0.65 + 0.35 * Math.sin((Math.PI * bar) / bars);

    // Staggered, gently detuned glass voices with overlapping tails.
    chord.forEach((note, i) => {
      const w = tau * hz(note),
        length = beat * (i === 0 ? 4.2 : 5.4);
      voice(
        at + 0.015 * i,
        length,
        [0.137, 0.055, 0.049, 0.04, 0.03][i] * pulse,
        [0, -0.12, 0.43, -0.56, 0.64][i],
        (t) => {
          const a = w * t,
            u = t / length;
          const env = ramp(t / (i === 0 ? 0.05 : 0.45)) * ramp((1 - u) * 3);
          const drift = i === 0 ? 0 : 0.33 * Math.sin(3.1 * t + i);
          return (
            env *
            (0.92 - 0.24 * u) *
            (Math.sin(a + drift) +
              0.28 * Math.sin(2 * a) +
              0.18 * Math.sin(3.002 * a) +
              0.24 * Math.sin(1.002 * a))
          );
        }
      );
    });

    key(at, chord[1] + 12, 0.082, -0.28, 0.56);
    if (body) {
      // Quiet off-beat counterpoint and a muted mechanical pulse.
      for (const [offset, i] of [
        [0.5, 2],
        [1.75, 3],
        [2.5, 1],
        [3.5, 4],
      ]) {
        key(at + beat * offset, chord[i], 0.045 * pulse, i % 2 ? 0.38 : -0.4, 0.26);
      }
      for (const offset of [0, 2.5]) {
        voice(
          at + beat * offset,
          0.35,
          offset ? 0.056 : 0.1,
          0,
          (t) => Math.sin(tau * (64 * t + 1.2 * (1 - Math.exp(-50 * t)))) * ramp(t * 300) * Math.exp(-19 * t)
        );
      }
      for (const offset of [0.5, 1.5, 2.5, 3.5]) {
        air(at + offset * beat, 0.096, 0.054, 0.28, noise() * 0.35, 0.07);
      }
    }
    const melody = end
      ? [
          [0, 69],
          [0.45, 74],
        ]
      : motif[bar % motif.length];
    for (const [offset, note] of melody) {
      key(at + beat * offset, note, 0.106 + noise() * 0.009, noise() * 0.28, end ? 0.8 : 0.44);
    }
  }

  // Small stereo room with damped, cross-fed early reflections.
  for (const delay of [1961, 2971, 4933, 6659]) {
    let a = 0,
      b = 0;
    for (let i = delay; i < frames; i++) {
      a += (right[i - delay] - a) * 0.16;
      b += (left[i - delay] - b) * 0.16;
      left[i] += 0.122 * a;
      right[i] += 0.124 * b;
    }
  }

  // Keep close mechanical sounds dry. The second impact is the spring return.
  function detent(at, pitch, gain) {
    voice(at, 0.086, gain, 0, (t) => {
      const a = tau * pitch * (t + 0.0023 * (1 - Math.exp(-380 * t)));
      return (
        ramp(1900 * t) *
        Math.exp(-80 * t) *
        (Math.sin(a) + 0.52 * Math.sin(a * 2.46) + 0.28 * Math.sin(a * 4.61))
      );
    });
    air(at, 0.023, gain * 1.7, 0.46, 0, 0.014);
  }
  for (const { time, kind } of events) {
    if (kind === 'scan' || kind === 'expand') {
      const opening = kind === 'expand';
      air(time, 1.1, 0.32, 0.093, -0.37, 0.29);
      air(time + 0.09, 1.22, 0.3, 0.14, 0.37, 0.24);
      voice(
        time,
        0.95,
        0.034,
        0,
        (t) =>
          Math.sin(tau * (opening ? 134 * t - 32 * t * t : 330 * t + 118 * t * t)) *
          ramp(t / 0.24) *
          (1 - t / 0.95) ** 2
      );
    } else if (kind === 'move') {
      air(time, 0.8, 0.22, 0.073, noise() * 0.32, 0.32);
      detent(time, 315, 0.112);
    } else {
      const latch = kind === 'lock';
      detent(time, latch ? 278 : 461, latch ? 0.21 : 0.15);
      detent(time + (latch ? 0.069 : 0.032), latch ? 560 : 345, latch ? 0.145 : 0.068);
      if (kind === 'done') {
        key(time, 69, 0.11, -0.25, 0.29);
        key(time + 0.118, 74, 0.1, 0.25, 0.4);
      }
    }
  }

  const wav = Buffer.alloc(44 + frames * 4);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    const fade = ramp(i / (0.05 * rate)) * Math.sin((ramp((frames - 1 - i) / (2 * rate)) * Math.PI) / 2) ** 2;
    wav.writeInt16LE(Math.round(27700 * fade * Math.tanh(1.24 * left[i])), 44 + 4 * i);
    wav.writeInt16LE(Math.round(27700 * fade * Math.tanh(1.24 * right[i])), 46 + 4 * i);
  }
  writeFileSync(path, wav);
}
