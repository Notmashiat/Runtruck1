// Marks round the steps of the landing page's start (performance.measure): they show in the browser's
// performance panel, by name, and the load tests read them. Each costs next to nothing, so they are always on.
export function phase<T>(name: string, run: () => T): T {
  const from = performance.now();
  try {
    return run();
  } finally {
    measured(name, from);
  }
}

// A step that began at `from` (performance.now()) and ends now.
export function measured(name: string, from: number) {
  try {
    performance.measure(name, { start: from, end: performance.now() });
  } catch {
    // (An old browser without measure's options: the step is not marked.)
  }
}

// A moment (performance.mark).
export function moment(name: string) {
  try {
    performance.mark(name);
  } catch {
    // (As above.)
  }
}
