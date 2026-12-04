// Settings saved before release 1.50, when Blue was the default accent.
import { describe, expect, it } from 'vitest';
import { mergeSettings } from './settings';

describe('the move to the Cyprus accent', () => {
  it('moves a Blue saved before release 1.50 to Cyprus', () => {
    const s = mergeSettings({ appearance: { theme: 'Light', accent: 'Blue', darkStyle: 'Midnight' } });
    expect(s.appearance.accent).toBe('Cyprus');
    expect(s.appearance.theme).toBe('Light');
  });

  it('keeps any other accent saved before then', () => {
    expect(mergeSettings({ appearance: { accent: 'Teal' } }).appearance.accent).toBe('Teal');
  });

  it('keeps a Blue chosen since', () => {
    expect(mergeSettings({ appearance: { accent: 'Blue', palette: 'cyprus-sand' } }).appearance.accent).toBe('Blue');
  });

  it('gives Cyprus to settings never saved', () => {
    expect(mergeSettings(null).appearance.accent).toBe('Cyprus');
    expect(mergeSettings({}).appearance.accent).toBe('Cyprus');
  });
});
