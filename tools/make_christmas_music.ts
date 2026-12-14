// Custom (owner 2026-12-14): the Christmas season's background music, made here by a small synthesizer: our own
// arrangements of carols whose tunes are in the public domain, so there is no recording or songwriter to license.
// Written as `Music/Xmas<NN>_<name>.ogg` in the client folder; the converter lists them as music ids 9001 and up, and
// Christmas Madrigal plays them in a shuffled order, each once before any comes again (world/sound/musicRules.ts).
// Any other `Music/Xmas*.ogg` the owner adds (a recording they hold the rights to) joins the same list.
//
//   npx tsx tools/make_christmas_music.ts --client <Client>
//   npm run convert -- --client <Client> --only "audio,data"

import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { findFfmpeg } from './convert/src/audio/ffmpeg';

const RATE = 44100;

type Instrument = 'bell' | 'celesta' | 'musicbox' | 'flute' | 'strings' | 'pad' | 'harp' | 'bass' | 'sleigh';
type Feel = 'bounce' | 'waltz' | 'arpeggio' | 'march';

interface Song {
  name: string;
  bpm: number;
  beatsPerBar: number;
  /** Beats of the melody before the first bar. */
  pickup: number;
  /** `<note>:<beats>`, `R` a rest. */
  melody: string;
  /** `<chord>:<beats>`, from the first bar. */
  chords: string;
  /** Times through. */
  verses: number;
  /** The tune's instrument, the first time and the second; the third time both, an octave apart. */
  leads: [Instrument, Instrument];
  feel: Feel;
  sleigh: boolean;
}

/** `n` copies of `text`, space between. */
const times = (n: number, text: string): string => Array(n).fill(text).join(' ');

const JINGLE_CHORUS = 'B4:1 B4:1 B4:2 B4:1 B4:1 B4:2 B4:1 D5:1 G4:1.5 A4:.5 B4:4 C5:1 C5:1 C5:1.5 C5:.5 C5:1 B4:1 B4:1 B4:.5 B4:.5';
const NOEL_LINE = 'D4:1.5 E4:.5 F#4:.5 G4:.5 A4:2 B4:.5 C#5:.5 D5:1 C#5:1 B4:1 A4:2 B4:.5 C#5:.5 D5:1 C#5:1 B4:1 A4:1 B4:1 C#5:1 '
  + 'D5:1 A4:1 G4:1 F#4:2 F#4:.5 E4:.5';
const MOTIF = 'A#4:1 A4:.5 A#4:.5 G4:1';
const DING = 'G5:1 G5:.5 G5:.5 F5:.5 D#5:.5 D5:1 D5:.5 D5:.5 C5:.5 A#4:.5 C5:1 C5:.5 C5:.5 D5:.5 C5:.5 G4:1 G4:1 G4:1';
const RUN = 'D4:.5 E4:.5 F#4:.5 G4:.5 A4:.5 A#4:.5 C5:.5 D5:.5 C5:.5 A#4:.5 A4:.5 G4:.5';
const GLORIA = 'D5:2 E5:.5 D5:.5 C5:.5 B4:.5 C5:2 D5:.5 C5:.5 B4:.5 A4:.5 B4:2 C5:.5 B4:.5 A4:.5 G4:.5 A4:1.5 D4:.5 D4:2 '
  + 'G4:1 A4:1 B4:1 C5:1 B4:2 A4:2';
const ANGELS = 'B4:1 B4:1 B4:1 D5:1 D5:1.5 C5:.5 B4:2 B4:1 A4:1 B4:1 D5:1 B4:1.5 A4:.5 G4:2';

const SONGS: readonly Song[] = [
  {
    name: 'JingleBells', bpm: 118, beatsPerBar: 4, pickup: 0, verses: 2, leads: ['bell', 'celesta'], feel: 'bounce', sleigh: true,
    melody: 'D4:1 B4:1 A4:1 G4:1 D4:3 D4:.5 D4:.5 D4:1 B4:1 A4:1 G4:1 E4:4 E4:1 C5:1 B4:1 A4:1 F#4:4 D5:1 D5:1 C5:1 A4:1 B4:4 '
      + 'D4:1 B4:1 A4:1 G4:1 D4:4 D4:1 B4:1 A4:1 G4:1 E4:4 E4:1 C5:1 B4:1 A4:1 D5:1 D5:1 D5:1 D5:1 E5:1 D5:1 C5:1 A4:1 G4:4 '
      + `${JINGLE_CHORUS} B4:1 A4:1 A4:1 B4:1 A4:2 D5:2 ${JINGLE_CHORUS} D5:1 D5:1 C5:1 A4:1 G4:4`,
    chords: 'G:12 C:4 Am:4 D7:8 G:4 G:12 C:8 D7:8 G:4 G:16 C:4 G:4 A7:4 D7:4 G:16 C:4 G:4 D7:4 G:4',
  },
  {
    name: 'SilentNight', bpm: 84, beatsPerBar: 3, pickup: 0, verses: 3, leads: ['musicbox', 'flute'], feel: 'arpeggio', sleigh: false,
    melody: 'G4:1.5 A4:.5 G4:1 E4:3 G4:1.5 A4:.5 G4:1 E4:3 D5:2 D5:1 B4:3 C5:2 C5:1 G4:3 '
      + times(2, 'A4:2 A4:1 C5:1.5 B4:.5 A4:1 G4:1.5 A4:.5 G4:1 E4:3')
      + ' D5:2 D5:1 F5:1.5 D5:.5 B4:1 C5:3 E5:3 C5:1 G4:1 E4:1 G4:1.5 F4:.5 D4:1 C4:6',
    chords: 'C:12 G7:6 C:6 F:6 C:6 F:6 C:6 G7:6 C:9 G7:3 C:6',
  },
  {
    name: 'WeWishYou', bpm: 138, beatsPerBar: 3, pickup: 1, verses: 5, leads: ['celesta', 'flute'], feel: 'waltz', sleigh: true,
    melody: 'D4:1 G4:1 G4:.5 A4:.5 G4:.5 F#4:.5 E4:1 E4:1 E4:1 A4:1 A4:.5 B4:.5 A4:.5 G4:.5 F#4:1 D4:1 D4:1 '
      + 'B4:1 B4:.5 C5:.5 B4:.5 A4:.5 G4:1 E4:1 D4:.5 D4:.5 E4:1 A4:1 F#4:1 G4:2 D4:1 '
      + 'G4:1 G4:1 G4:1 F#4:2 F#4:1 G4:1 F#4:1 E4:1 D4:2 A4:1 B4:1 A4:1 G4:1 D5:1 D4:1 D4:.5 D4:.5 E4:1 A4:1 F#4:1 G4:2 R:1',
    chords: 'G:3 C:3 A7:3 D7:3 B7:3 Em:3 D7:3 G:3 G:3 D:3 Em:3 D:3 Em:3 G:3 D7:3 G:3',
  },
  {
    name: 'DeckTheHalls', bpm: 124, beatsPerBar: 4, pickup: 0, verses: 4, leads: ['flute', 'bell'], feel: 'bounce', sleigh: true,
    melody: `${times(2, 'G4:1.5 F4:.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 D4:.5 E4:.5 F4:.5 D4:.5 E4:1.5 D4:.5 C4:1 B3:1 C4:2')} `
      + 'D4:1.5 E4:.5 F4:1 D4:1 E4:1.5 F4:.5 G4:1 D4:1 E4:.5 F#4:.5 G4:1 A4:.5 B4:.5 C5:1 B4:1 A4:1 G4:2 '
      + 'G4:1.5 F4:.5 E4:1 D4:1 C4:1 D4:1 E4:1 C4:1 A4:.5 A4:.5 A4:.5 A4:.5 G4:1.5 F4:.5 E4:1 D4:1 C4:2',
    chords: 'C:8 G:4 C:4 C:8 G:4 C:4 G7:4 C:4 D7:4 G:4 C:8 F:4 G7:2 C:2',
  },
  {
    name: 'JoyToTheWorld', bpm: 100, beatsPerBar: 2, pickup: 0, verses: 4, leads: ['bell', 'strings'], feel: 'march', sleigh: false,
    melody: 'C5:1 B4:.75 A4:.25 G4:1.5 F4:.5 E4:1 D4:1 C4:1.5 G4:.5 A4:1.5 A4:.5 B4:1.5 B4:.5 C5:1.5 C5:.5 '
      + 'C5:.5 B4:.5 A4:.5 G4:.5 G4:.75 F4:.25 E4:.5 C5:.5 C5:.5 B4:.5 A4:.5 G4:.5 G4:.75 F4:.25 E4:.5 E4:.5 '
      + 'E4:.5 E4:.5 E4:.5 E4:.25 F4:.25 G4:1.5 F4:.25 E4:.25 D4:.5 D4:.5 D4:.5 D4:.25 E4:.25 F4:1.5 E4:.25 D4:.25 '
      + 'C4:.5 C5:1 A4:.5 G4:.75 F4:.25 E4:.5 F4:.5 E4:1 D4:1 C4:2',
    chords: 'C:4 G:2 C:2 F:2 G:2 C:2 C:8 C:4 G7:4 F:2 C:2 G7:2 C:2',
  },
  {
    name: 'OChristmasTree', bpm: 96, beatsPerBar: 3, pickup: 1, verses: 5, leads: ['musicbox', 'celesta'], feel: 'waltz', sleigh: false,
    melody: 'D4:1 G4:.75 G4:.25 G4:1 A4:1 B4:.75 B4:.25 B4:1.5 B4:.5 A4:.5 B4:.5 C5:1 F#4:1 A4:1 G4:1 D5:.5 D5:.5 '
      + 'B4:1 E5:1.5 D5:.5 D5:1 C5:1 C5:.5 C5:.5 A4:1 D5:1.5 C5:.5 C5:1 B4:1 D4:1 '
      + 'G4:.75 G4:.25 G4:1 A4:1 B4:.75 B4:.25 B4:1.5 B4:.5 A4:.5 B4:.5 C5:1 F#4:1 A4:1 G4:1 R:1',
    chords: 'G:6 D7:3 G:3 C:3 Am:3 D7:3 G:3 G:6 D7:3 G:3',
  },
  {
    name: 'TheFirstNoel', bpm: 96, beatsPerBar: 3, pickup: 1, verses: 3, leads: ['flute', 'celesta'], feel: 'arpeggio', sleigh: false,
    melody: `F#4:.5 E4:.5 ${times(2, NOEL_LINE)} `
      + 'D4:1.5 E4:.5 F#4:.5 G4:.5 A4:2 D5:.5 C#5:.5 B4:2 B4:1 A4:3 D5:1 C#5:1 B4:1 A4:1 B4:1 C#5:1 D5:1 A4:1 G4:1 F#4:3',
    chords: `${times(2, 'D:6 G:3 D:3 G:3 A7:3 G:3 D:3')} D:6 G:3 D:3 G:3 A7:3 D:6`,
  },
  {
    name: 'CarolOfTheBells', bpm: 168, beatsPerBar: 3, pickup: 0, verses: 2, leads: ['musicbox', 'bell'], feel: 'waltz', sleigh: true,
    melody: `${times(12, MOTIF)} ${times(2, DING)} ${times(2, RUN)} ${times(8, MOTIF)} G4:6`,
    chords: `${times(3, 'Gm:3 A#:3 D#:3 Gm:3')} ${times(2, 'D#:3 A#:3 Cm:3 Gm:3')} ${times(2, 'D7:3 Gm:3')} `
      + `${times(2, 'Gm:3 A#:3 D#:3 Gm:3')} Gm:6`,
  },
  {
    name: 'AngelsWeHaveHeard', bpm: 110, beatsPerBar: 4, pickup: 0, verses: 3, leads: ['celesta', 'strings'], feel: 'arpeggio', sleigh: true,
    melody: `${times(2, ANGELS)} ${GLORIA} ${GLORIA} G4:4`,
    chords: `${times(2, 'G:10 D:2 G:4')} ${times(2, 'G:4 C:4 G:4 D:4 G:2 C:2 G:2 D7:2')} G:4`,
  },
];

const SEMITONES: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

interface Timed { at: number; beats: number }
interface Note extends Timed { midi: number | null }
interface Chord extends Timed { notes: number[] }

function parse(text: string): Array<[string, number]> {
  return text.trim().split(/\s+/).map((token) => {
    const [name, beats] = token.split(':');
    if (name === undefined || !(Number(beats) > 0)) throw new Error(`bad token ${token}`);
    return [name, Number(beats)];
  });
}

function notesOf(song: Song): Note[] {
  let at = -song.pickup;
  return parse(song.melody).map(([name, beats]) => {
    const match = /^([A-G]#?)(\d)$/.exec(name);
    if (name !== 'R' && match === null) throw new Error(`${song.name}: bad note ${name}`);
    const note = { at, beats, midi: match === null ? null : 12 * (Number(match[2]) + 1) + SEMITONES[match[1]!]! };
    at += beats;
    return note;
  });
}

/** The chord's root, third, fifth (and seventh) as MIDI numbers from the octave below middle C. */
function chordsOf(song: Song): Chord[] {
  let at = 0;
  return parse(song.chords).map(([name, beats]) => {
    const match = /^([A-G]#?)(m?)(7?)$/.exec(name);
    if (match === null) throw new Error(`${song.name}: bad chord ${name}`);
    const root = 48 + SEMITONES[match[1]!]!;
    const notes = [root, root + (match[2] ? 3 : 4), root + 7, ...(match[3] ? [root + 10] : [])];
    const chord = { at, beats, notes };
    at += beats;
    return chord;
  });
}

// ---- the instruments ----

let seed = 20261214;
const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;

interface Mix { left: Float32Array; right: Float32Array }

function add(mix: Mix, from: number, samples: Float32Array, gain: number, pan: number): void {
  const left = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const right = gain * Math.sin(((pan + 1) * Math.PI) / 4);
  const start = Math.max(0, Math.round(from * RATE));
  for (let i = 0; i < samples.length && start + i < mix.left.length; i++) {
    mix.left[start + i]! += samples[i]! * left;
    mix.right[start + i]! += samples[i]! * right;
  }
}

/** A struck bar, tine or string: partials `[ratio, amount, seconds to fade]`. */
function struck(freq: number, partials: ReadonlyArray<readonly [number, number, number]>): Float32Array {
  const out = new Float32Array(Math.round(RATE * Math.max(...partials.map((p) => p[2])) * 2.2));
  for (const [ratio, amount, fade] of partials) {
    const step = (2 * Math.PI * freq * ratio) / RATE;
    if (freq * ratio > RATE * 0.45) continue;
    const fall = Math.exp(-3 / (fade * RATE));
    let level = amount;
    for (let i = 0; i < out.length; i++) {
      out[i]! += Math.sin(step * i) * level * Math.min(1, i / 90);
      level *= fall;
    }
  }
  return out;
}

/** A held tone: harmonics by `amounts`, with attack, release, vibrato and `voices` detuned copies. */
function held(freq: number, seconds: number, amounts: readonly number[], attack: number, release: number, voices: number, vibrato: number): Float32Array {
  const out = new Float32Array(Math.round(RATE * (seconds + release)));
  for (let v = 0; v < voices; v++) {
    const detune = 1 + (voices === 1 ? 0 : (v / (voices - 1) - 0.5) * 0.008);
    let phase = random() * Math.PI * 2;
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      phase += (2 * Math.PI * freq * detune * (1 + vibrato * Math.min(1, t / 0.35) * Math.sin(2 * Math.PI * 5.2 * t + v))) / RATE;
      const envelope = Math.min(1, t / attack) * (t > seconds ? Math.max(0, 1 - (t - seconds) / release) : 1);
      let sample = 0;
      for (let h = 0; h < amounts.length; h++) {
        if (freq * (h + 1) < RATE * 0.45) sample += amounts[h]! * Math.sin(phase * (h + 1));
      }
      out[i]! += (sample * envelope) / voices;
    }
  }
  return out;
}

/** Karplus-Strong's plucked string. */
function pluck(freq: number): Float32Array {
  const out = new Float32Array(Math.round(RATE * 1.6));
  const length = Math.max(2, Math.round(RATE / freq));
  const ring = new Float32Array(length);
  let smooth = 0;
  for (let i = 0; i < length; i++) {
    smooth = 0.5 * smooth + 0.5 * (random() * 2 - 1);
    ring[i] = smooth;
  }
  for (let i = 0; i < out.length; i++) {
    const at = i % length;
    out[i] = ring[at]!;
    ring[at] = (ring[at]! + ring[(at + 1) % length]!) * 0.4975;
  }
  return out;
}

/** A shake of sleigh bells: short bright rings, a few of them a hair apart. */
function sleigh(): Float32Array {
  const out = new Float32Array(Math.round(RATE * 0.16));
  for (let grain = 0; grain < 5; grain++) {
    const from = Math.round(random() * RATE * 0.025);
    const freqs = [4300, 5200, 6900, 8100].map((f) => f * (0.94 + random() * 0.12));
    for (let i = from; i < out.length; i++) {
      const t = (i - from) / RATE;
      const fade = Math.exp(-t * 45);
      out[i]! += ((freqs.reduce((sum, f) => sum + Math.sin(2 * Math.PI * f * t), 0) / 4) + (random() * 2 - 1) * 0.3) * fade * 0.4;
    }
  }
  return out;
}

const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

function play(mix: Mix, instrument: Instrument, midi: number, at: number, seconds: number, gain: number, pan: number): void {
  const freq = hertz(midi);
  switch (instrument) {
    case 'bell':
      add(mix, at, struck(freq * 2, [[1, 1, 1.1], [2.76, 0.28, 0.4], [5.4, 0.1, 0.18]]), gain * 0.55, pan);
      add(mix, at, struck(freq, [[1, 1, 0.9]]), gain * 0.45, pan);
      return;
    case 'celesta': add(mix, at, struck(freq, [[1, 1, 1.3], [2, 0.3, 0.7], [4, 0.14, 0.3], [6.02, 0.05, 0.15]]), gain * 0.75, pan); return;
    case 'musicbox': add(mix, at, struck(freq * 2, [[1, 1, 0.8], [3, 0.16, 0.25], [4.23, 0.08, 0.12]]), gain * 0.6, pan); return;
    case 'flute': add(mix, at, held(freq, seconds * 0.95, [1, 0.18, 0.09, 0.03], 0.06, 0.18, 1, 0.006), gain * 0.55, pan); return;
    case 'strings': add(mix, at, held(freq, seconds * 0.95, [1, 0.45, 0.28, 0.16, 0.09, 0.05], 0.12, 0.3, 3, 0.004), gain * 0.42, pan); return;
    case 'pad': add(mix, at, held(freq, seconds, [1, 0.3, 0.14, 0.06], 0.4, 0.7, 2, 0.002), gain * 0.5, pan); return;
    case 'harp': add(mix, at, pluck(freq), gain * 0.7, pan); return;
    case 'bass': add(mix, at, struck(freq, [[1, 1, 0.8], [2, 0.35, 0.4], [3, 0.08, 0.2]]), gain * 0.8, pan); return;
    case 'sleigh': add(mix, at, sleigh(), gain, pan); return;
  }
}

/** The accompaniment of one bar-or-less of `chord`, from beat `from` for `beats`. */
function accompany(mix: Mix, song: Song, chord: Chord, from: number, beats: number, at: (beat: number) => number, full: number): void {
  const spb = 60 / song.bpm;
  const [root, third, fifth] = chord.notes as [number, number, number];
  chord.notes.forEach((note, i) => play(mix, 'pad', note + 12, at(from), beats * spb, 0.07 * (0.6 + 0.4 * full), (i - 1) * 0.4));
  for (let beat = 0; beat < beats; beat++) {
    const inBar = (from + beat) % song.beatsPerBar;
    const time = at(from + beat);
    if (song.feel === 'arpeggio') {
      const notes = [root + 12, fifth + 12, third + 24, fifth + 12];
      const half = (2 * (from + beat)) % notes.length;
      play(mix, 'harp', notes[half]!, time, spb, 0.16, -0.35);
      play(mix, 'harp', notes[(half + 1) % notes.length]!, at(from + beat + 0.5), spb, 0.12, 0.35);
      if (inBar === 0) play(mix, 'bass', root - 12, time, spb * 2, 0.23, 0);
      continue;
    }
    const strong = song.feel === 'march' || (song.feel === 'waltz' ? inBar === 0 : inBar % 2 === 0);
    if (strong) play(mix, 'bass', (inBar === 0 || song.feel === 'march' ? root : fifth) - 12, time, spb, 0.22, 0);
    else chord.notes.forEach((note, i) => play(mix, 'harp', note + 12, time + i * 0.012, spb, 0.11 * (0.7 + 0.3 * full), (i - 1) * 0.5));
  }
}

/** A small hall: four combs and two all-passes a side, mixed under the dry sound. */
function reverb(input: Float32Array, spread: number): Float32Array {
  const wet = new Float32Array(input.length);
  for (const delay of [1557, 1617, 1491, 1422]) {
    const line = new Float32Array(delay + spread);
    let low = 0;
    for (let i = 0; i < input.length; i++) {
      const at = i % line.length;
      const out = line[at]!;
      low = out * 0.75 + low * 0.25;
      line[at] = input[i]! + low * 0.8;
      wet[i]! += out * 0.25;
    }
  }
  for (const delay of [556, 225]) {
    const line = new Float32Array(delay + spread);
    for (let i = 0; i < wet.length; i++) {
      const at = i % line.length;
      const held = line[at]!;
      line[at] = wet[i]! + held * 0.5;
      wet[i] = held - wet[i]! * 0.5;
    }
  }
  return input.map((dry, i) => dry * 0.85 + wet[i]! * 0.3);
}

function render(song: Song): Mix {
  seed = 20261214 + song.name.length * 977;
  const notes = notesOf(song);
  const chords = chordsOf(song);
  const length = chords.reduce((sum, chord) => sum + chord.beats, 0);
  const sung = notes.reduce((sum, note) => sum + note.beats, 0) - song.pickup;
  if (Math.abs(sung - length) > 1e-6) throw new Error(`${song.name}: the tune is ${sung} beats, the chords ${length}`);

  const spb = 60 / song.bpm;
  const intro = song.beatsPerBar * (song.beatsPerBar > 2 ? 2 : 4);
  const gap = song.beatsPerBar * (song.beatsPerBar > 2 ? 1 : 2);
  const total = intro + song.verses * (length + gap);
  const seconds = total * spb + 4.5;
  const mix: Mix = { left: new Float32Array(Math.round(seconds * RATE)), right: new Float32Array(Math.round(seconds * RATE)) };
  const at = (beat: number): number => 0.3 + beat * spb;
  const shake = (from: number, beats: number, gain: number): void => {
    for (let beat = 0; beat < beats; beat += 0.5) play(mix, 'sleigh', 0, at(from + beat), 0, beat % 1 === 0 ? gain : gain * 0.55, 0.55);
  };
  const back = (start: number, chord: Chord, full: number): void => {
    // bar by bar, so that the bass and the pad start again with each
    for (let done = 0; done < chord.beats; done += song.beatsPerBar) {
      const beats = Math.min(song.beatsPerBar, chord.beats - done);
      accompany(mix, song, { ...chord }, start + chord.at + done, beats, at, full);
    }
  };

  // the opening: the first chord alone, with a little figure high up
  back(0, { at: 0, beats: intro, notes: chords[0]!.notes }, 0);
  chords[0]!.notes.forEach((note, i) => play(mix, 'celesta', note + 24, at(i), spb, 0.16, -0.2 + i * 0.2));
  if (song.sleigh) shake(intro / 2, intro / 2 - song.pickup, 0.05);

  for (let verse = 0; verse < song.verses; verse++) {
    const start = intro + verse * (length + gap);
    const form = verse % 3; // the first instrument, the second, both
    const full = verse === 0 ? 0 : 1;
    for (const chord of chords) back(start, chord, full);
    for (const note of notes) {
      if (note.midi === null) continue;
      const time = at(start + note.at);
      const held = note.beats * spb;
      if (form === 0) play(mix, song.leads[0], note.midi + 12, time, held, 0.34, 0.1);
      else if (form === 1) play(mix, song.leads[1], note.midi + 12, time, held, 0.34, -0.1);
      else {
        play(mix, song.leads[0], note.midi + 12, time, held, 0.27, 0.3);
        play(mix, song.leads[1], note.midi, time, held, 0.22, -0.3);
      }
    }
    // the third time: chimes on each chord's first beat
    if (form === 2) for (const chord of chords) play(mix, 'bell', chord.notes[0]! + 24, at(start + chord.at), spb, 0.08, -0.6);
    if (song.sleigh && verse > 0) shake(start, length, 0.06);
    // the bar between: the last chord, then the next time starts
    if (verse < song.verses - 1) back(start + length, { at: 0, beats: gap - 0, notes: chords[chords.length - 1]!.notes }, full);
  }
  // the end: the last chord rolled upward and left to ring
  const end = intro + song.verses * (length + gap) - gap;
  const last = chords[chords.length - 1]!.notes;
  [last[0]! - 12, last[0]!, last[1]!, last[2]!, last[0]! + 12, last[1]! + 12, last[2]! + 12, last[0]! + 24].forEach((note, i) => {
    play(mix, i < 1 ? 'bass' : 'celesta', note + 12, at(end) + i * 0.11, 2, 0.22, (i - 4) * 0.15);
  });
  last.forEach((note, i) => play(mix, 'pad', note + 12, at(end), 2.5, 0.09, (i - 1) * 0.4));

  return { left: reverb(mix.left, 0), right: reverb(mix.right, 23) };
}

/** 16-bit stereo WAV, the loudest sample at `peak`, faded out over its last two seconds. */
function wav(mix: Mix, loudness: number): Buffer {
  let square = 0;
  for (let i = 0; i < mix.left.length; i++) square += (mix.left[i]! ** 2 + mix.right[i]! ** 2) / 2;
  const gain = loudness / Math.sqrt(square / mix.left.length);
  const fade = 2 * RATE;
  const data = Buffer.alloc(mix.left.length * 4);
  for (let i = 0; i < mix.left.length; i++) {
    const out = Math.min(1, (mix.left.length - i) / fade);
    for (const [side, channel] of [mix.left, mix.right].entries()) {
      // soft knee above 0.7, so that a loud chord bends instead of clipping
      let value = channel[i]! * gain * out;
      const size = Math.abs(value);
      if (size > 0.7) value = Math.sign(value) * (0.7 + 0.28 * Math.tanh((size - 0.7) / 0.28));
      data.writeInt16LE(Math.round(value * 32767), i * 4 + side * 2);
    }
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

const { values } = parseArgs({ options: { client: { type: 'string' }, loudness: { type: 'string' } } });
if (!values.client) throw new Error('usage: make_christmas_music.ts --client <Client> [--loudness <rms 0..1>]');
const ffmpeg = await findFfmpeg();
if (ffmpeg === null) throw new Error('FFmpeg not found (winget install --id Gyan.FFmpeg -e)');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'xmas-'));
try {
  for (const [i, song] of SONGS.entries()) {
    const file = path.join(temp, 'song.wav');
    const mix = render(song);
    await fs.writeFile(file, wav(mix, Number(values.loudness ?? 0.155)));
    const out = path.join(values.client, 'Music', `Xmas${String(i + 1).padStart(2, '0')}_${song.name}.ogg`);
    execFileSync(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y', '-i', file, '-map_metadata', '-1', '-fflags', '+bitexact',
      '-codec:a', 'libvorbis', '-q:a', '3', out], { windowsHide: true });
    console.log(`${path.basename(out)}  ${Math.round(mix.left.length / RATE)} s`);
  }
} finally {
  await fs.rm(temp, { recursive: true, force: true });
}
