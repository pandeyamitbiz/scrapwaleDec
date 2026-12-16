// The design tokens live in ../assets/design-tokens.css (shared with the Admin CRM). Copy them in before dev and build.
import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const from = resolve(root, '../assets/design-tokens.css');
const to = resolve(root, 'src/styles/design-tokens.css');
mkdirSync(dirname(to), { recursive: true });
if (existsSync(from)) { copyFileSync(from, to); console.log('tokens synced'); }
else if (existsSync(to)) console.log('assets/design-tokens.css not found, using the copy already in src/styles');
else { console.error('design tokens not found'); process.exit(1); }
