/**
 * resume-template → data-driven renderer
 *
 * Usage:
 *   node render.mjs [input.json] [output.html]
 *
 * Defaults: data/resume.json → dist/resume.html
 * Style is adapted from template.html (single-column, gradient header, badges).
 * Removed from the original demo: language/cert block, fake social links,
 * sample personal projects, GitHub/LinkedIn placeholders.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const inputPath = resolve(process.argv[2] ?? join(here, 'data/resume.json'));
const outputPath = resolve(process.argv[3] ?? join(here, 'dist/resume.html'));

const data = JSON.parse(readFileSync(inputPath, 'utf8'));

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtMonth(ym) {
  if (!ym) return '';
  const m = /^(\d{4})-(\d{2})/.exec(ym);
  return m ? `${m[1]}.${m[2]}` : ym;
}

function fmtRange(start, end) {
  const a = fmtMonth(start);
  const b = end ? fmtMonth(end) : '至今';
  if (!a) return b;
  return `${a} – ${b}`;
}

const basics = data.basics ?? {};
const skills = data.skillGroups ?? data.skills ?? [];
const work = data.work ?? [];
const education = data.education ?? [];

const contactParts = [];
if (basics.location?.city || basics.location?.region) {
  const loc = [basics.location.city, basics.location.region].filter(Boolean).join(' / ');
  contactParts.push(`<span class="contact-item"><i class="fas fa-map-marker-alt"></i> ${esc(loc)}</span>`);
}
if (basics.email) {
  contactParts.push(`<a class="contact-item" href="mailto:${esc(basics.email)}"><i class="fas fa-envelope"></i> ${esc(basics.email)}</a>`);
}
if (basics.phone) {
  contactParts.push(`<a class="contact-item" href="tel:${esc(basics.phone)}"><i class="fas fa-phone-alt"></i> ${esc(basics.phone)}</a>`);
}

function renderSkills() {
  const groups = Array.isArray(skills) && skills[0]?.keywords
    ? skills
    : [{ label: '技术能力', keywords: skills.map((s) => s.name ?? s) }];
  return groups
    .map(
      (g) => `
                    <div class="skills-group">
                        <div class="skills-group-label">${esc(g.label ?? '')}</div>
                        <div class="skills-list">
                            ${(g.keywords ?? []).map((k) => `<span class="badge-skill">${esc(k)}</span>`).join('\n                            ')}
                        </div>
                    </div>`,
    )
    .join('\n');
}

function renderProject(p) {
  const tags = (p.tags ?? []).map((t) => `<span class="project-tag">${esc(t)}</span>`).join('');
  const period = p.period ? `<span class="date">${esc(p.period)}</span>` : '';
  const highs = (p.highlights ?? [])
    .map((h) => `<li>${esc(h)}</li>`)
    .join('\n                                    ');
  return `
                            <div class="project-block">
                                <div class="project-title">${esc(p.name)} ${period}</div>
                                ${tags ? `<div class="project-tags">${tags}</div>` : ''}
                                <ul>
                                    ${highs}
                                </ul>
                            </div>`;
}

function renderWork() {
  return work
    .map((job) => {
      const projects = (job.projects ?? []).map(renderProject).join('\n');
      // Standard JSON Resume highlights (JobCopilot `toJsonResume` export).
      const highlightLis = (job.highlights ?? [])
        .map((h) => `<li>${esc(h)}</li>`)
        .join('\n');
      const highlightUl = highlightLis ? `<ul>${highlightLis}</ul>` : '';
      const body = projects || highlightUl;
      return `
                    <div class="exp-item">
                        <div class="exp-header">
                            <h4>${esc(job.position)}</h4>
                            <span class="company">${esc(job.name)}</span>
                            <span class="date">${esc(fmtRange(job.startDate, job.endDate))}</span>
                        </div>
                        <div class="exp-desc">
                            ${job.summary ? `<p>${esc(job.summary)}</p>` : ''}
                            ${body}
                        </div>
                    </div>`;
    })
    .join('\n');
}

function renderEducation() {
  return education
    .map((e) => {
      const bits = [e.studyType, e.area].filter(Boolean).join(' ');
      return `
                    <div class="edu-item">
                        <h4>${esc(bits)}</h4>
                        <div class="meta">
                            <span><i class="fas fa-university"></i> ${esc(e.institution)}</span>
                            <span><i class="fas fa-calendar-alt"></i> ${esc(fmtRange(e.startDate, e.endDate))}</span>
                        </div>
                    </div>`;
    })
    .join('\n');
}

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(basics.name ?? '简历')} · ${esc(basics.label ?? '')}</title>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0-beta3/css/all.min.css" />
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }

        @page {
            size: A4;
            margin: 0;
        }

        body {
            background: #f0f2f5;
            font-family: 'Inter', 'Segoe UI', Roboto, -apple-system, BlinkMacSystemFont, sans-serif;
            display: flex; justify-content: center; align-items: center;
            min-height: 100vh; padding: 40px 20px; color: #1e293b;
        }
        .resume-wrapper {
            max-width: 900px; width: 100%; background: #fff;
            border-radius: 28px; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.25); overflow: hidden;
        }
        @media print {
            html, body {
                width: 210mm;
                background: #fff !important;
                padding: 0 !important;
                margin: 0 !important;
                min-height: 0 !important;
                display: block !important;
            }
            .resume-wrapper {
                width: 210mm !important;
                max-width: 210mm !important;
                border-radius: 0 !important;
                box-shadow: none !important;
                overflow: visible !important;
            }
            .section-title, .badge-skill, .header-gradient,
            .project-tag, .project-block, .profile-text, .exp-header .date {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
            }
            /* A4 page-break discipline */
            .section-title {
                break-after: avoid;
                page-break-after: avoid;
            }
            .exp-header {
                break-after: avoid;
                page-break-after: avoid;
            }
            /* Only atomic blocks are unbreakable; jobs may split between projects. */
            .exp-item, .exp-desc, .section, .single-col {
                break-inside: auto;
                page-break-inside: auto;
            }
            .project-block, .edu-item {
                break-inside: avoid;
                page-break-inside: avoid;
            }
            .exp-desc p, .exp-desc li {
                orphans: 2;
                widows: 2;
            }
            a {
                text-decoration: none !important;
                color: inherit !important;
            }
            /* Compact vertical rhythm so A4 pages fill evenly (type scale unchanged). */
            .resume-content {
                padding: 7mm 10mm 4mm 10mm !important;
            }
            .header-gradient {
                margin-bottom: 12px !important;
                padding: 16px 22px !important;
            }
            .name-title h1 {
                font-size: 2.4rem !important;
            }
            .profile-text {
                margin-bottom: 12px !important;
                padding: 10px 16px !important;
                font-size: 0.95rem !important;
                line-height: 1.48 !important;
            }
            .single-col { gap: 11px !important; }
            .section-title {
                margin-bottom: 9px !important;
                padding-bottom: 4px !important;
            }
            .skills-group { margin-bottom: 7px !important; }
            .badge-skill {
                padding: 4px 12px !important;
                font-size: 0.82rem !important;
            }
            .exp-item { margin-bottom: 10px !important; }
            .exp-header h4 { font-size: 1rem !important; }
            .exp-desc > p {
                margin-bottom: 5px !important;
                font-size: 0.88rem !important;
                line-height: 1.45 !important;
            }
            .exp-desc ul li {
                font-size: 0.86rem !important;
                line-height: 1.45 !important;
            }
            .project-block {
                margin-top: 6px !important;
                padding: 8px 11px !important;
            }
            .project-block + .project-block { margin-top: 6px !important; }
            .project-title {
                margin-bottom: 3px !important;
                font-size: 0.92rem !important;
            }
            .project-tags { margin-bottom: 4px !important; }
            .project-tag {
                font-size: 0.72rem !important;
                padding: 1px 8px !important;
            }
            .edu-item { margin-bottom: 8px !important; }
            .edu-item:last-child { margin-bottom: 0 !important; }
        }
        .resume-content { padding: 40px 44px 44px 44px; }
        .header-gradient {
            background: linear-gradient(145deg, #f1f5f9 0%, #e9edf2 100%);
            border-radius: 20px; padding: 32px 36px; margin-bottom: 32px;
            display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
            border: 1px solid rgba(255,255,255,0.5);
        }
        .name-title h1 {
            font-size: 2.8rem; font-weight: 700; letter-spacing: -0.5px;
            color: #0f172a; line-height: 1.1; margin-bottom: 6px;
        }
        .name-title .subhead {
            font-size: 1.2rem; color: #475569;
            display: flex; align-items: center; gap: 10px;
        }
        .name-title .subhead i { color: #64748b; font-size: 1rem; }
        .contact-info {
            display: flex; flex-wrap: wrap; gap: 16px 28px;
            background: rgba(255,255,255,0.6); padding: 14px 24px;
            border-radius: 60px; border: 1px solid rgba(255,255,255,0.8);
        }
        .contact-info .contact-item {
            color: #1e293b; text-decoration: none; font-size: 0.95rem;
            display: inline-flex; align-items: center; gap: 8px; font-weight: 450;
        }
        .contact-info .contact-item i {
            color: #475569; width: 1.1rem; text-align: center; font-size: 1rem;
        }
        .profile-text {
            background: #f8fafc; padding: 18px 24px; border-radius: 16px;
            margin-bottom: 32px; border-left: 4px solid #1e293b;
            font-size: 1rem; line-height: 1.65; color: #1e293b;
        }
        .single-col { display: flex; flex-direction: column; gap: 28px; }
        .section-title {
            font-size: 1.05rem; font-weight: 600; letter-spacing: 0.6px;
            color: #0f172a; margin-bottom: 16px;
            display: flex; align-items: center; gap: 12px;
            border-bottom: 2px solid #e9edf2; padding-bottom: 8px;
        }
        .section-title i { color: #1e293b; width: 1.4rem; text-align: center; }
        .skills-group { margin-bottom: 14px; }
        .skills-group:last-child { margin-bottom: 0; }
        .skills-group-label {
            font-size: 0.82rem; font-weight: 600; color: #64748b;
            letter-spacing: 0.4px; margin-bottom: 8px;
        }
        .skills-list { display: flex; flex-wrap: wrap; gap: 8px 10px; }
        .badge-skill {
            background: #f1f5f9; padding: 6px 16px; border-radius: 40px;
            font-size: 0.85rem; font-weight: 500; color: #0f172a;
            border: 1px solid #e2e8f0;
        }
        .exp-item { margin-bottom: 26px; }
        .exp-item:last-child { margin-bottom: 0; }
        .exp-header {
            display: flex; flex-wrap: wrap; justify-content: space-between;
            align-items: baseline; margin-bottom: 4px; gap: 8px;
        }
        .exp-header h4 { font-size: 1.05rem; font-weight: 600; color: #0f172a; }
        .exp-header .company { font-weight: 500; color: #334155; font-size: 0.95rem; }
        .exp-header .date {
            font-size: 0.8rem; color: #64748b; background: #f1f5f9;
            padding: 2px 12px; border-radius: 40px;
        }
        .exp-desc { margin-top: 6px; padding-left: 4px; }
        .exp-desc > p {
            font-size: 0.92rem; line-height: 1.6; color: #334155; margin-bottom: 8px;
        }
        .project-block {
            margin-top: 12px; padding: 12px 14px;
            background: #f8fafc; border-radius: 12px; border: 1px solid #e9edf2;
        }
        .project-block + .project-block { margin-top: 10px; }
        .project-title {
            font-size: 0.95rem; font-weight: 600; color: #0f172a;
            margin-bottom: 6px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
        }
        .project-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
        .project-tag {
            font-size: 0.75rem; color: #334155; background: #e2e8f0;
            padding: 2px 10px; border-radius: 20px; font-weight: 500;
        }
        .exp-desc ul { list-style: none; padding-left: 0; margin-top: 4px; }
        .exp-desc ul li {
            font-size: 0.9rem; line-height: 1.6; color: #334155;
            padding-left: 20px; position: relative; margin-bottom: 2px;
        }
        .exp-desc ul li::before {
            content: "—"; position: absolute; left: 2px; color: #94a3b8;
        }
        .edu-item { margin-bottom: 18px; }
        .edu-item:last-child { margin-bottom: 0; }
        .edu-item h4 { font-size: 1rem; font-weight: 600; color: #0f172a; }
        .edu-item .meta {
            font-size: 0.85rem; color: #475569;
            display: flex; flex-wrap: wrap; gap: 12px; margin-top: 2px;
        }
        .edu-item .meta i { margin-right: 4px; color: #64748b; width: 1rem; }
        @media (max-width: 600px) {
            .header-gradient {
                flex-direction: column; align-items: flex-start;
                gap: 18px; padding: 24px;
            }
            .contact-info { border-radius: 20px; padding: 14px 18px; width: 100%; }
            .name-title h1 { font-size: 2.2rem; }
            .resume-content { padding: 24px 18px; }
            .exp-header {
                flex-direction: column; align-items: flex-start; gap: 4px;
            }
        }
    </style>
</head>
<body>
    <div class="resume-wrapper">
        <div class="resume-content">
            <header class="header-gradient">
                <div class="name-title">
                    <h1>${esc(basics.name)}</h1>
                    <div class="subhead">
                        <i class="fas fa-briefcase"></i> ${esc(basics.label)}
                    </div>
                </div>
                <div class="contact-info">
                    ${contactParts.join('\n                    ')}
                </div>
            </header>

            ${basics.summary ? `<div class="profile-text">
                <i class="fas fa-quote-left" style="opacity:0.5;"></i>
                ${esc(basics.summary)}
            </div>` : ''}

            <div class="single-col">
                <section class="section">
                    <div class="section-title">
                        <i class="fas fa-code"></i> 技术能力
                    </div>
                    ${renderSkills()}
                </section>

                <section class="section">
                    <div class="section-title">
                        <i class="fas fa-briefcase"></i> 工作经历
                    </div>
                    ${renderWork()}
                </section>

                <section class="section">
                    <div class="section-title">
                        <i class="fas fa-graduation-cap"></i> 教育背景
                    </div>
                    ${renderEducation()}
                </section>
            </div>
        </div>
    </div>
</body>
</html>
`;

mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, html, 'utf8');
console.log(`wrote ${outputPath}`);
