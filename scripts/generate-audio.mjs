// Озвучка через ElevenLabs. Тексты лежат в src/voices.json, результат — в src/audio.
//   ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=... ELEVENLABS_SANTA_VOICE_ID=... npm run voices
// Голос Деда Мороза необязателен: без него фразу скажет рассказчица. Подробно: docs/voiceover.md
// Уже созданные файлы пропускаются; --force создаёт всё заново.
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../src/', import.meta.url);
const { ELEVENLABS_API_KEY: key, ELEVENLABS_VOICE_ID: voiceId, ELEVENLABS_SANTA_VOICE_ID: santaId } = process.env;
const model = process.env.ELEVENLABS_MODEL ?? 'eleven_multilingual_v2';
const force = process.argv.includes('--force');
if (!key || !voiceId) {
  console.error('Нужны переменные ELEVENLABS_API_KEY и ELEVENLABS_VOICE_ID');
  process.exit(1);
}

const { voice, sfx } = JSON.parse(await readFile(new URL('voices.json', root), 'utf8'));
await mkdir(new URL('audio/', root), { recursive: true });

async function make(name, path, body) {
  const file = new URL(`audio/${name}.mp3`, root);
  if (!force && await access(file).then(() => true, () => false)) return console.log(`= ${name}`);
  const res = await fetch(`https://api.elevenlabs.io/v1/${path}`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${name}: ${res.status} ${await res.text()}`);
  await writeFile(file, Buffer.from(await res.arrayBuffer()));
  console.log(`+ ${name}`);
}

for (const [id, text] of Object.entries(voice)) {
  await make(`voice-${id}`, `text-to-speech/${encodeURIComponent(id === 'santa' && santaId ? santaId : voiceId)}?output_format=mp3_44100_128`, { text, model_id: model });
}
for (const [id, { prompt, seconds }] of Object.entries(sfx)) {
  await make(`sfx-${id}`, 'sound-generation', { text: prompt, duration_seconds: seconds, prompt_influence: 0.5 });
}
