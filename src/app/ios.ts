/* The iPhone app (ios/App/App/Prime.swift): what only an app has. Used behind __IOS__ only, so none of it reaches the website. */
type Bridge = { nativePromise<T>(plugin: string, method: string, options: object): Promise<T> };
/** Capacitor puts this on the window before the page loads. */
export const iphone = <T = void>(method: string, options: object = {}, plugin = 'Prime') =>
  (window as unknown as { Capacitor: Bridge }).Capacitor.nativePromise<T>(plugin, method, options);

export const setPhoneTheme = (theme: string) => void iphone('setTheme', { theme }).catch(() => {});
export const haptic = (kind: 'select' | 'success' | 'error') => void iphone('haptic', { kind }).catch(() => {});
export const shareFile = (name: string, text: string) => iphone('share', { name, text });

/** Follows the iPhone's text size, up to where the graphs and tables still fit. */
async function applyTextSize() {
  const { value } = await iphone<{ value: number }>('textScale');
  document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(Math.min(1.3, Math.max(0.9, value)) * 100)}%`);
}

/* ---- new web code without a new install: every deploy of the website also puts this app's files next to it ---- */
const WEB = 'https://prime.jakubadam.com/ios';
let checking = false;
async function checkWeb() {
  if (checking) return;
  checking = true;
  try {
    const { version, checksum } = await (await fetch(`${WEB}/latest.json`, { cache: 'no-store' })).json() as { version: string; checksum: string };
    // The updater goes back to the last good version when a new one doesn't start; don't fetch that one again.
    const step = `${__APP_COMMIT__}>${version}`;
    if (version !== __APP_COMMIT__ && localStorage.getItem('prime.web') !== step) {
      const { id } = await iphone<{ id: string }>('download', { url: `${WEB}/${version}.zip`, version, checksum }, 'CapacitorUpdater');
      await iphone('next', { id }, 'CapacitorUpdater'); // opens the next time Prime goes to the background or starts
      localStorage.setItem('prime.web', step);
    }
  } catch { /* offline: next time */ }
  checking = false;
}

/** The new web code works, so the updater keeps it. */
export const webReady = () => void iphone('notifyAppReady', {}, 'CapacitorUpdater').catch(() => {});

export function startIos() {
  document.documentElement.dataset.ios = '';
  document.addEventListener('click', e => {
    if ((e.target as Element).closest('[role=radio], [role=switch], [role=tab], nav a')) haptic('select');
  });
  const onVisible = () => { void applyTextSize().catch(() => {}); void checkWeb(); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onVisible(); });
  onVisible();
}
