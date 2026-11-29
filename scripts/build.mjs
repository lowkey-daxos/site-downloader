// builds dist/site-downloader.user.js from src/ and puts the metadata on top.
// run with --watch to rebuild on every change.

import { mkdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

import { header } from '../src/meta.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outfile = path.join(root, 'dist', 'site-downloader.user.js');

const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const banner = header.replaceAll('__VERSION__', pkg.version);

// one iife, css inlined as text, metadata above it
const options = {
  entryPoints: [path.join(root, 'src', 'main.js')],
  outfile,
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  charset: 'utf8',
  legalComments: 'none',
  loader: { '.css': 'text' },
  // the original script ran in strict mode, iife output is sloppy by default
  banner: { js: `${banner}\n'use strict';` },
  logLevel: 'info',
};

await mkdir(path.dirname(outfile), { recursive: true });

async function report() {
  const { size } = await stat(outfile);
  console.log(`[build] ${path.relative(root, outfile)} (${(size / 1024).toFixed(1)} kB)`);
}

if (process.argv.includes('--watch')) {
  const context = await esbuild.context(options);
  await context.watch();
  console.log('[build] watching for changes…');
} else {
  await esbuild.build(options);
  await report();
}
