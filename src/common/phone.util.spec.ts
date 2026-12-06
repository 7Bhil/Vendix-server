import { normalizeBeninPhone } from './phone.util.js';

describe('normalizeBeninPhone', () => {
  it('normalise un ancien numéro béninois à 8 chiffres vers +22901XXXXXXXX', () => {
    expect(normalizeBeninPhone('44242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('97 00 00 01')).toBe('+2290197000001');
  });

  it('normalise un numéro national à 10 chiffres commençant par 01', () => {
    expect(normalizeBeninPhone('0144242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('01-97-00-00-01')).toBe('+2290197000001');
  });

  it('normalise les formats avec indicatif 229, +229 ou 00229 (8 ou 10 chiffres)', () => {
    expect(normalizeBeninPhone('22944242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('+22944242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('0022944242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('2290144242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('002290144242964')).toBe('+2290144242964');
    expect(normalizeBeninPhone('+2290144242964')).toBe('+2290144242964');
  });

  it('retourne une chaîne vide pour une entrée non-string ou vide', () => {
    expect(normalizeBeninPhone('')).toBe('');
    expect(normalizeBeninPhone(null)).toBe('');
    expect(normalizeBeninPhone(undefined)).toBe('');
  });
});
