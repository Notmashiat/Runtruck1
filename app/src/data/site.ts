// What the public marketing page (pages/marketing) says. Everything here is
// checked against what Kyngpyn really does: a claim that the product cannot
// back up does not belong on this page.

// Where "Get started" and "Talk to us" send people: an email address Kyngpyn
// reads. While it is empty those buttons lead to the "Get started" section
// instead of opening an email.
export const CONTACT_EMAIL = '';

export const contactHref = (subject: string, body = ''): string =>
  CONTACT_EMAIL
    ? `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(subject)}${body ? `&body=${encodeURIComponent(body)}` : ''}`
    : '#start';

// — the company's motto: the kingpin is the pin that locks a trailer to its truck, as the logo's two chevrons
// lock together (components/Logo.tsx) —

export const MOTTO = 'The kingpin of your operation.';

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

// — what is in the product —

export const FEATURES = [
  'Loads & dispatch', 'Planner', 'Fleet', 'Customers & facilities', 'Invoicing', 'Bills', 'Payroll & settlements', 'HR', 'Safety & compliance',
];

// — what is coming —
// Only what is not in Kyngpyn yet. Today, invoices and messages to drivers
// open your own email or messaging app with the message filled in, and an
// invoice's PDF downloads for you to attach (InvoiceDialog.tsx,
// MessageDriverDialog.tsx). Partner carriers and driver pay are in Kyngpyn
// now (the journey above), so they are not here.

export const SOON: { title: string; body: string; today?: string }[] = [
  {
    title: 'A phone app for drivers',
    body: 'Messages, load details and paperwork, on the driver’s own phone.',
  },
  {
    title: 'Emails and texts sent by Kyngpyn',
    body: 'Invoices to customers and messages to drivers, sent straight from Kyngpyn.',
    today: 'Today, Send opens your own email or messaging app with the message filled in, and downloads the invoice’s PDF for you to attach.',
  },
];
