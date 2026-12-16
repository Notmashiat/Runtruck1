// The live demo on the website: Kyngpyn itself, its real pages and state,
// working on demo data in memory (lib/sandbox.ts), beside the journey.
// Loaded on its own (LiveScreens.tsx fetches it when the page is idle), so
// the website's first paint does not wait for it.
//
// - LiveHost opens the sandbox and holds one AppShellProvider, the app's
//   state, for all of its pages: a load moved on one page has moved on the
//   next. Its Bridge keeps the demo load at the stage of the journey's step,
//   and sends the journey on when the load is moved in the demo (link.ts).
// - LiveSlot is one page: its own router in memory (IsolatedRouter), drawn
//   at the app's width and scaled to the panel, cropped to the part in view
//   (panels.ts), with the pointer that shows what is pressed (director.ts).
import { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState, type ComponentType, type CSSProperties, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShellProvider, useAppShell } from '../../../context/AppShellContext';
import { ErrorBoundary } from '../../../components/ErrorBoundary';
import { TabbedSection } from '../../../components/TabbedSection';
import { LOAD_TAG, billingByLoad, normalizeLoad, stageOf, type LoadStage, type LoadStatus } from '../../../data/loads';
import type { InvoiceRecord } from '../../../data/invoicing';
import { todayIso } from '../../../lib/clock';
import { enterSandbox, leaveSandbox } from '../../../lib/sandbox';
import { IsolatedRouter } from './IsolatedRouter';
import { DEMO_LOAD, FRESH, reconcile } from './link';
import { play } from './director';
import { findTarget, type LivePanel } from './panels';
import { restoreReload } from './reload';
import { Toaster } from '../../../components/Toaster';

// A page of the demo, fetched when it is first drawn. Not the app's own
// loader (lib/lazyPage.ts), which reloads the whole page when a download
// fails (right for the app, wrong for the website): here it tries once more
// after a moment, then gives up quietly (the slot's error boundary shows an
// empty pane), and the website stays as it is.
type ComponentKeys<M> = { [K in keyof M]: M[K] extends ComponentType<never> ? K : never }[keyof M];
type PropsOf<C> = C extends ComponentType<infer P> ? P : never;
function retryOnce<M>(load: () => Promise<M>, after = 1500): Promise<M> {
  return load().catch(() => new Promise<void>((r) => { window.setTimeout(r, after); }).then(load));
}
function page<M, K extends ComponentKeys<M>>(load: () => Promise<M>, name: K) {
  return lazy(() => retryOnce(load).then((m) => ({ default: m[name] as ComponentType<PropsOf<M[K]>> })));
}

const DashboardPage = page(() => import('../../app/DashboardPage'), 'DashboardPage');
const LoadsPage = page(() => import('../../app/LoadsPage'), 'LoadsPage');
const LoadDetailPage = page(() => import('../../app/LoadDetailPage'), 'LoadDetailPage');
const PlannerPage = page(() => import('../../app/PlannerPage'), 'PlannerPage');
const UninvoicedTab = page(() => import('../../app/accounting/UninvoicedTab'), 'UninvoicedTab');
const InvoicedTab = page(() => import('../../app/accounting/InvoicedTab'), 'InvoicedTab');
const BatchesTab = page(() => import('../../app/accounting/BatchesTab'), 'BatchesTab');
const PastDueTab = page(() => import('../../app/accounting/PastDueTab'), 'PastDueTab');
const PaidTab = page(() => import('../../app/accounting/PaidTab'), 'PaidTab');
const BillsTab = page(() => import('../../app/accounting/BillsTab'), 'BillsTab');
const PayrollTab = page(() => import('../../app/accounting/PayrollTab'), 'PayrollTab');
const EmployeeContractsTab = page(() => import('../../app/hr/EmployeeContractsTab'), 'EmployeeContractsTab');
const OnboardingTab = page(() => import('../../app/hr/OnboardingTab'), 'OnboardingTab');
const Messenger = page(() => import('../../../components/Messenger'), 'Messenger');

// Fetch a panel's page code ahead of need (it is then drawn without waiting).
const PRELOAD: Record<string, () => Promise<unknown>> = {
  '/app/dashboard': () => import('../../app/DashboardPage'),
  '/app/loads': () => import('../../app/LoadsPage'),
  '/app/loads/': () => import('../../app/LoadDetailPage'),
  '/app/planner': () => import('../../app/PlannerPage'),
  '/app/accounting/uninvoiced': () => import('../../app/accounting/UninvoicedTab'),
  '/app/accounting/invoiced': () => import('../../app/accounting/InvoicedTab'),
  '/app/hr/payroll': () => import('../../app/accounting/PayrollTab'),
  '/app/messages': () => import('../../../components/Messenger'),
};
export function preloadPage(path: string) {
  const bare = path.split('?')[0];
  const key = Object.keys(PRELOAD).find((p) => (p.endsWith('/') ? bare.startsWith(p) : bare === p));
  if (key) PRELOAD[key]().catch(() => undefined);
}

// — the sandbox, held while a demo is on the page —
// Opened as the first demo draws (before the app's state is read), closed a
// moment after the last one goes (React may take a demo down and put it back
// up at once; the sandbox stays open through that).
const held = { open: false, mounted: 0 };
function holdSandbox() {
  if (held.open) return;
  enterSandbox();
  held.open = true;
}
function mountDemo() {
  held.mounted += 1;
  return () => {
    held.mounted -= 1;
    window.setTimeout(() => {
      if (held.mounted === 0 && held.open) {
        held.open = false;
        leaveSandbox();
      }
    }, 0);
  };
}
function useSandbox() {
  holdSandbox();
  useEffect(mountDemo, []);
}

// The status that puts the demo load at a stage. Before it is invoiced the
// load has no invoice (it is listed in Accounting as not yet invoiced); from
// Invoiced on, its invoice is sent, and at Complete paid.
const STATUS_AT: Record<LoadStage, LoadStatus> = { Booked: 'Booked', Dispatched: 'Dispatched', 'En route': 'In transit', Delivered: 'Delivered', Invoiced: 'Delivered', Complete: 'Delivered' };

export function invoiceAt(inv: InvoiceRecord, stage: LoadStage, today: string): InvoiceRecord | null {
  if (stage !== 'Invoiced' && stage !== 'Complete') return null;
  return {
    ...inv,
    draft: false,
    issued: inv.issued || today,
    sentOn: inv.sentOn || today,
    paid: stage === 'Complete' ? inv.paid ?? { date: today, via: 'ACH', reference: 'Demo payment' } : undefined,
  };
}

// Keeps the demo load where the journey is, and the journey where the load is.
function Bridge({ stop, onFollow }: { stop: number; onFollow: (stop: number) => void }) {
  const { loads, invoices, updateLoad, saveInvoice, deleteInvoice } = useAppShell();
  // The load's invoice as the demo data has it, kept while the load is not yet invoiced.
  const kept = useRef<InvoiceRecord | null>(null);
  const load = loads.find((l) => l.id === DEMO_LOAD);
  const stage = load ? stageOf(load, billingByLoad(invoices)) : null;
  const memo = useRef(FRESH);
  const follow = useRef(onFollow);
  useEffect(() => { follow.current = onFollow; });
  useEffect(() => {
    const r = reconcile(stop, stage, memo.current);
    memo.current = r.memo;
    if (r.action.kind === 'follow') follow.current(r.action.stop);
    else if (r.action.kind === 'apply' && load) {
      const to = r.action.stage;
      const today = todayIso();
      const status = STATUS_AT[to];
      const delivered = status === 'Delivered';
      if (load.status !== status) {
        updateLoad(normalizeLoad({ ...load, status, tagClass: LOAD_TAG[status] ?? load.tagClass, deliveredOn: delivered ? load.deliveredOn || today : undefined }));
      }
      const inv = invoices.find((i) => i.loads.includes(DEMO_LOAD));
      if (inv) kept.current = inv;
      const base = inv ?? kept.current;
      const next = base ? invoiceAt(base, to, today) : null;
      if (!next) { if (inv) deleteInvoice(inv.id); }
      else if (!inv || next.draft !== inv.draft || Boolean(next.paid) !== Boolean(inv.paid)) saveInvoice(next);
    }
  }, [stop, stage, load, invoices, updateLoad, saveInvoice, deleteInvoice]);
  return null;
}

// The demo's next load for your truck (reload.ts), there from the start.
function Seed() {
  const { loads, addLoad } = useAppShell();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    const r = restoreReload(loads);
    done.current = true;
    if (r?.kind === 'add') addLoad(r.load);
  }, [loads, addLoad]);
  return null;
}

// (Without a journey, `stop` left out, the demo load stays where it is.)
export function LiveHost({ stop, onFollow, children }: { stop?: number; onFollow?: (stop: number) => void; children: ReactNode }) {
  useSandbox();
  return (
    <AppShellProvider>
      <Seed />
      {stop !== undefined && onFollow && <Bridge stop={stop} onFollow={onFollow} />}
      {children}
    </AppShellProvider>
  );
}

// The app's pages the demo can show, and the ones they link to.
function DemoRoutes({ home }: { home: string }) {
  return (
    <Routes>
      <Route path="/app/dashboard" element={<DashboardPage />} />
      <Route path="/app/loads" element={<LoadsPage />} />
      <Route path="/app/loads/:id" element={<LoadDetailPage />} />
      <Route path="/app/planner" element={<PlannerPage />} />
      <Route path="/app/messages" element={<Messenger mode="window" />} />
      <Route path="/app/accounting" element={<TabbedSection />}>
        <Route path="uninvoiced" element={<UninvoicedTab />} />
        <Route path="invoiced" element={<InvoicedTab />} />
        <Route path="batches" element={<BatchesTab />} />
        <Route path="past-due" element={<PastDueTab />} />
        <Route path="paid" element={<PaidTab />} />
        <Route path="bills" element={<BillsTab />} />
      </Route>
      <Route path="/app/hr" element={<TabbedSection />}>
        <Route path="payroll" element={<PayrollTab />} />
        <Route path="employee-contracts" element={<EmployeeContractsTab />} />
        <Route path="onboarding" element={<OnboardingTab />} />
      </Route>
      {/* Anywhere else the app would go: back to this panel's page. */}
      <Route path="*" element={<Navigate to={home} replace />} />
    </Routes>
  );
}

// The app is drawn at this width and scaled to the panel: the width the
// pictures that were here before showed it at (1368 px pictures of the app
// at 1.5 times its size: its 14 px words are 15 px tall capitals in them),
// so its words read as they did there.
export const DESIGN_W = 912;
// On a phone the page is shown larger than the panel, so its words can be read.
const PHONE_ZOOM = 1.9;
const phone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 60rem)').matches;

export interface SlotProps {
  spec: LivePanel;
  // This panel is the one showing.
  on: boolean;
  reduced: boolean;
  // Bumped to play the script again.
  replay: number;
  // The visitor took over (the pointer stops).
  onUser?: () => void;
  // The pointer is playing.
  onPlaying?: (playing: boolean) => void;
}

// Where the keyboard was put by the app inside the demo, not by the visitor
// (a dialog's first field, a message box): back where it was. The visitor's
// own clicks inside it keep the focus they give (typing in the demo works);
// trying the demo with the keyboard ("Try it") lets everything in.
function useFocusKept(scaled: React.RefObject<HTMLDivElement | null>, ready: boolean) {
  useEffect(() => {
    const s = scaled.current;
    if (!s) return undefined;
    let touched = 0;
    let tabbed = 0;
    const onPointer = (e: PointerEvent) => { if (e.isTrusted) touched = Date.now(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Tab' && !e.shiftKey) tabbed = Date.now(); };
    const onFocus = (e: FocusEvent) => {
      if (s.closest('[data-live-trying]') || Date.now() - touched < 1500) return;
      const into = e.target as HTMLElement;
      const from = e.relatedTarget;
      const tryBtn = s.closest('figure')?.querySelector<HTMLElement>('.lv-try');
      // Tabbed in (something the browser counts as focusable on its own): on to "Try it".
      if (Date.now() - tabbed < 200 && tryBtn) { into.setAttribute('tabindex', '-1'); tryBtn.focus({ preventScroll: true }); return; }
      if (from instanceof HTMLElement && !s.contains(from)) from.focus({ preventScroll: true });
      else into.blur();
    };
    s.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey, true);
    s.addEventListener('focusin', onFocus, true);
    return () => {
      s.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey, true);
      s.removeEventListener('focusin', onFocus, true);
    };
  }, [scaled, ready]);
}

// The app's own code puts the keyboard on a control now and then (a field as a dialog opens, a button once
// something is done): in the demo, where the visitor is not using the app, that would make the browser scroll
// the website to show the control, and with it the journey under the demo. There it is done without scrolling,
// unless the demo is being tried with the keyboard. (Once, with the demo's code.)
if (typeof HTMLElement !== 'undefined') {
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (this: HTMLElement, opts?: FocusOptions) {
    const inDemo = this.closest('[data-live-app]') && !this.closest('[data-live-trying]');
    focus.call(this, inDemo ? { ...opts, preventScroll: true } : opts);
  };
}

export function LiveSlot({ spec, on, reduced, replay, onPlaying }: SlotProps) {
  const box = useRef<HTMLDivElement>(null);
  const scaled = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const pageEl = useRef<HTMLDivElement>(null);
  const pointer = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState({ k: 0, w: DESIGN_W, h: spec.h });
  const k = useRef(0);
  const [said, setSaid] = useState('');
  // The page is drawn and its part in view placed: the pointer may start.
  const [placed, setPlaced] = useState(false);
  // Replay starts from the panel's page as it first was: its router (what is
  // open, scrolled, chosen on the page) is drawn afresh.
  const [gen, setGen] = useState(0);
  const lastReplay = useRef(replay);
  useEffect(() => {
    if (replay === lastReplay.current) return;
    lastReplay.current = replay;
    if (on && replay > 0) { setPlaced(false); setGen((g) => g + 1); }
  }, [replay, on]);
  useFocusKept(scaled, size.k > 0);
  // A panel that changes the demo's data (connects the reload) finds it as it first was each time it comes in
  // or plays again.
  const shell = useAppShell();
  const shellNow = useRef(shell);
  useEffect(() => { shellNow.current = shell; });
  useEffect(() => {
    if (!on || !spec.reload) return;
    const r = restoreReload(shellNow.current.loads);
    if (r?.kind === 'add') shellNow.current.addLoad(r.load);
    else if (r?.kind === 'update') shellNow.current.updateLoad(r.load);
  }, [on, gen, spec.reload]);

  // Scale to the panel: measured when its size changes, never per frame.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const scale = (w / DESIGN_W) * (phone() ? PHONE_ZOOM : 1);
      k.current = scale;
      setSize({ k: scale, w: w / scale, h: h / scale });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The part of the page in view: the panel's top element at the top (once it is drawn).
  useEffect(() => {
    const v = view.current;
    const p = pageEl.current;
    if (!v || !p || !size.k) return undefined;
    let tries = 0;
    let t = 0;
    const place = () => {
      // (Drawn once the page's code is in and it shows more than the wait.)
      const anchor = spec.top ? findTarget(p, spec.top) : p.querySelector('.lv-wait') ? null : p.firstElementChild;
      if (!anchor) {
        if ((tries += 1) < 50) t = window.setTimeout(place, 100);
        else setPlaced(true);
        return;
      }
      const top = (anchor.getBoundingClientRect().top - v.getBoundingClientRect().top) / k.current + v.scrollTop;
      // (Not a few px in: the page's first row would be half cut by the panel's rounded edge.)
      const want = top - (spec.pad ?? 0);
      v.scrollTop = want < 40 ? 0 : want;
      // (A moment more for what the page draws after it opens.)
      t = window.setTimeout(() => setPlaced(true), 150);
    };
    place();
    return () => window.clearTimeout(t);
  }, [spec, size.k, gen]);

  // The pointer's script, when the panel comes in (and again on Replay).
  useEffect(() => {
    if (!on || !placed || !spec.script.length) return undefined;
    const s = scaled.current;
    const v = view.current;
    const p = pageEl.current;
    const ptr = pointer.current;
    if (!s || !v || !p || !ptr) return undefined;
    const ctl = new AbortController();
    // The visitor's own hand stops it.
    const mine = (e: Event) => { if (e.isTrusted) ctl.abort(); };
    s.addEventListener('pointerdown', mine, true);
    s.addEventListener('keydown', mine, true);
    // A moment for the panel to come in first.
    const start = window.setTimeout(() => {
      onPlaying?.(true);
      play(spec.script, { scaled: s, view: v, page: p, pointer: ptr, scale: () => k.current, reduced, say: setSaid }, ctl.signal)
        .catch(() => undefined)
        .finally(() => onPlaying?.(false));
    }, reduced ? 200 : 650);
    return () => {
      window.clearTimeout(start);
      ctl.abort();
      s.removeEventListener('pointerdown', mine, true);
      s.removeEventListener('keydown', mine, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, placed, spec, reduced, gen]);

  // Links inside the demo stay inside it: a click with a modifier would open the real app.
  const keepIn = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest('a');
    if (a && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1)) e.preventDefault();
  };

  return (
    <div className="lv-box" ref={box} onClickCapture={keepIn} onAuxClick={keepIn}>
      {size.k > 0 && (
        <div className="lv-scaled" ref={scaled} style={{ width: size.w, height: size.h, transform: `scale(${size.k})`, '--lv-w': `${DESIGN_W}px` } as CSSProperties}>
          <div className="lv-view" ref={view}>
            <IsolatedRouter key={gen} path={spec.path}>
              <div className="ui-main lv-page" ref={pageEl} data-live-app="">
                <ErrorBoundary where="Live demo" resetKey={spec.path}>
                  <Suspense fallback={<div className="lv-wait" aria-hidden="true" />}>
                    <DemoRoutes home={spec.path} />
                  </Suspense>
                </ErrorBoundary>
              </div>
            </IsolatedRouter>
          </div>
          {on && <Toaster />}
          <span className="lv-pointer" ref={pointer} aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5l15.5 9.2-6.6 1.5 3.9 7.3-2.9 1.5-3.9-7.4L5 19.3z" /></svg>
          </span>
        </div>
      )}
      <span className="lv-sr" aria-live="polite">{on ? said : ''}</span>
    </div>
  );
}
