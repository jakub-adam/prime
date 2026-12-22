/* Storage of the installed apps (Windows and iPhone): outside the browser, read into memory at the start.
   Used behind __APP__ only, so none of it reaches the website. */
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { KEYS, type KV } from '@/core/storage';
import { iphone } from './ios';

const read = () => (__IOS__ ? iphone<Record<string, string>>('read') : invoke<Record<string, string>>('load'));
const write = (key: string, value: string | null) => (__IOS__ ? iphone('write', { key, value }) : invoke('save', { key, value }));

const values = new Map<string, string>();
let saving: Promise<unknown> = Promise.resolve();
/** Nothing is written until everything was read, so unsaved edits on disk are never replaced by an empty start. */
let loaded = false;

function save(key: string, value: string | null) {
  if (!loaded) return;
  // One after the other, so an older value never lands on top of a newer one.
  saving = saving.then(() => write(key, value)).catch(e => toast.error(`Could not save on this device: ${(e as Error)?.message ?? e}`, { id: 'save-error' }));
}
/** Resolves once everything so far is on disk. */
export const saved = () => saving;

/** Reads from memory, writes through to disk. The theme stays in localStorage, where index.html reads it before the first paint. */
export const appKV: KV = {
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

/** Everything saved on this device, read into memory. Has to finish before engine.load(). */
export async function loadSaved() {
  for (const [k, v] of Object.entries(await read())) values.set(k, v);
  loaded = true;
}
