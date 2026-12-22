/* Puts the iPhone app's web files on the website: dist/ios/<commit>.zip and latest.json, which the app checks when it opens.
   Runs after both builds (deploy.yml). */
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';

const [from = 'dist-ios', to = 'dist/ios'] = process.argv.slice(2);
const version = process.env.GITHUB_SHA.slice(0, 7);
const files = {};
for (const e of readdirSync(from, { recursive: true, withFileTypes: true })) {
  if (e.isFile()) files[join(e.parentPath, e.name).slice(from.length + 1).replaceAll('\\', '/')] = readFileSync(join(e.parentPath, e.name));
}
const zip = zipSync(files);
mkdirSync(to, { recursive: true });
writeFileSync(join(to, `${version}.zip`), zip);
writeFileSync(join(to, 'latest.json'), JSON.stringify({ version, checksum: createHash('sha256').update(zip).digest('hex') }));
console.log(`${version}: ${Object.keys(files).length} files, ${Math.round(zip.length / 1024)} kB`);
