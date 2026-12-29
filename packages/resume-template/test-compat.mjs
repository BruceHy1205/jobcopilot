/**
 * Compatibility test: JobCopilot export + rewrite-style text → template HTML.
 * Run: node test-compat.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;

function assert(cond, msg) {
  if (cond) {
    console.log('  PASS', msg);
  } else {
    failed += 1;
    console.log('  FAIL', msg);
  }
}

// --- 1) Standard JobCopilot-style JSON Resume (highlights / skills[] / no projects) ---
const jobcopilotLike = {
  basics: {
    name: '海洋',
    label: 'AI 应用开发工程师 · 9 年经验',
    summary: '9 年经验。改写含特殊字符：<script>alert(1)</script> 引号 "quote" & 与箭头 → 书名号《》',
    email: 'hy9078@126.com',
    phone: '17557289078',
    location: { city: '上海', region: '许昌' },
  },
  work: [
    {
      name: '亿达信息技术有限公司',
      position: '数据工程师',
      startDate: '2022-08',
      endDate: '2025-04',
      summary: '负责数据平台与 AI 应用探索。',
      highlights: [
        '构建 RAG 知识库检索与智能问答链路，支撑企业知识库多领域问答',
        '封装调用 <b>粗体</b> & 参数 "处理"，提供稳定业务接口（含 → 流程）',
      ],
    },
  ],
  skills: [{ name: 'RAG 知识库' }, { name: 'LangChain' }, { name: 'FastAPI' }],
  education: [
    {
      institution: '电子科技大学',
      studyType: '本科',
      area: '软件工程',
      startDate: '2019-09',
      endDate: '2022-01',
    },
  ],
};

// --- 2) Extended template format (projects / skillGroups) — example fixture ---
const extended = JSON.parse(readFileSync(join(here, 'data/example-resume.json'), 'utf8'));

mkdirSync(join(here, 'dist'), { recursive: true });

function renderTo(name, data) {
  const inPath = join(here, 'dist', name + '.input.json');
  const outPath = join(here, 'dist', name + '.html');
  writeFileSync(inPath, JSON.stringify(data, null, 2), 'utf8');
  execFileSync(process.execPath, [join(here, 'render.mjs'), inPath, outPath], {
    stdio: 'pipe',
  });
  return readFileSync(outPath, 'utf8');
}

console.log('JobCopilot-style JSON Resume → template');
const htmlA = renderTo('compat-jobcopilot', jobcopilotLike);
assert(htmlA.includes('海洋'), 'name rendered');
assert(htmlA.includes('亿达信息技术有限公司'), 'work company rendered');
assert(htmlA.includes('构建 RAG 知识库检索与智能问答链路'), 'highlight bullet rendered');
assert(htmlA.includes('教育背景'), 'education section present');
assert(htmlA.includes('技术能力') || htmlA.includes('badge-skill'), 'skills section present');
assert(!htmlA.includes('<script>alert'), 'script tag not injected raw');
assert(htmlA.includes('&lt;script&gt;') || !htmlA.includes('<script>'), 'angle brackets escaped');
assert(htmlA.includes('&amp;') || !jobcopilotLike.basics.summary.includes('&'), 'ampersand escaped');
assert(htmlA.includes('">&quot;') || htmlA.includes('&quot;quote&quot;') || htmlA.includes('"quote"') === false || htmlA.includes('&quot;'), 'quotes escaped');
assert(htmlA.includes('→') || htmlA.includes('&#8594;'), 'arrow char preserved');
assert((htmlA.match(/<div class="exp-item">/g) || []).length === 1, 'one work item block');
assert((htmlA.match(/<li>/g) || []).length >= 2, 'highlights became li');

console.log('Extended template format (projects / skillGroups)');
const htmlB = renderTo('compat-extended', extended);
assert(htmlB.includes('智能问答系统'), 'project card rendered');
assert(htmlB.includes('project-tag'), 'project tags rendered');
assert(htmlB.includes('AI 应用开发'), 'skill group label rendered');
assert((htmlB.match(/project-block/g) || []).length >= 2, 'project blocks present');

console.log('Structure sanity');
for (const [label, html] of [
  ['jobcopilot', htmlA],
  ['extended', htmlB],
]) {
  const opens = (html.match(/<div/g) || []).length;
  const closes = (html.match(/<\/div>/g) || []).length;
  assert(opens === closes, `${label}: div balance ${opens}/${closes}`);
  assert(html.includes('@page'), `${label}: A4 @page present`);
  assert(html.includes('font-awesome'), `${label}: Font Awesome restored`);
  assert(html.includes('fa-quote-left'), `${label}: quote icon present`);
}

if (failed) {
  console.error(`\n${failed} assertion(s) failed`);
  process.exit(1);
}
console.log('\nAll compatibility checks passed.');
