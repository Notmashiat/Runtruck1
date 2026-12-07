import { useEffect, type RefObject } from 'react';

// Keeps everything focusable inside an element out of the tab order while
// `off` (tabindex -1, the element's own tabindex put back afterwards), also
// what the page draws later. The live demo stays usable with the pointer, but
// a keyboard user tabbing down the website does not have to tab through a
// whole app on the way: its "Try it" button lets them in.
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';
const KEPT = 'data-lv-tabindex';

// Boxes that scroll (the browser lets the keyboard into those too, without a
// tabindex). Read from their computed style: once per drawn piece of page,
// never per frame.
function scrollers(root: Element): Element[] {
  const out: Element[] = [];
  for (const el of [root, ...root.querySelectorAll('*')]) {
    if (el.hasAttribute('tabindex')) continue;
    const { overflowX, overflowY } = getComputedStyle(el);
    if (/auto|scroll/.test(overflowY) || /auto|scroll/.test(overflowX)) out.push(el);
  }
  return out;
}

export function hideFromTab(root: Element) {
  const all = root.matches(FOCUSABLE) ? [root, ...root.querySelectorAll(FOCUSABLE)] : [...root.querySelectorAll(FOCUSABLE)];
  for (const el of [...all, ...scrollers(root)]) {
    if (el.hasAttribute(KEPT)) continue;
    el.setAttribute(KEPT, el.getAttribute('tabindex') ?? '');
    el.setAttribute('tabindex', '-1');
  }
}

// The page set an element's tabindex again (React does, as it redraws): kept
// as its own, and out of the tab order still.
function rehide(el: Element) {
  const now = el.getAttribute('tabindex');
  if (now === '-1') return;
  el.setAttribute(KEPT, now ?? '');
  el.setAttribute('tabindex', '-1');
}

export function restoreTab(root: Element) {
  for (const el of root.querySelectorAll(`[${KEPT}]`)) {
    const was = el.getAttribute(KEPT);
    if (was) el.setAttribute('tabindex', was);
    else el.removeAttribute('tabindex');
    el.removeAttribute(KEPT);
  }
}

export function useOutOfTabOrder(ref: RefObject<HTMLElement | null>, off: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !off) return undefined;
    hideFromTab(root);
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === 'attributes') { if (r.target instanceof Element && r.target.hasAttribute(KEPT)) rehide(r.target); }
        else r.addedNodes.forEach((n) => { if (n instanceof Element) hideFromTab(n); });
      }
    });
    mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['tabindex'] });
    return () => {
      mo.disconnect();
      restoreTab(root);
    };
  }, [ref, off]);
}
