// The marketing page: what it says matches what RunTruck does and bills.
import { describe, expect, it } from 'vitest';
import { PLANS, TRIAL_DAYS, monthlyPrice, type ClientCompany } from './companies';
import { FAQS, FEATURES, JOURNEY, PRICING, contactHref } from './site';

describe('the load’s journey', () => {
  it('runs from booked to paid', () => {
    expect(JOURNEY[0].status).toBe('Booked');
    expect(JOURNEY[JOURNEY.length - 1].status).toBe('Paid');
  });
});

describe('what the page says', () => {
  it('quotes the prices RunTruck bills', () => {
    const company = (plan: 'Starter' | 'Growth', trucks: number) => ({ plan, trucks, customPrice: null }) as unknown as ClientCompany;
    expect(PRICING[0].price).toBe(`$${PLANS.Starter.perTruck}`);
    expect(PRICING[0].note).toContain(`$${monthlyPrice(company('Starter', 10))} a month`);
    expect(PRICING[1].price).toBe(`$${PLANS.Growth.perTruck}`);
    expect(PRICING[1].note).toContain(`$${monthlyPrice(company('Growth', 40))?.toLocaleString('en-US')} a month`);
  });

  it('quotes the real length of the trial', () => {
    expect(FAQS.some((f) => f.a.includes(`${TRIAL_DAYS} days`))).toBe(true);
  });

  it('has no empty entries', () => {
    for (const x of [...FEATURES, ...JOURNEY]) expect(x.title && x.body).toBeTruthy();
    for (const f of FAQS) expect(f.q && f.a).toBeTruthy();
  });

  it('sends the trial buttons to the Get started section until there is a contact address', () => {
    expect(contactHref('Trial')).toMatch(/^(#start|mailto:)/);
  });
});
