import data from './voices.json';
import type { AnimalId } from './animals';
import { read, write } from './storage';

export type VoiceId = keyof typeof data.voice;

// Файлы ElevenLabs подхватываются сами: voice-cow.mp3, sfx-cow.mp3 и т. д.
// Пока файла нет, играет временный звук: синтезатор или голос браузера.
const urls = import.meta.glob<string>('./audio/*.mp3', { eager: true, query: '?url', import: 'default' });
const urlOf = (name: string) => urls[`./audio/${name}.mp3`];

let ctx: AudioContext | undefined;
let master: GainNode, musicBus: GainNode, noiseBuf: AudioBuffer;
let muted = read('train.muted') === '1';
const buffers = new Map<string, AudioBuffer>();
let voiceSrc: AudioBufferSourceNode | undefined;
let voiceTimer = 0;

export const lineOf = (id: VoiceId) => data.voice[id];
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  write('train.muted', m ? '1' : '0');
  if (ctx) master.gain.value = m ? 0 : 0.8;
  if (m) window.speechSynthesis?.cancel();
}

/** Вызывать из обработчика касания: иначе браузер не разрешит звук. */
export function unlock() {
  if (ctx) { if (ctx.state !== 'running') void ctx.resume(); return; }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  master.connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.5;
  musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const c = ctx;
  for (const [path, url] of Object.entries(urls)) {
    const name = path.slice('./audio/'.length, -'.mp3'.length);
    fetch(url).then(r => r.arrayBuffer()).then(b => c.decodeAudioData(b))
      .then(b => buffers.set(name, b)).catch(e => console.warn('audio', name, e));
  }
  window.speechSynthesis?.getVoices();
  nextNote = c.currentTime + 1.5;
  setInterval(scheduleMusic, 100);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { window.speechSynthesis?.cancel(); void ctx?.suspend(); } else void ctx?.resume();
});

function playBuffer(name: string) {
  const b = buffers.get(name);
  if (!ctx || !b) return;
  const s = ctx.createBufferSource();
  s.buffer = b;
  s.connect(master);
  s.start();
  return s;
}

// ---------- Голос ----------
export function say(id: VoiceId, delay = 0) {
  clearTimeout(voiceTimer);
  voiceTimer = window.setTimeout(() => {
    try { voiceSrc?.stop(); } catch { /* уже закончился */ }
    window.speechSynthesis?.cancel();
    if (muted || document.hidden) return;
    const name = `voice-${id}`;
    if (urlOf(name)) { voiceSrc = playBuffer(name); return; }
    const synth = window.speechSynthesis;
    if (!synth) return;
    const all = synth.getVoices();
    const ru = all.find(v => v.lang.toLowerCase().startsWith('ru'));
    if (all.length && !ru) return; // чужой голос прочитает русский текст неразборчиво
    const u = new SpeechSynthesisUtterance(data.voice[id]);
    u.lang = 'ru-RU';
    if (ru) u.voice = ru;
    u.pitch = 1.35;
    u.rate = 0.95;
    synth.speak(u);
  }, delay * 1000);
}

// ---------- Синтезатор ----------
interface Tone {
  at?: number; dur: number; type?: OscillatorType; vol?: number;
  freq: [number, number][];              // [доля длительности, Гц]
  filter?: [BiquadFilterType, number, number, number?]; // тип, начало, конец, Q
  vibrato?: [number, number]; tremolo?: number; out?: AudioNode;
}
function tone(t: Tone) {
  if (!ctx) return;
  const t0 = ctx.currentTime + (t.at ?? 0), end = t0 + t.dur, vol = t.vol ?? 0.3;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = t.type ?? 'sine';
  t.freq.forEach(([k, f], i) => i ? o.frequency.linearRampToValueAtTime(f, t0 + k * t.dur) : o.frequency.setValueAtTime(f, t0));
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.04, t.dur / 4));
  g.gain.setValueAtTime(vol, t0 + t.dur * 0.6);
  g.gain.linearRampToValueAtTime(0, end);
  let node: AudioNode = o;
  if (t.filter) node = node.connect(filter(t.filter, t0, end));
  if (t.vibrato) lfo(t.vibrato[0], t.vibrato[1], o.frequency, t0, end);
  if (t.tremolo) {
    const tg = ctx.createGain();
    tg.gain.value = 0.6;
    lfo(t.tremolo, 0.4, tg.gain, t0, end);
    node = node.connect(tg);
  }
  node.connect(g).connect(t.out ?? master);
  o.start(t0); o.stop(end);
}
function filter([type, a, b, q]: NonNullable<Tone['filter']>, t0: number, end: number) {
  const f = ctx!.createBiquadFilter();
  f.type = type; f.Q.value = q ?? 1;
  f.frequency.setValueAtTime(a, t0);
  f.frequency.linearRampToValueAtTime(b, end);
  return f;
}
function lfo(rate: number, depth: number, target: AudioParam, t0: number, end: number) {
  const o = ctx!.createOscillator(), g = ctx!.createGain();
  o.frequency.value = rate; g.gain.value = depth;
  o.connect(g).connect(target);
  o.start(t0); o.stop(end);
}
function noise(at: number, dur: number, vol: number, f: NonNullable<Tone['filter']>) {
  if (!ctx) return;
  const t0 = ctx.currentTime + at, s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = noiseBuf;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(filter(f, t0, t0 + dur)).connect(g).connect(master);
  s.start(t0, Math.random() * 0.4, dur);
}

const synthAnimal: Record<AnimalId, () => number> = {
  cow() {
    tone({ dur: 1.4, type: 'sawtooth', vol: 0.55, freq: [[0, 125], [0.25, 165], [0.7, 155], [1, 105]], filter: ['lowpass', 260, 900, 4], vibrato: [5, 3] });
    return 1.4;
  },
  pig() {
    for (const at of [0, 0.32, 0.56]) {
      tone({ at, dur: 0.2, type: 'sawtooth', vol: 0.5, freq: [[0, 190], [0.4, 330], [1, 170]], filter: ['bandpass', 700, 1300, 3], tremolo: 38 });
      noise(at, 0.18, 0.25, ['bandpass', 900, 1500, 2]);
    }
    return 0.8;
  },
  sheep() {
    tone({ dur: 1.1, type: 'sawtooth', vol: 0.6, freq: [[0, 330], [0.15, 390], [1, 320]], filter: ['bandpass', 1100, 850, 2], vibrato: [9, 16], tremolo: 9 });
    return 1.1;
  },
  dog() {
    for (const at of [0, 0.3]) {
      tone({ at, dur: 0.16, type: 'sawtooth', vol: 0.6, freq: [[0, 330], [0.25, 620], [1, 220]], filter: ['bandpass', 1300, 600, 1.5] });
      noise(at, 0.12, 0.25, ['bandpass', 1400, 700, 1]);
    }
    return 0.5;
  },
  rooster() {
    const n = (at: number, dur: number, freq: [number, number][]) =>
      tone({ at, dur, type: 'sawtooth', vol: 0.5, freq, filter: ['bandpass', 1500, 1700, 2], vibrato: [22, 14] });
    n(0, 0.16, [[0, 520], [1, 620]]);
    n(0.2, 0.16, [[0, 640], [1, 720]]);
    n(0.4, 0.3, [[0, 760], [0.5, 950], [1, 860]]);
    n(0.74, 0.8, [[0, 820], [0.3, 900], [1, 480]]);
    return 1.55;
  },
};

/** Голос животного. Возвращает длительность, чтобы диктор не говорил поверх. */
export function animalSound(id: AnimalId) {
  if (!ctx) return 0;
  return playBuffer(`sfx-${id}`)?.buffer?.duration ?? synthAnimal[id]();
}
export function whistle() {
  if (playBuffer('sfx-whistle')) return;
  for (const [at, dur] of [[0, 0.25], [0.35, 0.65]] as const)
    for (const f of [440, 554, 659]) tone({ at, dur, type: 'triangle', vol: 0.16, freq: [[0, f * 0.94], [0.2, f], [1, f * 0.97]] });
}
export const chug = (loud: number) => noise(0, 0.13, 0.1 * loud, ['bandpass', 500, 250, 1]);
export function pop() {
  tone({ dur: 0.14, vol: 0.35, freq: [[0, 300], [1, 900]] });
  noise(0, 0.25, 0.15, ['highpass', 2500, 5000]);
}
export const boing = () => tone({ dur: 0.3, vol: 0.25, freq: [[0, 220], [0.4, 440], [1, 330]], vibrato: [14, 25] });
export function fanfare() {
  [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
    tone({ at: i * 0.14, dur: i === 5 ? 0.7 : 0.16, type: 'triangle', vol: 0.3, freq: [[0, f]] }));
}

// ---------- Музыка: простая собственная мелодия ----------
const N: Record<string, number> = { c: 262, d: 294, e: 330, f: 349, g: 392, a: 440, b: 494, C: 523 };
const melody = 'c-e-g-e-f-a-g---e-g-C-g-a-f-e---d-f-a-f-e-g-C---b-a-g-f-e-d-c---';
const bass = 'cccccccgccccffccddggccccggggcccc';
let nextNote = 0, step = 0;
function scheduleMusic() {
  if (!ctx || ctx.state !== 'running') return;
  if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
  while (nextNote < ctx.currentTime + 0.25) {
    const at = nextNote - ctx.currentTime, m = melody[step % melody.length];
    if (m !== '-') tone({ at, dur: 0.24, type: 'triangle', vol: 0.13, freq: [[0, N[m]]], out: musicBus });
    if (step % 2 === 0) {
      const root = N[bass[(step / 2) % bass.length]] / 2;
      tone({ at, dur: 0.16, vol: 0.16, freq: [[0, step % 4 ? root * 1.5 : root]], out: musicBus });
    }
    nextNote += 0.17;
    step++;
  }
}
