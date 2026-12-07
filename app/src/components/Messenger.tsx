import { Suspense, lazy, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  faArrowLeft, faBoxOpen, faCheck, faCheckDouble, faChevronDown, faComments, faDownLeftAndUpRightToCenter, faFile, faFileCirclePlus, faFolderOpen,
  faMagnifyingGlass, faPaperPlane, faPaperclip, faThumbtack, faTruck, faUpRightFromSquare, faUserGroup,
} from '@fortawesome/free-solid-svg-icons';
import { faFaceSmile, faFloppyDisk } from '@fortawesome/free-regular-svg-icons';
import { useAppShell } from '../context/AppShellContext';
import type { BillDocument } from '../data/bills';
import type { Load } from '../data/mock';
import { USER } from '../data/mock';
import {
  DRIVER_ROLE, chatName, chatOrder, initials, isImage, lastOf, messagesOf, preview, roleIn, seedMessenger, syncTruckGroups, toneOf, totalUnread, unreadIn,
  HOME_PLACE, fitPlace, fitSize, type Chat, type ChatMessage, type MessengerState, type PanelPlace, type PanelSize, type Person,
} from '../data/messenger';
import { IS_DEMO } from '../lib/account';
import { fileSize, openDocument, readAttachment } from '../lib/attachments';
import { demoBolPhoto, demoPodPdf } from '../lib/demoPaperwork';
import { getFile } from '../lib/fileStore';
import { getMessenger, newMessageId, setMessenger, updateMessenger, useMessenger } from '../lib/messengerStore';
import { carriesFile, readDrop, startDocDrag } from '../lib/fileDrop';
import { listen, mainWindow, popOut, post } from '../lib/messengerWindow';
import { inSandbox } from '../lib/sandbox';
import { toast } from '../lib/toast';
import { matchesQuery } from '../lib/search';
import { usePersisted } from '../lib/persist';
import { getSettings } from '../lib/settingsStore';
import { Fa } from './Fa';
import { useModal } from './FormBits';
import { Tag } from './Tag';

// The New Load popup, loaded when it is first needed (it is large).
const NewLoadDialog = lazy(() => import('./NewLoadDialog').then((m) => ({ default: m.NewLoadDialog })));

// The messenger (release 1.42): a thin bar at the bottom right of every page;
// clicked, it opens upwards into a panel on the right, half the page tall,
// laid out like a desktop chat app — the chat list, then a chat with a back
// arrow at the top left. Each truck has a group (its driver and the
// dispatchers) that Dispatch to driver posts the load summary to, and a photo
// or PDF a driver sends can be saved to a load in two clicks.

const EMOJI = ['👍', '👌', '🙏', '😀', '😂', '😅', '😊', '😉', '😎', '🤔', '😬', '😴', '🙌', '👏', '💪', '🔥', '✅', '❌', '⚠️', '⏰',
  '🚚', '🚛', '⛽', '🛣️', '📍', '📦', '📄', '📸', '🧾', '💵', '🌧️', '❄️', '☀️', '🌙', '🍔', '☕', '❤️', '🎉', '👋', '🤝'];

const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const LONG = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' });

const dayKey = (iso: string) => new Date(iso).toDateString();
function listTime(iso: string, now: number): string {
  const d = new Date(iso);
  if (d.toDateString() === new Date(now).toDateString()) return TIME.format(d);
  return now - d.getTime() < 6 * 86_400_000 ? WEEKDAY.format(d) : SHORT.format(d);
}
function dayLabel(iso: string, now: number): string {
  const d = new Date(iso);
  if (d.toDateString() === new Date(now).toDateString()) return 'Today';
  if (d.toDateString() === new Date(now - 86_400_000).toDateString()) return 'Yesterday';
  return LONG.format(d);
}

function Avatar({ name, group = false, truck = false, size = 'md' }: { name: string; group?: boolean; truck?: boolean; size?: 'md' | 'sm' }) {
  return (
    <span className={`ms-avatar is-${size} tone-${toneOf(name)}`} aria-hidden="true">
      {truck ? <Fa icon={faTruck} /> : group ? <Fa icon={faUserGroup} /> : initials(name)}
    </span>
  );
}

// The person signed in, with their role (from Settings › Team).
function whoAmI(): Person {
  const name = USER.name || 'You';
  const role = getSettings().team.find((t) => t.name === name)?.role ?? (USER.role || 'Dispatcher');
  return { name, role };
}

// The demo drivers' BOL photo and POD (never stops the chats from opening).
function demoFiles(linked: Load[]) {
  try {
    return { bol: linked[0] ? demoBolPhoto(linked[0].id, linked[0].route) : undefined, pod: linked[1] ? demoPodPdf(linked[1].id, linked[1].route) : undefined };
  } catch {
    return {};
  }
}

type Saving = { doc: BillDocument; from: string } & ({ step: 'choose' } | { step: 'find' } | { step: 'new' } | { step: 'edit'; load: Load });

// The pop-out window, while this tab opened it (to bring it forward).
let popped: Window | null = null;

// `window`: Messages fills a window of its own (release 1.43, /messages).
export function Messenger({ mode = 'docked' }: { mode?: 'docked' | 'window' }) {
  const { drivers, trucks, loads } = useAppShell();
  const navigate = useNavigate();
  const me = useMemo(whoAmI, []);
  const state = useMessenger();
  const inWindow = mode === 'window';
  const [open, setOpen] = useState(inWindow);
  // When the pop-out last said it is open (0: not popped out).
  const [outSince, setOutSince] = useState(0);
  const [chatId, setChatId] = useState<string | null>(null);
  const [info, setInfo] = useState(false);
  const [search, setSearch] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState<Saving | null>(null);
  const bar = useRef<HTMLButtonElement>(null);
  // Release 1.44: files dragged over the panel (dropped in a chat, they are sent).
  const [dropping, setDropping] = useState(false);
  const dragDepth = useRef(0);
  // Release 1.45: the panel's size, as the person left it.
  // 'auto': the usual size (null is not stored, so it never reads as damaged).
  const [size, setSize] = usePersisted<PanelSize | 'auto'>('runtruck-messenger-size', 'auto', (raw) => {
    const v = raw as PanelSize | 'auto' | null;
    if (v === 'auto' || v === null) return 'auto';
    return typeof v.w === 'number' && typeof v.h === 'number' ? v : 'auto';
  });
  const [viewport, setViewport] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  // Resizable in the app on a wide enough screen; never bigger than the window.
  const resizable = !inWindow && viewport.w > 640;
  const sized = resizable && size !== 'auto' ? fitSize(size, viewport) : null;
  // Release 1.46: where the panel was left (dragged by its header), or 'home' (bottom right).
  const [place, setPlace] = usePersisted<PanelPlace | 'home'>('runtruck-messenger-place', 'home', (raw) => {
    const v = raw as PanelPlace | 'home' | null;
    if (v === 'home' || v === null) return 'home';
    return typeof v.r === 'number' && typeof v.b === 'number' ? v : 'home';
  });
  const shownSize = sized ?? { w: Math.min(390, viewport.w - 32), h: Math.min(Math.max(440, viewport.h / 2), viewport.h - 32) };
  const placed = resizable && place !== 'home' ? fitPlace(place, shownSize, viewport) : null;
  const moving = useRef<{ x: number; y: number; r: number; b: number; ratio: number; moved: boolean; el: HTMLElement } | null>(null);
  const justMoved = useRef(false);
  // Dragging the header (not its buttons' clicks) moves the panel.
  const moveStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!resizable || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target as HTMLElement;
    if (!t.closest('.ms-head') || t.closest('input, textarea, .ms-resize')) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const ratio = r.width / el.offsetWidth || 1;
    const cs = getComputedStyle(el);
    moving.current = { x: e.clientX, y: e.clientY, r: parseFloat(cs.right) || HOME_PLACE.r, b: parseFloat(cs.bottom) || HOME_PLACE.b, ratio, moved: false, el };
  };
  const moveOn = (e: React.PointerEvent<HTMLDivElement>) => {
    const m = moving.current;
    if (!m) return;
    const dx = (e.clientX - m.x) / m.ratio;
    const dy = (e.clientY - m.y) / m.ratio;
    if (!m.moved) {
      if (Math.hypot(dx, dy) < 5) return;
      m.moved = true;
      m.el.setPointerCapture(e.pointerId);
      m.el.classList.add('is-moving');
      document.body.classList.add('ms-moving');
    }
    const next = fitPlace({ r: m.r - dx, b: m.b - dy }, { w: m.el.offsetWidth, h: m.el.offsetHeight }, { w: window.innerWidth, h: window.innerHeight });
    m.el.style.right = `${next.r}px`;
    m.el.style.bottom = `${next.b}px`;
  };
  const moveEnd = () => {
    const m = moving.current;
    moving.current = null;
    if (!m?.moved) return;
    justMoved.current = true;
    m.el.classList.remove('is-moving');
    document.body.classList.remove('ms-moving');
    setPlace({ r: parseFloat(m.el.style.right) || HOME_PLACE.r, b: parseFloat(m.el.style.bottom) || HOME_PLACE.b });
  };
  const goHome = (e: React.MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement;
    if (!resizable || !t.closest('.ms-head') || t.closest('button, input, a')) return;
    e.currentTarget.style.right = '';
    e.currentTarget.style.bottom = '';
    setPlace('home');
  };

  const office = useMemo(() => getSettings().team.filter((t) => t.active).map((t) => ({ name: t.name, role: t.role })), []);
  const truckLinks = useMemo(() => trucks.map((t) => ({ unit: t.unit, driver: t.driver && t.driver !== 'Unassigned' ? t.driver : '', archived: t.archived })), [trucks]);

  // The first time: demo chats (Kyngpyn's own workspace) or empty ones.
  useEffect(() => {
    if (getMessenger()) return;
    const linked = loads.filter((l) => /^T-/.test(l.unit)).slice(0, 2);
    setMessenger(seedMessenger(me, drivers.filter((d) => !d.archived).map((d) => d.name), office, {
      demo: IS_DEMO, trucks: truckLinks,
      loads: linked.map((l) => ({ unit: l.unit.split('/')[0].trim(), id: l.id, summary: `Load #${l.id} – ${l.customer}\n${l.route}\nPickup ${l.pickup} · Delivery ${l.delivery}\nRate ${l.rate} · ${l.miles} mi` })),
      files: demoFiles(linked),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Every truck keeps its group: a new truck gets one, a new driver joins it.
  useEffect(() => {
    const s = getMessenger();
    if (s) {
      const next = syncTruckGroups(s, truckLinks, me, office);
      if (next !== s) setMessenger(next);
    }
  }, [truckLinks, me, office]);

  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // — popping out (release 1.43) —
  useEffect(() => {
    if (inWindow) {
      // The pop-out: says it is open, comes forward when asked, and says goodbye.
      const beat = () => post({ type: 'alive' });
      beat();
      const t = window.setInterval(beat, 2000);
      const bye = () => post({ type: 'gone' });
      window.addEventListener('pagehide', bye);
      const off = listen((m) => { if (m.type === 'focus') window.focus(); });
      return () => { window.clearInterval(t); window.removeEventListener('pagehide', bye); bye(); off(); };
    }
    // The app: knows Messages is popped out, and does what the pop-out asks.
    return listen((m) => {
      if (m.type === 'alive') setOutSince(Date.now());
      else if (m.type === 'gone') setOutSince(0);
      else if (m.type === 'dock') { setOutSince(0); setOpen(true); window.focus(); }
      else if (m.type === 'navigate') { navigate(m.to); window.focus(); }
      else if (m.type === 'save') { setSaving({ doc: m.doc, from: m.from, step: 'choose' }); window.focus(); }
    });
  }, [inWindow, navigate]);
  // A pop-out that stopped saying it is open has been closed.
  useEffect(() => {
    if (!outSince) return;
    const t = window.setTimeout(() => setOutSince((s) => (Date.now() - s > 6000 ? 0 : s)), 6500);
    return () => window.clearTimeout(t);
  }, [outSince]);
  const poppedOut = !inWindow && outSince > 0;

  const detach = () => {
    const w = popOut();
    if (!w) {
      toast('Your browser blocked the Messages window. Allow pop-ups for Kyngpyn, then try again.', 'info');
      return;
    }
    popped = w;
    setOutSince(Date.now());
    setOpen(false);
    setInfo(false);
  };
  const dock = () => {
    post({ type: 'dock' });
    mainWindow()?.focus();
    window.close();
  };
  // Pages and saving to a load happen in the Kyngpyn window.
  // (In the website's live demo the window is a picture on the page, with no
  // Kyngpyn window behind it: its pages open in the demo itself.)
  const go = (to: string) => {
    if (!inWindow || inSandbox()) { navigate(to); return; }
    if (mainWindow()) { post({ type: 'navigate', to }); mainWindow()?.focus(); } else window.open(to, '_blank');
  };
  const saveTo = (doc: BillDocument, from: string) => {
    if (inWindow && mainWindow()) { post({ type: 'save', doc, from }); mainWindow()?.focus(); } else setSaving({ doc, from, step: 'choose' });
  };

  const close = () => { setOpen(false); setInfo(false); window.setTimeout(() => bar.current?.focus(), 0); };
  // Esc: from a member list or a chat back to the list, then closes.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      if (info) setInfo(false);
      else if (chatId) setChatId(null);
      else if (!inWindow) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!state) return null;
  const chat = state.chats.find((c) => c.id === chatId) ?? null;
  const unread = totalUnread(state, me.name);
  const online = (name: string) => drivers.find((d) => d.name === name)?.status === 'On duty';
  const markRead = (id: string) => updateMessenger((s) => ({ ...s, read: { ...s.read, [id]: new Date().toISOString() } }));
  const send = (m: Omit<ChatMessage, 'id' | 'at' | 'from'>) => {
    const at = new Date().toISOString();
    updateMessenger((s) => ({ ...s, messages: [...s.messages, { ...m, id: newMessageId(), at, from: me.name }], read: { ...s.read, [m.chatId]: at } }));
  };

  // Files dropped on the panel are sent in the open chat (an attachment
  // already in that chat is not sent again).
  const dropFiles = async (e: DragEvent) => {
    if (!carriesFile(e)) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDropping(false);
    if (!chat) { toast('Open a chat, then drop the files there to send them.', 'info'); return; }
    const got = await readDrop(e.dataTransfer);
    if (got.problems.length) toast(got.problems.join(' '), 'info');
    const have = new Set(messagesOf(state, chat.id).map((m) => m.file?.id));
    got.docs.filter((d) => !have.has(d.id)).forEach((file) => send({ chatId: chat.id, file }));
  };

  // The buttons at the top right of every view.
  const actions: ReactNode = inWindow ? (
    inSandbox() ? null : <button type="button" className="ms-icon" aria-label="Put Messages back in Kyngpyn" title="Put back in Kyngpyn" onClick={dock}><Fa icon={faDownLeftAndUpRightToCenter} /></button>
  ) : (
    <>
      <button type="button" className="ms-icon" aria-label="Open Messages in its own window" title="Open in its own window" onClick={detach}><Fa icon={faUpRightFromSquare} /></button>
      <button type="button" className="ms-icon" aria-label="Close messages" title="Close" onClick={close}><Fa icon={faChevronDown} /></button>
    </>
  );
  // Popped out: the bar brings the window forward (or reopens it if it was closed).
  const openBar = () => {
    if (poppedOut) {
      if (popped && !popped.closed) popped.focus();
      else post({ type: 'focus' });
      return;
    }
    setOpen(true);
  };

  return (
    <>
      {!open ? (
        <button ref={bar} type="button" className={`ms-bar${poppedOut ? ' is-out' : ''}`} onClick={openBar} aria-label={`${unread ? `Messages, ${unread} unread` : 'Messages'}${poppedOut ? ' (open in its own window)' : ''}`}>
          <Fa icon={poppedOut ? faUpRightFromSquare : faComments} />
          <span>{poppedOut ? 'Messages · in its own window' : 'Messages'}</span>
          {unread > 0 && <b className="ms-badge">{unread > 99 ? '99+' : unread}</b>}
        </button>
      ) : (
        <div
          className={`ms-panel${inWindow ? ' is-window' : ''}${resizable ? ' can-move' : ''}`} role={inWindow ? 'main' : 'dialog'} aria-label="Messages"
          style={sized || placed ? { ...(sized ? { width: sized.w, height: sized.h } : {}), ...(placed ? { right: placed.r, bottom: placed.b } : {}) } : undefined}
          onPointerDown={moveStart} onPointerMove={moveOn} onPointerUp={moveEnd} onPointerCancel={moveEnd} onDoubleClick={goHome}
          // A drag of the header is not a click on what is under the pointer.
          onClickCapture={(e) => { if (justMoved.current) { justMoved.current = false; e.stopPropagation(); e.preventDefault(); } }}
          onDragEnter={(e) => { if (!carriesFile(e)) return; e.preventDefault(); dragDepth.current += 1; setDropping(true); }}
          onDragOver={(e) => { if (!carriesFile(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = chat ? 'copy' : 'none'; }}
          onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDropping(false); }}
          onDrop={(e) => void dropFiles(e)}
        >
          {resizable && <ResizeHandles onDone={setSize} onReset={() => setSize('auto')} />}
          {dropping && (
            <div className="ms-drop" aria-hidden="true">
              <span><Fa icon={faPaperclip} />{chat ? `Drop to send to ${chatName(chat, me.name)}` : 'Open a chat to send files'}</span>
            </div>
          )}
          {chat && info ? (
            <Members chat={chat} me={me.name} online={online} onBack={() => setInfo(false)} actions={actions} go={go} />
          ) : chat ? (
            <ChatView
              chat={chat} me={me} state={state} now={now} online={online} onBack={() => setChatId(null)} onInfo={() => setInfo(true)} actions={actions} go={go}
              onSend={send} onSeen={() => markRead(chat.id)} onSave={saveTo}
            />
          ) : (
            <ChatList state={state} me={me.name} now={now} search={search} onSearch={setSearch} online={online} onOpen={(c) => { setChatId(c.id); setInfo(false); markRead(c.id); }} actions={actions} />
          )}
        </div>
      )}

      {saving?.step === 'choose' && (
        <SaveChoiceDialog doc={saving.doc} from={saving.from} onNew={() => setSaving({ ...saving, step: 'new' })} onExisting={() => setSaving({ ...saving, step: 'find' })} onClose={() => setSaving(null)} />
      )}
      {saving?.step === 'find' && (
        <LoadFinder doc={saving.doc} loads={loads} onPick={(load) => setSaving({ ...saving, step: 'edit', load })} onBack={() => setSaving({ ...saving, step: 'choose' })} onClose={() => setSaving(null)} />
      )}
      {(saving?.step === 'new' || saving?.step === 'edit') && (
        <Suspense fallback={null}>
          <NewLoadDialog load={saving.step === 'edit' ? saving.load : undefined} attach={{ docs: [saving.doc], from: `${saving.from}’s message` }} onClose={() => setSaving(null)} />
        </Suspense>
      )}
    </>
  );
}

function ChatList({ state, me, now, search, onSearch, online, onOpen, actions }: {
  state: MessengerState; me: string; now: number; search: string; onSearch: (s: string) => void; online: (name: string) => boolean;
  onOpen: (c: Chat) => void; actions: ReactNode;
}) {
  const q = search.trim().toLowerCase();
  const chats = chatOrder(state).filter((c) => !q || chatName(c, me).toLowerCase().includes(q) || messagesOf(state, c.id).some((m) => m.text?.toLowerCase().includes(q)));
  return (
    <>
      <div className="ms-head">
        <div className="ms-head-title">Messages</div>
        {actions}
      </div>
      <label className="ms-search">
        <Fa icon={faMagnifyingGlass} />
        <input type="search" placeholder="Search" value={search} onChange={(e) => onSearch(e.target.value)} aria-label="Search chats" autoFocus />
      </label>
      <ul className="ms-list">
        {chats.map((c) => {
          const name = chatName(c, me);
          const last = lastOf(state, c.id);
          const p = preview(last, me, c.kind);
          const n = unreadIn(state, c.id, me);
          return (
            <li key={c.id}>
              <button type="button" className="ms-row" onClick={() => onOpen(c)}>
                <span className="ms-avatar-wrap">
                  <Avatar name={name} group={c.kind === 'group'} truck={Boolean(c.truck)} />
                  {c.kind === 'private' && online(name) && <i className="ms-online" aria-label="online" />}
                </span>
                <span className="ms-row-main">
                  <span className="ms-row-top">
                    <span className="ms-row-name">{c.kind === 'group' && <Fa icon={c.truck ? faTruck : faUserGroup} className="ms-row-kind" />}{name}</span>
                    {last && <span className={`ms-row-time${n ? ' is-unread' : ''}`}>{last.from === me && <Fa icon={faCheckDouble} className="ms-tick" />}{listTime(last.at, now)}</span>}
                  </span>
                  <span className="ms-row-bottom">
                    <span className="ms-row-text">{p.who && <b>{p.who}: </b>}{p.text}</span>
                    {n > 0 ? <span className={`ms-count${c.muted ? ' is-muted' : ''}`}>{n}</span> : c.pinned ? <Fa icon={faThumbtack} className="ms-pin" /> : null}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {chats.length === 0 && <li className="ms-empty">No chats match “{search}”.</li>}
      </ul>
    </>
  );
}

// A group's members, each with their role under their name.
function Members({ chat, me, online, onBack, actions, go }: { chat: Chat; me: string; online: (name: string) => boolean; onBack: () => void; actions: ReactNode; go: (to: string) => void }) {
  const people = [...chat.members].sort((a, b) => Number(roleIn(chat, b) === DRIVER_ROLE) - Number(roleIn(chat, a) === DRIVER_ROLE) || a.localeCompare(b));
  return (
    <>
      <div className="ms-head is-chat">
        <button type="button" className="ms-icon" aria-label="Back to the chat" onClick={onBack}><Fa icon={faArrowLeft} /></button>
        <div className="ms-head-who"><div className="ms-head-name">Group info</div></div>
        {actions}
      </div>
      <div className="ms-info">
        <div className="ms-info-top">
          <Avatar name={chat.title} group truck={Boolean(chat.truck)} />
          <div>
            <div className="ms-info-title">{chat.title}</div>
            <div className="ms-head-sub">{chat.members.length} members{chat.truck ? ` · Truck ${chat.truck}` : ''}</div>
          </div>
        </div>
        {chat.truck && <a className="ms-info-link" href="/app/fleet/trucks" onClick={(e) => { e.preventDefault(); go('/app/fleet/trucks'); }}><Fa icon={faTruck} />Open truck {chat.truck} in Fleet</a>}
        <div className="ms-info-label">Members</div>
        <ul className="ms-members">
          {people.map((p) => (
            <li key={p} className="ms-member">
              <span className="ms-avatar-wrap"><Avatar name={p} size="sm" />{online(p) && <i className="ms-online is-sm" aria-label="online" />}</span>
              <span className="ms-member-text">
                <b>{p}{p === me ? ' (you)' : ''}</b>
                <span>{roleIn(chat, p) || 'Member'}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}

// A photo kept in this browser, shown from IndexedDB (or the record itself).
function Photo({ m, onLoad }: { m: ChatMessage; onLoad: () => void }) {
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => {
    if (!m.file?.stored) return;
    let url = '';
    let gone = false;
    void getFile(m.file.id).then((b) => {
      if (b && !gone) { url = URL.createObjectURL(b); setStored(url); }
    });
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [m.file]);
  const src = m.file?.stored ? stored : m.file?.data ?? null;
  return (
    <button
      type="button" className="ms-photo" draggable onDragStart={(e) => m.file && startDocDrag(e, m.file, m.from)}
      onClick={() => m.file && void openDocument(m.file)} aria-label={`Open photo ${m.file?.name ?? ''}. Drag it onto a load to attach it.`} title="Click to open · drag onto a load to attach"
    >
      {src ? <img src={src} alt={m.file?.name ?? 'Photo'} onLoad={onLoad} draggable={false} /> : <span className="ms-photo-missing">Photo not in this browser</span>}
    </button>
  );
}

function ChatView({ chat, me, state, now, online, onBack, onInfo, actions, go, onSend, onSeen, onSave }: {
  chat: Chat; me: Person; state: MessengerState; now: number; online: (name: string) => boolean;
  onBack: () => void; onInfo: () => void; actions: ReactNode; go: (to: string) => void; onSend: (m: Omit<ChatMessage, 'id' | 'at' | 'from'>) => void; onSeen: () => void;
  onSave: (doc: BillDocument, from: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [emoji, setEmoji] = useState(false);
  const [problem, setProblem] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const list = messagesOf(state, chat.id);
  const name = chatName(chat, me.name);
  const sub = chat.kind === 'group' ? `${chat.truck ? `Truck ${chat.truck} · ` : ''}${chat.members.length} members` : online(name) ? 'online' : 'last seen recently';
  // People who are not drivers can save a driver's paperwork to a load.
  const canSave = me.role !== DRIVER_ROLE;

  // Opens at the newest message, and follows new ones (and photos as they load).
  const toEnd = () => {
    const el = scroll.current;
    if (el) el.scrollTop = el.scrollHeight;
  };
  useEffect(() => {
    toEnd();
    onSeen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.length, chat.id]);
  useEffect(() => { input.current?.focus(); }, [chat.id]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSend({ chatId: chat.id, text });
    setDraft('');
    setEmoji(false);
    input.current?.focus();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };
  const attach = async (picked: FileList | null) => {
    setProblem('');
    for (const f of Array.from(picked ?? [])) {
      const doc = await readAttachment(f);
      if (typeof doc === 'string') setProblem(doc);
      else onSend({ chatId: chat.id, file: doc });
    }
    if (files.current) files.current.value = '';
  };
  const who = (
    <>
      <span className="ms-avatar-wrap"><Avatar name={name} group={chat.kind === 'group'} truck={Boolean(chat.truck)} size="sm" /></span>
      <div className="ms-head-who">
        <div className="ms-head-name">{name}</div>
        <div className={`ms-head-sub${sub === 'online' ? ' is-online' : ''}`}>{sub}</div>
      </div>
    </>
  );

  return (
    <>
      <div className="ms-head is-chat">
        <button type="button" className="ms-icon" aria-label="Back to chats" onClick={onBack}><Fa icon={faArrowLeft} /></button>
        {chat.kind === 'group' ? <button type="button" className="ms-head-btn" onClick={onInfo} aria-label={`${name}: members`}>{who}</button> : who}
        {actions}
      </div>

      <div ref={scroll} className="ms-wall" role="log" aria-label={`Messages with ${name}`}>
        {list.length === 0 && <div className="ms-pill is-empty">No messages here yet. Say hello 👋</div>}
        {list.map((m, i) => {
          const mine = m.from === me.name;
          const prev = list[i - 1];
          const next = list[i + 1];
          const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
          const firstOfRun = newDay || !prev || prev.from !== m.from;
          const lastOfRun = !next || next.from !== m.from || dayKey(next.at) !== dayKey(m.at);
          const photo = m.file && isImage(m.file);
          const role = roleIn(chat, m.from);
          const saveable = Boolean(m.file) && canSave && role === DRIVER_ROLE && !mine;
          return (
            <div key={m.id}>
              {newDay && <div className="ms-pill">{dayLabel(m.at, now)}</div>}
              <div className={`ms-line${mine ? ' is-mine' : ''}${lastOfRun ? ' has-tail' : ''}`}>
                {chat.kind === 'group' && !mine && (lastOfRun ? <Avatar name={m.from} size="sm" /> : <span className="ms-avatar-gap" />)}
                <div className={`ms-bubble${photo ? ' is-photo' : ''}${m.load ? ' is-load' : ''}`}>
                  {chat.kind === 'group' && !mine && firstOfRun && (
                    <div className={`ms-from tone-${toneOf(m.from)}`}>{m.from}{role && <span className="ms-role">{role}</span>}</div>
                  )}
                  {m.load && (
                    <div className="ms-load">
                      <div className="ms-load-head"><Fa icon={faBoxOpen} /><b>Load {m.load} dispatched</b></div>
                      <pre className="ms-load-text">{m.text}</pre>
                      <a className="ms-load-open" href={`/app/loads/${m.load}`} onClick={(e) => { e.preventDefault(); go(`/app/loads/${m.load}`); }}>Open load →</a>
                    </div>
                  )}
                  {photo && <Photo m={m} onLoad={toEnd} />}
                  {m.file && !photo && (
                    <button
                      type="button" className="ms-file" draggable onDragStart={(e) => m.file && startDocDrag(e, m.file, m.from)}
                      onClick={() => m.file && void openDocument(m.file)} title="Click to open · drag onto a load to attach"
                    >
                      <span className="ms-file-ico"><Fa icon={faFile} /></span>
                      <span className="ms-file-text"><b>{m.file.name}</b><span>{fileSize(m.file.size)}</span></span>
                    </button>
                  )}
                  {m.text && !m.load && <span className="ms-text">{m.text}</span>}
                  <span className="ms-meta">
                    {TIME.format(new Date(m.at))}
                    {mine && <Fa icon={now - Date.parse(m.at) > 60_000 ? faCheckDouble : faCheck} className="ms-tick" />}
                  </span>
                </div>
                {saveable && m.file && (
                  <button type="button" className="ms-save" title="Save to a load" aria-label={`Save ${m.file.name} to a load`} onClick={() => m.file && onSave(m.file, m.from)}>
                    <Fa icon={faFloppyDisk} />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {emoji && (
        <div className="ms-emoji" role="listbox" aria-label="Emoji">
          {EMOJI.map((e) => (
            <button key={e} type="button" role="option" aria-selected={false} onClick={() => { setDraft((d) => d + e); input.current?.focus(); }}>{e}</button>
          ))}
        </div>
      )}
      {problem && <div className="ms-problem" role="alert">{problem}</div>}
      <div className="ms-compose">
        <button type="button" className={`ms-icon${emoji ? ' is-on' : ''}`} aria-label="Emoji" aria-pressed={emoji} onClick={() => setEmoji((v) => !v)}><Fa icon={faFaceSmile} /></button>
        <textarea ref={input} rows={1} className="ms-input" placeholder="Message" value={draft} aria-label="Message" onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} />
        <button type="button" className="ms-icon" aria-label="Attach a photo or file" onClick={() => files.current?.click()}><Fa icon={faPaperclip} /></button>
        <input ref={files} type="file" multiple hidden onChange={(e) => void attach(e.target.files)} />
        <button type="button" className={`ms-send${draft.trim() ? ' is-ready' : ''}`} aria-label="Send" disabled={!draft.trim()} onClick={submit}><Fa icon={faPaperPlane} /></button>
      </div>
    </>
  );
}

// — saving a driver's attachment to a load —

function SaveChoiceDialog({ doc, from, onNew, onExisting, onClose }: { doc: BillDocument; from: string; onNew: () => void; onExisting: () => void; onClose: () => void }) {
  const { ref, closeNow, ownEvent } = useModal(onClose);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  return (
    <dialog ref={ref} className="ui-dialog is-compact ms-save-dialog" aria-label={`Save ${doc.name} to a load`} onClose={(e) => { if (ownEvent(e)) onClose(); }} onCancel={(e) => ownEvent(e)}>
      <div className="ui-dialog-main">
        <section className="ui-dialog-body">
          <button type="button" className="ui-dialog-close" onClick={closeNow} aria-label="Close">×</button>
          <div>
            <div className="ui-label">Save attachment</div>
            <h2 className="ui-h2" style={{ margin: '2px 0 0' }}>{doc.name}</h2>
            <p className="ui-p" style={{ marginTop: 4 }}>Sent by {from} · {fileSize(doc.size)}. Where should it go?</p>
          </div>
          <div className="ms-save-choices">
            <button ref={first} type="button" className="ms-save-choice" onClick={onExisting}>
              <span className="ms-save-ico"><Fa icon={faFolderOpen} /></span>
              <span><b>Attach to an existing load</b><span>Find the load, check the change, then save.</span></span>
            </button>
            <button type="button" className="ms-save-choice" onClick={onNew}>
              <span className="ms-save-ico"><Fa icon={faFileCirclePlus} /></span>
              <span><b>Attach to a new load</b><span>Opens New Load with it already attached.</span></span>
            </button>
          </div>
        </section>
      </div>
    </dialog>
  );
}

// Find a load to attach to: type a load #, tender #, customer, city, truck or driver.
function LoadFinder({ doc, loads, onPick, onBack, onClose }: { doc: BillDocument; loads: Load[]; onPick: (l: Load) => void; onBack: () => void; onClose: () => void }) {
  const { ref, closeNow, ownEvent } = useModal(onClose);
  const field = useRef<HTMLInputElement>(null);
  // After the popup opens (it puts the focus on its first button).
  useEffect(() => { field.current?.focus(); }, []);
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const hits = loads.filter((l) => matchesQuery({ id: l.id, ref: l.ref, customer: l.customer, route: l.route, unit: l.unit, driver: l.driver }, q)).slice(0, 8);
  const shown = Math.min(active, Math.max(0, hits.length - 1));
  return (
    <dialog ref={ref} className="ui-dialog is-compact ms-save-dialog" aria-label="Find the load" onClose={(e) => { if (ownEvent(e)) onClose(); }} onCancel={(e) => ownEvent(e)}>
      <div className="ui-dialog-main">
        <section className="ui-dialog-body">
          <button type="button" className="ui-dialog-close" onClick={closeNow} aria-label="Close">×</button>
          <div>
            <div className="ui-label">Attach {doc.name} to</div>
            <h2 className="ui-h2" style={{ margin: '2px 0 0' }}>Find the load</h2>
          </div>
          <label className="ms-finder">
            <Fa icon={faMagnifyingGlass} />
            <input
              ref={field} type="search" role="combobox" aria-expanded aria-controls="ms-finder-list" aria-autocomplete="list"
              aria-activedescendant={hits[shown] ? `ms-finder-${hits[shown].id}` : undefined}
              placeholder="Load #, tender #, customer, city, truck or driver" value={q}
              onChange={(e) => { setQ(e.target.value); setActive(0); }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, hits.length - 1)); }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                else if (e.key === 'Enter' && hits[shown]) { e.preventDefault(); onPick(hits[shown]); }
              }}
            />
          </label>
          <ul id="ms-finder-list" role="listbox" className="ms-finder-list" aria-label="Loads">
            {hits.map((l, i) => (
              <li key={l.id} id={`ms-finder-${l.id}`} role="option" aria-selected={i === shown} className={`ms-finder-row${i === shown ? ' is-active' : ''}`} onMouseEnter={() => setActive(i)} onClick={() => onPick(l)}>
                <span className="ms-finder-main"><span className="ms-finder-top"><b>{l.id}</b> · {l.route}</span><span>{l.customer} · {l.unit === '—' ? 'no truck' : l.unit} · {l.pickup}</span></span>
                <Tag label={l.status} tagClass={l.tagClass} />
              </li>
            ))}
            {hits.length === 0 && <li className="ms-empty">No loads match “{q}”.</li>}
          </ul>
        </section>
        <footer className="ui-dialog-foot">
          <button type="button" className="ui-btn" onClick={onBack}>← Back</button>
          <div style={{ flex: 1 }} />
        </footer>
      </div>
    </dialog>
  );
}

// — resizing the panel (release 1.45) —

type Edge = 'left' | 'top' | 'corner';

// The panel sits at the bottom right, so it grows from its left edge, its
// top edge or its top-left corner. Dragging sizes it live; letting go keeps
// the size. Double-click goes back to the usual size. The corner also takes
// the arrow keys.
function ResizeHandles({ onDone, onReset }: { onDone: (s: PanelSize) => void; onReset: () => void }) {
  // `ratio`: on-screen pixels per layout pixel (the text-size setting scales the page).
  const start = useRef<{ x: number; y: number; w: number; h: number; ratio: number; edge: Edge } | null>(null);
  // The panel a handle belongs to.
  const panelOf = (el: Element) => el.closest<HTMLElement>('.ms-panel');
  const apply = (el: HTMLElement, s: PanelSize) => {
    const fit = fitSize(s, { w: window.innerWidth, h: window.innerHeight });
    el.style.width = `${fit.w}px`;
    el.style.height = `${fit.h}px`;
    return fit;
  };
  const down = (edge: Edge) => (e: React.PointerEvent<HTMLDivElement>) => {
    const el = panelOf(e.currentTarget);
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const ratio = el.getBoundingClientRect().width / el.offsetWidth || 1;
    start.current = { x: e.clientX, y: e.clientY, w: el.offsetWidth, h: el.offsetHeight, ratio, edge };
    el.classList.add('is-resizing');
    document.body.classList.add('ms-resizing');
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = start.current;
    const el = panelOf(e.currentTarget);
    if (!s || !el) return;
    apply(el, { w: s.edge === 'top' ? s.w : s.w - (e.clientX - s.x) / s.ratio, h: s.edge === 'left' ? s.h : s.h - (e.clientY - s.y) / s.ratio });
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = panelOf(e.currentTarget);
    if (!start.current || !el) return;
    start.current = null;
    el.classList.remove('is-resizing');
    document.body.classList.remove('ms-resizing');
    onDone({ w: el.offsetWidth, h: el.offsetHeight });
  };
  const reset = (e: { currentTarget: Element }) => {
    const el = panelOf(e.currentTarget);
    if (el) { el.style.width = ''; el.style.height = ''; }
    onReset();
  };
  const key = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = panelOf(e.currentTarget);
    if (!el) return;
    const r = { width: el.offsetWidth, height: el.offsetHeight };
    const step = e.shiftKey ? 80 : 24;
    const next = { ArrowLeft: { w: r.width + step, h: r.height }, ArrowRight: { w: r.width - step, h: r.height }, ArrowUp: { w: r.width, h: r.height + step }, ArrowDown: { w: r.width, h: r.height - step } }[e.key];
    if (next) { e.preventDefault(); onDone(apply(el, next)); }
    else if (e.key === 'Home' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); reset(e); }
  };
  const handle = (edge: Edge) => ({ onPointerDown: down(edge), onPointerMove: move, onPointerUp: up, onPointerCancel: up, onDoubleClick: reset });
  return (
    <>
      <div className="ms-resize is-left" aria-hidden="true" {...handle('left')} />
      <div className="ms-resize is-top" aria-hidden="true" {...handle('top')} />
      <div
        className="ms-resize is-corner" role="separator" tabIndex={0} aria-orientation="vertical"
        aria-label="Resize Messages: drag, or use the arrow keys (Shift for bigger steps, Home for the usual size)"
        title="Drag to resize · double-click for the usual size"
        onKeyDown={key} {...handle('corner')}
      />
    </>
  );
}
