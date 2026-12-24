import data from './voices.json';
import type { AnimalId } from './animals';
import { read, write } from './storage';

export type VoiceId = keyof typeof data.voice;
export type Lang = 'ru' | 'kk';

// Файлы ElevenLabs подхватываются сами: voice-cow.mp3, voice-kk-cow.mp3, sfx-cow.mp3 и т. д.
// Пока файла нет, играет временный звук: синтезатор или голос браузера.
const urls = import.meta.glob<string>('./audio/*.mp3', { eager: true, query: '?url', import: 'default' });
const urlOf = (name: string) => urls[`./audio/${name}.mp3`];
const voiceKey = (id: VoiceId) => (lang === 'kk' ? `voice-kk-${id}` : `voice-${id}`);

let ctx: AudioContext | undefined;
let master: GainNode, musicBus: GainNode, rainBus: GainNode, noiseBuf: AudioBuffer;
let muted = read('train.muted') === '1';
let lang: Lang = read('train.lang') === 'kk' ? 'kk' : 'ru';
const buffers = new Map<string, AudioBuffer>();
let voiceSrc: AudioBufferSourceNode | undefined;
let voiceTimer = 0;
let rainLevel = 0;

export const getLang = (): Lang => lang;
export function setLang(next: Lang) {
  lang = next;
  write('train.lang', next);
  download();
  clearTimeout(voiceTimer);
  try { voiceSrc?.stop(); } catch { /* уже закончился */ }
  window.speechSynthesis?.cancel();
}
export const lineOf = (id: VoiceId) => (lang === 'kk' ? data.voice_kk[id] : data.voice[id]);
export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  write('train.muted', m ? '1' : '0');
  if (ctx) master.gain.value = m ? 0 : 0.8;
  if (m) window.speechSynthesis?.cancel();
}

/** Записи скачиваются сразу, а не после касания: иначе первая фраза не успеет. Второй язык — только когда его выберут. */
const files = new Map<string, Promise<ArrayBuffer>>();
function download() {
  for (const [path, url] of Object.entries(urls)) {
    const name = path.slice('./audio/'.length, -'.mp3'.length);
    if (files.has(name) || (name.startsWith('voice-') && name.startsWith('voice-kk-') !== (lang === 'kk'))) continue;
    const file = fetch(url).then(r => r.arrayBuffer());
    files.set(name, file);
    if (ctx) decode(name, file);
    else file.catch(() => { /* сообщит decode */ });
  }
}
download();

/** Записи сделаны с разной громкостью и тишиной в начале: выравниваем при загрузке. */
const levels = new Map<AudioBuffer, { gain: number; from: number }>();
function measure(b: AudioBuffer, target: number) {
  const chans = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  const size = Math.round(b.sampleRate * 0.02), power: number[] = [];
  let peak = 0;
  for (let i = 0; i < b.length; i += size) {
    let sum = 0, n = 0;
    for (const c of chans) for (let k = i; k < Math.min(i + size, b.length); k++) {
      sum += c[k] * c[k]; n++;
      peak = Math.max(peak, Math.abs(c[k]));
    }
    power.push(sum / n);
  }
  const top = Math.max(...power);
  if (!top) return { gain: 1, from: 0 };
  const loud = power.filter(p => p > top * 0.03); // паузы не считаем
  const rms = Math.sqrt(loud.reduce((a, p) => a + p, 0) / loud.length);
  const first = power.findIndex(p => p > top * 0.001);
  return { gain: Math.min(target / rms, 1 / peak, 12), from: Math.max(0, first * 0.02 - 0.03) };
}

/** Вызывать из обработчика касания: иначе браузер не разрешит звук. */
export function unlock() {
  if (ctx) { if (ctx.state !== 'running') void ctx.resume(); return; }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.85;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.12;
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.5;
  musicBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const c = ctx;
  let rain = c.createBufferSource();
  const soft = c.createBiquadFilter();
  rain.buffer = noiseBuf;
  rain.loop = true;
  soft.type = 'bandpass'; soft.frequency.value = 1700; soft.Q.value = 0.4;
  rainBus = c.createGain();
  rainBus.gain.value = rainLevel * rainGain();
  rain.connect(soft).connect(rainBus).connect(master);
  rain.start();
  startRain = b => { // настоящий дождь вместо шума; играет по кругу
    rain.stop();
    rain = c.createBufferSource();
    rain.buffer = b;
    rain.loop = true;
    rain.connect(rainBus);
    rain.start();
    rainBus.gain.value = rainLevel * rainGain();
  };
  for (const [name, file] of files) decode(name, file);
  window.speechSynthesis?.getVoices();
  nextNote = c.currentTime + 1.5;
  setInterval(scheduleMusic, 100);
}
let startRain: (b: AudioBuffer) => void;
function decode(name: string, file: Promise<ArrayBuffer>) {
  file.then(b => ctx!.decodeAudioData(b)).then(b => {
    buffers.set(name, b);
    if (name.startsWith('music-')) syncMusic();
    else if (name === 'sfx-rain') startRain(b);
    else levels.set(b, measure(b, name.startsWith('voice-') ? 0.2 : 0.14));
  }).catch(e => console.warn('audio', name, e));
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { window.speechSynthesis?.cancel(); void ctx?.suspend(); } else void ctx?.resume();
});

const rainGain = () => buffers.has('sfx-rain') ? 0.45 : 0.09;
/** Шум дождя, 0..1. */
export function setRain(k: number) {
  if (Math.abs(k - rainLevel) < 0.01 && k !== 0) return;
  rainLevel = k;
  if (ctx) rainBus.gain.value = k * rainGain();
}

function playBuffer(name: string) {
  const b = buffers.get(name);
  if (!ctx || !b) return;
  const { gain, from } = levels.get(b)!;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = b;
  g.gain.value = gain;
  s.connect(g).connect(master);
  s.start(0, from);
  return s;
}

// ---------- Голос ----------
export function say(id: VoiceId, delay = 0) {
  clearTimeout(voiceTimer);
  voiceTimer = window.setTimeout(() => {
    try { voiceSrc?.stop(); } catch { /* уже закончился */ }
    window.speechSynthesis?.cancel();
    if (muted || document.hidden) return;
    const name = voiceKey(id);
    if (urlOf(name)) {
      voiceSrc = playBuffer(name);
      if (voiceSrc?.buffer) duckMusic(voiceSrc.buffer.duration + 0.15);
      return;
    }
    const synth = window.speechSynthesis;
    if (!synth) return;
    const all = synth.getVoices();
    const prefix = lang === 'kk' ? 'kk' : 'ru';
    const v = all.find(x => x.lang.toLowerCase().startsWith(prefix));
    if (all.length && !v) return; // чужой голос прочитает текст неразборчиво
    const u = new SpeechSynthesisUtterance(lineOf(id));
    u.lang = lang === 'kk' ? 'kk-KZ' : 'ru-RU';
    if (v) u.voice = v;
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

/** Рычание: низкий тон с дрожью и шумом */
function growl(f: number, dur: number, rate: number, top = 700, at = 0) {
  tone({ at, dur, type: 'sawtooth', vol: 0.55, freq: [[0, f * 0.8], [0.3, f * 1.25], [1, f * 0.7]], filter: ['lowpass', top, top * 0.5, 3], tremolo: rate });
  noise(at, dur, 0.18, ['bandpass', top, top * 0.5, 1]);
  return dur;
}
/** Голос с одной «формантой» */
const voice = (at: number, dur: number, freq: Tone['freq'], formant: number, vol: number, vibrato?: [number, number]) =>
  tone({ at, dur, type: 'sawtooth', vol, freq, filter: ['bandpass', formant, formant * 0.85, 1.8], vibrato });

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
  bear: () => growl(95, 1.1, 24),
  polarbear: () => growl(78, 1.3, 20),
  lion: () => growl(120, 1.5, 30, 1100),
  walrus() { for (const at of [0, 0.4]) growl(140, 0.32, 34, 700, at); return 0.75; },
  fox() { for (const at of [0, 0.28, 0.5]) voice(at, 0.15, [[0, 700], [0.3, 1050], [1, 620]], 1500, 0.45); return 0.7; },
  hare() { for (let i = 0; i < 5; i++) noise(i * 0.13, 0.07, 0.4, ['bandpass', 2600, 1800, 2]); tone({ at: 0.75, dur: 0.16, vol: 0.25, freq: [[0, 1250], [0.5, 1650], [1, 1400]] }); return 0.95; },
  hedgehog() { for (const at of [0, 0.2, 0.4, 0.75, 0.95]) noise(at, 0.14, 0.5, ['bandpass', 900, 2100, 3]); return 1.15; },
  owl() { for (const [at, dur] of [[0, 0.3], [0.45, 0.65]]) tone({ at, dur, vol: 0.45, freq: [[0, 340], [0.3, 400], [1, 330]], vibrato: [6, 5] }); return 1.15; },
  elephant() { voice(0, 1.1, [[0, 330], [0.2, 640], [0.6, 760], [1, 420]], 1500, 0.5, [28, 35]); return 1.1; },
  monkey() { for (const [at, f] of [[0, 420], [0.2, 480], [0.4, 700], [0.58, 820], [0.76, 700]]) voice(at, 0.14, [[0, f], [0.5, f * 1.35], [1, f]], f * 2, 0.45); return 0.95; },
  parrot() { for (const at of [0, 0.42]) voice(at, 0.32, [[0, 900], [0.3, 1500], [1, 800]], 2300, 0.45, [45, 130]); return 0.8; },
  frog() { for (const at of [0, 0.5]) tone({ at, dur: 0.36, type: 'sawtooth', vol: 0.55, freq: [[0, 170], [0.5, 210], [1, 290]], filter: ['bandpass', 600, 1300, 3], tremolo: 32 }); return 0.9; },
  penguin() { for (const [at, dur] of [[0, 0.22], [0.3, 0.5]]) voice(at, dur, [[0, 300], [0.4, 420], [1, 340]], 1000, 0.5, [18, 25]); return 0.85; },
  wolf() { tone({ dur: 1.7, type: 'triangle', vol: 0.5, freq: [[0, 260], [0.3, 520], [0.7, 540], [1, 330]], vibrato: [5, 7] }); return 1.7; },
  reindeer() { growl(170, 0.35, 30, 800); for (let i = 0; i < 7; i++) tone({ at: 0.4 + i * 0.11, dur: 0.14, type: 'triangle', vol: 0.14, freq: [[0, i % 2 ? 2350 : 2790]] }); return 1.25; },
  dolphin() { for (let i = 0; i < 9; i++) noise(i * 0.045, 0.025, 0.5, ['bandpass', 3200, 2800, 4]); tone({ at: 0.45, dur: 0.6, vol: 0.28, freq: [[0, 1100], [0.4, 2300], [0.7, 1700], [1, 2500]] }); return 1.05; },
  whale() { tone({ dur: 1.9, vol: 0.5, freq: [[0, 190], [0.35, 420], [0.6, 300], [1, 150]], vibrato: [4, 9] }); tone({ dur: 1.9, type: 'triangle', vol: 0.12, freq: [[0, 380], [0.35, 840], [0.6, 600], [1, 300]] }); return 1.9; },
  octopus() { for (let i = 0; i < 8; i++) tone({ at: i * 0.12 + (i % 3) * 0.02, dur: 0.1, vol: 0.35, freq: [[0, 260 + (i * 97) % 240], [1, 700 + (i * 131) % 400]] }); return 1.05; },
  crab() { for (const at of [0, 0.13, 0.4, 0.53, 0.66]) { noise(at, 0.035, 0.7, ['bandpass', 2100, 1500, 5]); tone({ at, dur: 0.04, type: 'square', vol: 0.12, freq: [[0, 900], [1, 500]] }); } return 0.8; },
  seagull() { for (const at of [0, 0.42, 0.72]) voice(at, at ? 0.24 : 0.36, [[0, 900], [0.25, 1450], [1, 820]], 2000, 0.42, [12, 30]); return 1.05; },
};

/** Голос животного. Возвращает длительность, чтобы диктор не говорил поверх. */
export function animalSound(id: AnimalId) {
  if (!ctx) return 0;
  const s = playBuffer(`sfx-${id}`);
  if (s?.buffer) {
    const d = s.buffer.duration - levels.get(s.buffer)!.from;
    duckMusic(d + 0.1);
    return d;
  }
  return synthAnimal[id]();
}
export function whistle() {
  if (playBuffer('sfx-whistle')) return;
  for (const [at, dur] of [[0, 0.25], [0.35, 0.65]] as const)
    for (const f of [440, 554, 659]) tone({ at, dur, type: 'triangle', vol: 0.16, freq: [[0, f * 0.94], [0.2, f], [1, f * 0.97]] });
}
export const chug = (loud: number) => noise(0, 0.13, 0.1 * loud, ['bandpass', 500, 250, 1]);
export function pop() {
  if (playBuffer('sfx-pop')) return;
  tone({ dur: 0.14, vol: 0.35, freq: [[0, 300], [1, 900]] });
  noise(0, 0.25, 0.15, ['highpass', 2500, 5000]);
}
export const boing = () => playBuffer('sfx-boing') ? undefined : tone({ dur: 0.3, vol: 0.25, freq: [[0, 220], [0.4, 440], [1, 330]], vibrato: [14, 25] });
export function fanfare() {
  if (playBuffer('sfx-fanfare')) return;
  [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
    tone({ at: i * 0.14, dur: i === 5 ? 0.7 : 0.16, type: 'triangle', vol: 0.3, freq: [[0, f]] }));
}

// ---------- Музыка: простая собственная мелодия ----------
const N: Record<string, number> = { c: 262, d: 294, e: 330, f: 349, g: 392, a: 440, b: 494, C: 523 };
const TUNES = {
  road: { melody: 'c-e-g-e-f-a-g---e-g-C-g-a-f-e---d-f-a-f-e-g-C---b-a-g-f-e-d-c---', bass: 'cccccccgccccffccddggccccggggcccc' },
  // Jingle Bells, 1857 год, общественное достояние
  winter: {
    melody: 'e-e-e---e-e-e---e-g-c--de-------f-f-f--ff-e-e-eee-d-d-e-d---g---e-e-e---e-e-e---e-g-c--de-------f-f-f--ff-e-e-eeg-g-f-d-c-------',
    bass: 'ccccccccccccccccffffccccddddggggccccccccccccccccffffccccggggcccc',
  },
};
let tune = TUNES.road;
let winterMusic = false;
let musicSrc: AudioBufferSourceNode | undefined;
let musicName = '';
let duckTimer = 0;
const MUSIC_VOL = 0.2;
const DUCK_VOL = 0.05;

function syncMusic() {
  if (!ctx) return;
  const want = winterMusic ? 'music-winter' : 'music-road';
  const b = buffers.get(want);
  if (b) {
    if (musicSrc && musicName === want) return;
    try { musicSrc?.stop(); } catch { /* уже остановлен */ }
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.connect(musicBus);
    s.start();
    musicSrc = s;
    musicName = want;
    musicBus.gain.setTargetAtTime(duckTimer ? DUCK_VOL : MUSIC_VOL, ctx.currentTime, 0.15);
  } else {
    if (musicSrc) {
      try { musicSrc.stop(); } catch { /* уже остановлен */ }
      musicSrc = undefined;
      musicName = '';
    }
    musicBus.gain.setTargetAtTime(0.5, ctx.currentTime, 0.15);
  }
}

function duckMusic(seconds: number) {
  if (!ctx || !musicSrc) return;
  musicBus.gain.setTargetAtTime(DUCK_VOL, ctx.currentTime, 0.08);
  clearTimeout(duckTimer);
  duckTimer = window.setTimeout(() => {
    duckTimer = 0;
    if (ctx && musicSrc) musicBus.gain.setTargetAtTime(MUSIC_VOL, ctx.currentTime, 0.25);
  }, seconds * 1000);
}

export function setWinterMusic(on: boolean) {
  winterMusic = on;
  const t = on ? TUNES.winter : TUNES.road;
  if (t !== tune) { tune = t; step = 0; }
  syncMusic();
}
/** Дед Мороз: «хо-хо-хо» */
export function hoho() {
  if (urlOf(voiceKey('santa'))) return 0; // в записи Дед Мороз смеётся сам
  for (const at of [0, 0.32, 0.64]) voice(at, 0.24, [[0, 170], [0.3, 190], [1, 130]], 520, 0.6);
  return 0.95;
}
export const firework = () => { if (playBuffer('sfx-firework')) return; noise(0, 0.5, 0.16, ['lowpass', 900, 150]); noise(0.12, 0.6, 0.05, ['highpass', 4000, 6000]); };
let nextNote = 0, step = 0, key = 1;
/** У каждого маршрута своя высота мелодии. */
export const setMusicKey = (k: number) => { key = k; };
function scheduleMusic() {
  if (!ctx || ctx.state !== 'running' || musicSrc) return;
  if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
  while (nextNote < ctx.currentTime + 0.25) {
    const at = nextNote - ctx.currentTime, { melody, bass } = tune, m = melody[step % melody.length];
    if (m !== '-') tone({ at, dur: 0.24, type: 'triangle', vol: 0.13, freq: [[0, N[m] * key]], out: musicBus });
    if (tune === TUNES.winter && step % 2 === 0) tone({ at, dur: 0.07, type: 'triangle', vol: step % 4 ? 0.02 : 0.035, freq: [[0, 3100]], out: musicBus }); // бубенцы
    if (step % 2 === 0) {
      const root = (N[bass[(step / 2) % bass.length]] / 2) * key;
      tone({ at, dur: 0.16, vol: 0.16, freq: [[0, step % 4 ? root * 1.5 : root]], out: musicBus });
    }
    nextNote += 0.17;
    step++;
  }
}
