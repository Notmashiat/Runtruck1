// What the live demo shows beside each panel of the journey (JourneyWorld's
// PANELS, by key): which page of the app, at what address, which part of it
// is in view, and what the demo's pointer presses there (director.ts).
//
// The page is drawn 912 px wide (as the pictures that were here before
// showed it, 1368 px pictures at 1.5 times the size) and made smaller to fit the
// panel; `h` is the panel's height for a 1368 wide panel (its shape, as the
// pictures had it), `top` the element whose top is put at the top of the
// view (and `pad` px above it).

// Something on the page, found as it is: the first element matching `sel`
// (whose text includes `text`, when given).
export interface Target { sel: string; text?: string }

// One move of the pointer: it glides to the target and presses it (the real
// click follows, so the app answers), or only points at it with a ring.
// `unless`: skipped when that is on the page already (a row that is open).
export interface Move { to: Target; act: 'press' | 'point'; say?: string; unless?: Target }

export interface LivePanel {
  path: string;
  h: number;
  top?: Target;
  pad?: number;
  caption: string;
  // What the region is called for a screen reader.
  label: string;
  script: Move[];
  // The panel connects the demo's reload (reload.ts): it is put back as it first was when the panel comes in.
  reload?: boolean;
}

const LOAD = 'L-40218';
const SAVE_STATUS: Move = { to: { sel: 'dialog[open] .ui-dialog-foot button', text: 'Save status' }, act: 'point', say: 'Save the status to move the load' };

export const LIVE_PANELS: Record<string, LivePanel> = {
  booked: {
    path: '/app/loads?stage=booked', h: 1032, caption: 'Loads, the Booked tab · live demo',
    label: 'Live demo of Kyngpyn’s Loads page, on the Booked tab',
    script: [
      { to: { sel: 'tr.is-clickable td.strong', text: LOAD }, act: 'press', say: `Open load ${LOAD}`, unless: { sel: 'tr.is-open', text: LOAD } },
      { to: { sel: '.load-move button', text: 'Move to Dispatched' }, act: 'press', say: 'Move it to Dispatched' },
      SAVE_STATUS,
    ],
  },
  dispatched: {
    path: '/app/planner', h: 1128, caption: 'The planner, every truck’s week · live demo',
    label: 'Live demo of Kyngpyn’s planner: every truck’s week',
    script: [
      { to: { sel: '.rp-barx[aria-label^="T-114: Fresno"]' }, act: 'press', say: 'Open the Fresno to Reno load on truck T-114', unless: { sel: '.rp-sheet' } },
    ],
  },
  dock: {
    path: `/app/loads/${LOAD}`, h: 786, top: { sel: '.ui-grid-2' }, caption: 'The load’s page, each stop with its facility’s notes · live demo',
    label: 'Live demo of the load’s own page: its stops with each facility’s notes',
    script: [
      { to: { sel: '.ui-grid-2 .ui-stop .ui-stop-meta', text: 'Facility' }, act: 'point', say: 'The pickup’s dock notes' },
    ],
  },
  chat: {
    path: '/app/messages', h: 960, caption: 'Messages, the chat of truck T-114 · live demo',
    label: 'Live demo of Kyngpyn’s messages: the chat of truck T-114',
    script: [
      { to: { sel: '.ms-panel button, .ms-panel [role="button"]', text: 'T-114' }, act: 'press', say: 'Open the chat of truck T-114' },
    ],
  },
  transit: {
    path: `/app/loads/${LOAD}`, h: 786, top: { sel: '.ui-kpis' }, caption: 'The load’s own page · live demo',
    label: 'Live demo of the load’s own page',
    script: [
      { to: { sel: '.ui-grid-2 .ui-stop' }, act: 'point', say: 'Its stops' },
    ],
  },
  earns: {
    path: `/app/loads/${LOAD}`, h: 786, top: { sel: '.ui-kpis' }, caption: 'The load’s page, what it earns · live demo',
    label: 'Live demo of the load’s own page: what it earns',
    script: [
      { to: { sel: '.ui-kpi', text: 'Margin' }, act: 'point', say: 'The margin' },
    ],
  },
  next: {
    path: '/app/planner', h: 1128, caption: 'The planner, a load for the empty truck · live demo',
    label: 'Live demo of Kyngpyn’s planner: connecting a load to the empty truck',
    reload: true,
    script: [
      { to: { sel: '.rp-row[data-unit="T-114"] .rp-connect-btn' }, act: 'press', say: 'Find a load for your truck, empty in Reno', unless: { sel: 'dialog[open]' } },
      { to: { sel: '.rp-reload' }, act: 'point', say: 'A booked load a few miles from where it empties' },
      { to: { sel: '.rp-reload button', text: 'Connect' }, act: 'press', say: 'Connect it to the truck' },
    ],
  },
  delivered: {
    path: '/app/accounting/uninvoiced', h: 993, caption: 'Accounting, delivered and not yet invoiced · live demo',
    label: 'Live demo of Kyngpyn’s Accounting: delivered loads not yet invoiced',
    script: [
      { to: { sel: 'tr', text: LOAD }, act: 'point', say: `Load ${LOAD}, delivered` },
      { to: { sel: 'tr button.ui-btn', text: 'New invoice' }, act: 'press', say: 'Make its invoice', unless: { sel: 'dialog[open]' } },
    ],
  },
  invoiced: {
    path: '/app/accounting/invoiced', h: 736, caption: 'Accounting, open invoices · live demo',
    label: 'Live demo of Kyngpyn’s Accounting: open invoices',
    script: [
      { to: { sel: 'tr.is-clickable', text: LOAD }, act: 'press', say: `Open the invoice for load ${LOAD}`, unless: { sel: 'tr.is-open', text: LOAD } },
    ],
  },
  paid: {
    path: '/app/hr/payroll', h: 909, caption: 'Payroll, pay runs and drivers · live demo',
    label: 'Live demo of Kyngpyn’s Payroll: pay runs and drivers',
    script: [
      { to: { sel: 'tr.is-clickable' }, act: 'press', say: 'Open the latest pay run', unless: { sel: 'tr.is-open' } },
    ],
  },
  dashboard: {
    path: '/app/dashboard', h: 780, caption: 'The Dashboard · live demo',
    label: 'Live demo of Kyngpyn’s Dashboard',
    // The year in view, as the picture here before showed it, then the profit through it.
    script: [
      { to: { sel: '.dash-pmenu-btn' }, act: 'press', say: 'Open the period', unless: { sel: '.dash-pmenu-btn', text: 'One year' } },
      { to: { sel: '.dash-pmenu-list button', text: 'One year' }, act: 'press', say: 'Choose one year', unless: { sel: '.dash-pmenu-btn', text: 'One year' } },
      { to: { sel: '[data-widget="trend"]' }, act: 'point', say: 'The profit through the year' },
    ],
  },
};

// The target's row in the target list: find it in a live page.
export function findTarget(root: ParentNode, t: Target): HTMLElement | null {
  const all = root.querySelectorAll<HTMLElement>(t.sel);
  for (const el of all) {
    if (!t.text || (el.textContent ?? '').includes(t.text)) return el;
  }
  return null;
}
