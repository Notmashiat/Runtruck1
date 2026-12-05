import { contactHref } from '../../data/site';
import { LOGIN_REQUIRED } from '../../lib/account';

// Where the marketing page's buttons go, shared by the 3D page and the flat one.

// What the buttons into the app say: there is no login while it is switched off (lib/account.ts).
export const OPEN_APP = LOGIN_REQUIRED ? 'Log in' : 'Open app';

const ASK = 'Company name:\nNumber of trucks:\nYour name:\nPhone:';
export const trialHref = contactHref('Kyngpyn free trial', ASK);   // the 3D page's (no longer shown)
export const startHref = contactHref('Getting started with Kyngpyn', ASK);
export const salesHref = contactHref('Kyngpyn for a larger fleet', ASK);
