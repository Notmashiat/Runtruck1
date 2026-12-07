import { describe, expect, it } from 'vitest';
import { drawnFor } from './LiveScreens';
import { hideFromTab, restoreTab } from './tabOrder';

describe('which pages of the demo are drawn', () => {
  it('draws the one showing and the next one the visitor’s way', () => {
    expect(drawnFor(2, 1, 8, false)).toEqual([2, 3]);
    expect(drawnFor(2, 3, 8, false)).toEqual([2, 1]);
    expect(drawnFor(7, 6, 8, false)).toEqual([7]);
  });
  it('going back to the first panel, draws the second ahead', () => {
    expect(drawnFor(0, 1, 8, false)).toEqual([0, 1]);
    expect(drawnFor(-1, 0, 8, false)).toEqual([0, 1]);
  });
  it('draws only the one showing while the dashboard is drawn', () => {
    expect(drawnFor(3, 2, 8, true)).toEqual([3]);
  });
});

describe('keeping the demo out of the tab order', () => {
  it('takes boxes that scroll out too, and puts them back', () => {
    document.body.innerHTML = '<div id="r"><div id="s" style="overflow-y:auto"><p>x</p></div><button id="b" tabindex="0">b</button></div>';
    const root = document.getElementById('r') as HTMLElement;
    hideFromTab(root);
    expect(document.getElementById('s')?.getAttribute('tabindex')).toBe('-1');
    expect(document.getElementById('b')?.getAttribute('tabindex')).toBe('-1');
    restoreTab(root);
    expect(document.getElementById('s')?.hasAttribute('tabindex')).toBe(false);
    expect(document.getElementById('b')?.getAttribute('tabindex')).toBe('0');
  });
});
