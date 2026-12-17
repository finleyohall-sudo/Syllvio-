import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const appDirectory = resolve(scriptDirectory, '..');
const siteDirectory = resolve(appDirectory, '..');
const webDirectory = resolve(appDirectory, 'www');
let html = await readFile(resolve(siteDirectory, 'index.html'), 'utf8');
html = html.replace(
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">'
);
const cloudScript = '  <script src="./recall-cloud.js"></script>';
if (!html.includes(cloudScript)) throw new Error('Could not locate the Recall cloud script.');
html = html.replace(cloudScript, '  <script src="./native-billing.js"></script>\n' + cloudScript);
if (!html.includes('href="privacy.html"')) {
  html = html.replace('<div class="sidebar-bottom">',
    '<a class="nav-item" href="privacy.html" style="display:flex;text-decoration:none;margin:8px 7px 12px">Privacy information</a>\n        <div class="sidebar-bottom">');
}
html = html.replace('</style>', '@media (max-width:650px) { input,select,textarea { font-size:max(16px, 1rem) !important; } }\n  </style>');

await mkdir(webDirectory, { recursive: true });
await writeFile(resolve(webDirectory, 'index.html'), html, 'utf8');
for (const name of ['recall-config.js', 'recall-cloud.js', 'privacy.html', 'terms.html', 'PUBLISHING.md', 'syllivio-icon.svg']) {
  await copyFile(resolve(siteDirectory, name), resolve(webDirectory, name));
}
await copyFile(resolve(appDirectory, 'native-billing.js'), resolve(webDirectory, 'native-billing.js'));
await copyFile(resolve(siteDirectory, 'privacy.html'), resolve(appDirectory, 'privacy.html'));
console.log('Copied the current website and Apple billing bridge into the iOS bundle.');
