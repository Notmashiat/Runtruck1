// When a page has settled after it opens. A page that has just mounted a great deal (the landing page's
// miniature world is twenty thousand shapes) keeps the browser busy for a moment: laying out, painting, and
// drawing its first tiles. An animation that starts in that moment stutters, however light it is. So what
// opens the page waits for this: several frames on end that came on time (or, on a device that never manages
// that, a short while), and then a breath more.
type Heard = (now: number) => void;

const IN_A_ROW = 5;        // frames on time, one after another
const SETTLE = 120;        // and this long after them (ms)
const AT_MOST = 1600;      // however busy the page still is, no longer than this (ms)

let waiting: Heard[] | null = null;

// Calls `heard` once, with the frame's time, when the page has settled. Every caller that asks while one
// watch is going is told at the same moment, so what they start is in step. Returns a way to stop waiting.
export function onCalm(heard: Heard): () => void {
  if (typeof window === 'undefined') return () => {};
  if (waiting) waiting.push(heard);
  else {
    const mine = waiting = [heard];
    let began = 0, last = 0, quickest = Infinity, run = 0, calmAt = 0;
    const frame = (now: number) => {
      if (!began) began = now;
      else {
        const took = now - last;
        quickest = Math.min(quickest, took);
        // On time: within a fair margin of the screen's own beat (the quickest frame seen is that, or near it).
        run = took < Math.max(20, quickest * 1.8) ? run + 1 : 0;
        if (!calmAt && run >= IN_A_ROW) calmAt = now;
      }
      last = now;
      if ((calmAt && now - calmAt >= SETTLE) || now - began >= AT_MOST) {
        if (waiting === mine) waiting = null;
        mine.forEach((h) => h(now));
      } else window.requestAnimationFrame(frame);
    };
    window.requestAnimationFrame(frame);
  }
  const list = waiting;
  return () => { const i = list.indexOf(heard); if (i >= 0) list.splice(i, 1); };
}
