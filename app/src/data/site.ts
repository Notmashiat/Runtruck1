// What the public marketing page (pages/marketing) says. Everything here is
// checked against what Kyngpyn really does: a claim that the product cannot
// back up does not belong on this page.
import { PLANS, TRIAL_DAYS } from './companies';

// Where "Get started" and "Talk to us" send people: an email address Kyngpyn
// reads. While it is empty those buttons lead to the "Get started" section
// instead of opening an email.
export const CONTACT_EMAIL = '';

export const contactHref = (subject: string, body = ''): string =>
  CONTACT_EMAIL
    ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`
    : '#start';

export const TRIAL = `${TRIAL_DAYS}-day free trial`;

// — the top of the page —

export const HERO = {
  eyebrow: 'Transportation management for trucking companies',
  // The headline, with the words drawn in the accent colour marked.
  title: [{ text: 'Every load, from ' }, { text: 'dispatch', accent: true }, { text: ' to ' }, { text: 'paid', accent: true }, { text: '.' }],
  lede: 'Dispatch, fleet, invoicing, driver pay and safety, all on one record per load.',
};

// — the scroll scene: one load, from booked to paid —

export interface JourneyStep {
  key: string;
  // When, as a share of the scene, this step takes over.
  from: number;
  status: string;
  chip: 'gray' | 'blue' | 'amber' | 'green';
  title: string;
  body: string;
}

export const JOURNEY: JourneyStep[] = [
  {
    key: 'booked', from: 0, status: 'Booked', chip: 'gray',
    title: 'A load comes in. Enter it once.',
    body: 'Customer, every stop with its appointment window, line haul, fuel surcharge and accessorials. That one record is what dispatch, billing and payroll all work from.',
  },
  {
    key: 'dispatched', from: 0.14, status: 'Dispatched', chip: 'blue',
    title: 'Put a driver and a truck on it.',
    body: 'Assign the driver, tractor and trailer, or cover it with a partner carrier. The planner shows every truck’s week, with its loads and empty time.',
  },
  {
    key: 'transit', from: 0.3, status: 'En route', chip: 'blue',
    title: 'Everyone sees where it stands.',
    body: 'Update the status from the load’s page and send the driver the stops, times and reference as a text or an email. Every change is kept in the load’s history.',
  },
  {
    key: 'delivered', from: 0.5, status: 'Delivered', chip: 'amber',
    title: 'Delivered, with the paperwork on the load.',
    body: 'Attach the signed proof of delivery to the load. The delivery day is recorded, and that is the day invoicing and driver pay go by.',
  },
  {
    key: 'invoiced', from: 0.68, status: 'Invoiced', chip: 'blue',
    title: 'Invoice it without retyping anything.',
    body: 'The invoice is built from the load: line haul, fuel surcharge and accessorials. Send the PDF on your letterhead, or batch it for your factoring company.',
  },
  {
    key: 'paid', from: 0.85, status: 'Paid', chip: 'green',
    title: 'Get paid. Pay the driver.',
    body: 'Record the payment and the load counts toward the driver’s pay run: by mile, percentage, flat rate, hourly or salary, with a statement for every driver.',
  },
];

// — between the steps, on the long drives —
// From Dispatched to Delivered the truck has a long way to go, and the page with it. On the way it shows what
// else Kyngpyn does for the people running the load, the dispatcher and the driver, each where it matters on
// the trip. `step` is the step of the load it belongs to (an index into JOURNEY); `where`, the moment of the
// drive. All of it is in Kyngpyn today, except what `soon` says is coming.
export interface JourneyAside { key: 'dock' | 'chat' | 'earns' | 'next'; step: number; where: string; title: string; body: string; soon?: string }
export const ASIDES: JourneyAside[] = [
  {
    key: 'dock', step: 1, where: 'On the way to the pickup',
    title: 'The dock’s rules are on the load.',
    body: 'Hours, appointments, time on site, lumper fees and what the driver needs: each facility’s notes show on every load that stops there.',
  },
  {
    key: 'chat', step: 1, where: 'At the dock',
    title: 'Every truck has its own chat.',
    body: 'Its driver and dispatch talk there, and a photo of the paperwork sent back can be saved to the load.',
    soon: 'A phone app for drivers: messages, load details, paperwork.',
  },
  {
    key: 'earns', step: 2, where: 'On the road',
    title: 'See what the load earns as it runs.',
    body: 'Its page keeps the miles, the line haul and rate per mile, the driver’s pay and the margin side by side.',
  },
  {
    key: 'next', step: 2, where: 'Before it delivers',
    title: 'Line up the truck’s next load.',
    body: 'The planner shows when each truck comes empty, and flags one with nothing booked for today or tomorrow, with a box to connect a load.',
  },
];

// The step a share of the scene falls in.
export const stepAt = (p: number): number => {
  let at = 0;
  JOURNEY.forEach((s, i) => {
    if (p >= s.from) at = i;
  });
  return at;
};

// — what is in the product —

export const FEATURES = [
  'Loads & dispatch', 'Planner', 'Fleet', 'Customers & facilities', 'Invoicing', 'Bills', 'Payroll & settlements', 'HR', 'Safety & compliance',
];

// — pricing: the same figures Kyngpyn bills by (data/companies.ts) —

export const PRICING = [
  { name: 'Starter', fits: PLANS.Starter.fits, price: `$${PLANS.Starter.perTruck}`, unit: 'per truck / month', note: `A 10-truck fleet pays $${(PLANS.Starter.perTruck ?? 0) * 10} a month.`, cta: 'Get started', featured: false },
  { name: 'Growth', fits: PLANS.Growth.fits, price: `$${PLANS.Growth.perTruck}`, unit: 'per truck / month', note: `A 40-truck fleet pays $${((PLANS.Growth.perTruck ?? 0) * 40).toLocaleString('en-US')} a month.`, cta: 'Get started', featured: true },
  { name: 'Enterprise', fits: '100+ trucks', price: 'Custom', unit: 'priced for your fleet', note: 'One price agreed for the whole fleet.', cta: 'Talk to us', featured: false },
];

// — questions owners ask before they start —
// Each answer is what Kyngpyn does today (messages: InvoiceDialog.tsx; driver
// pay and partner carriers: the journey above). The landing page offers no
// free trial, so it does not ask about one.

export const QUESTIONS: { q: string; a: string }[] = [
  {
    q: 'Can a partner carrier cover a load?',
    a: 'Yes. Assign your own driver, tractor and trailer, or cover the load with a partner carrier, on the same record.',
  },
  {
    q: 'How can drivers be paid?',
    a: 'By mile, percentage, flat rate, hourly or salary. Every pay run comes with a statement for each driver.',
  },
  {
    q: 'Does Kyngpyn send emails and texts itself?',
    a: 'Not yet. Send opens your own email or messaging app with the message filled in, and downloads the PDF for you to attach.',
  },
];
