import type { JdFacts } from '../../types/screening.js';
import { annual, parseMoneyToken } from './money.js';

type Salary = NonNullable<JdFacts['salary']>;

const NEGOTIABLE_RE = /面议|薪资面议|negotiable|competitive salary|salary commensurate/i;
const RANGE_SEP = String.raw`[-~～–—到至]|to`;

function range(text: string, pattern: RegExp): RegExpMatchArray | null {
  return pattern.exec(text);
}

function cn(text: string): Salary | undefined {
  const withMonths = range(
    text,
    new RegExp(
      String.raw`(\d+(?:\.\d+)?)\s*(?:${RANGE_SEP})\s*(\d+(?:\.\d+)?)\s*[kK]\s*[·•*x×]?\s*(\d{1,2})\s*薪`,
    ),
  );
  if (withMonths) {
    const months = Number(withMonths[3]);
    return {
      min: annual(Number(withMonths[1]) * 1000, 'month', months),
      max: annual(Number(withMonths[2]) * 1000, 'month', months),
      currency: 'CNY',
      period: 'year',
      months,
      raw: withMonths[0],
    };
  }

  const monthlyK = range(
    text,
    new RegExp(String.raw`(\d+(?:\.\d+)?)\s*(?:${RANGE_SEP})\s*(\d+(?:\.\d+)?)\s*[kK](?:\s*[/／每]\s*月)?`),
  );
  if (monthlyK) {
    return {
      min: annual(Number(monthlyK[1]) * 1000, 'month'),
      max: annual(Number(monthlyK[2]) * 1000, 'month'),
      currency: 'CNY',
      period: 'year',
      months: 12,
      raw: monthlyK[0],
    };
  }

  const wanMonth = range(
    text,
    new RegExp(
      String.raw`(\d+(?:\.\d+)?)\s*(?:${RANGE_SEP})\s*(\d+(?:\.\d+)?)\s*万\s*[/／每]\s*月`,
    ),
  );
  if (wanMonth) {
    return {
      min: annual(Number(wanMonth[1]) * 10000, 'month'),
      max: annual(Number(wanMonth[2]) * 10000, 'month'),
      currency: 'CNY',
      period: 'year',
      months: 12,
      raw: wanMonth[0],
    };
  }

  const annualWan = range(
    text,
    new RegExp(String.raw`年薪\s*(\d+(?:\.\d+)?)\s*(?:${RANGE_SEP})\s*(\d+(?:\.\d+)?)\s*万`),
  );
  if (annualWan) {
    return {
      min: Number(annualWan[1]) * 10000,
      max: Number(annualWan[2]) * 10000,
      currency: 'CNY',
      period: 'year',
      raw: annualWan[0],
    };
  }

  const singleWan = /年薪\s*(\d+(?:\.\d+)?)\s*万/.exec(text);
  if (singleWan) {
    const value = Number(singleWan[1]) * 10000;
    return { min: value, max: value, currency: 'CNY', period: 'year', raw: singleWan[0] };
  }
  return undefined;
}

function western(text: string, symbol: '$' | '€' | '£', currency: Salary['currency'], style: 'us' | 'eu'): Salary | undefined {
  const escaped = symbol === '$' ? '\\$' : symbol;
  const rangeRe = new RegExp(
    `${escaped}\\s*(\\d{1,3}(?:[,.]\\d{3})+|\\d+(?:\\.\\d+)?)\\s*([kK])?\\s*(?:${RANGE_SEP})\\s*${escaped}?\\s*(\\d{1,3}(?:[,.]\\d{3})+|\\d+(?:\\.\\d+)?)\\s*([kK])?`,
  );
  const matched = rangeRe.exec(text);
  if (matched) {
    const left = parseMoneyToken(`${matched[1]}${matched[2] ?? ''}`, style);
    const right = parseMoneyToken(`${matched[3]}${matched[4] ?? ''}`, style);
    if (left === undefined || right === undefined) return undefined;
    const hourly = /\/\s*hr|per hour|an hour|\/\s*hour/i.test(text.slice(matched.index, matched.index + matched[0].length + 12));
    const unit = hourly ? 'hour' : 'year';
    return {
      min: annual(Math.min(left, right), unit),
      max: annual(Math.max(left, right), unit),
      currency,
      period: 'year',
      raw: matched[0],
    };
  }

  const singleRe = new RegExp(
    `${escaped}\\s*(\\d{1,3}(?:[,.]\\d{3})+|\\d+(?:\\.\\d+)?)\\s*([kK])?(?:\\s*(\\/\\s*hr|per hour|an hour))?`,
  );
  const single = singleRe.exec(text);
  if (!single) return undefined;
  const amount = parseMoneyToken(`${single[1]}${single[2] ?? ''}`, style);
  if (amount === undefined) return undefined;
  // A bare small number next to a currency sign is too ambiguous to treat as pay.
  if (!single[2] && !single[3] && amount < 1000) return undefined;
  const value = annual(amount, single[3] ? 'hour' : 'year');
  return { min: value, max: value, currency, period: 'year', raw: single[0] };
}

function parseSalaryText(text: string): Salary | undefined {
  return (
    cn(text) ??
    western(text, '$', 'USD', 'us') ??
    western(text, '£', 'GBP', 'us') ??
    western(text, '€', 'EUR', 'eu')
  );
}

/**
 * Reads pay from the structured field first, then the body.
 *
 * A field that only says "面议" / "negotiable" stops the search: a number later
 * in the posting is more often a team size than a salary. Unparseable text is
 * omitted (`unknown`), never guessed.
 */
export function parseSalary(input: { salaryRange?: string; description: string }): Salary | undefined {
  const field = input.salaryRange?.trim();
  if (field) {
    const parsed = parseSalaryText(field);
    if (parsed) return parsed;
    if (NEGOTIABLE_RE.test(field)) return undefined;
  }
  const fromBody = parseSalaryText(input.description);
  if (fromBody) return fromBody;
  return undefined;
}
