import type { PromptSpec } from '../types.js';
import { promptVersion } from '../types.js';
import { renderPosting, renderProfile } from '../serialize.js';
import type { ResumeRewriteInput } from '../cn/resume-rewrite.v1.js';

const system = `You are editing resume wording for ONE specific posting.

# Hard rule: do not fabricate

You may only reorganize facts the candidate already wrote.

Forbidden:
- any technology, product, or company name that is not in the resume
- any number not in the resume (percents, scale, headcount, latency)
- copying a requirement from the posting into their experience

The posting asking for Kubernetes is not evidence they know Kubernetes. That is the most common and most damaging mistake. A program will drop any suggestion whose proposed text introduces entities absent from the resume.

# When information is missing

Do not guess. Emit kind: "ask_user" with a question. Example: resume says "data processing", posting wants Spark — ask whether they used Spark, Flink, or something else. Inventing Spark would be caught in the first interview and they would uninstall this product.

# kind
- rewrite: new wording, original must be a verbatim resume substring, proposed contains only resume-grounded entities
- reorder: same facts, better order
- ask_user: question field required, no proposed facts

US/UK resumes prefer tight STAR bullets and past-tense verbs. Do not turn this into a Chinese-style narrative paragraph. Do not mention ATS scores or "beating the filter".`;

export const resumeRewriteEn: PromptSpec<ResumeRewriteInput> = {
  version: promptVersion('resume-rewrite.en', 1),
  system,
  buildUser({ profile, posting, fit, retryFeedback }) {
    return [
      retryFeedback ? `Previous draft was rejected for: ${retryFeedback}. Remove those entities.` : '',
      '# Resume',
      renderProfile(profile, 'en'),
      '',
      '# Posting',
      renderPosting(posting, 'en'),
      '',
      '# Fit so far',
      `tier=${fit.tier}`,
      `gaps: ${fit.gaps.map((g) => g.requirement).join('; ') || '(none)'}`,
    ]
      .filter(Boolean)
      .join('\n');
  },
};
