// Kyngpyn's releases: what each version adds or changes. Super admins
// (Company ID 1) always run the newest code, so they can try it first; a
// client company only gets a release once a super admin deploys it in
// Developer › Releases.
//
// How to ship a change:
// 1. Add it to a release below (a new release at the end of the list, or
//    the newest one if that is not deployed yet), with a unique change id.
// 2. In the code, show the new or changed behaviour only where
//    isLive('<change id>') is true (lib/releases.ts), and keep the old
//    behaviour otherwise, so companies that have not received the release
//    keep working exactly as before.
// 3. Once it is deployed to every company, the check can be removed in a
//    later clean-up (the entry stays here as history).

export type ChangeKind = 'New' | 'Updated' | 'Fixed';

export interface Change {
  id: string;
  kind: ChangeKind;
  section: string;
  title: string;
  details: string;
}

export interface Release {
  id: string;
  date: string;
  title: string;
  // The release every company already had when releases began: live for all.
  baseline?: boolean;
  changes: Change[];
}

export const RELEASES: Release[] = [
  {
    id: '1.0',
    date: '2026-10-01',
    title: 'Kyngpyn as every company has it today',
    baseline: true,
    changes: [
      { id: 'base-loads', kind: 'New', section: 'Loads', title: 'Load board and load details', details: 'New Load form, editing, status, stops and documents.' },
      { id: 'base-planner', kind: 'New', section: 'Planner', title: 'Planner calendar', details: 'Day, week and month views with loads and events.' },
      { id: 'base-fleet', kind: 'New', section: 'Fleet', title: 'Drivers, trucks and trailers', details: 'Full records with archive and delete.' },
      { id: 'base-facilities', kind: 'New', section: 'Facilities', title: 'Facility register', details: 'Shippers, receivers, yards and truck stops.' },
      { id: 'base-accounting', kind: 'New', section: 'Accounting', title: 'Invoicing', details: 'Invoices with PDF, batches, past-due reminders and late fees.' },
      { id: 'base-dashboard', kind: 'New', section: 'Dashboard', title: 'Customizable dashboard', details: 'Live numbers, charts and resizable widgets.' },
      { id: 'base-settings', kind: 'New', section: 'Settings', title: 'Settings, login and accounts', details: 'Company settings, filters and sorting on every table, permissions per account.' },
    ],
  },
  {
    id: '1.1',
    date: '2026-10-01',
    title: 'Export loads',
    changes: [
      {
        id: 'loads-export', kind: 'New', section: 'Loads', title: 'Export loads to a spreadsheet',
        details: 'An Export button on Loads downloads every load as a CSV file that opens in Excel or Google Sheets.',
      },
    ],
  },
  {
    id: '1.2',
    date: '2026-10-01',
    title: 'Export data from Settings',
    changes: [
      {
        id: 'settings-export', kind: 'New', section: 'Settings', title: 'Export data',
        details: 'Settings › Export data downloads any records the account can open (loads, fleet, customers, facilities, accounting, HR, safety, planner), filtered by dates, drivers, units, customers or text, with a choice of columns, as PDF, Word, Excel or CSV, after a review step.',
      },
      {
        id: 'loads-export-moved', kind: 'Updated', section: 'Loads', title: 'Export moves to Settings',
        details: 'The Export button on Loads is replaced by Settings › Export data.',
      },
    ],
  },
  {
    id: '1.3',
    date: '2026-10-01',
    title: 'Bills',
    changes: [
      {
        id: 'bills-manage', kind: 'New', section: 'Accounting', title: 'Manage bills',
        details: 'Each bill on Accounting › Bills opens to every detail, with Edit bill, Mark paid, Schedule payment, Void and Undo payment, and documents (vendor invoices, receipts, contracts) attached to the bill.',
      },
      {
        id: 'bills-add', kind: 'New', section: 'Accounting', title: 'Add Bill form, one-time or recurring',
        details: '+ Add Bill opens a form for the vendor, invoice #, category, amount, dates and terms, what it is charged to (truck, trailer, driver, load, terminal), payment and documents. Recurring bills (weekly to yearly, with an optional end date) make the next bill when one is paid.',
      },
    ],
  },
  {
    id: '1.4',
    date: '2026-10-01',
    title: 'Customers',
    changes: [
      {
        id: 'crm-customers', kind: 'New', section: 'CRM', title: 'Add Customer form and customer details',
        details: '+ Add Customer opens a form for the company, contacts, billing (bill-to, terms, credit limit, how they pay and get invoices), freight profile and documents on file. Each customer on CRM opens to every detail, with Edit customer, attached documents and a log.',
      },
      {
        id: 'crm-inactive', kind: 'New', section: 'CRM', title: 'Inactive customers',
        details: 'Customers can be moved to inactive with a reason, and move there by themselves after a year with no loads or invoices. Inactive customers (top right) lists them with when, why and by whom, and can reactivate them.',
      },
      {
        id: 'attach-popup', kind: 'Updated', section: 'Loads', title: 'Attach documents by drag and drop',
        details: 'Attach on the New Load documents step opens a popup: drag and drop the file or browse for it. Bills and customers attach the same way.',
      },
    ],
  },
  {
    id: '1.5',
    date: '2026-10-01',
    title: 'Payroll',
    changes: [
      {
        id: 'payroll', kind: 'New', section: 'Accounting', title: 'Payroll: employees, pay runs and pay stubs',
        details: 'Accounting › Payroll keeps everyone the company pays (drivers, owner-operators, staff) with how they are paid, payout details, every-pay deductions and documents. + New pay run works out pay for a period (drivers from delivered loads per mile, % of line haul or per load; hourly and salaried staff), with one-off additions, deductions, holds and estimated withholding; runs go Draft → Approved → Paid, with PDF pay stubs. Archived (top right) keeps people who left, with why, when and who.',
      },
    ],
  },
  {
    id: '1.6',
    date: '2026-10-01',
    title: 'Payroll in HR',
    changes: [
      {
        id: 'payroll-in-hr', kind: 'Updated', section: 'HR', title: 'Payroll moves to HR',
        details: 'Payroll is now the first tab under HR (HR › Payroll, then Employee Contracts and Onboarding) and leaves Accounting. Old Accounting › Payroll links open HR › Payroll, and anyone who could open Accounting › Payroll can open HR › Payroll.',
      },
    ],
  },
  {
    id: '1.7',
    date: '2026-10-02',
    title: 'HR contracts and onboarding',
    changes: [
      {
        id: 'hr-contracts', kind: 'Updated', section: 'HR', title: 'Employee contracts you can draft, sign, renew and end',
        details: '+ New Contract opens a form for the agreement (W-2 employment, 1099 contractor, owner-operator lease, lease-purchase, offer letter), term and renewal, notice and introductory period, pay and benefits, equipment, lease payment, escrow, fuel and insurance for drivers, and clauses. Each contract opens to its terms, documents and log, with Download PDF, Send for signature, Record signatures, Renew, End and Add to payroll. The page flags renewals and endings in the next 60 days, unsigned contracts, introductory-period reviews and people on payroll with no contract.',
      },
      {
        id: 'hr-onboarding', kind: 'Updated', section: 'HR', title: 'Onboarding checklists from application to first day',
        details: '+ Start Onboarding opens a form for the candidate, position, start date, pay offered and, for drivers, CDL, medical certificate, endorsements and experience. Each hire gets a checklist for their role (drivers: the DOT qualification file, Clearinghouse query, drug test and road test; owner-operators: lease, insurance and truck paperwork; office and shop staff: their own), ticked off with who and when. Hired people go to payroll, Fleet › Drivers (with their qualification dates) and a contract in a click; candidates who do not join are closed with a reason.',
      },
    ],
  },
  {
    id: '1.8',
    date: '2026-10-02',
    title: 'Safety',
    changes: [
      {
        id: 'safety-maintenance', kind: 'Updated', section: 'Safety', title: 'Maintenance work orders',
        details: '+ Log Service opens a work order for a truck or trailer: service type (PM, DOT annual inspection, brakes, tires, reefer…), priority and out-of-service, due date or odometer, shop, estimate and repeat interval. Each order moves Scheduled → In shop → Waiting on parts → Done with a log; Complete records parts, labor, odometer and invoice, updates the unit (service date, inspection date, next PM, back in service), can add a bill to Accounting and books the next one. The page flags overdue work, units out of service, monthly spend, and inspections or PMs coming due with nothing booked.',
      },
      {
        id: 'safety-documents', kind: 'Updated', section: 'Safety', title: 'Driver qualification files',
        details: 'One file per driver with every document (CDL, medical card, hazmat, TWIC, MVR and annual reviews, Clearinghouse query, drug test), its rule and status, and who cannot drive. Update renews a document on the driver record with the new copy attached; Request documents asks a driver for them with a due date and an email ready to send, and open requests are tracked until received.',
      },
      {
        id: 'safety-violations', kind: 'Updated', section: 'Safety', title: 'Roadside inspections and BASICs',
        details: '+ Log Violation records an inspection (level, report, location, driver, equipment) as clean or with a violation (BASIC, code, severity, out of service, fine). The page shows inspections and the out-of-service rate for 12 months, weighted points by BASIC and by driver for 24 months, and each inspection can be challenged through DataQs, closed with an outcome, used to coach the driver or turned into a work order.',
      },
      {
        id: 'safety-claims', kind: 'Updated', section: 'Safety', title: 'Cargo and accident claims',
        details: '+ New Claim records cargo, accident and equipment claims with the load, driver, equipment, claimant, amounts, insurance and, for accidents, what the DOT accident register needs. Cargo claims show the 30-day acknowledgment and 120-day decision deadlines (49 CFR 370); payments by insurance, the company or a driver deduction, recoveries, denials and withdrawals are logged. The accident register lists recordable accidents for 3 years.',
      },
    ],
  },
  {
    id: '1.9',
    date: '2026-10-02',
    title: 'Load status, documents and history',
    changes: [
      {
        id: 'load-tracking', kind: 'Updated', section: 'Loads', title: 'Update a load from its page: status, documents, history',
        details: 'Update status on a load’s page moves it through Needs driver, Dispatched, At pickup, In transit, Delayed, Needs POD and Delivered, and records the day it was delivered (which invoicing and driver pay use). Documents on the load page can be attached, replaced, opened and downloaded; attaching the proof of delivery to a load that is waiting for it marks it Delivered. Activity shows who did what and when.',
      },
    ],
  },
  {
    id: '1.10',
    date: '2026-10-02',
    title: 'Message driver, live driver roster, and the buttons that did nothing',
    changes: [
      {
        id: 'driver-message', kind: 'New', section: 'Loads', title: 'Message driver from a load’s page',
        details: 'Message driver on a load’s page writes the load’s stops, times, reference and freight as a message and opens it as a text or an email to the driver on the load, from the phone or mail app of the device in use, or starts a call. The message can be edited or copied first, and opening one is noted in the load’s history. Before this the button did nothing.',
      },
      {
        id: 'fleet-log-service', kind: 'New', section: 'Fleet', title: 'Log service from the Trucks tab',
        details: 'Log service on Fleet › Trucks opens the work order form (the same one as Safety › Maintenance), so a repair or service can be logged from the truck list. Before this the button did nothing.',
      },
      {
        id: 'paid-export', kind: 'New', section: 'Accounting', title: 'Export paid invoices',
        details: 'Export on Accounting › Paid downloads every paid invoice as a spreadsheet: invoice, customer, loads, issue date, the day it was paid, how, days to pay and the amount. Before this the button did nothing.',
      },
      {
        id: 'driver-roster-live', kind: 'Updated', section: 'Fleet', title: 'Driver roster figures come from the company’s own records',
        details: 'On Fleet › Drivers, Current load is the load the driver is on now, Miles this week adds up the loads they delivered since Monday, and Pay YTD is what pay runs have paid them this year (a dash when the driver is not on payroll). Before this the three were typed-in figures that never changed. Hours left needs an electronic logging device connection, so it shows a dash until one is connected instead of a made-up number.',
      },
    ],
  },
  {
    id: '1.11',
    date: '2026-10-03',
    title: 'Load pipeline',
    changes: [
      {
        id: 'load-pipeline', kind: 'Updated', section: 'Loads', title: 'A pipeline bar at the top of the Loads page',
        details: 'The Loads page opens with a bar like Fleet’s tabs: Booked, Dispatched, En route, Delivered, Invoiced and Complete. Booked is a load with nobody assigned yet, En route covers at pickup, in transit and delayed, Delivered is waiting to be invoiced, Invoiced is on a sent invoice not yet paid, and Complete is paid. Clicking a stage lists its loads; the search still looks across every load. It replaces the Active, Needs POD, Delivered and All buttons.',
      },
    ],
  },
  {
    id: '1.12',
    date: '2026-10-03',
    title: 'Load pipeline: Booked until dispatched, moves forward and back',
    changes: [
      {
        id: 'load-pipeline-moves', kind: 'Updated', section: 'Loads', title: 'A load stays Booked until it is dispatched, and can be moved forward or back',
        details: 'A load with a driver or carrier lined up is now Booked (a new status), not Dispatched: it moves to Dispatched only when someone says the driver is on the way to the pickup. Each load (in its row on the Loads page and on its own page) has "Move to …" to send it to the next stage and "← Back to …" to undo a mistake; the move opens Update status with the new status chosen, to confirm (and to enter the delivery day). From Delivered the next step is Create invoice, and from Invoiced, Record payment; Invoiced and Complete follow the invoice, so they are changed in Accounting.',
      },
    ],
  },
  {
    id: '1.13',
    date: '2026-10-03',
    title: 'Move a load forward or back from the top bar',
    changes: [
      {
        id: 'load-detail-moves', kind: 'Updated', section: 'Loads', title: 'The load page’s top bar moves the load forward or back',
        details: 'On a load’s page, Update status is replaced by a button that moves the load to its next stage ("Move to Delivered →" when it is en route; Create invoice and Record payment once it is delivered and invoiced). On the left of the same bar, an orange "← Back to …" button moves it back a stage after a warning asking to confirm. A status between stages (At pickup, Delayed, Needs POD) is set from "Change status" beside the load’s status. On the Loads page, the Back button in a load’s row is orange and asks first too.',
      },
    ],
  },
  {
    id: '1.14',
    date: '2026-10-03',
    title: 'Urgent alerts in the sidebar',
    changes: [
      {
        id: 'sidebar-alerts', kind: 'New', section: 'Everywhere', title: 'A notification bar for urgent alerts at the top of the sidebar',
        details: 'The sidebar starts with a notification bar that shows only urgent alerts, with a red dot at its right end when something needs attention: a truck or trailer broken down or out of service while it has a load ("Truck T-123 reported a breakdown while en route with load L-123"), a load running late, a pickup today or already missed with no driver, and a driver on a load with an expired CDL or medical card. Clicking it opens the load (or, with several alerts, lists them all). With nothing urgent it says so, without the dot. Accounts that cannot open Loads do not get load alerts.',
      },
    ],
  },
  {
    id: '1.15',
    date: '2026-10-03',
    title: 'Driver card',
    changes: [
      {
        id: 'driver-card', kind: 'New', section: 'Fleet', title: 'A driver card that opens from the driver’s name',
        details: 'Clicking a driver’s name (on Fleet › Drivers, Fleet › Trucks and the Loads page) opens a card with the driver’s name, ID, status, date of birth, CDL number and state, class, expiry, endorsements and medical card, whether they run Solo, Team or Strong solo, their phone, email and address, and their emergency contact. A team driver’s card also shows the co-driver’s details. "Edit info" at the bottom right opens the driver’s editor. The driver form gains "Runs as" (Solo, Team, Strong solo) and, for a team, "Co-driver".',
      },
    ],
  },
  {
    id: '1.16',
    date: '2026-10-15',
    title: 'No summary cards on list pages',
    changes: [
      {
        id: 'no-summary-cards', kind: 'Updated', section: 'Everywhere', title: 'The row of summary cards is gone from the list pages',
        details: 'The cards with a big number at the top of the list pages (for example Undispatched, In transit, Delivered and Needs POD on the Loads page) are removed from Loads, Customers, Facilities, Fleet, Accounting, Safety, HR and Developer, so each page opens straight on its list. A load’s own page keeps its row of details (customer, rate and so on).',
      },
    ],
  },
  {
    id: '1.17',
    date: '2026-10-15',
    title: 'The dashboard fits the window',
    changes: [
      {
        id: 'dashboard-fit', kind: 'Updated', section: 'Dashboard', title: 'Up to 7 widgets, all on one screen',
        details: 'The dashboard shows at most 7 widgets and fits them to the window, so the page no longer scrolls: their heights shrink together when the window is short, and a long list scrolls inside its own widget. In Customize, once 7 are shown the other switches are off until one is hidden. A dashboard that was set up with more keeps its first 7. The standard layout is now the four numbers, the revenue chart beside Needs attention, and the Active loads table across the width. On a phone, where widgets sit one above the other, the page still scrolls.',
      },
    ],
  },
  {
    id: '1.18',
    date: '2026-10-25',
    title: 'A new New Load popup',
    changes: [
      {
        id: 'load-form-v2', kind: 'Updated', section: 'Loads', title: 'New Load on one page: pickup, delivery and freight side by side',
        details: 'New Load (and Edit load) opens on Load Information: customer, tender number and truck across the top, then the pickup, the delivery and the freight in three columns, and notes. Each stop has its facility, address, city and state, ZIP, the window it opens and closes (date and time, which can run into the next day), the actual times and two PO numbers. Freight has commodity, weight, declared value, pieces, packaging, the rate, a temperature range and hazmat with as many UN numbers as needed. The fuel surcharge (the percentage in Settings › Invoicing), the total miles (estimated from the registered facilities on the route) and the rate per mile are worked out from the rate and stops. Picking a truck adds the driver assigned to it in Fleet › Trucks. Stops lists every stop in order (facility, address, and the day and time it opens), and a click on one opens its fields; Add Stop puts another before the final delivery. LTL holds the shipment type and LTL details, and Documents the paperwork. Next at the bottom moves to the following page. Equipment, trailer, partner carrier and billing fields are no longer in the popup; a load that already has them keeps them.',
      },
    ],
  },
  {
    id: '1.19',
    date: '2026-10-25',
    title: 'Search customers, trucks and facilities in New Load',
    changes: [
      {
        id: 'load-form-search', kind: 'Updated', section: 'Loads', title: 'Searchable customer, truck and facility, and Add facility without leaving the load',
        details: 'In New Load and Edit load, Customer, Truck and each stop’s Facility Name are dropdowns you can type in to search: trucks by unit or by their driver, facilities by name, type or city. When a facility is not on file, "+ Add facility" at the bottom of its list opens the New facility form over the load, filled in with the name typed and the stop’s address; once saved it is in Facilities and is picked for the stop, and the load is still open where it was.',
      },
    ],
  },
  {
    id: '1.20',
    date: '2026-10-26',
    title: 'White pages',
    changes: [
      {
        id: 'white-pages', kind: 'Updated', section: 'Everywhere', title: 'The page behind the cards is white, like the top bar',
        details: 'In light mode every page has a white background, the same as the top bar with the search, instead of light grey. Cards, the dashboard widgets, the tab bars and the Settings panels have a thin grey outline so they still stand apart. Dark mode is unchanged.',
      },
      {
        id: 'loads-stage-title', kind: 'Updated', section: 'Loads', title: 'The Loads list is headed by its pipeline stage',
        details: 'On the Loads page the list says which stage it shows, centred above it: Booked Loads, Dispatched Loads, En Route Loads, Delivered Loads, Invoiced Loads or Complete Loads, instead of a count such as "1 load". A search still says how many loads match.',
      },
    ],
  },
  {
    id: '1.21',
    date: '2026-11-09',
    title: 'The redesigned New Load popup',
    changes: [
      {
        id: 'load-form-v3', kind: 'Updated', section: 'Loads', title: 'New Load and Edit load redesigned (live for every company)',
        details: 'New Load is one scrolling form with a section menu on the left (showing what each section still needs), a progress bar, and a live load summary with a Required details checklist on the right. It covers the rate confirmation and other documents (each filed under a category), load details with the customer’s credit status and an optional carrier, pickups and deliveries (first come, first served windows or appointments; more than one of each), freight and equipment (temperature setpoint, hazmat UN number and class, trailer length, team service), the rate with accessorial charges, LTL / partial loads (a partial connects to an LTL load, with its pallet space), the truck and its driver, and notes. Dispatch to driver texts the load to the driver through the company’s own Twilio account (Settings › Integrations, new); without one it asks to connect a provider. A facility typed in that is not saved yet is added to Facilities, and a new carrier to the carrier list. Customers get a Credit status (a load for a customer on credit hold can’t be dispatched) and trucks an Assigned trailer. This replaced the earlier New Load popups for every company at once.',
      },
    ],
  },
  {
    id: '1.22',
    date: '2026-11-10',
    title: 'Floating sidebar and top bar',
    changes: [
      {
        id: 'floating-shell', kind: 'Updated', section: 'Everywhere', title: 'Light grey pages with the sidebar and top bar on floating cards (live for every company)',
        details: 'The page behind the cards is light grey again (release 1.20 had made it white). The sidebar, the search and the top-right buttons each sit on their own white card with rounded corners and a soft shadow, away from the edges of the window: the search on the left, and the date and time, a light / dark switch, Filters and the page’s buttons (such as + New Load) together on the right. The switch changes the theme for this account straight away, the same as Settings › Appearance › Theme.',
      },
    ],
  },
  {
    id: '1.23',
    date: '2026-11-10',
    title: 'The redesigned New Invoice popup',
    changes: [
      {
        id: 'invoice-form-v2', kind: 'Updated', section: 'Accounting', title: 'New Invoice and Edit invoice redesigned, with a live preview of the invoice (live for every company)',
        details: 'New Invoice uses the same design as New Load: one scrolling form with a section menu on the left (showing what each section still needs), a progress bar, and Ctrl+Enter to create. The sections are Customer & loads (search the customer, tick the delivered loads to bill), Bill to, Invoice details, Shipment, Charges (with quick-add detention, lumper, stop-off and discount) and Notes. Where New Load has its summary, a wider panel shows the invoice itself, page for page the PDF the customer receives, and it updates as you type; Open and Download give the PDF. On smaller screens the preview is the last section. Save draft, Create & email and Delete work as before.',
      },
    ],
  },
  {
    id: '1.24',
    date: '2026-11-10',
    title: 'A darker dark mode',
    changes: [
      {
        id: 'dark-v2', kind: 'Updated', section: 'Everywhere', title: 'Dark mode is near-black (live for every company)',
        details: 'Dark mode now uses a near-black page with charcoal cards edged by a thin line, neutral greys instead of blue-grey, and brighter text, across the app, the popups and the website. The accent colour (Settings › Appearance) is unchanged. Light mode is unchanged.',
      },
    ],
  },
  {
    id: '1.25',
    date: '2026-11-10',
    title: 'Choose your dark mode',
    changes: [
      {
        id: 'dark-style', kind: 'New', section: 'Settings', title: 'Settings › Appearance › Dark mode style: Midnight or Classic (live for every company)',
        details: 'Each account picks which dark mode it uses: Midnight (near-black, from release 1.24, the default) or Classic (the blue-grey dark mode from before). The choice is used whenever the app is dark, including when switching with the sun and moon in the top bar, and by the popups and the website. Light mode is unchanged.',
      },
    ],
  },
  {
    id: '1.26',
    date: '2026-11-10',
    title: 'Pages end level with the sidebar',
    changes: [
      {
        id: 'pages-fill', kind: 'Updated', section: 'Everywhere', title: 'A page that fills the window ends level with the sidebar (live for every company)',
        details: 'The gap under each page is gone, so a page whose content fills the window (or scrolls) ends level with the bottom of the sidebar. A page with less content keeps its own height. On the Dashboard, when the widgets fill the window, the widget at the bottom of each shorter column reaches down too, so they all end level (not while customising).',
      },
    ],
  },
  {
    id: '1.27',
    date: '2026-11-11',
    title: 'Easier to click, clearer colours',
    changes: [
      {
        id: 'hig-pass-1', kind: 'Updated', section: 'Everywhere', title: 'Bigger click targets, one highlighted Deploy button, and status labels in their own colour (live for every company)',
        details: 'Following Apple\u2019s Human Interface Guidelines: small text links, load numbers and Planner chips are easier to click without anything moving, and checkboxes in tables are larger; on touch screens buttons, tabs and menu items are at least 44 px. Developer \u203a Releases highlights only the next version to deploy. Status labels such as In transit and On duty use their own indigo instead of the accent colour, so the accent always means something you can click.',
      },
    ],
  },
  {
    id: '1.28',
    date: '2026-11-11',
    title: 'The Dashboard on one island',
    changes: [
      {
        id: 'dash-island', kind: 'Updated', section: 'Dashboard', title: 'The greeting, Customize and every widget on one floating island (live for every company)',
        details: 'The Dashboard sits on a single rounded panel, like the sidebar and the top bar: the greeting and date, the Customize button and all the widgets, a shade lighter than the page so the widgets stand out. When the widgets fill the window, the panel runs down level with the sidebar; otherwise it is as tall as its content. Works in light mode and both dark modes.',
      },
    ],
  },
  {
    id: '1.29',
    date: '2026-11-11',
    title: 'One top bar island',
    changes: [
      {
        id: 'topbar-island', kind: 'Updated', section: 'Everywhere', title: 'The search and the items to its right share one floating island (live for every company)',
        details: 'The top bar is a single rounded panel, like the Dashboard: the search as a white pill on the left, and the date and time, the light / dark switch, Filters and the page\u2019s buttons on the right. Its edges line up with the page below it. Also fixed: in dark mode the islands\u2019 thin edge now shows along their top too, and on the Dashboard a widget can no longer be stretched over the one below it or out of the island (seen with two widgets per row, a collapsed sidebar, or Small or Large text).',
      },
    ],
  },
  {
    id: '1.30',
    date: '2026-11-11',
    title: 'Sidebar in the island tone',
    changes: [
      {
        id: 'sidebar-island-tone', kind: 'Updated', section: 'Everywhere', title: 'The sidebar matches the top bar island, and Dashboard widgets stay inside theirs (live for every company)',
        details: 'The sidebar has the same tone as the top bar and Dashboard islands; in light mode hovering a menu item or the open page shows it as a white pill, like the search. On the Dashboard, the widgets at the bottom are measured again whenever the greeting above them changes height (for example when the date line rewraps or the font loads), so they can no longer hang below the island or make the page scroll.',
      },
    ],
  },
  {
    id: '1.31',
    date: '2026-11-12',
    title: 'Dashboard insights, periods and skeleton loading',
    changes: [
      {
        id: 'dash-insights', kind: 'Updated', section: 'Dashboard', title: 'New insight widgets with a YTD / One year / One month / One week choice (live for every company)',
        details: 'Every Dashboard widget is replaced by insights: revenue, loads delivered, active trucks out of the fleet, a Total profit graph (profit through the period as a line against the period before as a dashed line, with a tooltip that follows the pointer or the arrow keys; profit is revenue less driver pay, partner-carrier pay and bills), an On-time delivery gauge against a 95% target (Show details lists the late loads), top lanes by profit and on-time delivery by customer, with a profit number, revenue per mile against cost per mile and late deliveries to add in Customize. A new choice beside Customize sets the period for all of them (Active trucks is always right now), and each number shows its change against the period before. Layouts saved before this start from the new standard layout. The demo company has two years of sample history so every period has data.',
      },
      {
        id: 'skeletons', kind: 'New', section: 'Everywhere', title: 'Skeleton loading',
        details: 'While a page or popup downloads, grey shapes in its layout (the Dashboard, lists, a load\u2019s page, the Planner, Settings, and popups) take the place of the word "Loading…". They shimmer gently, except with reduced motion.',
      },
    ],
  },
  {
    id: '1.32',
    date: '2026-11-12',
    title: 'Popups follow the accent colour',
    changes: [
      {
        id: 'popup-accent', kind: 'Updated', section: 'Everywhere', title: 'New Load, New Invoice and their popups use the accent colour (live for every company)',
        details: 'The New Load and New Invoice popups, Dispatch to driver and the discard and delete warnings now take their buttons, highlights, progress bar and selected items from the accent colour in Settings \u203a Appearance, in light and dark mode, instead of a fixed indigo.',
      },
    ],
  },
  {
    id: '1.33',
    date: '2026-11-12',
    title: 'Notifications bell and a period dropdown',
    changes: [
      {
        id: 'notifications-bell', kind: 'New', section: 'Everywhere', title: 'Notifications in the top bar (live for every company)',
        details: 'The urgent-alerts bar has left the sidebar. A bell to the right of the light / dark switch shows a red dot while something is urgent or new since it was last opened; a click opens the list below it: urgent alerts (a breakdown on a load, a delayed load, a pickup with no driver, an expired licence on a load) pinned to the top, then the last two weeks newest first: load activity, payments received, invoices falling past due and driver documents running out. Each one opens the page to deal with it.',
      },
      {
        id: 'dash-period-menu', kind: 'Updated', section: 'Dashboard', title: 'The period is a dropdown',
        details: 'YTD, One year, One month and One week are now a dropdown beside Customize instead of four buttons.',
      },
    ],
  },
  {
    id: '1.34',
    date: '2026-11-12',
    title: 'Clear and delete notifications',
    changes: [
      {
        id: 'notifications-delete', kind: 'Updated', section: 'Everywhere', title: 'Clear all, and delete notifications one at a time (live for every company)',
        details: 'In the notifications list, Clear all (beside Recent) removes every recent notification and keeps the urgent ones, which stay until what they are about is dealt with. To delete one, slide it to the left (or press Delete on it): a trash button appears; tap it and it turns into a red Delete, which removes the notification. Deleted notifications stay gone after a reload; new ones still arrive.',
      },
    ],
  },
  {
    id: '1.35',
    date: '2026-11-12',
    title: 'Every popup in the New Load style',
    changes: [
      {
        id: 'popups-restyle', kind: 'Updated', section: 'Everywhere', title: 'Popups match New Load (live for every company)',
        details: 'Every popup (adding and editing drivers, trucks, trailers, customers, facilities, bills, payroll, HR and safety records, Filters, load status, messages, events, the Customize panel and the confirmations) now has the New Load look: rounder corners and a soft shadow over a blurred page, a tinted section menu with the open section as a white pill, taller rounded fields with an accent-coloured ring while you type, and rounded buttons with the main one in the accent colour. Confirmations look like the discard warning in New Load.',
      },
    ],
  },
  {
    id: '1.36',
    date: '2026-11-12',
    title: 'New fleet, customer and facility popups; Unit Documents',
    changes: [
      {
        id: 'fleet-unit-popup', kind: 'Updated', section: 'Fleet', title: 'Add fleet unit (live for every company)',
        details: 'Adding or editing a truck or trailer uses one new popup: pick Tractor or Trailer, enter the unit number, the VIN (Decode VIN fills in the make, model and year from the U.S. government VIN service), plate and mileage, choose how it is owned (with the leasing or rental company and when the term ends), and connect the trailer it pulls or the tractor that pulls it. A summary and a list of required details sit on the right. Other details already on a unit are kept.',
      },
      {
        id: 'record-popups', kind: 'Updated', section: 'Everywhere', title: 'Customer and facility popups (live for every company)',
        details: 'Adding and editing customers and facilities (including Add facility from New Load) use the same layout: a section menu that shows what is done, every section on one page, a summary and the required details on the right.',
      },
      {
        id: 'unit-documents', kind: 'New', section: 'Safety', title: 'Safety › Unit Documents (live for every company)',
        details: 'A new tab for the safety team lists every active truck and trailer with its registration, next annual inspection, insurance and IFTA decal, flagged when expired, missing or inside the renewal window. Update opens a popup to change the dates. These dates are no longer part of the Add fleet unit popup.',
      },
    ],
  },
  {
    id: '1.37',
    date: '2026-11-12',
    title: 'Dashboard: the dial fixed, smooth graph, opening animation',
    changes: [
      {
        id: 'dash-gauge-fit', kind: 'Fixed', section: 'Dashboard', title: 'On-time dial and its details fit every screen (live for every company)',
        details: 'The percentage now sits inside the dial at every card size instead of on top of it; on a very small card the dial makes way for the number. Show details lists each late load on two lines (customer and lane with the days late, then the dates), so nothing runs into anything. Widgets are no longer squeezed below a usable size on short windows — the page scrolls instead — and the Total profit card and the Customize button fit on a phone.',
      },
      {
        id: 'dash-smooth-graph', kind: 'Updated', section: 'Dashboard', title: 'Smooth profit graph (live for every company)',
        details: 'The profit lines are drawn as smooth curves through each day, without inventing highs or lows between them.',
      },
      {
        id: 'dash-intro', kind: 'New', section: 'Dashboard', title: 'Opening animation (live for every company)',
        details: 'When the Dashboard opens, the on-time dial fills from left to right, the profit graph is drawn in from the left, and the numbers on the other widgets count up from zero. If your device is set to reduce motion, the finished values show straight away.',
      },
    ],
  },
  {
    id: '1.38',
    date: '2026-11-12',
    title: 'Pages reopen where you left them; several windows at once',
    changes: [
      {
        id: 'last-place', kind: 'New', section: 'Everywhere', title: 'Pages reopen where you left them (live for every company)',
        details: 'Going to another page and back now returns to the tab or stage you were on — for example Loads › Delivered, Fleet › Trucks or Accounting › Past due — instead of the first one. It lasts for the day: the next day every page opens on its usual first tab again. It is kept for each person on their own device, and each open window keeps its own (Loads on Delivered in one window, on Booked in another).',
      },
      {
        id: 'multi-window', kind: 'Updated', section: 'Everywhere', title: 'Several windows at once (live for every company)',
        details: 'Kyngpyn can be open in several windows or tabs of the same browser — for example Loads in one and Fleet in the other. A change saved in one shows in the others straight away. Signing in without "Keep me signed in" now covers every window opened while one is still open, and logging out in one window logs the others out too; once every window is closed, that sign-in ends as before.',
      },
    ],
  },
  {
    id: '1.39',
    date: '2026-11-12',
    title: 'Loads: number widgets around the pipeline',
    changes: [
      {
        id: 'loads-widgets', kind: 'New', section: 'Loads', title: 'Widgets around the load pipeline (live for every company)',
        details: 'Four number widgets in the Dashboard’s style now sit around the pipeline bar on Loads: Undispatched and Needs POD on either side, In transit and Delivered under it, with the bar set into a notch at the top. Each counts up when the page opens, and clicking one opens its stage (Booked, En route or Delivered). On a narrower window the bar goes on top and the widgets sit two by two.',
      },
    ],
  },
  {
    id: '1.40',
    date: '2026-11-12',
    title: 'Loads: the widgets inside the list',
    changes: [
      {
        id: 'loads-island', kind: 'Updated', section: 'Loads', title: 'Widgets inside the loads list (live for every company)',
        details: 'The loads list no longer has a heading ("Booked Loads"). Instead its top reaches up to the middle of the pipeline bar and curves round it, and the number widgets sit in that top part, in one row, all the same size — the list keeps its full width. A new Dispatched widget (driver assigned, not loaded yet) joins them, so they follow the pipeline: Undispatched, Dispatched, In transit, Delivered, Needs POD. On a phone the bar sits above the list and the widgets scroll sideways.',
      },
    ],
  },
  {
    id: '1.41',
    date: '2026-11-17',
    title: 'Route planner replaces the calendar',
    changes: [
      {
        id: 'route-planner', kind: 'New', section: 'Planner', title: 'Route planner (live for every company)',
        details: 'Planner is now a route planner: every truck as a row across the week (or two), its loads as bars from pickup to drop, service visits, and the time it stands empty. Search by truck, driver, load # or city, filter by region, equipment and status, and see trucks on the road, needing a load, in the shop and booked revenue at the top. Only the schedule scrolls. Click a load for a summary at the bottom of the page. The calendar planner and its own events (meetings, home time) are gone.',
      },
      {
        id: 'planner-connect', kind: 'New', section: 'Planner', title: 'Needs a load, Connect load and deadhead (live for every company)',
        details: 'A blinking red dot marks a truck that is empty, or will be today or tomorrow, with no reload booked. An empty spell gets a Connect load box: it lists booked loads with no truck whose pickup is within the deadhead range (150 miles to start, 50–500) of where the truck empties and that it can reach in time; Connect gives the load that truck and driver. Deadhead miles show before each pickup. Miles are estimated from the cities on each load.',
      },
      {
        id: 'planner-drag', kind: 'New', section: 'Planner', title: 'Drag a load to another truck (live for every company)',
        details: 'Drag a booked load onto another truck’s row to give it to that truck and its driver (or pick the truck in the load summary). Its trailer follows the truck; a dispatched load goes back to Booked to be dispatched again. The message warns about a truck in the shop or windows it cannot make, and has Undo.',
      },
      {
        id: 'planner-windows', kind: 'New', section: 'Planner', title: 'Appointment windows and the planned run (live for every company)',
        details: 'Bars show when the truck can really be at each stop — after the drop before, the deadhead drive and time at the dock — so a wide pickup window after a morning drop sits right after it on the same line instead of stacking. Hover or select a load to see its pickup and drop windows; a load the truck cannot make in time is outlined in red with how late it would be.',
      },
      {
        id: 'planner-truck', kind: 'New', section: 'Planner', title: 'Single truck view (live for every company)',
        details: 'Pick a truck to see its week: total miles, loads booked, gross, average rate per mile, loaded and deadhead miles, each with the change from the week before, and a list of its loads.',
      },
    ],
  },
  {
    id: '1.42',
    date: '2026-11-17',
    title: 'Messages',
    changes: [
      {
        id: 'messenger', kind: 'New', section: 'Everywhere', title: 'Messages (live for every company)',
        details: 'A thin Messages bar sits at the bottom right of every page, with the number of unread messages. Click it and it opens upwards into a panel on the right, half the page tall: the chat list (search, pinned chats, last message, time and unread count) and, when a chat is open, the conversation with a back arrow at the top left. Private chats with each driver and team member, and group chats for all drivers and the office. Send text and emoji (Enter sends, Shift+Enter adds a line), photos and files. This version keeps chats in this browser; Esc goes back, then closes.',
      },
      {
        id: 'messenger-trucks', kind: 'New', section: 'Everywhere', title: 'Truck chats, dispatch to chat, save to a load (live for every company)',
        details: 'Every truck has a group chat named after its driver and unit ("Marcus Hale Truck T-114") with its driver and the dispatchers; it follows the truck when the driver changes, and a new truck gets one. Group info lists the members with their role under each name. Dispatch to driver (in a load) can now send the load summary to the truck chat as a load card, as a text, or both. A photo or PDF a driver sends has a save button for everyone who is not a driver: attach it to a new load (New Load opens with it attached) or find an existing load, which opens with the file attached to save and confirm.',
      },
    ],
  },
  {
    id: '1.43',
    date: '2026-11-18',
    title: 'Messages in its own window',
    changes: [
      {
        id: 'messenger-popout', kind: 'New', section: 'Everywhere', title: 'Pop Messages out into its own window (live for every company)',
        details: 'A new button next to the collapse arrow opens Messages in a slim window of its own at the right of the screen, so it can stay open beside Kyngpyn or on another screen. Chats stay in step between the two. While it is popped out the Messages bar says so and brings the window forward. Open load, Open truck and saving an attachment to a load happen in the Kyngpyn window, which comes to the front; the button at the top of the window puts Messages back in Kyngpyn. If the browser blocks pop-ups, Kyngpyn says so.',
      },
    ],
  },
  {
    id: '1.44',
    date: '2026-11-18',
    title: 'Drag and drop files',
    changes: [
      {
        id: 'drop-on-load', kind: 'New', section: 'Loads', title: 'Drop files on a load (live for every company)',
        details: 'Drag files onto a load in Loads (in every pipeline stage), onto a load’s own page, or anywhere on the load popup: the load’s edit popup opens with them in its documents, each filed by its name (BOL, POD, lumper receipt…), ready to check and save. PDF, PNG and JPG files up to 10 MB, as in New Load; anything else is turned away with a message. A file dropped where it cannot go is ignored instead of opening in the browser.',
      },
      {
        id: 'drop-messenger', kind: 'New', section: 'Everywhere', title: 'Drag and drop in Messages (live for every company)',
        details: 'Drop files on an open chat to send them. Photos and files in a chat can be dragged out onto a load (in Loads, a load’s page or the load popup — also from Messages in its own window) to attach them to it.',
      },
    ],
  },
  {
    id: '1.45',
    date: '2026-11-18',
    title: 'Resize Messages',
    changes: [
      {
        id: 'messenger-resize', kind: 'New', section: 'Everywhere', title: 'Resize the Messages panel (live for every company)',
        details: 'Drag the Messages panel’s left edge, top edge or top-left corner to make it wider or taller (from 320 × 380 up to nearly the whole window). The size is kept for next time; double-click an edge to go back to the usual size. With the keyboard, the corner handle takes the arrow keys (Shift for bigger steps, Home for the usual size). On a phone the panel keeps its full-width size.',
      },
    ],
  },
  {
    id: '1.46',
    date: '2026-11-18',
    title: 'Move Messages anywhere',
    changes: [
      {
        id: 'messenger-move', kind: 'New', section: 'Everywhere', title: 'Drag Messages anywhere on the page (live for every company)',
        details: 'Drag the Messages panel by its header to anywhere on the page and it stays there, also the next time it is opened. It always stays fully on screen, and comes back into view if the window gets smaller. Double-click an empty part of the header to send it back to the bottom right. The header’s buttons still work as before, and it can still be resized from its edges. The closed Messages bar stays at the bottom right.',
      },
    ],
  },
  {
    id: '1.47',
    date: '2026-11-19',
    title: 'New day mode colours',
    changes: [
      {
        id: 'day-palette', kind: 'Updated', section: 'Everywhere', title: 'Day mode in the new palette (live for every company)',
        details: 'Day mode now uses the palette 141619 · 2C2E3A · 050A44 · 0A21C0 · B3B4BD on the 60/30/10 rule: about 60% cool lavender-grey and white for the page, cards, panels and the sidebar (white like the cards, so it stays quiet); 30% the dark slates for text and headings; 10% royal blue for buttons, links, charts and highlights, with navy for hover. The popups follow it too. The Blue accent in Settings › Appearance is the new royal blue; the other accents and dark mode are unchanged.',
      },
    ],
  },
  {
    id: '1.48',
    date: '2026-11-19',
    title: 'Search everything, and a lighter top bar',
    changes: [
      {
        id: 'global-search', kind: 'New', section: 'Everywhere', title: 'Search loads, trucks, brokers and more from the top bar (live for every company)',
        details: 'The search at the top now suggests matches as you type: loads (by load or tender number, route, city, truck or driver), trucks, trailers, drivers (also by phone), customers and brokers (also by MC number) and facilities. Numbers match with or without the dash, so 40218 finds L-40218. Use the arrow keys and Enter, or click, to open one: a load opens its page, a truck, trailer, driver or customer opens its list narrowed to it. Press / anywhere to jump to the search, and Esc to close it. It is on every page now, a load’s page included, and still narrows the list on the page as before.',
      },
      {
        id: 'topbar-islands', kind: 'Updated', section: 'Everywhere', title: 'Top bar on separate islands (live for every company)',
        details: 'The top bar is no longer one grouped panel: the search floats on its own, and the clock, the notifications bell and each of the page’s buttons sit on islands of their own. On a phone the clock is left out to make room. The light / dark switch moved to the sidebar, beside Settings (under it when the sidebar is collapsed).',
      },
      {
        id: 'sidebar-page-colour', kind: 'Updated', section: 'Everywhere', title: 'Sidebar in the page’s colour (live for every company)',
        details: 'The sidebar now takes the colour of the background the widgets sit on, so the cards stand out; hover and the open page show as white pills. On the Dashboard the widgets sit straight on the page instead of inside one big panel.',
      },
    ],
  },
  {
    id: '1.49',
    date: '2026-12-04',
    title: 'Beige day mode',
    changes: [
      {
        id: 'day-beige', kind: 'Updated', section: 'Everywhere', title: 'Day mode is beige, like the website; White is a choice (live for every company)',
        details: 'Day mode now uses the pale pine of the Kyngpyn website for the page and the sidebar, warm cream for cards, panels and popups, and warm greys for borders and secondary text. The accent colours and dark mode are unchanged. Settings › Appearance › Light mode style brings back the cool grey and white look (White) for anyone who prefers it; the choice is kept on this browser and applied before the page appears.',
      },
    ],
  },  {
    id: '1.50',
    date: '2026-12-04',
    title: 'Cyprus and Sand Dune',
    changes: [
      {
        id: 'cyprus-sand', kind: 'Updated', section: 'Everywhere', title: 'Kyngpyn in Cyprus and Sand Dune (live for every company)',
        details: 'The website and the app now share two colours: Cyprus (004643), a deep teal, and Sand Dune (F0EDE5), a warm off-white. Day mode is Sand, which replaces Beige: Sand Dune for the page and the sidebar, a warm off-white for cards, panels and popups, and text tinted toward Cyprus. Cyprus is the new default accent for buttons, links, charts and the open page, and in dark mode it is a lighter teal. Anyone whose accent was Blue, the old default, moves to Cyprus once; Blue and the other accents can still be chosen in Settings › Appearance, and a Blue chosen from now on stays. What is urgent (danger and warning buttons, errors and alerts) is burgundy (731328). The invoice PDF’s letterhead colour, Messages and the New Load popup follow. White is still a choice under Light mode style.',
      },
    ],
  },
  {
    id: '1.51',
    date: '2026-12-04',
    title: 'Light and dark, as ink',
    changes: [
      {
        id: 'theme-ink', kind: 'Updated', section: 'Everywhere', title: 'One light / dark switch, and the change floods in like ink (live for every company)',
        details: 'The sun and moon beside Settings are now one switch: click it (or press Space or Enter on it) to go from light to dark and back; its knob slides to the one in use. Each switch floods the page with the other theme like ink spreading through water, out from the switch: fingers run ahead, droplets land before the front, and a few torn streaks of the old theme linger and dissolve, in about a second and a half. With reduce motion on in the device’s settings, or in a browser that cannot do it, the theme simply changes.',
      },
    ],
  },
  {
    id: '1.52',
    date: '2026-12-05',
    title: 'The ink, redone',
    changes: [
      {
        id: 'theme-ink-2', kind: 'Updated', section: 'Everywhere', title: 'The light / dark ink is drawn by the graphics card, and blended exactly (live for every company)',
        details: 'Switching between light and dark now floods the page with real ink: a bristled splash at the switch, fingers bursting out, a marbled front creeping across, and the last of the old theme backing into the far corner, in about a second and a half and never the same twice. The ink is drawn by the graphics card and every pixel is an exact blend of the two themes, so nothing fades, flickers or jumps at the start or the end, and the page stays usable underneath: click or scroll and the ink hurries out of the way. Switch again while it is spreading and the flood under way rushes to finish before the next sets off. Settings › Appearance › Theme floods the same way, from the button used. It runs in Chrome, Edge and other browsers built on Chromium, in Firefox, and in Safari (including every browser on an iPhone or iPad), each laid together the way that browser draws it exactly, on a device with a graphics card; with reduce motion on, in older versions of those browsers, or while a dialog is open, the theme simply changes.',
      },
      {
        id: 'dashboard-fit-steady', kind: 'Fixed', section: 'Dashboard', title: 'The dashboard no longer keeps re-fitting itself (live for every company)',
        details: 'At some window sizes the dashboard, fitted to the window, flipped between two sizes a thousandth apart on every frame, which cost smoothness everywhere on the page. It now settles on one.',
      },
    ],
  },
  {
    id: '1.53',
    date: '2026-12-05',
    title: 'Dark by default',
    changes: [
      {
        id: 'dark-default', kind: 'Updated', section: 'Everywhere', title: 'Kyngpyn is dark unless you choose light (live for every company)',
        details: 'Anyone who has not picked a theme now gets dark mode, on the website and in the app. A choice already made in Settings › Appearance › Theme, or with the switch beside Settings, is kept.',
      },
      {
        id: 'landing-brackets', kind: 'Updated', section: 'Website', title: 'The hero’s chevrons close round the name (live for every company)',
        details: 'On the public page, the truck’s chevron draws itself in, then the trailer’s comes in from the right of the screen and couples to it exactly as in the logo, and KYNGPYN is written out beside them. Then the two open out to either side onto the headline. Scrolling down then closes them round the name step by step while the top of the page stays put, before it moves on to How it works; scrolling back up opens them again. It plays the same on phones and tablets, sized to the screen. With reduce motion on, the top of the page is simply there.',
      },
      {
        id: 'journey-truck-clear', kind: 'Updated', section: 'Website', title: 'How it works: the truck is never behind the screen (live for every company)',
        details: 'In the How it works scene the camera now follows your truck and holds it, with the road it is on, in the open part of the scene: beside the Kyngpyn screen and above the card (on a phone, between the two). The screen stays where it is. On a short phone the screen and the card give up a little height to leave that room. Stepping back, the truck slips out of sight and is there again on arrival. The Play the load and Pause the town buttons are gone; with reduce motion on, the town stays still.',
      },
      {
        id: 'landing-dark-no-trial', kind: 'Updated', section: 'Website', title: 'The website is dark, and no longer offers a free trial (live for every company)',
        details: 'The public page is now dark, its miniature town at night with lit windows. The line under the headline is gone, and so is every free-trial button: the plans say Get started, and the question about trials is gone from the questions.',
      },
    ],
  },
  {
    id: '1.54',
    date: '2026-12-05',
    title: 'A bigger world',
    changes: [
      {
        id: 'journey-world-beyond', kind: 'Updated', section: 'Website', title: 'How it works: the world has no edges (live for every company)',
        details: 'The miniature world now goes on as far as any screen can see, so its edge never comes into view as the camera follows the truck. East is the sea: a container port with cranes and a ship alongside, a lighthouse, a beach with huts and umbrellas, a pier with a big wheel, an island the ferry crosses to, boats under sail, a liner, turbines offshore and one very large duck; the railway leaves the land on a causeway. South, a lake with a campsite, and an airfield. North, a stadium lit for a match, a fair with its big top and a balloon, and a drive-in showing a film. West, a farm with cows and a quarry. Between downtown and the yard there is now a city park. The mountains show their forested tiers and snow again.',
      },
      {
        id: 'journey-arrival', kind: 'Updated', section: 'Website', title: 'How it works arrives without a line across the page (live for every company)',
        details: 'Scrolling down from the top of the public page, How it works no longer starts at a hard edge. The scene rises out of the page’s own dark through a soft fade, the buildings come up out of the ground as it arrives, and its card and buttons come in last; leaving at the bottom, it sinks back into the page the same way.',
      },
      {
        id: 'landing-back-to-top', kind: 'New', section: 'Website', title: 'A back-to-the-top button when you scroll up (live for every company)',
        details: 'Scroll up anywhere on the public page and a round, pulsing arrow appears at the bottom right; press it to go back to the top. It goes away again as soon as you scroll down, and is never there near the top.',
      },
      {
        id: 'landing-intro-skip', kind: 'Fixed', section: 'Website', title: 'Scrolling during the opening no longer scrambles the logo (live for every company)',
        details: 'Scrolling before the opening animation had finished could leave an arrow sitting across the name. Scrolling now drops the opening: the name steps aside, the two arrows move straight to where the scroll has them, in half a second, and the name comes back between them.',
      },
    ],
  },
  {
    id: '1.55',
    date: '2026-12-05',
    title: 'Day and night on the website',
    changes: [
      {
        id: 'landing-day-night', kind: 'New', section: 'Website', title: 'A day / night switch on the public page (live for every company)',
        details: 'The public page’s top bar has the same sun-and-moon switch as the app, beside Open app. It is dark by default; switching floods the page with the other theme like ink, and the choice is kept on that browser. In day mode the pictures of Kyngpyn in How it works, and the dashboard below, are the app in its day mode too.',
      },
      {
        id: 'landing-coral', kind: 'Updated', section: 'Website', title: 'Coral for what you act on, and the world behind the opening (live for every company)',
        details: 'The public page now has an action colour, coral, across the colour wheel from Cyprus: the main buttons (See how it works, which only takes you down the page, stays in Cyprus), the words “dispatch” and “paid” in the headline, and your load in How it works (the truck, its label, the current step and the highlight on the Kyngpyn screen). Cyprus stays the brand colour. And the miniature world is now already there behind the top of the page, faint, coming forward as you scroll into How it works.',
      },
      {
        id: 'landing-opens-at-top', kind: 'Updated', section: 'Website', title: 'The public page always opens at its top (live for every company)',
        details: 'Reloading the public page puts it at the top, not where it was scrolled to. A link to one of its sections, opened afresh, still goes to that section.',
      },
      {
        id: 'landing-arrow-sharp', kind: 'Fixed', section: 'Website', title: 'The big arrows stay sharp after scrolling (live for every company)',
        details: 'After scrolling down and back up, the large arrows at the top of the public page could come back with a soft, jagged edge. They are now drawn afresh at every size.',
      },
    ],
  },
  {
    id: '1.56',
    date: '2026-12-05',
    title: 'Day and night, anywhere on the page',
    changes: [
      {
        id: 'journey-drive-steady', kind: 'Fixed', section: 'Website', title: 'Switching day and night mid-drive no longer makes the truck skip (live for every company)',
        details: 'Switching the theme while the truck was driving in How it works made the page hesitate, and the truck then leapt on towards its next stop to make up the time. The drive now runs on the scene’s own clock, so a hesitation only pauses it and it carries on from where it was. The switch itself is also lighter on big pages: the new colours are worked out once, not three times over.',
      },
      {
        id: 'landing-ink-deep', kind: 'Fixed', section: 'Website', title: 'Switching day and night far down the public page no longer washes it out (live for every company)',
        details: 'Switched far enough down the public page (from about the third step of How it works onwards), the ink showed both themes at once, a washed-out page, instead of flooding from one to the other. Chrome stops blending the ink’s layers once a page is scrolled that far, so for the moment of the switch the page is now held still exactly where it is, with nothing moving or jumping, and put back the instant the ink has settled. The app itself was never affected.',
      },
    ],
  },
  {
    id: '1.57',
    date: '2026-12-05',
    title: 'How it works: the scroll drives the truck',
    changes: [
      {
        id: 'journey-scroll-drives', kind: 'Updated', section: 'Website', title: 'How it works follows your scroll, smoothly (live for every company)',
        details: 'The load’s journey no longer plays as a set of separate drives between steps. The page’s scroll is now the journey’s own time: scrolling carries the truck along the road with the camera, a moment behind your hand and with no starts or stops, and scrolling back up drives it back. The step shown always matches where you have scrolled, so the words never wait for the truck. The step buttons still drive it to the next step at an easy pace, and a step far away (or Run it again) is a quick cut, not a race across the map.',
      },
      {
        id: 'journey-tractor-trailer', kind: 'New', section: 'Website', title: 'The truck starts alone and couples to its trailer, like the logo (live for every company)',
        details: 'Your truck now starts as a tractor on its own, with its trailer parked behind it at Home. When the load is dispatched the tractor backs under the trailer and couples, the way the small arrow of the logo meets the large one (the small arrow is the truck, the large one the trailer). The truck’s label carries the logo and its two arrows close as the two couple. The rig then bends at corners as a real one does. It leaves empty, is loaded at the cold store in Fresno and unloaded at the dock in Reno: a forklift works as you scroll, the label counts the pallets on and off, and the freight leaves the ground at the pickup and is set down at the drop.',
      },
      {
        id: 'journey-detail', kind: 'Updated', section: 'Website', title: 'A more detailed world, most of all at night (live for every company)',
        details: 'The truck is drawn in more detail (cab, sleeper, glass, stacks, a reefer unit, landing gear, wheels on both sides, headlamps that light the road at night). The roads have edge lines and lit street lamps with pools of light under them; the warehouses have skylights that glow at night, lights over their dock doors and plant on their roofs; the yard has painted bays for the fleet. The label for Home now sits over the yard, clear of the truck on a phone.',
      },
      {
        id: 'journey-lighter', kind: 'Updated', section: 'Website', title: 'How it works does less work while it holds still',
        details: 'Things that move are only redrawn while they are on screen, and the clouds and their shadows are now pictures of their own that the graphics card slides, so nothing is repainted for them. Holding at a step takes less of the page’s time than it did.',
      },
    ],
  },
  {
    id: '1.58',
    date: '2026-12-05',
    title: 'How it works: an even, unhurried drive',
    changes: [
      {
        id: 'journey-one-rig', kind: 'Fixed', section: 'Website', title: 'The truck no longer comes apart at corners, or is drawn wrongly from behind (live for every company)',
        details: 'Coupled, the truck and its trailer bent at each corner as two pieces, and for a moment one was drawn through the other; seen from behind, the trailer’s underframe was painted over its side. Coupled, the two are now one drawing that turns as one, and every vehicle is painted in an exact order worked out part by part, so no part can be painted over one in front of it. Cars passing the truck are ordered against it exactly too (they used to show through it now and then), and the street lamps all stand on the far side of the road, so nothing drives behind one.',
      },
      {
        id: 'journey-even-speed', kind: 'Updated', section: 'Website', title: 'The truck covers the same road for the same scroll, and has a top speed (live for every company)',
        details: 'Some scrolls made the truck race, because every step had the same stretch of the page however far the truck had to go. The journey is now laid out by road: a long drive takes more of the page, so the same scroll moves the truck the same distance everywhere. The truck pulls away and comes to a stop gently, never goes faster than its top speed however fast the page is scrolled, and if the page gets far ahead of it the scene fades, is there, and fades back, instead of racing to catch up. A step takes over as the truck sets off for it, so the long drive over the mountains plays under En route, with the load’s page beside it. The page is a little longer for it.',
      },
      {
        id: 'journey-counts', kind: 'Updated', section: 'Website', title: 'Pallets are counted one at a time, and the miles as they pass (live for every company)',
        details: 'The count of pallets on the truck’s label used to jump by several with each scroll. It now counts on and off a pallet at a time, however the page is scrolled. On the road from the pickup to the delivery the label counts the load’s miles as they go by, out of the 478 its page in Kyngpyn shows.',
      },
      {
        id: 'journey-way-on', kind: 'Updated', section: 'Website', title: 'The way on beats gently; the opening’s background is dimmer (live for every company)',
        details: 'The button that moves the load on (Book the load, Move to Dispatched … Run it again) now beats gently with a ring going out from it, so it is plain where to press; it is still while the pointer is on it and under reduced motion. Behind the opening, the world is dimmer than it was.',
      },
      {
        id: 'journey-fps', kind: 'New', section: 'Website', title: 'A frame-rate readout for testing, with ?fps on the address',
        details: 'Adding ?fps to the public page’s address shows a small readout in How it works: frames a second and the refresh rate of the screen it is on, the slowest frame in the last five seconds, how many of the screen’s refreshes were missed while the truck was driving, and the graphics card the browser is using. It is for checking smoothness on a real machine and is not shown otherwise.',
      },
    ],
  },
  {
    id: '1.59',
    date: '2026-12-05',
    title: 'How it works: lighter on fast screens',
    changes: [
      {
        id: 'journey-frame-cost', kind: 'Updated', section: 'Website', title: 'How it works keeps up with fast screens (live for every company)',
        details: 'Measured on a 165 Hz screen, the scene was missing about one refresh in twelve while the truck drove. Three things were costing most of each frame, and are gone. Each tick of the mile counter on the truck’s label made the browser restyle about 1,800 elements: the words are now changed in place. The browser searched all twenty thousand shapes of the world for what was under the pointer every frame the world moved: a sheet over the drawing now takes the pointer. And moving the truck or a car from one band of depth to the next rebuilt its whole drawing: they now change band only when something that could hide them stands near. The beat of the way-on button, the truck’s label and the clouds are moved by the graphics card alone. The readout shown with ?fps now also gives the scene’s own work a frame.',
      },
    ],
  },
  {
    id: '1.60',
    date: '2026-12-05',
    title: 'How it works: more of Kyngpyn on the long drive',
    changes: [
      {
        id: 'journey-asides', kind: 'New', section: 'Website', title: 'Between Dispatched and Delivered, the page shows more of what Kyngpyn does (live for every company)',
        details: 'From Dispatched to Delivered the truck has a long way to drive, and the same words and screen stayed beside it for many scrolls. Four more now come up on the way, each where it matters on the trip, each with its own Kyngpyn screen and the part of it pointed out. On the way to the pickup: the dock’s rules are on the load (each facility’s hours, appointments, time on site, lumper fees and what the driver needs). At the dock: every truck has its own chat, where its driver and dispatch talk and a photo of the paperwork can be saved to the load, with a note that a phone app for drivers is coming (messages, load details, paperwork). On the road: what the load earns (miles, line haul and rate per mile, driver pay, margin). Before it delivers: lining up the truck’s next load in the planner, which flags a truck with nothing booked. The step of the load they belong to stays lit below, and the step buttons still go from step to step. En route now takes over as the truck pulls away loaded. On a phone the camera holds the truck above whichever card is showing.',
      },
    ],
  },
  {
    id: '1.61',
    date: '2026-12-05',
    title: 'Light on the roads behind the opening',
    changes: [
      {
        id: 'landing-road-lights', kind: 'New', section: 'Website', title: 'The roads behind the opening are lit with moving trails of light (live for every company)',
        details: 'Behind the headline the world lies dimmed, and its roads now carry trails of light, the way a long exposure shows a road at night: on each side of every road a bundle of fine strands, mint one way and coral the other, each faintly lit all along with brighter pulses streaming down it, a white-hot head and a long tail. The strands add up to a bright core with a soft bloom, and round the road’s corners in a bend. They are switched on from your yard a moment after the page opens and spread out along the roads; they fade as the opening scrolls away and are gone before How it works begins. By day they are lines of teal and coral ink on the paper. With reduced motion they are there but still. A device that cannot keep up with them gets a lighter version (half the strands, no bloom), and the non-layered opening (?hero=plain) has none.',
      },
    ],
  },
  {
    id: '1.62',
    date: '2026-12-05',
    title: 'A smoother opening and a quicker switch between day and night',
    changes: [
      {
        id: 'landing-intro-waits', kind: 'Fixed', section: 'Website', title: 'The opening’s arrow no longer stutters as the page loads (live for every company)',
        details: 'The arrow began drawing itself the instant the page opened, while the browser was still busy building the world behind it, and stuttered. The opening now waits until the page has settled (a few frames that came on time), then plays on a clock of its own that goes on a frame at a time: a frame that comes late holds it up for a moment and never makes it leap. The light on the roads is made ready before anything moves and is switched on in step with it.',
      },
      {
        id: 'landing-clean-opening', kind: 'Updated', section: 'Website', title: 'Behind the opening there is only the dark ground and its lit roads (live for every company)',
        details: 'The trees, buildings and orchards of the world showed faintly behind the headline. They are now out of sight there: behind the opening lie only the ground and the roads with their light. Everything that stands comes up out of the ground and fades in as the opening scrolls away, as the light on the roads fades.',
      },
      {
        id: 'theme-switch-sooner', kind: 'Updated', section: 'Website', title: 'Switching day and night answers at once and sets off sooner (live for every company)',
        details: 'On the public page the ink set off a noticeable moment after the press. Three things changed. The switch’s knob now gives and slides the instant it is pressed, ahead of the page. On a scrolled page, the step that held the page still while the ink ran made the browser lay out the whole world again; in Chrome and Edge that step was not needed and is gone (it took a third of the wait). And while the page changes, the world stands still, so the browser is left to colour the page and run the ink, and nothing leaps when it goes on. What remains of the wait is the browser colouring the world’s twenty thousand shapes again, twice, which it does for any such change. The readout shown with ?fps now also gives the time from the press to the ink moving.',
      },
    ],
  },
  {
    id: '1.63',
    date: '2026-12-05',
    title: 'Behind the opening: the town, without its nature',
    changes: [
      {
        id: 'landing-town-behind', kind: 'Updated', section: 'Website', title: 'The warehouses, trucks and traffic are back behind the opening; only nature waits (live for every company)',
        details: 'Release 1.62 hid everything that stands behind the headline, which was more than was asked. The warehouses, the trucks in the yard and the traffic on the roads are there again, dimmed, as they were. What is held back is nature only: the trees, the orchards and the wooded hills (and their shadows), which fade in as the opening scrolls away. The world is drawn in two parts for it, the town alone and the whole of it over that, so everything keeps its place in front of and behind everything else.',
      },
      {
        id: 'world-no-ballfield', kind: 'Updated', section: 'Website', title: 'The ball field is gone from the park',
        details: 'The corner-shaped patch in the park beside the yard, a ball field, read as a stray shape behind the headline. It has been taken out; trees grow there now.',
      },
      {
        id: 'lights-through-switch', kind: 'Updated', section: 'Website', title: 'The light on the roads keeps moving while the page switches between day and night',
        details: 'While the page changes theme the world stands still, to leave the browser to it, and the light on the roads stopped with it. The light now keeps running through the change, in the colours of the moment.',
      },
    ],
  },
  {
    id: '1.64',
    date: '2026-12-05',
    title: 'The road lights never wait for the page',
    changes: [
      {
        id: 'lights-own-thread', kind: 'Updated', section: 'Website', title: 'The light on the roads runs on a thread of its own (live for every company)',
        details: 'The light on the roads was drawn by the page itself, so whenever the page was busy (working its colours out again, laying itself out) the light stopped with it. It now runs on a thread of its own and draws straight to the screen: the page only tells it where the scene is. With the page’s own thread held up for two and a half seconds in a test, the light went on moving at full rate. Where a browser cannot give it a thread, it runs as before.',
      },
      {
        id: 'theme-switch-aside', kind: 'Updated', section: 'Website', title: 'At the top of the page, switching day and night makes the browser do a third of the work (live for every company)',
        details: 'Before the ink can move, the browser colours the whole page again, and for that moment nothing on the page can move. Behind the opening nature is out of sight, and it is two thirds of the world’s shapes: it is now set aside for the switch, so the browser has about 17,000 elements to go through where it had 44,000, and that moment is shorter by as much. Nature is brought back, in the new colours, when the browser is next at rest or as soon as it is scrolled into sight. Lower down the page, where all of the world is in view, the moment is as long as it was. The part of the page the ink has not yet reached is a picture of the old theme until it does, so the light there is held for that second.',
      },
      {
        id: 'world-bandstand', kind: 'Updated', section: 'Website', title: 'The park’s bandstand waits with the trees',
        details: 'The bandstand in the park showed as a stray shape behind the opening by day. It now belongs with the park’s trees: out of sight behind the opening, fading in with them.',
      },
    ],
  },
  {
    id: '1.65',
    date: '2026-12-05',
    title: 'The road lights merge at junctions, and come to rest for a change of theme',
    changes: [
      {
        id: 'lights-junctions', kind: 'Fixed', section: 'Website', title: 'The light on the roads no longer crosses itself where roads meet (live for every company)',
        details: 'Each road carried its own two bundles of light, so where a side road met another the strands crossed in a grid. The light now follows the road network as traffic does, keeping to the right and, at a junction, hugging the kerb: it bends into the road that joins, or runs straight on where there is none. No line of it crosses another anywhere (a test checks every road of the world). The colours go by the way the light is heading: mint coming toward you, coral going away, as a road at night shows headlamps and tail lamps, and where a bend changes that the colour changes through the bend. Where a road ends, its light fades in and out.',
      },
      {
        id: 'theme-switch-rest', kind: 'Updated', section: 'Website', title: 'Everything comes to rest before the ink sets off, and picks up after it (live for every company)',
        details: 'The browser makes the ink from a still picture of the page, so the light on the roads (and the traffic) was caught mid-step in it: it stopped dead, and where the ink’s edge met it, the still light and the moving light did not match, which showed as a shake. Now, when the switch is pressed, the light and the world slow smoothly to rest over about a sixth of a second, the ink sets off from a page that is still, and afterwards they pick up speed again over the best part of a second. The switch’s knob still moves the instant it is pressed; the ink sets off that sixth of a second later than it did.',
      },
    ],
  },
  {
    id: '1.66',
    date: '2026-12-05',
    title: 'The road lights no longer flash as day and night change',
    changes: [
      {
        id: 'theme-switch-no-flash', kind: 'Fixed', section: 'Website', title: 'The light on the roads keeps its colours until the ink is on the screen (live for every company)',
        details: 'As the theme changed, the light on the roads (drawn on a thread of its own, and shown the moment it is drawn) took the new theme’s colours while the page was still working its own out: for a moment the old page showed the new light, then the ink’s picture of the old page came up and the light went back, which looked like a shake. The light now keeps the old colours until that picture is on the screen, and changes under it. Checked picture by picture in both directions, and on a page scrolled a little: from the light coming to rest until the ink reaches it, nothing on the roads changes at all.',
      },
    ],
  },
  {
    id: '1.67',
    date: '2026-12-05',
    title: 'The landing page opens plain, with the logo first',
    changes: [
      {
        id: 'landing-opens-plain', kind: 'Updated', section: 'Website', title: 'The page opens in one plain colour, the logo comes first, and everything else follows (live for every company)',
        details: 'As the page loaded, the world behind the opening could be seen being put together: it came up in pieces while the browser was still busy with it. The page now opens plain, dark by night and sand by day, and stays plain while the world is built and painted out of sight. The logo is the first thing on it: the truck’s chevron draws in, the trailer’s couples, the name is written. Once the logo is whole, the top bar, the world behind and the light on its roads fade in together, and then the logo opens onto the headline. The plain colour is the page’s own from the very first moment (before, it was the app’s grey or black for an instant, then the page’s). If the page is scrolled before the logo is done, or the device asks for reduced motion, everything comes in as soon as the page has settled.',
      },
    ],
  },
  {
    id: '1.68',
    date: '2026-12-06',
    title: 'The world in How it works is drawn in 3D',
    changes: [
      {
        id: 'world-in-3d', kind: 'Updated', section: 'Website', title: 'How it works is a real 3D miniature world, lit by the sun by day and by its lamps by night (live for every company)',
        details: 'The world behind How it works was flat shapes. It is now drawn in 3D on the graphics card, seen from the same angle as before, so the places’ names, the truck’s tag and the light on the roads stand where they did. The sun casts soft shadows and everything standing on the ground is shaded at its foot. Your truck is a coral rig with a cab, a reefer trailer and the brand’s mark on its side; the traffic, forklifts, people, ferries and the container train are modelled too. Warehouses have ribbed walls, dock doors and roof lights; offices have floors of glass; the port has ship-to-shore cranes at work, ribbed containers, a container ship and a lighthouse; the water moves and laps at the shore. Trees are faceted in two greens and the mountains are terraced, with snow on top. By night windows light up one by one, lamps glow, and the lights by the water are mirrored in it. The 3D drawing loads in a file of its own once the page has opened, and the page still opens plain with the logo first. On phones it is drawn without the glow, to keep it smooth.',
      },
    ],
  },
  {
    id: '1.69',
    date: '2026-12-07',
    title: 'How it works shows Kyngpyn itself, live, over a closer and livelier world',
    changes: [
      {
        id: 'landing-live-app', kind: 'New', section: 'Website', title: 'The pictures of the app in How it works are the app itself, live (live for every company)',
        details: 'Beside the world, each step showed a picture of a Kyngpyn page. Each now shows the page itself, running on demo data on a pane of glass: Loads, the planner, the load’s own page, the truck’s chat, delivered loads not yet invoiced, open invoices and payroll, and the dashboard further down. A pointer shows what is pressed and the page answers as it does in the app. Moving the load to its next stage there moves the journey and the truck with it, and the journey moves the load. Replay plays a step’s pointer again; Try it hands the page to the visitor. The demo keeps to itself: nothing a visitor does there reads or changes their own Kyngpyn data.',
      },
      {
        id: 'landing-zoom', kind: 'Updated', section: 'Website', title: 'The page opens on the wide view and moves in close as How it works begins, the same on every monitor (live for every company)',
        details: 'The opening shows the world from far out, with the light running along its roads, as it did at first. Scrolling into How it works, the view moves in smoothly to the truck, and out again on the way back up. The page and the world are sized from the window, so a small monitor and a large one show the same picture; a phone keeps its own layout. What no screen can reach is no longer built. On a fast computer the world is drawn at its best quality, whatever the screen’s refresh rate.',
      },
      {
        id: 'world-detail', kind: 'Updated', section: 'Website', title: 'The world in How it works has real detail, and more of it moves (live for every company)',
        details: 'Your truck is a detailed rig: its wheels roll and steer, the cab leans into bends and dips under braking, its brake lights and turn signals work, and its trailer’s doors open at the delivery dock. Roads have worn asphalt, markings, kerbs, pavements and traffic lights that change. The houses, the warehouses with their dock doors and the towers in town are modelled, not boxes. There is a container yard where a crane sets containers on yard trucks, people who walk and talk, forklifts carrying pallets, a tractor ploughing, cows, a fountain, a mail van on its round, boats on the pond, and hot-air balloons over the hills. When the load is invoiced a paper invoice flies to the customer’s tower, and when it is paid the tower marks it.',
      },
      {
        id: 'world-night', kind: 'Updated', section: 'Website', title: 'By night the world is lit so its detail shows (live for every company)',
        details: 'The moon is brighter, and lamps, docks, shop fronts and windows throw pools of light on the ground. Your truck’s headlights light the road ahead and it keeps its colour in the dark. Windows go on and off through the night.',
      },
    ],
  },
  {
    id: '1.70',
    date: '2026-12-07',
    title: 'Day mode by default, a website that opens smoothly, unbroken light on the roads, and small things put right',
    changes: [
      {
        id: 'lights-unbroken', kind: 'Fixed', section: 'Website', title: 'The light on the roads has no gaps, and is a little brighter (live for every company)',
        details: 'Behind the page’s opening, the trails of light along the roads were cut wherever a building, a signal post or a sign stood in front of the road, and faded to nothing where a road ended. The light is now laid over everything, so every trail runs whole; where a road ends it turns round and comes back down the other side, so no trail stops anywhere. The trails are a little brighter, by night and by day. If the page was busy for a moment while loading, the light could stay thinned out for the rest of the visit; it now comes back in full.',
      },
      {
        id: 'theme-switch-clean', kind: 'Fixed', section: 'Website', title: 'The day and night switch sits straight, with a clean sun and moon (live for every company)',
        details: 'On the website the switch’s knob sat a pixel high and to the left in its pill, and the sun looked like a cog. The knob is now exactly centred at every window size, the switch is drawn on whole pixels so nothing about it is soft, and the sun and the moon are redrawn: a round sun with eight even rays and a plain crescent. The same switch in the app’s sidebar has the new sun and moon too.',
      },
      {
        id: 'landing-load', kind: 'Updated', section: 'Website', title: 'The website opens smoothly: the logo starts at once, and nothing holds it up while it draws (live for every company)',
        details: 'The world behind the page had grown, and it was all built in one go as the page opened, so the page stood plain for a while before the logo began, and the logo could stall as it drew. The world is now built a little at a time between the screen’s frames while the logo draws, its heavy graphics work waits until the logo is whole, and it is shown only once it is complete. The finished picture is the same. On a slow computer the bar and the headline can now come in a moment before the world fades in behind them; someone who scrolls straight into How it works sees the words and the live screens at once and the world a moment later.',
      },
      {
        id: 'world-overlaps', kind: 'Fixed', section: 'Website', title: 'Moving things in the world no longer pass through other things (live for every company)',
        details: 'Every moving thing was measured against everything near it, and what overlapped was put right: people who walked through parked cars, a garage and garden walls now keep to the pavement; two people who walked on the water beside the pier walk on its deck; the fishing boat no longer sails through the moored sailboat, nor a rowing boat through the swan; birds no longer fly through the tall tower; a truck rounding the corner by the cold store no longer looks as if it is on its roof; and a car waiting at a junction now lets your trailer swing past before it sets off. People whose paths cross at an angle can still brush past each other for a moment.',
      },
      {
        id: 'day-by-default', kind: 'Updated', section: 'Website', title: 'Day mode is the default everywhere (live for every company)',
        details: 'The website and the app now open in day mode. Night mode is one press of the sun-and-moon switch away, and a choice of night is remembered. Because night used to be the default, every browser and account is put back to day once; after that, whatever is chosen stays.',
      },
      {
        id: 'world-small-fixes', kind: 'Fixed', section: 'Website', title: 'Your truck’s headlights when backing, and the trucks in the container yard (live for every company)',
        details: 'By night your truck’s headlight beams could point sideways while it backed up to a dock; they now always point where the cab faces. In the container yard, a truck driving behind the tall stacks looked as if it stood inside them; its lane is further back, with ground showing between.',
      },
    ],
  },
  {
    id: '1.71',
    date: '2026-12-10',
    title: 'A lighter website: the same picture, with far less memory and work',
    changes: [
      {
        id: 'landing-lighter', kind: 'Updated', section: 'Website', title: 'The website uses far less memory and asks less of the graphics card, so laptops stay cooler (live for every company)',
        details: 'The world in How it works looks exactly as before, but the page no longer keeps a second copy of the whole world in its own memory once the graphics card has it, stores the world more compactly, and drops a shadow layer that was never used. On a laptop’s high-density screen (a MacBook’s, for one) the picture is smoothed with two samples a pixel instead of four, which looks the same at that density and halves the largest thing the page holds. The light on the roads is drawn at most 60 times a second, however quick the screen. On a 13-inch MacBook the page’s own memory falls by about half and its graphics memory by about a third.',
      },
      {
        id: 'landing-tree-shadows', kind: 'Updated', section: 'Website', title: 'A lighter world, the same on every device (live for every company)',
        details: 'Trees were well over half of everything the graphics card drew, twice every frame with their shadows. They are now made with fewer corners (their crowns still lit as rounded clumps), and in the woods away from your truck’s road one tree in three is left out; the woods the road passes stay whole. Some forty people are about instead of seventy-five: everyone near the road, and one in three further off. Parked cars have simpler rounded corners. Every device draws this same world: about a third less of it than before.',
      },
      {
        id: 'landing-busy-laptops', kind: 'Updated', section: 'Website', title: 'On a laptop that cannot keep up, the world eases off at once and stays smooth (live for every company)',
        details: 'The world in How it works picks how much detail to draw from how quickly the computer keeps up. It now starts a step lower on laptops whose graphics are built in (most office laptops) and on Macs, and steps up within seconds if there is room. When frames really are slow it steps down after a single second, two steps at once if very slow, and shows the change straight away instead of waiting for the page to be scrolled. Below the lightest level it had, there is now one more for a computer busy with other work: the same picture, drawn thirty times a second, steady rather than uneven. A computer with a graphics card of its own is unchanged.',
      },
      {
        id: 'landing-memory-2', kind: 'Updated', section: 'Website', title: 'The website lets go of memory it does not need (live for every company)',
        details: 'The picture of the world no longer keeps a full-size depth layer it never used. While the light on the roads is faded out (all the way through How it works) its canvas is let go, and made again when you scroll back up to it. Once you read on past How it works, to the prices and the questions, the world lets go of its picture’s layers and its shadows, and makes them again before you scroll back to it. Nothing looks different.',
      },
      {
        id: 'landing-scroll-smooth', kind: 'Fixed', section: 'Website', title: 'Scrolling the website no longer stalls on laptops (live for every company)',
        details: 'The opening’s logo, and the journey through How it works, asked the browser where things were on the page at every step of a scroll, just after moving things, so the browser laid out the whole page again each time: on a busy laptop, a large part of every frame. They now keep where things are and read it again only when the page changes size. On a laptop whose graphics are built in, the world starts at its lightest level while it is dimmed behind the opening, judges after about a second instead of two and a half, steps up there if the laptop keeps up, and once you scroll into the journey only steps down, never up (a step up there made its picture again mid-drive, a stall you could see).',
      },
      {
        id: 'landing-intro-smooth', kind: 'Fixed', section: 'Website', title: 'The opening logo draws itself smoothly (live for every company)',
        details: 'While the logo’s chevrons and name drew themselves, the page was also laying out and building the 3D world and loading the live screens of How it works, and on a slower computer the logo stuttered. The logo, and the bar and headline coming in after it, are now the only thing the page does then: the world is built just after, and the live screens load once you start to scroll or a few seconds on. The world fades in a moment later than before.',
      },
      {
        id: 'landing-far-lighter', kind: 'Updated', section: 'Website', title: 'Away from your truck’s road, the world is drawn more simply (live for every company)',
        details: 'Your truck, the road, and everything beside it are drawn as before. Further off (the woods, the hills, the far side of town) things no longer cast shadows from the sun, though the ground at their foot is still shaded, and the trees there are made more simply. Every frame now asks about half as much of the graphics card as it did before this round of work began.',
      },
      {
        id: 'landing-fast-scroll', kind: 'Fixed', section: 'Website', title: 'Scrolling fast through How it works keeps the world in view (live for every company)',
        details: 'Scrolled quickly, the world used to fade to the page’s colour and stay blank until the scrolling slowed. It now keeps up with the page: the truck is wherever the page is, its loading done as it passes, so you always see where you are. A jump in one go (the End key, a link) no longer leaves it blank either.',
      },
      {
        id: 'landing-world-still', kind: 'Fixed', section: 'Website', title: 'How it works is never blank while its world loads (live for every company)',
        details: 'The 3D world takes a few seconds to load after the logo. Until now, someone who scrolled straight down saw a plain page there. Now, as soon as the logo is whole, the light on the roads comes on first; a still picture of the world fades in under it a moment later (dimmed behind the opening as the world is, in day or night); and the live world fades in over that when it is ready. Nothing pops in. Scrolling down early also starts the world loading straight away, instead of after a short pause.',
      },
      {
        id: 'landing-lighter-life', kind: 'Updated', section: 'Website', title: 'How it works has less moving about, so it runs more lightly (live for every company)',
        details: 'Your truck is now the only vehicle on the roads: the other traffic is gone. So are the extras that only decorated the world: the farm tractor and the cows, the joggers and the dog walker, the mail van, the drone, the fountain, the hot-air balloons, the kite, the birds and the rowing boats. People, forklifts and the cranes are drawn only while they are on the screen (with their shadows), and each person is made of half as many pieces as before, too small on screen to tell. Your truck, its freight, the forklifts that load it, the train and the ferries are as they were.',
      },
      {
        id: 'landing-top-quality-lighter', kind: 'Updated', section: 'Website', title: 'How it works asks much less of computers with their own graphics card (live for every company)',
        details: 'On the best quality, the world was drawn at twice the sharpness on sharp screens (a Retina laptop, a 4K monitor) and with shadows that soften away from what casts them, which together made each frame about three times the work. The world is now drawn at the screen’s ordinary sharpness on every computer, with plain soft shadows, keeping its smooth edges, its depth of field and its glow. On a sharp screen the world looks a little softer; the words, buttons and live screens over it are as sharp as before.',
      },
      {
        id: 'landing-opening-smooth', kind: 'Fixed', section: 'Website', title: 'The landing page’s opening no longer stutters, and the world behind it comes alive sooner (live for every company)',
        details: 'As the logo opened out onto the headline, the page was busy building the world behind it at the same moment, and the opening could stutter. That opening is now played by the browser’s compositor, so the page’s other work cannot hold it up. The world’s layout is also worked out on a background thread from the moment the page opens, and the world is built as soon as the logo is whole, without the wait it had before, so the still picture behind the headline gives way to the moving world about two seconds sooner.',
      },
      {
        id: 'landing-ground-lighter', kind: 'Updated', section: 'Website', title: 'The ground in How it works is about a quarter cheaper to draw (live for every company)',
        details: 'The ground under the world is the largest single thing on screen, and its look was worked out afresh for every pixel. The light the sky gives it is now worked out once per corner of the ground instead (the ground is flat and seen from one direction, so it comes out the same); its finest grain, faint footpaths and flowers in the bushes are left out, as they already were on phones; and detail too fine to show at the current distance is no longer worked out at all. The world looks the same.',
      },
      {
        id: 'landing-world-sooner-windows', kind: 'Fixed', section: 'Website', title: 'The world behind the landing page’s headline starts moving sooner, especially in Chrome on Windows (live for every company)',
        details: 'While the 3D world gets ready, a still picture of it stands in its place, and on some computers it stayed still for several seconds. Most of that wait was the graphics card preparing the world’s shaders, which on Windows is slow and only began once the whole world was built. They are now prepared while the world is being built, on the graphics card’s own threads where it has them, and the world is shown as soon as the shaders for what is on screen are ready; those it needs later (the other theme, nature fading in) follow in the background.',
      },
      {
        id: 'landing-world-no-freeze', kind: 'Fixed', section: 'Website', title: 'The world behind the landing page’s headline no longer stops for a moment just after it appears (live for every company)',
        details: 'Just after the world replaced its still picture, it made the sky it mirrors for the other theme, and threw away and made again the programs the graphics card needs for that, which on Windows is slow: the world stood still for a moment before it moved. Both skies are now made while the world is built, with their programs made once, and nothing is prepared after it appears: it moves from the moment it is shown. And as some computers (Chrome on Windows) finish preparing a shader only when something is first drawn with it, the whole world is drawn once while no one sees it, and the world’s first frames are drawn under its still picture, which fades only once they are done.',
      },
      {
        id: 'landing-world-continues-still', kind: 'Fixed', section: 'Website', title: 'The world behind the landing page’s headline carries on from its still picture instead of jumping back (live for every company)',
        details: 'The still picture shown while the world gets ready was taken at one moment of the world’s own clock, and the live world began at another, so as it took over, the yard tractor by the crane seemed to jump backwards, stand for a moment and then drive on. The live world now begins at exactly the moment of the still picture, and the pictures were taken again at a moment when that tractor is drawing up to the crane, so the world is moving from the instant it appears.',
      },
      {
        id: 'landing-phone-pass', kind: 'Fixed', section: 'Website', title: 'The landing page on phones: a wider view of the world, nothing jumping or covered, smoother steps (live for every company)',
        details: 'On a phone the world was drawn about as large as on a desktop, the truck a quarter of the screen wide, with no room for it and its label between the step’s screen and its card: the label slid under the screen’s captions and the truck under the card. The world is now drawn about a third smaller on phones, the label sits closer over the truck, and the screen gives up a little height on short phones, so both stand clear. The live demos no longer move the page: opening a dialog in one (the planner’s, the invoice’s) made the browser scroll the page to show it, which sent the journey backwards on its own. Each step’s card and demo are now drawn in pieces between frames, so a phone keeps scrolling smoothly as they change. The button back to the top no longer stands over the step’s card on a phone, place names no longer sit on the row of steps, and the still picture shown while the world gets ready lines up with the world on every phone. A phone held on its side gets a layout of its own: the opening fits the screen, and along the journey the card stands at the left with the world beside it.',
      },
      {
        id: 'landing-no-pricing', kind: 'Updated', section: 'Website', title: 'The landing page no longer shows prices (live for every company)',
        details: 'The pricing section, its table of plans and the Pricing links in the top bar and the footer are gone from the landing page. The page goes from the product straight to what is coming soon. Nothing changes in the app: companies are billed as before.',
      },
      {
        id: 'landing-tall-screens', kind: 'Fixed', section: 'Website', title: 'The landing page on tall screens: the whole road network at the opening, and no half-covered picture while it loads (live for every company)',
        details: 'On a screen taller than it is wide at a desktop width (a tablet held upright, or a phone showing the desktop site), the world was drawn by the screen’s height, twice as close as anywhere else: the opening showed a single road across its words instead of the network of lit roads, and the journey was closer still. It now goes by the screen’s width, as far out as the world reaches, and the journey still zooms in from it. The picture shown while the world gets ready covered only part of such a screen; it is now always shown at the world’s own scale with the truck where the world holds it, from a picture taken for that shape of screen, so it covers the screen and the world replaces it in place.',
      },
      {
        id: 'landing-parallax-footer', kind: 'New', section: 'Website', title: 'The landing page ends on the Kyngpyn logo, and its footer slides up over it as frosted glass (live for every company)',
        details: 'The last part of the landing page is now the Kyngpyn logo, drawn large under “Ready to run your next load on Kyngpyn?” and the way to start, and held still there. As the page reaches its end the footer slides up over it as a pane of dark frosted glass, the logo and the words blurred behind it, while the words rise a little and the button grows smaller. The footer lists what is in Kyngpyn and has a way back to the top. With reduced motion nothing moves but the page itself.',
      },
      {
        id: 'landing-coming-soon', kind: 'Updated', section: 'Website', title: 'The landing page’s questions are replaced by what is coming soon (live for every company)',
        details: 'The questions section near the end of the landing page is gone. In its place, Coming soon names what is not in Kyngpyn yet: a phone app for drivers (messages, load details and paperwork), and emails and texts sent by Kyngpyn itself, with how each is done today. Partner carriers and the ways drivers are paid are in Kyngpyn already and are shown along How it works. The footer’s Questions link now goes to Coming soon.',
      },
      {
        id: 'landing-world-front-first', kind: 'Fixed', section: 'Website', title: 'The landing page’s world comes in already moving, what is on the screen first (live for every company)',
        details: 'Behind the opening, a still picture of the world was shown while the world itself was made, and then the world took over and set off: for a few seconds the truck and everything else stood still, then started moving. Now the light on the roads moves over the page until the world comes in over it, already moving, and the still picture is kept for a reader who scrolls on before the world is ready. The world is also made in two parts: first what is on the screen and just round it, with everything that moves, so it is shown sooner; then the rest, beyond the screen’s edges, a little between frames while it moves, nearest first, each part put in as it is ready and before the journey gets there.',
      },
      {
        id: 'motto-kingpin', kind: 'New', section: 'Website', title: 'The landing page opens on Kyngpyn’s motto: the kingpin of your operation (live for every company)',
        details: 'A kingpin is the pin that locks a trailer to its truck, as the two chevrons of the Kyngpyn logo lock together. The landing page’s opening headline is now the motto, “The kingpin of your operation.”, between the logo’s two chevrons, with kingpin in the accent colour. It is said there only. On the narrowest phones the headline and its button are a little smaller, so they stand clear of the chevrons.',
      },
      {
        id: 'landing-phone-demos', kind: 'Fixed', section: 'Website', title: 'The landing page on phones: the live demos open full size, and a thumb on one scrolls the page (live for every company)',
        details: 'On a phone, each step’s live demo of Kyngpyn sits small over the world, too small to use, and a thumb that landed on it while scrolling held the page still. Now a thumb on it scrolls the page like anywhere else, and a tap on it (or Try it) opens it to fill most of the screen, solid and readable, over a shade, with Done below it; it scrolls on its own and nothing behind it moves, and a tap on the shade or Done closes it. The round button back to the top also stands aside at the end of the page, where it covered the logo. On a computer the demos are as before.',
      },
    ],
  },
];

export const releaseIndex = (id: string) => RELEASES.findIndex((r) => r.id === id);
export const BASELINE = RELEASES.find((r) => r.baseline) ?? RELEASES[0];
export const LATEST = RELEASES[RELEASES.length - 1];

// The release a change belongs to.
export function releaseOf(changeId: string): Release | undefined {
  return RELEASES.find((r) => r.changes.some((c) => c.id === changeId));
}
