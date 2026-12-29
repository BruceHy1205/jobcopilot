import type { JobPosting } from '../../types/job.js';
import type { JdFacts, JdSections } from '../../types/screening.js';
import { parseSalary } from './salary.js';
import { parseVisa } from './visa.js';
import { parseLocations, parseWorkMode } from './work-mode.js';
import { parseYearsRequired } from './years.js';

export function parseFacts(posting: Pick<JobPosting, 'description' | 'location' | 'salaryRange' | 'employmentType'>, sections: JdSections): JdFacts {
  const blob = [posting.employmentType, posting.location, posting.description].filter(Boolean).join('\n');
  return {
    workMode: parseWorkMode(blob),
    locations: parseLocations(posting),
    salary: parseSalary(posting),
    yearsRequired: parseYearsRequired(posting.description, sections),
    visa: parseVisa(posting.description),
  };
}
