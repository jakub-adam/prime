import '@fontsource-variable/geist';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { toast } from 'sonner';
import { applyTheme, engine, followLive } from './app/store';
import { router } from './app/router';
import { loadDesktop, startDesktop } from './app/desktop';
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
  if (__DESKTOP__) engine.retryPending();
  engine.onVisible();
  followLive();
};
if (__DESKTOP__) {
  void loadDesktop()
    .catch(e => toast.error(`Could not read what is saved on this PC, so nothing is saved now. Quit Prime in the tray and open it again. ${e}`, { duration: Infinity }))
    .then(() => engine.load()).then(() => { followLive(); startDesktop(refresh); });
} else {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
  void engine.load().then(followLive);
}

/* A home-screen app resumed from the background never navigates, so the browser never re-checks sw.js.
   Check for a new version whenever the app comes back to the foreground, and hourly; autoUpdate then reloads. */
if (import.meta.env.PROD && !__DESKTOP__) {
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
