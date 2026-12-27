import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const cssPath = path.join(root, 'src/styles/skyquest/head.css');
const output = path.join(root, 'public/skyquest/fonts');
await mkdir(output, { recursive: true });
let css = await readFile(cssPath, 'utf8');
const urls = [...new Set([...css.matchAll(/https:\/\/[^)"']+\.(?:woff2|woff)/g)].map((match) => match[0]))];
const manifest = [];
for (const sourceUrl of urls) {
  const filename = path.basename(new URL(sourceUrl).pathname);
  const target = path.join(output, filename);
  const localPath = `/skyquest/fonts/${filename}`;
  try {
    if (!(await access(target).then(() => true).catch(() => false))) {
      const response = await fetch(sourceUrl, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
      await writeFile(target, Buffer.from(await response.arrayBuffer()));
    }
    css = css.replaceAll(sourceUrl, localPath);
    manifest.push({ sourceUrl, localPath, status: 'downloaded', error: null });
  } catch (error) {
    manifest.push({ sourceUrl, localPath: null, status: 'missing', error: String(error) });
  }
}
await writeFile(cssPath, css);
await writeFile(path.join(root, 'data/audit/fonts.json'), JSON.stringify(manifest, null, 2));
console.log(`Localized ${manifest.filter((item) => item.status === 'downloaded').length}/${manifest.length} font files.`);
