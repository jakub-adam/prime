/* The installed Windows app, driven for real: run by .github/workflows/windows.yml after the installer.
   DESKTOP is the path to prime.exe. Demo and invented data only; it changes this user's startup entry and
   saved token, so it is not for a PC that uses Prime. */
import { execFileSync, spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect, test, type Browser, type Page } from '@playwright/test';
import { MockGitHub } from '../mock-github';
import { fixtures, waitReady } from './harness';

const EXE = process.env.DESKTOP!;
const STORE = join(process.env.LOCALAPPDATA ?? '', 'com.jakubadam.prime', 'store');
const PORT = 9333; // opened by desktop-setup.ps1
const gh = new MockGitHub(fixtures());
let browser: Browser | undefined;
let offline = false;

/** $h is Prime's own window, also while it is hidden */
const win = `Add-Type -Name W -Namespace U -MemberDefinition '[DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c,string t); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h,int m,int w,int l); [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int t,bool r); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h,int[] r);'; $h=[U.W]::FindWindow([NullString]::Value,'Prime'); `;
const ps = (cmd: string) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).trim();
const run = (args: string[] = []) => spawn(EXE, args, { detached: true, stdio: 'ignore' }).unref();
const copies = () => +ps('@(Get-Process prime -ErrorAction SilentlyContinue).Count');
const close = () => ps(`${win}[void][U.W]::PostMessage($h,0x10,0,0)`);
const visible = () => ps(`${win}[U.W]::IsWindowVisible($h)`) === 'True';
const kill = async () => {
  await browser?.close().catch(() => {});
  ps('Stop-Process -Name prime -Force -ErrorAction SilentlyContinue; exit 0');
  await expect.poll(copies).toBe(0);
};
const place = () => ps(`${win}$r=New-Object int[] 4; [void][U.W]::GetWindowRect($h,$r); $r -join ','`);
const screen = (name: string) => ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save((Join-Path (Get-Location) 'test-results/${name}.png'))`);

async function start(args: string[] = []): Promise<Page> {
  run(args);
  await expect.poll(() => fetch(`http://127.0.0.1:${PORT}/json/version`).then(r => r.ok, () => false), { timeout: 30_000 }).toBe(true);
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const context = browser.contexts()[0]!;
  await context.route('https://api.github.com/**', async route => {
    if (offline) return route.abort();
    const q = route.request();
    const r = gh.handle({ method: q.method(), url: q.url(), body: q.postData(), auth: q.headers()['authorization'] ?? null });
    await route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(r.body) });
  });
  await expect.poll(() => context.pages().length).toBeGreaterThan(0);
  const page = context.pages()[0]!;
  await page.waitForSelector('main#main h1');
  return page;
}
const go = async (page: Page, path: string) => { await page.evaluate(p => { location.hash = p; }, `#${path}`); await waitReady(page); };

test.describe.configure({ timeout: 120_000 });
test.beforeAll(kill);
test.afterEach(kill);

test('opens a dashboard window that behaves like a program', async () => {
  const page = await start();
  await expect.poll(visible).toBe(true);
  await expect(page.locator('main svg[role=img]')).toHaveCount(7);
  expect(await page.evaluate(() => ({
    worker: !!navigator.serviceWorker?.controller,
    menu: document.body.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    cursor: getComputedStyle(document.querySelector('main button')!).cursor,
  }))).toEqual({ worker: false, menu: false, cursor: 'default' });
  screen('window-today');
  // a second start hands over to the first
  run();
  await page.waitForTimeout(3000);
  expect(copies()).toBe(1);
});

test('closing keeps it in the tray, opening again shows it where it was', async () => {
  let page = await start();
  await expect.poll(visible).toBe(true);
  ps(`${win}[void][U.W]::MoveWindow($h,40,30,900,640,$true)`);
  const before = place();
  close();
  await expect.poll(visible).toBe(false);
  expect(copies()).toBe(1);
  run();
  await expect.poll(visible).toBe(true);
  close();
  await expect.poll(visible).toBe(false);
  await kill();
  page = await start();
  await expect.poll(visible).toBe(true);
  expect(place()).toBe(before);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
});

test('the token goes to Credential Manager, and an unsaved edit survives a crash', async () => {
  let page = await start();
  await go(page, '/settings');
  await page.getByLabel('GitHub user').fill(gh.owner);
  await page.getByLabel('Data repo').fill(gh.repo);
  await page.getByLabel('Access token').fill(gh.token);
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(page.getByText('Token saved on this device')).toBeVisible();
  expect(ps('cmdkey /list')).toContain('Prime');
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(gh.token);
  for (const f of readdirSync(STORE)) expect(readFileSync(join(STORE, f), 'utf8')).not.toContain(gh.token);

  offline = true;
  await page.getByRole('radio', { name: 'Build' }).click();
  await expect(page.getByText('Unsaved changes').locator('..')).toContainText('1');
  await kill();
  page = await start();
  await go(page, '/settings');
  await expect(page.getByRole('radio', { name: 'Build' })).toHaveAttribute('data-state', 'on');
  await expect(page.getByText('Unsaved changes').locator('..')).toContainText('1');

  // back online: opening the window from the tray sends it
  offline = false;
  close();
  await expect.poll(visible).toBe(false);
  run();
  await expect.poll(() => JSON.parse(gh.raw('settings.json')!).phase).toBe('build');
  // and shows what another writer changed meanwhile
  await expect(page.getByText('Unsaved changes').locator('..')).toContainText('0');
  close();
  await expect.poll(visible).toBe(false);
  gh.write('settings.json', JSON.stringify({ ...JSON.parse(gh.raw('settings.json')!), phase: 'hold' }));
  run();
  await expect(page.getByRole('radio', { name: 'Hold' })).toHaveAttribute('data-state', 'on');
  await page.getByRole('button', { name: 'Disconnect' }).click();
  await page.getByRole('button', { name: 'Disconnect' }).last().click();
  await expect.poll(() => ps('cmdkey /list')).not.toContain('Prime');
});

test('starts with Windows, and both switches last', async () => {
  // for this user; as administrator, which GitHub's machine is, for the whole PC
  const entry = () => ps(`'HKCU:','HKLM:' | ForEach-Object { (Get-ItemProperty "$_\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" -ErrorAction SilentlyContinue).Prime }; exit 0`);
  let page = await start();
  expect(entry()).toContain('--autostart');
  await go(page, '/settings');
  const pick = (name: string, value: string) => page.getByRole('radiogroup', { name }).getByRole('radio', { name: value }).click();
  await page.locator('#windows').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/window-settings.png' });
  await pick('Start hidden in the tray', 'On');
  await pick('Start with Windows', 'Off');
  await expect.poll(entry).toBe('');
  await kill();
  // at sign-in: hidden, but alive and loaded; opened by hand: shown
  page = await start(['--autostart']);
  expect(visible()).toBe(false);
  expect(entry()).toBe(''); // still off after a restart
  run();
  await expect.poll(visible).toBe(true);
  await go(page, '/settings');
  await pick('Start hidden in the tray', 'Off');
  await pick('Start with Windows', 'On');
  await expect.poll(entry).toContain('--autostart');
});

/* Needs a release older than the newest one: UPDATE_TO is the version it has to become. */
test('updates itself from GitHub Releases', async () => {
  test.skip(!process.env.UPDATE_TO);
  test.setTimeout(240_000);
  const version = () => ps(`(Get-Item '${EXE}').VersionInfo.ProductVersion`);
  expect(version()).not.toBe(process.env.UPDATE_TO);
  const page = await start();
  await expect(page.getByText(`Prime ${process.env.UPDATE_TO} is ready`)).toBeVisible({ timeout: 120_000 });
  close(); // it installs when the window closes, and comes back in the tray
  await expect.poll(version, { timeout: 90_000 }).toBe(process.env.UPDATE_TO);
  await expect.poll(copies, { timeout: 30_000 }).toBe(1);
  expect(visible()).toBe(false);
});
