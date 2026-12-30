// custom (owner 2026-12-30): makes the New Year's fireworks' own sounds, from nothing but arithmetic: no recording
// and nobody else's file. Six WAVs (44.1 kHz, mono, 16 bit) into the folder given; the MP3s the client ships
// (apps/client/src/world/dayNight/sounds/) are those through FFmpeg:
//
//   node tools/fireworks-sound/make.mjs <folder>
//   for each: ffmpeg -i <name>.wav -ac 1 -b:a 96k apps/client/src/world/dayNight/sounds/<name>.mp3
//
// They are cartoon sounds, on the owner's word ("Make sound effects animated or cartoonized"; the realistic booms
// and crackles made first the same day were not wanted): nothing here tries to sound like gunpowder.
//   - a pop: a round tone that drops from high to low in a few hundredths of a second, with a tiny click at its
//     start and a soft puff after it;
//   - a sparkle: a handful of little bell notes (a glockenspiel's: the note and two thin overtones) on a five-note
//     scale, falling like glitter or scattered;
//   - a slide whistle: one pure tone that climbs, with a wobble that grows;
//   - a fizz: a hiss that climbs and flutters, a fuse burning.
// Every number is seeded, so a run always makes the same files.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const RATE = 44100;
const TAU = 2 * Math.PI;

function randomOf(seed) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** A one-pole low-pass whose cutoff may change with time: `cutoff(t)` in Hz. */
function lowPass(samples, cutoff) {
  const out = new Float32Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = 1 - Math.exp((-TAU * cutoff(i / RATE)) / RATE);
    y += a * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

const noise = (length, random) => Float32Array.from({ length }, () => random() * 2 - 1);
const lengthOf = (seconds) => Math.round(seconds * RATE);

function add(into, from, at = 0, gain = 1) {
  const start = Math.round(at * RATE);
  for (let i = 0; i < from.length && start + i < into.length; i++) into[start + i] += from[i] * gain;
}

const mix = (seconds, parts) => {
  const out = new Float32Array(lengthOf(seconds));
  for (const [samples, at, gain] of parts) add(out, samples, at, gain ?? 1);
  return out;
};

/** A cartoon pop: a tone that drops from `from` Hz to `to`, a click at its start, a soft puff after. */
function pop(seed, { from = 950, to = 170, drop = 0.028, ring = 0.085, puff = 0.28 } = {}) {
  const random = randomOf(seed);
  const length = lengthOf(0.55);
  const out = new Float32Array(length);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    phase += (TAU * (to + (from - to) * Math.exp(-t / drop))) / RATE;
    out[i] = (Math.sin(phase) + 0.22 * Math.sin(2 * phase)) * Math.min(t / 0.0015, 1) * Math.exp(-t / ring);
  }
  // the click: only the bright part of a few milliseconds of noise
  const raw = noise(lengthOf(0.03), random), dull = lowPass(raw, () => 2500);
  for (let i = 0; i < raw.length; i++) out[i] += (raw[i] - dull[i]) * Math.exp(-(i / RATE) / 0.004) * 0.45;
  // the puff
  const soft = lowPass(noise(length, random), () => 1500);
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    out[i] += soft[i] * (1 - Math.exp(-t / 0.012)) * Math.exp(-t / 0.11) * puff * 2;
  }
  return out;
}

/** One little bell note: the note and two thin overtones, struck and left to ring. */
function ping(pitch, ring) {
  const length = lengthOf(Math.min(ring * 6, 1.2));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    const struck = Math.min(t / 0.0012, 1);
    out[i] = struck * (
      Math.sin(TAU * pitch * t) * Math.exp(-t / ring)
      + 0.32 * Math.sin(TAU * pitch * 2.76 * t) * Math.exp(-t / (ring * 0.45))
      + 0.12 * Math.sin(TAU * pitch * 5.4 * t) * Math.exp(-t / (ring * 0.2)));
  }
  return out;
}

/** C, D, E, G and A from C6 up to A7: any of them sound sweet together, and none is shrill. */
const NOTES = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093, 2349.3, 2637, 3136, 3520];

/** A sparkle, `seconds` long: `count` bell notes, quieter as they go. `falling`: from the top note down, like glitter. */
function sparkle(seconds, seed, count, falling = false) {
  const random = randomOf(seed);
  const out = new Float32Array(lengthOf(seconds));
  for (let n = 0; n < count; n++) {
    const share = n / count;
    const note = falling
      ? NOTES[Math.max(NOTES.length - 1 - Math.round(share * (NOTES.length - 1)) - (random() < 0.3 ? 1 : 0), 0)]
      : NOTES[Math.floor(random() * NOTES.length)];
    const at = (seconds - 0.5) * Math.pow(share, 1.25) + random() * 0.03;
    add(out, ping(note, 0.09 + 0.1 * random()), at, (1 - 0.65 * share) * (0.6 + 0.4 * random()));
  }
  return out;
}

/** A slide whistle from `from` Hz up to `to`, `seconds` long, with a wobble that grows. */
function slideWhistle(seconds, seed, from = 520, to = 2100) {
  const random = randomOf(seed);
  const length = lengthOf(seconds);
  const out = new Float32Array(length);
  const raw = noise(length, random);
  const upTo = lowPass(raw, () => 3200), under = lowPass(raw, () => 900);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / RATE, share = t / seconds;
    const pitch = from * Math.pow(to / from, Math.pow(share, 1.3)) * (1 + 0.028 * share * Math.sin(TAU * 6.5 * t));
    phase += (TAU * pitch) / RATE;
    const level = Math.min(t / 0.04, 1) * Math.min((seconds - t) / 0.05, 1);
    // the tone, a little of its octave and its fifth above that, and the breath
    out[i] = (Math.sin(phase) + 0.18 * Math.sin(2 * phase) + 0.06 * Math.sin(3 * phase) + (upTo[i] - under[i]) * 0.5) * level * 0.5;
  }
  return out;
}

/** A fuse: a hiss that climbs and flutters, `seconds` long. */
function fizz(seconds, seed) {
  const random = randomOf(seed);
  const length = lengthOf(seconds);
  const raw = noise(length, random);
  const dull = lowPass(raw, (t) => 1500 + 5000 * (t / seconds));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / RATE, share = t / seconds;
    const flutter = 0.55 + 0.45 * Math.sin(TAU * 27 * t);
    out[i] = (raw[i] - dull[i]) * flutter * Math.pow(share, 1.4) * Math.min((seconds - t) / 0.02, 1) * 0.5;
  }
  return out;
}

/** As loud as it goes without clipping, and its last twentieth of a second faded so no file ends on a click. */
function finish(samples, peak = 0.89) {
  let top = 0;
  for (let i = 0; i < samples.length; i++) top = Math.max(top, Math.abs(samples[i]));
  const fade = lengthOf(0.05);
  for (let i = 0; i < samples.length; i++) samples[i] *= (peak / top) * Math.min((samples.length - 1 - i) / fade, 1);
  return samples;
}

function wav(samples) {
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + samples.length * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return data;
}

const SOUNDS = {
  // one round pop
  'pop': () => mix(0.6, [[pop(11), 0]]),
  // a pop and its glitter falling
  'pop-sparkle': () => mix(1.9, [[pop(23, { from: 1050, to: 190 }), 0], [sparkle(1.7, 29, 12, true), 0.07, 0.42]]),
  // two pops, the second smaller and higher, and a few notes
  'double-pop': () => mix(1.3, [[pop(37), 0], [pop(41, { from: 1300, to: 260, ring: 0.07, puff: 0.2 }), 0.17, 0.75], [sparkle(1.0, 43, 6), 0.24, 0.34]]),
  // only the glitter (pure notes carry further than a pop: `QUIET` keeps the file under the others)
  'sparkle': () => mix(1.7, [[sparkle(1.7, 53, 16, true), 0, 1]]),
  // the rocket goes up on a slide whistle, then pops and glitters
  'whistle-pop': () => mix(2.2, [[slideWhistle(0.75, 61), 0, 0.8], [pop(67, { from: 1000, to: 160 }), 0.74], [sparkle(1.3, 71, 9, true), 0.82, 0.4]]),
  // the fuse fizzes, then a big low pop and scattered notes
  'fizz-pop': () => mix(2.0, [[fizz(0.55, 79), 0, 0.9], [pop(83, { from: 760, to: 120, drop: 0.04, ring: 0.12, puff: 0.4 }), 0.54], [sparkle(1.3, 89, 8), 0.62, 0.36]]),
};

/** The files that are not as loud as they could be, by their top. */
const QUIET = { sparkle: 0.5 };

const folder = process.argv[2];
if (folder === undefined) throw new Error('usage: node tools/fireworks-sound/make.mjs <folder>');
mkdirSync(folder, { recursive: true });
for (const [name, make] of Object.entries(SOUNDS)) {
  const samples = finish(make(), QUIET[name]);
  writeFileSync(path.join(folder, `${name}.wav`), wav(samples));
  console.log(`${name}.wav  ${(samples.length / RATE).toFixed(2)} s`);
}
