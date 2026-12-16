import { useEffect, useRef, useState, type ReactNode, type SyntheticEvent } from 'react';

// Small pieces shared by the accounting popups.

export function Field({ label, required, error, wide, help, children }: {
  label: string;
  required?: boolean;
  error?: string | false;
  wide?: boolean;
  help?: string;
  children: ReactNode;
}) {
  return (
    <label className={`ui-field${wide ? ' is-wide' : ''}${error ? ' is-invalid' : ''}`}>
      <span className="ui-field-label">
        {label}
        {required && <span className="ui-req"> *</span>}
      </span>
      {children}
      {help && !error && <span className="ui-field-help">{help}</span>}
      {error && <span className="ui-field-error">{error}</span>}
    </label>
  );
}

export function Choice<T extends string>({ options, value, onChange }: { options: T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="ui-filter" style={{ alignSelf: 'flex-start' }}>
      {options.map((o) => (
        <button key={o} type="button" className={`ui-filter-opt${value === o ? ' is-active' : ''}`} onClick={() => onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

// Open a popup. As a modal, except in the website's live demo (inside an
// element marked data-live-app), where the page is a small picture among
// others: there it opens in place, over that picture only, and the website
// around it stays usable. There it also leaves the keyboard where it was
// (the website's), unless the visitor is trying the demo with the keyboard
// (its frame marked data-live-trying).
export function openDialog(el: HTMLDialogElement) {
  if (!el.closest('[data-live-app]')) { el.showModal(); return; }
  // (Opened by its attribute, not show(): show() puts the keyboard on the dialog's first control, and the browser
  // then scrolls whatever holds that control to show it, the website itself too, a moment later, which sent the
  // journey under the demo back. The keyboard stays where it was anyway, unless the demo is being tried with it.)
  if (!el.closest('[data-live-trying]')) { el.setAttribute('open', ''); return; }
  el.show();
}

// A native <dialog> opened as a modal on mount. `closeNow` closes it and tells
// the owner at once (the close event comes later, and never in hidden tabs).
// Events from dialogs nested inside stop at their own dialog.
export function useModal(onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) openDialog(el);
  }, []);
  const closeNow = () => {
    ref.current?.close();
    onClose();
  };
  const ownEvent = (e: SyntheticEvent) => {
    const mine = e.target === e.currentTarget;
    e.stopPropagation();
    return mine;
  };
  return { ref, closeNow, ownEvent };
}

// useState that also says whether the value has been changed since it
// started. For the parts of a form kept outside its fields (attached
// documents, pay items), so closing asks before discarding them.
export function useTracked<T>(initial: T | (() => T)) {
  const [value, setValue] = useState(initial);
  const [start] = useState(value);
  return [value, setValue, value !== start] as const;
}

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim());

// Open the person's email or messaging app with a message filled in.
export function launch(href: string) {
  const a = document.createElement('a');
  a.href = href;
  a.rel = 'noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export function mailtoHref(to: string, subject: string, body: string, cc = '') {
  const q = [cc && `cc=${encodeURIComponent(cc)}`, `subject=${encodeURIComponent(subject)}`, `body=${encodeURIComponent(body)}`].filter(Boolean).join('&');
  return `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@')}?${q}`;
}

export function smsHref(phone: string, body: string) {
  const digits = phone.replace(/\D/g, '');
  const number = digits.length === 10 ? `+1${digits}` : digits ? `+${digits}` : '';
  return `sms:${number}?body=${encodeURIComponent(body)}`;
}
