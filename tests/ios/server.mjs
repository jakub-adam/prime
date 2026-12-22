/* Stands in for GitHub and the website while the iPhone app is tested in the simulator (.github/workflows/ios.yml).
   /etc/hosts sends both names here, so the app talks to no real server and holds no real token.
   Usage: node tests/ios/server.mjs <key> <cert> <folder with the website> <log file> */
import { appendFileSync, readFileSync } from 'node:fs';
import https from 'node:https';
import { basename, join } from 'node:path';
import { createServer } from 'vite';

const [key, cert, site, log] = process.argv.slice(2);
const vite = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' });
const { MockGitHub } = await vite.ssrLoadModule('/tests/mock-github.ts');
const { sampleData } = await vite.ssrLoadModule('/src/core/sample.ts');
const d = sampleData();
const gh = new MockGitHub({ 'food.json': d.food, 'training.json': d.training, 'body.json': d.body, 'activities.json': d.activities, 'health.json': d.health, 'settings.json': d.settings });
let offline = false;

https.createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (req, res) => {
  const host = req.headers.host, headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' };
  const switched = /^\/__test\/(offline|online)$/.exec(req.url);
  if (switched) { offline = switched[1] === 'offline'; res.end('ok'); return; }
  appendFileSync(log, `${host} ${req.method} ${req.url}\n`);
  if (host === 'prime.jakubadam.com') {
    try { res.writeHead(200, headers).end(readFileSync(join(site, basename(req.url)))); } catch { if (!res.headersSent) res.writeHead(404, headers); res.end(); }
    return;
  }
  if (host !== 'api.github.com') { res.writeHead(404).end(); return; }
  if (offline) { req.socket.destroy(); return; }
  if (req.method === 'OPTIONS') { res.writeHead(204, headers).end(); return; }
  let body = '';
  for await (const part of req) body += part;
  const r = gh.handle({ method: req.method, url: `https://${host}${req.url}`, body, auth: req.headers.authorization ?? null });
  res.writeHead(r.status, { ...headers, 'content-type': 'application/json' }).end(JSON.stringify(r.body));
}).listen(443, () => console.log('ready'));
