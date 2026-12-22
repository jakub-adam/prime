/* The Windows app (src-tauri): storage outside the browser, and what only a program has.
   Everything here sits behind __DESKTOP__, so none of it reaches the website. */
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { toast } from 'sonner';
import { KEYS, type KV } from '@/core/storage';

const values = new Map<string, string>();
let saving: Promise<unknown> = Promise.resolve();
/** Nothing is written until everything was read, so unsaved edits on disk are never replaced by an empty start. */
let loaded = false;

function save(key: string, value: string | null) {
  if (!loaded) return;
  // One after the other, so an older value never lands on top of a newer one.
  saving = saving.then(() => invoke('save', { key, value })).catch(e => toast.error(`Could not save on this PC: ${e}`, { id: 'save-error' }));
}

/** Reads from memory, writes through to disk. The theme stays in localStorage, where index.html reads it before the first paint. */
export const desktopKV: KV = {
  getItem: k => (k === KEYS.theme ? localStorage.getItem(k) : values.get(k) ?? null),
  setItem(k, v) {
    if (k === KEYS.theme) { localStorage.setItem(k, v); return; }
    if (values.get(k) === v) return;
    values.set(k, v);
    save(k, v);
  },
  removeItem(k) {
    if (k === KEYS.theme) { localStorage.removeItem(k); return; }
    if (values.delete(k)) save(k, null);
  },
};

/** Everything saved on this PC, read into memory. Has to finish before engine.load(). */
export async function loadDesktop() {
  for (const [k, v] of Object.entries(await invoke<Record<string, string>>('load'))) values.set(k, v);
  loaded = true;
}

export const setWindowTheme = (theme: string) => void invoke('set_theme', { theme }).catch(() => {});
export const getStartup = () => invoke<[on: boolean, hidden: boolean]>('startup');
export const setStartup = (on: boolean) => invoke('set_startup', { on });
export const setStartHidden = (on: boolean) => invoke('set_start_hidden', { on });

async function checkUpdate() {
  const version = await invoke<string | null>('check_update').catch(() => null); // offline: next time
  if (!version) return;
  toast(`Prime ${version} is ready`, {
    id: 'update', duration: Infinity, description: 'It installs when you close the window.',
    action: { label: 'Restart now', onClick: () => void saving.then(() => invoke('install_update')).catch(e => toast.error(`The update did not start: ${e}`)) },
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
