// Makes the signed clips of the sample survey with Sign-Speak's avatar, from the exact texts in
// shared/sample.ts, and saves them in public/asl/ with a manifest that says how each was made.
//   npm run samples            makes only the missing clips
//   npm run samples -- --force makes all of them again
// The studio clips arrive at 30 Mbit/s in a format many phones can't play, so ffmpeg compresses them.
// Put its path in FFMPEG if it isn't on the path.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { signedText } from '../shared/rules.js';
import { SAMPLE, SAMPLE_ANSWERS, SAMPLE_REPLY } from '../shared/sample.js';
import { AVATAR, AVATAR_MODEL } from '../server/signspeak.js';
import { generateToFile } from './lib.js';

const force = process.argv.includes('--force');
const dir = join(process.cwd(), 'public');
mkdirSync(join(dir, 'asl'), { recursive: true });
const manifestPath = join(dir, 'asl', 'manifest.json');
const manifest: Record<string, unknown> = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

const jobs: { file: string; text: string }[] = [];
if (SAMPLE.welcome?.file) jobs.push({ file: SAMPLE.welcome.file, text: SAMPLE.intro });
for (const q of SAMPLE.questions) if (q.asl?.file) jobs.push({ file: q.asl.file, text: signedText(q) });
for (const a of Object.values(SAMPLE_ANSWERS)) jobs.push({ file: a.file, text: a.text });
jobs.push({ file: SAMPLE_REPLY.asl.file, text: SAMPLE_REPLY.text });

async function make(job: { file: string; text: string }): Promise<void> {
  const path = join(dir, job.file);
  if (existsSync(path) && !force) {
    console.log('kept', job.file);
    return;
  }
  const t0 = Date.now();
  const { generation, bytes: raw } = await generateToFile(job.text, undefined, true);
  const big = `${path}.raw`;
  writeFileSync(big, raw);
  execFileSync(process.env.FFMPEG ?? 'ffmpeg', ['-v', 'error', '-y', '-i', big, '-an', '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path]);
  rmSync(big);
  const bytes = readFileSync(path);
  manifest[job.file] = {
    text: job.text,
    made_with: 'POST /v1/sign/generations',
    model: AVATAR_MODEL,
    avatar: AVATAR,
    background: 'original, compressed with ffmpeg',
    generation_id: generation.id,
    bytes: bytes.length,
    made_on: new Date().toISOString().slice(0, 10),
    seconds_to_make: Math.round((Date.now() - t0) / 100) / 10,
  };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  console.log('made', job.file, `${Math.round(bytes.length / 1024)} KB`, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
}
// The first clip goes alone, so that a missing credit or a wrong key stops everything at once. Then three at a time.
await make(jobs[0]);
const rest = jobs.slice(1);
await Promise.all([0, 1, 2].map(async () => {
  for (let job = rest.shift(); job; job = rest.shift()) await make(job);
}));
console.log('All sample clips are in public/asl/.');
