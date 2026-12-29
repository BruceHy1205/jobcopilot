/** Parses a money token. `eu` treats `.` groups of three digits as thousands. */
export function parseMoneyToken(raw: string, style: 'us' | 'eu'): number | undefined {
  const token = raw.trim().toLowerCase().replace(/\s+/g, '');
  const kilo = token.endsWith('k');
  const body = kilo ? token.slice(0, -1) : token;
  let value: number;
  if (style === 'eu') {
    if (/^\d{1,3}(\.\d{3})+$/.test(body)) value = Number(body.replace(/\./g, ''));
    else if (/^\d+,\d{1,2}$/.test(body)) value = Number(body.replace(',', '.'));
    else if (/^\d+$/.test(body)) value = Number(body);
    else return undefined;
  } else {
    const cleaned = body.replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(cleaned)) return undefined;
    value = Number(cleaned);
  }
  if (!Number.isFinite(value)) return undefined;
  return kilo ? value * 1000 : value;
}

export function annual(amount: number, unit: 'year' | 'month' | 'hour', months = 12): number {
  if (unit === 'month') return amount * months;
  if (unit === 'hour') return amount * 2080;
  return amount;
}
