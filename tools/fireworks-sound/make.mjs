// custom (owner 2026-12-30, "sound is effect is bad"): makes the New Year's fireworks' own sounds, from nothing but
// arithmetic: no recording and nobody else's file. Six WAVs (44.1 kHz, mono, 16 bit) into the folder given; the MP3s
// the client ships (apps/client/src/world/dayNight/sounds/) are those through FFmpeg:
//
//   node tools/fireworks-sound/make.mjs <folder>
//   for each: ffmpeg -i <name>.wav -ac 1 -b:a 96k apps/client/src/world/dayNight/sounds/<name>.mp3
//
// A boom is three things added up: a low thump (a sine that drops from about 110 Hz to about 40), a burst of noise
// whose top is filtered away within a tenth of a second (the bang itself) with a band of its middle kept longer (what
// a phone's small speaker can give of it), and a long low rumble with two quieter repeats (the echo off the hills). A crackle is hundreds of tiny clicks, dense at first and thinning out. A whistle
// is a thin rising tone with a flutter. Every number is seeded, so a run always makes the same files.

import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const RATE = 44100;

function randomOf(seed) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** A one-pole low-pass whose cutoff may change with time: `cutoff(t)` in Hz. */
function lowPass(samples, cutoff) {
  const out = new Float32Array(samples.length);
  let y = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = 1 - Math.exp((-2 * Math.PI * cutoff(i / RATE)) / RATE);
    y += a * (samples[i] - y);
    out[i] = y;
  }
  return out;
}

const noise = (length, random) => Float32Array.from({ length }, () => random() * 2 - 1);

function add(into, from, at = 0, gain = 1) {
  const start = Math.round(at * RATE);
  for (let i = 0; i < from.length && start + i < into.length; i++) into[start + i] += from[i] * gain;
}

/** One boom, `seconds` long. `depth` 0 to 1: how low and far (1: a distant thud), `crack` 0 to 1: the sharp start. */
function boom(seconds, seed, { depth = 0.5, crack = 0.3 } = {}) {
  const random = randomOf(seed);
  const length = Math.round(seconds * RATE);
  const out = new Float32Array(length);

  // the thump
  const high = 130 - 50 * depth, low = 46 - 12 * depth;
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    phase += (2 * Math.PI * (low + (high - low) * Math.exp(-t / 0.045))) / RATE;
    out[i] += Math.sin(phase) * Math.exp(-t / (0.22 + 0.2 * depth)) * 0.9;
  }

  // the bang: noise, its top gone within a tenth of a second
  const open = 3200 - 2200 * depth;
  const twice = (x, cutoff) => lowPass(lowPass(x, cutoff), cutoff);
  const body = twice(noise(length, random), (t) => 260 + open * Math.exp(-t / 0.1));
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    body[i] *= Math.min(t / 0.003, 1) * Math.exp(-t / (0.32 + 0.25 * depth)) * 2.4;
  }
  add(out, body);
  // its echo off the hills, twice, each duller
  add(out, lowPass(body, () => 900), 0.21 + 0.05 * random(), 0.3);
  add(out, lowPass(body, () => 600), 0.47 + 0.08 * random(), 0.17);

  // the middle of it (250 to 900 Hz), which is all a phone's small speaker gives of a boom
  const raw = noise(length, random);
  const upTo = lowPass(raw, () => 900), under = lowPass(raw, () => 250);
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    out[i] += (upTo[i] - under[i]) * Math.min(t / 0.004, 1) * Math.exp(-t / (0.26 + 0.2 * depth)) * 1.9;
  }

  // the rumble that is left
  const rumble = twice(noise(length, random), () => 190);
  for (let i = 0; i < length; i++) {
    const t = i / RATE;
    out[i] += rumble[i] * (1 - Math.exp(-t / 0.06)) * Math.exp(-t / (0.7 + 0.5 * depth)) * 2.2;
  }

  // the sharp start
  if (crack > 0) {
    const raw = noise(Math.round(0.08 * RATE), random);
    const dull = lowPass(raw, () => 1800);
    for (let i = 0; i < raw.length; i++) out[i] += (raw[i] - dull[i]) * Math.exp(-(i / RATE) / 0.011) * crack * 0.8;
  }
  return out;
}

/** A crackle, `seconds` long: `clicks` tiny bursts, most of them early. */
function crackle(seconds, seed, clicks = 420) {
  const random = randomOf(seed);
  const length = Math.round(seconds * RATE);
  const out = new Float32Array(length);
  for (let n = 0; n < clicks; n++) {
    // early ones are likelier: the square of an even pick
    const at = random() * random() * (seconds - 0.05);
    const size = Math.round((0.0008 + random() * 0.003) * RATE);
    const loud = (0.25 + 0.75 * random()) * Math.exp(-at / (seconds * 0.45));
    const start = Math.round(at * RATE);
    let last = 0;
    for (let i = 0; i < size && start + i < length; i++) {
      const raw = random() * 2 - 1;
      // the difference of neighbours: only the bright part of the noise
      out[start + i] += (raw - last) * Math.exp(-i / (size * 0.35)) * loud * 0.6;
      last = raw;
    }
  }
  return lowPass(out, () => 9000);
}

/** A rocket's whistle, `seconds` long: a thin tone that climbs, with a flutter. */
function whistle(seconds, seed) {
  const random = randomOf(seed);
  const length = Math.round(seconds * RATE);
  const out = new Float32Array(length);
  const hiss = lowPass(noise(length, random), () => 5000);
  let phase = 0;
  for (let i = 0; i < length; i++) {
    const t = i / RATE, share = t / seconds;
    const pitch = 1100 + 1900 * share * share + 40 * Math.sin(2 * Math.PI * 23 * t);
    phase += (2 * Math.PI * pitch) / RATE;
    const level = Math.min(share / 0.15, 1) * Math.min((1 - share) / 0.2, 1);
    out[i] = (Math.sin(phase) * 0.5 + Math.sin(phase * 2) * 0.12 + hiss[i] * 0.25) * level * 0.22;
  }
  return out;
}

/** Pressed gently against the ceiling, then as loud as it goes without clipping. */
function finish(samples, peak = 0.89) {
  let top = 0;
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.tanh(samples[i] * 1.2);
    top = Math.max(top, Math.abs(samples[i]));
  }
  // the last twentieth of a second fades to nothing, so no file ends on a click
  const fade = Math.round(0.05 * RATE);
  for (let i = 0; i < samples.length; i++) {
    samples[i] *= (peak / top) * Math.min((samples.length - 1 - i) / fade, 1);
  }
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

const mix = (seconds, parts) => {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (const [samples, at, gain] of parts) add(out, samples, at, gain);
  return out;
};

const SOUNDS = {
  // far away and big
  'boom-deep': () => boom(2.6, 11, { depth: 1, crack: 0 }),
  // near: a crack, then the boom
  'boom-crack': () => boom(2.2, 23, { depth: 0.2, crack: 1 }),
  // the boom, then its sparks crackle
  'boom-crackle': () => mix(2.8, [[boom(2.4, 37, { depth: 0.5, crack: 0.4 }), 0, 1], [crackle(2.2, 41), 0.25, 0.55]]),
  // two close together, the second further off
  'boom-double': () => mix(2.8, [[boom(2.2, 53, { depth: 0.4, crack: 0.6 }), 0, 1], [boom(2.4, 59, { depth: 0.9, crack: 0 }), 0.27, 0.7]]),
  // a willow: only the long crackle, with a soft thud under it
  'crackle': () => mix(2.6, [[crackle(2.5, 67, 620), 0, 1], [boom(1.6, 71, { depth: 1, crack: 0 }), 0, 0.3]]),
  // the rocket's whistle, then its boom
  'whistle-boom': () => mix(3.3, [[whistle(0.9, 83), 0, 1], [boom(2.4, 89, { depth: 0.6, crack: 0.5 }), 0.88, 1]]),
};

const folder = process.argv[2];
if (folder === undefined) throw new Error('usage: node tools/fireworks-sound/make.mjs <folder>');
mkdirSync(folder, { recursive: true });
for (const [name, make] of Object.entries(SOUNDS)) {
  const samples = finish(make());
  writeFileSync(path.join(folder, `${name}.wav`), wav(samples));
  console.log(`${name}.wav  ${(samples.length / RATE).toFixed(2)} s`);
}
