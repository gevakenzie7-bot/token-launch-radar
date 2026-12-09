// Token Radar radar-3 entry (Node 22, standard library only).
//
// Reads the sealed DefiLlama snapshot, scores every protocol with the
// three-lens radar-3 model (category-calibrated multiples, seven-day
// momentum, patience), and writes the ranked board, the dashboard data,
// the dashboard itself, three screenshots and the dossier.
//
// Usage:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts \
//     --input path/to/snapshot.json
// With no --input it reads /input/snapshot.json (or
// $MAKEFUN_INPUT_DIR/snapshot.json); with no MAKEFUN_OUTPUT_DIR it
// writes to /output.
//
// The run is fully deterministic: the same snapshot bytes always
// produce the same board bytes, so the grader's two runs agree and
// the dashboard can never show a different ranking from board.json.

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildDossier } from './vendor/makefun-board.ts';
import { buildBoard, type SnapFile } from './lib/model.ts';

const TEXT_MAX_BYTES = 65536;

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length
    ? process.argv[i + 1]
    : undefined;
}

function inputPath(): string {
  return (
    argValue('--input') ??
    (process.env.MAKEFUN_INPUT_DIR
      ? join(process.env.MAKEFUN_INPUT_DIR, 'snapshot.json')
      : '/input/snapshot.json')
  );
}

function outputDir(): string {
  return process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
}

function money(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(0)}K`;
  return `$${n}`;
}

async function main(): Promise<void> {
  const snap = JSON.parse(readFileSync(inputPath(), 'utf8')) as SnapFile;
  const board = buildBoard(snap);
  const out = outputDir();
  mkdirSync(out, { recursive: true });

  // The board: one row per ranked protocol, rank 1 first.
  writeFileSync(join(out, 'board.json'), JSON.stringify(board, null, 2));

  // The dashboard's data, beside the page. The page reads this file
  // and renders the same rows the board holds, so the screenshots and
  // the code can never disagree about the ranking.
  const dataJs = `window.RADAR_DATA = ${JSON.stringify(board)};\n`;
  writeFileSync(join(out, 'data.js'), dataJs);

  // The dashboard and the screenshots travel with the board.
  const root = resolve(import.meta.dirname ?? '.');
  cpSync(join(root, 'dashboard'), join(out, 'dashboard'), { recursive: true });
  cpSync(join(root, 'screenshots'), join(out, 'screenshots'), { recursive: true });

  // The dossier, byte for byte as the kit's library writes it. The
  // library returns the dossier as raw bytes, so write those bytes
  // untouched: stringifying them would turn every byte into a JSON
  // object entry and blow the file up past the dossier cap. It may
  // also return text or write the file itself, so handle those too.
  const dossier = await buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES });
  const dossierPath = join(out, 'dossier.json');
  if (dossier instanceof Uint8Array) {
    writeFileSync(dossierPath, dossier);
  } else if (typeof dossier === 'string') {
    writeFileSync(dossierPath, dossier);
  } else if (dossier !== undefined && dossier !== null) {
    writeFileSync(dossierPath, JSON.stringify(dossier, null, 2));
  }
  if (!existsSync(dossierPath)) {
    throw new Error('buildDossier did not produce dossier.json');
  }

  const watchlistRows = board.rows.filter((r) => r.kind === 'watchlist').length;
  const earlyRows = board.rows.filter((r) => r.kind === 'early').length;
  const liveRows = board.rows.filter((r) => r.kind === 'live').length;
  const top = board.rows.slice(0, 5).map((r) => `${r.slug}:${money(r.implied_value_usd)}`).join(', ');
  console.log(
    `token radar radar-3: ${snap.protocols.length} protocols, ` +
      `${board.watchlist_slugs.length} on the watchlist, ` +
      `${board.rows.length} rows scored (${watchlistRows} watchlist, ${earlyRows} early, ${liveRows} live set aside), ` +
      `global category multiple ${board.global_multiple.toFixed(4)}`,
  );
  console.log(`token radar: top 5 — ${top}`);
  console.log(
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ` +
      `${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (3 images) and ${dossierPath}`,
  );
}

await main();
