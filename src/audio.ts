// Plays sound cues through the browser's Web Audio: each voice of a cue's
// recipe (src/render/sound.ts) is an oscillator (with an FM modulator for a
// bell, an LFO for a vibrato) or filtered noise, faded in and out, into a bus
// heard both dry and through one reverb (its echo made from decaying noise).
// Browsers only allow sound after a click or a key press. Safari only if the
// audio starts inside that click or key press itself (Day 16: it was silent),
// so main.ts calls unlock() in the one that starts flying.
import { REVERB, recipe, type Cue, type Voice } from './render/sound';

export interface Player {
  unlock(): void; // in a click or key press: switch the audio on (again, if suspended)
  play(cue: Cue): void;
}

export function createPlayer(makeContext: () => AudioContext = () => new AudioContext()): Player {
  let ctx: AudioContext | null = null;
  let mixer: Mixer | null = null;
  const awake = () => {
    ctx ??= makeContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  };
  return {
    unlock() {
      try { awake(); } catch { /* no audio here: play on silently */ }
    },
    play(cue) {
      try {
        const c = awake();
        mixer ??= createMixer(c);
        mixer.play(cue, c.currentTime);
      } catch { /* no audio here: play on silently */ }
    },
  };
}

// Sound cues into any audio context (live, or offline to listen to them
// without the game), `when` in its own clock.
export interface Mixer {
  play(cue: Cue, when: number): void;
}

export function createMixer(ctx: BaseAudioContext): Mixer {
  const audio = setUp(ctx);
  return { play: (cue, when) => { for (const v of recipe(cue)) voice(audio, v, when); } };
}

interface Audio { ctx: BaseAudioContext; bus: GainNode; noise: AudioBuffer }

function setUp(ctx: BaseAudioContext): Audio {
  const bus = ctx.createGain();
  bus.connect(ctx.destination); // dry
  const reverb = ctx.createConvolver();
  reverb.buffer = echo(ctx, REVERB.seconds);
  const wet = ctx.createGain();
  wet.gain.value = REVERB.wet;
  bus.connect(reverb).connect(wet).connect(ctx.destination);
  return { ctx, bus, noise: whiteNoise(ctx) };
}

function voice({ ctx, bus, noise }: Audio, v: Voice, start: number) {
  const t0 = start + v.at;
  const end = t0 + v.length;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t0);
  out.gain.linearRampToValueAtTime(v.gain, t0 + (v.attack ?? 0.005));
  out.gain.exponentialRampToValueAtTime(0.0001, end);
  out.connect(bus);
  const sources: AudioScheduledSourceNode[] = [];
  let pitch: AudioParam;
  if (v.wave === 'noise') {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = v.filter ?? 'lowpass';
    filter.Q.value = v.q ?? 1;
    s.connect(filter).connect(out);
    sources.push(s);
    pitch = filter.frequency;
  } else {
    const o = ctx.createOscillator();
    o.type = v.wave;
    o.connect(out);
    sources.push(o);
    pitch = o.frequency;
  }
  pitch.setValueAtTime(v.from, t0);
  if (v.to !== undefined) pitch.exponentialRampToValueAtTime(v.to, end);
  if (v.fm) { // a bell: its pitch swung fast by a modulator, the swing dying away as it rings
    const mod = ctx.createOscillator();
    mod.frequency.value = v.from * v.fm.ratio;
    const swing = ctx.createGain();
    swing.gain.setValueAtTime(v.fm.depth * v.from * v.fm.ratio, t0);
    swing.gain.exponentialRampToValueAtTime(v.fm.depth * v.from * v.fm.ratio * 0.1, end);
    mod.connect(swing).connect(pitch);
    sources.push(mod);
  }
  if (v.vibrato) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = v.vibrato.rate;
    const wobble = ctx.createGain();
    wobble.gain.value = v.from * v.vibrato.depth;
    lfo.connect(wobble).connect(pitch);
    sources.push(lfo);
  }
  for (const s of sources) {
    s.start(t0);
    s.stop(end + 0.02);
  }
}

// One second of white noise, looped by every noise voice.
function whiteNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

// A reverb's echo: stereo noise dying away over `seconds` (to −60 dB), a
// little differently in each ear so it sounds wide.
function echo(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.round(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * 10 ** ((-3 * i) / length);
  }
  return buffer;
}
