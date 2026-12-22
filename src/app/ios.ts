/* The iPhone app (ios/App/App/Prime.swift): what only an app has. Used behind __IOS__ only, so none of it reaches the website. */
import { readJSON, writeJSON } from '@/core/storage';
import { saved } from './native';

type Bridge = { nativePromise<T>(plugin: string, method: string, options: object): Promise<T> };
/** Capacitor puts this on the window before the page loads. */
export const iphone = <T = void>(method: string, options: object = {}, plugin = 'Prime') =>
  (window as unknown as { Capacitor: Bridge }).Capacitor.nativePromise<T>(plugin, method, options);

export const setPhoneTheme = (theme: string) => void iphone('setTheme', { theme }).catch(() => {});
export const haptic = (kind: 'select' | 'success' | 'error') => void iphone('haptic', { kind }).catch(() => {});
export const shareFile = (name: string, text: string) => iphone('share', { name, text });

/** Follows the iPhone's text size, up to where the graphs and tables still fit: less on a narrow iPhone. */
async function applyTextSize() {
  const { value } = await iphone<{ value: number }>('textScale');
  document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(Math.min(innerWidth < 390 ? 1.2 : 1.3, Math.max(0.9, value)) * 100)}%`);
}

/* ---- new web code without a new install: every deploy of the website also puts this app's files next to it ---- */
const WEB = 'https://prime.jakubadam.com/ios';
const updater = <T = void>(method: string, options: object = {}) => iphone<T>(method, options, 'CapacitorUpdater');
/** The last version fetched, as "from>to", and its id until it was opened. The updater goes back to the last good version
    when a new one doesn't start, and because of `step` that one is not fetched again. */
type Fetched = { step: string; id?: string };
const fetched = () => readJSON<Fetched>(localStorage, 'prime.web');

let checking = false;
async function fetchWeb() {
  if (checking) return;
  checking = true;
  try {
    const { version, checksum } = await (await fetch(`${WEB}/latest.json`, { cache: 'no-store' })).json() as { version: string; checksum: string };
    const step = `${__APP_COMMIT__}>${version}`, last = fetched();
    if (version !== __APP_COMMIT__ && last?.step !== step) {
      const { id } = await updater<{ id: string }>('download', { url: `${WEB}/${version}.zip`, version, checksum });
      writeJSON(localStorage, 'prime.web', { step, id } satisfies Fetched);
      if (last?.id) await updater('delete', { id: last.id });
    }
  } catch { /* offline: next time */ }
  checking = false;
}

/** Opens fetched web code, which reloads the page. Only called when nothing can be half typed. */
async function openWeb() {
  const last = fetched();
  if (!last?.id || !last.step.startsWith(`${__APP_COMMIT__}>`)) return;
  writeJSON(localStorage, 'prime.web', { step: last.step } satisfies Fetched);
  await saved();
  await updater('set', { id: last.id }).catch(() => {});
}

/** Tells the updater to keep this web code, if the page still stands shortly after the saved data went into it.
    After a crash there is only the error screen, which has no #main. */
export const webReady = () => void setTimeout(() => {
  if (document.getElementById('main')) void updater('notifyAppReady').catch(() => {});
}, 1500);

export async function startIos() {
  await openWeb();
  document.documentElement.dataset.ios = '';
  document.addEventListener('click', e => {
    if ((e.target as Element).closest('[role=radio], [role=switch], [role=tab], nav a')) haptic('select');
  });
  // Return in a form puts the keyboard away.
  document.addEventListener('submit', () => (document.activeElement as HTMLElement | null)?.blur());
  const onVisible = () => { void applyTextSize().catch(() => {}); void fetchWeb(); };
  let left = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { left = Date.now(); return; }
    // iOS can keep Prime open for days, so a long time away also counts as a start, unless a form is open.
    const away = Date.now() - left > 30 * 60_000 && !document.querySelector('[role=dialog]') && !location.hash.startsWith('#/settings');
    void (away ? openWeb() : Promise.resolve()).then(onVisible);
  });
  onVisible();
}
