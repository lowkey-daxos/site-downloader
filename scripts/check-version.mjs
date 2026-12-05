// fails when the pushed tag does not match package.json, used by the release
// workflow so the userscript and the release always show the same version

import { readFile } from 'node:fs/promises';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const tag = process.env.GITHUB_REF_NAME || '';

if (tag !== `v${pkg.version}`) {
  console.error(`[release] tag "${tag}" does not match package.json version "${pkg.version}"`);
  process.exit(1);
}
console.log(`[release] tag ${tag} matches package.json`);
