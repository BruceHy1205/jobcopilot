import type { CoverageBand, HardCheck, JdSections, RankSignals, ScreeningBucket, ScreeningCandidate } from '../types/screening.js';
import { familyLabel, familiesIn } from './roles.js';

export type ReasonLocale = 'zh' | 'en';

const BAND_RANK: Record<CoverageBand, number> = {
  all: 0,
  most: 1,
  unknown: 1,
  some: 2,
  none: 3,
};

const ROLE_RANK: Record<RankSignals['role'], number> = {
  match: 0,
  adjacent: 1,
  unknown: 2,
  mismatch: 3,
};

const BUCKET_RANK: Record<ScreeningBucket, number> = {
  prioritize: 0,
  maybe: 1,
  unlikely: 2,
  unclear: 3,
  conflict: 4,
};

/**
 * Missing coverage is not punished: a non-technical posting has no tech entities,
 * and that is not evidence of a poor fit.
 */
export function coverageBand(
  mentionCount: number,
  coveredCount: number,
  structure: JdSections['structure'],
): CoverageBand {
  if (structure === 'unheaded' || mentionCount < 2) return 'unknown';
  if (coveredCount === mentionCount) return 'all';
  if (coveredCount / mentionCount >= 2 / 3) return 'most';
  if (coveredCount > 0) return 'some';
  return 'none';
}

export function postingQuality(description: string, sections: JdSections): RankSignals['quality'] {
  if (description.trim().length < 120) return 'thin';
  if (
    sections.structure === 'headed' &&
    sections.required.length === 0 &&
    sections.responsibilities.length === 0
  ) {
    return 'thin';
  }
  return 'ok';
}

/** More than a year short of the stated floor. JD year asks are often inflated. */
export function yearsSignal(requiredMin: number | undefined, actualYears: number | undefined): RankSignals['years'] {
  if (requiredMin === undefined || actualYears === undefined) return 'unknown';
  if (actualYears + 1 < requiredMin) return 'below';
  return 'ok';
}

export function bucketFor(hard: readonly HardCheck[], signals: RankSignals): ScreeningBucket {
  if (hard.some((check) => check.status === 'conflict')) return 'conflict';
  if (signals.quality === 'thin') return 'unclear';
  if (signals.role === 'mismatch' || signals.required.band === 'none') return 'unlikely';
  const roleOk = signals.role === 'match' || signals.role === 'adjacent';
  const coverOk =
    signals.required.band === 'all' || signals.required.band === 'most' || signals.required.band === 'unknown';
  if (roleOk && coverOk) return 'prioritize';
  return 'maybe';
}

function names(items: { raw: string }[], limit = 3): string {
  return items.slice(0, limit).map((item) => item.raw).join(items.length > 0 && /[\u4e00-\u9fff]/.test(items[0]?.raw ?? '') ? '、' : ', ');
}

function joinLabel(ids: string[], locale: ReasonLocale): string {
  const labels = ids.map((id) => familyLabel(id, locale));
  return labels.join(locale === 'en' ? ', ' : '、');
}

export function explainCandidate(input: {
  title: string;
  targetRoles: readonly string[];
  hard: readonly HardCheck[];
  signals: RankSignals;
  yearsRequired?: number;
  yearsActual?: number;
  locale: ReasonLocale;
}): string[] {
  const { hard, signals, locale } = input;
  const reasons: string[] = [];
  const zh = locale !== 'en';

  for (const check of hard) {
    if (check.status !== 'conflict') continue;
    if (check.constraint === 'remote') {
      reasons.push(
        zh
          ? `和「仅远程」冲突：${check.jdEvidence ?? 'JD 写明不是远程'}`
          : `Conflicts with remote-only: ${check.jdEvidence ?? 'the posting is not remote'}`,
      );
    } else if (check.constraint === 'location') {
      reasons.push(
        zh
          ? `地点不在你填的范围内（JD：${check.jdEvidence ?? '未写'}，你：${check.profileValue ?? ''}）`
          : `Location is outside your list (posting: ${check.jdEvidence ?? 'unspecified'}, you: ${check.profileValue ?? ''})`,
      );
    } else if (check.constraint === 'salary') {
      reasons.push(
        zh
          ? `薪资上限低于你的最低要求（JD：${check.jdEvidence ?? ''}，你的下限：${check.profileValue ?? ''}）`
          : `Pay ceiling is below your minimum (posting: ${check.jdEvidence ?? ''}, your floor: ${check.profileValue ?? ''})`,
      );
    } else {
      reasons.push(
        zh
          ? `JD 写明不提供签证担保：${check.jdEvidence ?? ''}`
          : `Posting says it will not sponsor a visa: ${check.jdEvidence ?? ''}`,
      );
    }
  }

  const postingFamilies = familiesIn(input.title).map((family) => family.id);
  const targetFamilies = input.targetRoles.flatMap((role) => familiesIn(role).map((family) => family.id));
  if (signals.role === 'match') {
    reasons.push(zh ? '职位方向和你的目标一致' : 'The title matches the roles you are targeting');
  } else if (signals.role === 'adjacent') {
    reasons.push(zh ? '职位方向和你的目标接近，但不是同一类' : 'The title is adjacent to your target roles');
  } else if (signals.role === 'mismatch') {
    reasons.push(
      zh
        ? `职位方向明显不是一类（这份是${joinLabel(postingFamilies, 'zh')}，你的目标是${joinLabel(targetFamilies, 'zh')}）`
        : `Different kind of role (this is ${joinLabel(postingFamilies, 'en')}; you want ${joinLabel(targetFamilies, 'en')})`,
    );
  }

  const { covered, missing, band } = signals.required;
  const total = covered.length + missing.length;
  if (band === 'unknown') {
    reasons.push(
      zh
        ? '任职要求里看不出足够的技术名词，这一项不拿来降权'
        : 'Not enough recognisable technologies in the requirements to rank on coverage',
    );
  } else if (total > 0) {
    const missingText = names(missing);
    reasons.push(
      zh
        ? `任职要求里的 ${total} 项技术你有 ${covered.length} 项${missingText ? `，缺 ${missingText}` : ''}`
        : `You cover ${covered.length} of ${total} required technologies${missingText ? `; missing ${missingText}` : ''}`,
    );
  }

  if (signals.years === 'below' && input.yearsRequired !== undefined && input.yearsActual !== undefined) {
    const actual = Math.round(input.yearsActual);
    reasons.push(
      zh
        ? `要求至少 ${input.yearsRequired} 年，你的经历大约 ${actual} 年`
        : `Asks for at least ${input.yearsRequired} years; your experience is about ${actual} years`,
    );
  }

  if (signals.preferred.covered.length > 0) {
    reasons.push(
      zh
        ? `加分项里你已经有 ${names(signals.preferred.covered)}`
        : `You already have preferred items: ${names(signals.preferred.covered)}`,
    );
  }

  if ((signals.semantic ?? 0) > 0) {
    const count = signals.semantic ?? 0;
    reasons.push(
      zh
        ? `有 ${count} 条任职要求的说法和你的经历接近`
        : `${count} requirement lines are phrased like something in your experience`,
    );
  }

  if (signals.quality === 'thin') {
    reasons.push(
      zh ? '这份 JD 太短或没有写出要求，先别占用细看额度' : 'This posting is too thin to spend a model review on',
    );
  }

  return reasons.slice(0, 6);
}

export function compareCandidates(a: ScreeningCandidate, b: ScreeningCandidate): number {
  const bucket = BUCKET_RANK[a.bucket] - BUCKET_RANK[b.bucket];
  if (bucket !== 0) return bucket;
  const role = ROLE_RANK[a.signals.role] - ROLE_RANK[b.signals.role];
  if (role !== 0) return role;
  const cover = BAND_RANK[a.signals.required.band] - BAND_RANK[b.signals.required.band];
  if (cover !== 0) return cover;
  const yearsA = a.signals.years === 'below' ? 1 : 0;
  const yearsB = b.signals.years === 'below' ? 1 : 0;
  if (yearsA !== yearsB) return yearsA - yearsB;
  const preferred = b.signals.preferred.covered.length - a.signals.preferred.covered.length;
  if (preferred !== 0) return preferred;
  const semantic = (b.signals.semantic ?? 0) - (a.signals.semantic ?? 0);
  if (semantic !== 0) return semantic;
  const quality = Number(a.signals.quality === 'thin') - Number(b.signals.quality === 'thin');
  if (quality !== 0) return quality;
  return a.addedAt.localeCompare(b.addedAt);
}

/**
 * Automatic queue: top `limit` jobs that are not conflicts, not thin, not dismissed,
 * plus anything the user explicitly sent back for review.
 */
export function reviewQueue(candidates: readonly ScreeningCandidate[], limit: number): string[] {
  const forced = candidates.filter((candidate) => candidate.userOverride === 'force_review').map((candidate) => candidate.id);
  const auto = candidates
    .filter(
      (candidate) =>
        candidate.userOverride !== 'dismissed' &&
        candidate.userOverride !== 'force_review' &&
        candidate.bucket !== 'conflict' &&
        candidate.bucket !== 'unclear',
    )
    .slice()
    .sort(compareCandidates)
    .slice(0, limit)
    .map((candidate) => candidate.id);
  const seen = new Set(auto);
  return [...auto, ...forced.filter((id) => !seen.has(id))];
}
