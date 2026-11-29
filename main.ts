// Tidewarden's hand-in: copy the game and its screenshots to /output and write the dossier
// the judge reads, with make.fun's own dossier library. Node 22, standard library only.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader MAKEFUN_OUTPUT_DIR stands in for /output. The caps below are the
// competition's own: 4 screenshots of at most 256 KiB, a 160 KiB source text, 993 game files
// and 48 MiB of them.
import { cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, closeSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: GAME_PATH_MAX_BYTES,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

function listRefusals(): string[] {
  const found: string[] = [];
  const gameDir = join(out, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    found.push('dossier: game/ is missing or not a directory');
    return found;
  }
  let entries = 0;
  let bytes = 0;
  const stack = [''];
  while (stack.length) {
    const rel = stack.pop()!;
    const dir = rel === '' ? gameDir : join(gameDir, rel);
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      entries++;
      if (Buffer.byteLength(path) > GAME_PATH_MAX_BYTES) found.push(`dossier cap: game/${path} is a path over ${GAME_PATH_MAX_BYTES} bytes`);
      if (e.isDirectory()) stack.push(path);
      else if (e.isFile()) bytes += lstatSync(join(gameDir, path)).size;
      else found.push(`dossier: game/${path} is a symbolic link or special file`);
    }
  }
  if (entries > caps.game_max_files!) found.push(`dossier cap: game/ has ${entries} entries (max ${caps.game_max_files})`);
  if (bytes > caps.game_max_bytes!) found.push(`dossier cap: game/ is ${bytes} bytes (max ${caps.game_max_bytes})`);
  const index = join(gameDir, 'index.html');
  if (!existsSync(index)) found.push('dossier: game/index.html is missing');
  else if (lstatSync(index).size > INDEX_HTML_MAX_BYTES) found.push('dossier cap: game/index.html is too large');

  const shotsDir = join(out, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('dossier: screenshots/ is missing');
    return found;
  }
  const shots = readdirSync(shotsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (shots.length < 3) found.push(`dossier: screenshots/ holds ${shots.length} images (3 or 4 are expected)`);
  if (shots.length > Math.min(caps.screenshots!.max!, DOSSIER_MAX_IMAGES)) found.push(`dossier cap: screenshots/ holds ${shots.length} images`);
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of shots) {
    const file = join(shotsDir, name);
    const size = lstatSync(file).size;
    if (size > caps.screenshots!.max_bytes!) found.push(`dossier cap: screenshots/${name} is ${size} bytes`);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name} has a name the gate refuses`);
    const head = Buffer.alloc(8);
    const fd = openSync(file, 'r');
    try { readSync(fd, head, 0, 8, 0); } finally { closeSync(fd); }
    const jpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!head.equals(png) && !jpeg) found.push(`dossier: screenshots/${name} is neither PNG nor JPEG`);
  }
  return found;
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Tidewarden: wrote ${join(out, 'dossier.json')} (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const found = listRefusals();
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of found) console.error(`  ${line}`);
  process.exitCode = 1;
}
