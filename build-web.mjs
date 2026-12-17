import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'web-public');
await mkdir(output, { recursive: true });
for (const file of ['index.html', 'recall-config.js', 'recall-cloud.js', 'privacy.html', 'terms.html', 'PUBLISHING.md', 'syllivio-icon.svg']) {
  await copyFile(resolve(root, file), resolve(output, file));
}
console.log('Public website files copied to web-public.');
