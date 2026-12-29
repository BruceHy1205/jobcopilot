import type { CareerProfile } from '../types/profile.js';
import type { HardCheck, JdFacts } from '../types/screening.js';
import { canonicalCity } from './facts/work-mode.js';

function locationCheck(profile: CareerProfile, facts: JdFacts): HardCheck | undefined {
  const wanted = (profile.constraints.locations ?? []).map((item) => item.trim()).filter(Boolean);
  if (wanted.length === 0) return undefined;
  const wantedKeys = new Set(wanted.map((item) => canonicalCity(item) ?? item.normalize('NFKC').toLowerCase()));
  if (facts.locations.length === 0) {
    return { constraint: 'location', status: 'unknown', profileValue: wanted.join('、') };
  }
  if (facts.workMode.value === 'remote') {
    return { constraint: 'location', status: 'pass', profileValue: wanted.join('、') };
  }
  const hit = facts.locations.some((city) => wantedKeys.has(city.normalized) || wantedKeys.has(city.raw.toLowerCase()));
  if (hit) return { constraint: 'location', status: 'pass', profileValue: wanted.join('、') };
  return {
    constraint: 'location',
    status: 'conflict',
    profileValue: wanted.join('、'),
    jdEvidence: facts.locations.map((city) => city.raw).join('、'),
  };
}

function remoteCheck(profile: CareerProfile, facts: JdFacts): HardCheck | undefined {
  if (profile.constraints.remoteOnly !== true) return undefined;
  if (facts.workMode.value === 'unknown') return { constraint: 'remote', status: 'unknown' };
  if (facts.workMode.value === 'remote') return { constraint: 'remote', status: 'pass' };
  return {
    constraint: 'remote',
    status: 'conflict',
    profileValue: 'remote only',
    jdEvidence: facts.workMode.evidence,
  };
}

function salaryCheck(profile: CareerProfile, facts: JdFacts): HardCheck | undefined {
  const floor = profile.constraints.minSalary;
  if (floor === undefined) return undefined;
  const currency = profile.constraints.salaryCurrency;
  if (!facts.salary || facts.salary.max === undefined) {
    return { constraint: 'salary', status: 'unknown', profileValue: String(floor) };
  }
  if (!currency || facts.salary.currency !== currency) {
    return { constraint: 'salary', status: 'unknown', profileValue: String(floor), jdEvidence: facts.salary.raw };
  }
  if (facts.salary.max < floor) {
    return {
      constraint: 'salary',
      status: 'conflict',
      profileValue: String(floor),
      jdEvidence: facts.salary.raw,
    };
  }
  return { constraint: 'salary', status: 'pass', profileValue: String(floor), jdEvidence: facts.salary.raw };
}

function visaCheck(profile: CareerProfile, facts: JdFacts): HardCheck | undefined {
  if (profile.constraints.visaSponsorship !== true) return undefined;
  if (facts.visa.value === 'unknown') return { constraint: 'visa', status: 'unknown' };
  if (facts.visa.value === 'sponsors') return { constraint: 'visa', status: 'pass', jdEvidence: facts.visa.evidence };
  return {
    constraint: 'visa',
    status: 'conflict',
    jdEvidence: facts.visa.evidence,
    profileValue: 'needs sponsorship',
  };
}

/**
 * Only constraints the user actually set are checked. Anything the parser is
 * unsure about is `unknown` and must not remove the job.
 */
export function hardChecks(profile: CareerProfile, facts: JdFacts): HardCheck[] {
  return [locationCheck(profile, facts), remoteCheck(profile, facts), salaryCheck(profile, facts), visaCheck(profile, facts)].filter(
    (check): check is HardCheck => check !== undefined,
  );
}
