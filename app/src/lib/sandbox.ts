// The sandbox: the app run on demo data held in memory, for the live demo on
// the website (pages/marketing/live/). While it is on, every read and write
// that would reach this browser's saved data (localStorage, sessionStorage,
// the attached files in IndexedDB, the messages window's channel) goes to
// stores that exist only in this page's memory, start empty (so the app
// starts from its built-in demo records) and are thrown away when it ends.
// The visitor's own records, settings, session and files are never read or
// written meanwhile. Off (the app as always) unless the demo turns it on.
//
// The website's own keys ('runtruck-landing-…', the landing's day or night)
// and whether the ink runs when the theme changes ('runtruck-ink') are the
// visitor's choices about this browser, not app data: they always use the
// real storage.
//
// No imports: lib/account.ts reads this before anything else loads.

export class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(key: string) { return this.map.has(key) ? (this.map.get(key) as string) : null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(key: string) { this.map.delete(key); }
  setItem(key: string, value: string) { this.map.set(key, String(value)); }
}

interface Areas { local: Storage; session: Storage; files: Map<string, Blob> }
let areas: Areas | null = null;
// How many live demos have the sandbox open (the landing page can show two).
let holders = 0;
const listeners: (() => void)[] = [];

export const inSandbox = (): boolean => areas !== null;

// Where a key of the browser's localStorage is kept now.
export function localArea(key?: string): Storage {
  return areas && !(key && (key.startsWith('runtruck-landing-') || key === 'runtruck-ink')) ? areas.local : localStorage;
}

// And sessionStorage.
export function sessionArea(): Storage {
  return areas ? areas.session : sessionStorage;
}

// The sandbox's attached files (null outside it: they go to IndexedDB).
export function sandboxFiles(): Map<string, Blob> | null {
  return areas ? areas.files : null;
}

// Called (in the order they were added) when the sandbox opens or closes, so
// what was read from one kind of storage is read again from the other.
export function onSandboxChange(fn: () => void) {
  listeners.push(fn);
}

function changed() {
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // One store that cannot reload does not stop the others.
    }
  }
}

// Open the sandbox (counted: it closes when the last demo that opened it closes it).
export function enterSandbox() {
  holders += 1;
  if (areas) return;
  areas = { local: new MemoryStorage(), session: new MemoryStorage(), files: new Map() };
  changed();
}

export function leaveSandbox() {
  holders = Math.max(0, holders - 1);
  if (holders > 0 || !areas) return;
  areas = null;
  changed();
}
