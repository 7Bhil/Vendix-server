export function normalizeBeninPhone(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[\s().-]/g, '');
  if (!cleaned) return '';

  if (/^\+22901\d{8}$/.test(cleaned)) return cleaned;
  if (/^22901\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^0022901\d{8}$/.test(cleaned)) return `+${cleaned.slice(2)}`;
  if (/^01\d{8}$/.test(cleaned)) return `+229${cleaned}`;
  if (/^\+229\d{8}$/.test(cleaned)) return `+22901${cleaned.slice(4)}`;
  if (/^229\d{8}$/.test(cleaned)) return `+22901${cleaned.slice(3)}`;
  if (/^00229\d{8}$/.test(cleaned)) return `+22901${cleaned.slice(5)}`;
  if (/^\d{8}$/.test(cleaned)) return `+22901${cleaned}`;

  return cleaned;
}
