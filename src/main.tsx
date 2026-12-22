import '@fontsource-variable/geist';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { toast } from 'sonner';
import { applyTheme, engine, followLive } from './app/store';
import { router } from './app/router';
import { startDesktop } from './app/desktop';
import { startIos, webReady } from './app/ios';
import { loadSaved } from './app/native';
import { registerSW } from 'virtual:pwa-register';

/* v1 links and the home-screen start_url use '#today'; the router uses '#/today'. */
function upgradeLegacyHash() {
  const m = /^#([a-z].*)$/.exec(location.hash);
  if (m) history.replaceState(null, '', `${location.pathname}${location.search}#/${m[1]}`);
}
upgradeLegacyHash();
window.addEventListener('hashchange', upgradeLegacyHash);

applyTheme();
window.addEventListener('online', () => engine.retryPending());
const refresh = () => {
  if (__APP__) engine.retryPending();
  engine.onVisible();
  followLive();
};
if (!__DESKTOP__) document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
if (__APP__) {
  void loadSaved()
    .catch(e => toast.error(`Could not read what is saved on this device, so nothing is saved now. ${__IOS__ ? 'Close Prime in the app switcher' : 'Quit Prime in the tray'} and open it again. ${(e as Error)?.message ?? e}`, { duration: Infinity }))
    .then(() => (__IOS__ ? startIos() : undefined))
    .then(() => { if (__IOS__) webReady(); return engine.load(); })
    .then(() => { followLive(); if (__DESKTOP__) startDesktop(refresh); });
} else {
  void engine.load().then(followLive);
}

/* A home-screen app resumed from the background never navigates, so the browser never re-checks sw.js.
   Check for a new version whenever the app comes back to the foreground, and hourly; autoUpdate then reloads. */
if (import.meta.env.PROD && !__APP__) {
  registerSW({
    immediate: true,
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (navigator.onLine) void reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      setInterval(check, 60 * 60 * 1000);
    },
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
