/* The Windows app (src-tauri): what only a program has.
   Everything here sits behind __DESKTOP__, so none of it reaches the website. */
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { toast } from 'sonner';
import { saved } from './native';

export const setWindowTheme = (theme: string) => void invoke('set_theme', { theme }).catch(() => {});
export const getStartup = () => invoke<[on: boolean, hidden: boolean]>('startup');
export const setStartup = (on: boolean) => invoke('set_startup', { on });
export const setStartHidden = (on: boolean) => invoke('set_start_hidden', { on });

async function checkUpdate() {
  const version = await invoke<string | null>('check_update').catch(() => null); // offline: next time
  if (!version) return;
  toast(`Prime ${version} is ready`, {
    id: 'update', duration: Infinity, description: 'It installs when you close the window.',
    action: { label: 'Restart now', onClick: () => void saved().then(() => invoke('install_update')).catch(e => toast.error(`The update did not start: ${e}`)) },
  });
}

/** Refreshes when the window gets focus and every 15 minutes, looks for updates, and drops what only a browser does. */
export function startDesktop(refresh: () => void) {
  document.documentElement.dataset.desktop = '';
  window.addEventListener('contextmenu', e => e.preventDefault());
  void getCurrentWindow().onFocusChanged(e => { if (e.payload) refresh(); });
  setInterval(() => { refresh(); void checkUpdate(); }, 15 * 60_000);
  void checkUpdate();
}
