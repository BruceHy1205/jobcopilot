/**
 * A4 print check under print-media emulation.
 * Usage: node check-a4.mjs
 */
import puppeteer from 'puppeteer-core';
import { existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p));
}

const chrome = findChrome();
if (!chrome) {
  console.error('Chrome/Edge not found');
  process.exit(1);
}

const htmlPath = join(here, 'dist/resume.html');
const pdfPath = join(here, 'dist/resume-a4.pdf');
// A4 width 210mm ≈ 794 CSS px @ 96dpi
const A4_W = 794;

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: 'shell',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage();
await page.setViewport({ width: A4_W, height: 1123, deviceScaleFactor: 2 });
await page.goto('file:///' + htmlPath.replace(/\\/g, '/'), {
  waitUntil: 'networkidle0',
  timeout: 60000,
});
await page.emulateMediaType('print');

const metrics = await page.evaluate(() => {
  const wrapper = document.querySelector('.resume-wrapper');
  const content = document.querySelector('.resume-content');
  const w = wrapper.getBoundingClientRect();
  const cs = getComputedStyle(content);
  return {
    wrapperWidthPx: w.width,
    wrapperWidthMm: +((w.width / 96) * 25.4).toFixed(2),
    contentPadding: cs.padding,
    contentHeightPx: content.scrollHeight,
    contentHeightMm: +((content.scrollHeight / 96) * 25.4).toFixed(1),
    bodyOverflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    h1: getComputedStyle(document.querySelector('.name-title h1')).fontSize,
    // first section title Y for break sanity
    sectionYs: [...document.querySelectorAll('.section-title')].map((el) => {
      const r = el.getBoundingClientRect();
      return { text: el.textContent.trim(), yMm: +(((r.top + window.scrollY) / 96) * 25.4).toFixed(1) };
    }),
  };
});

await page.pdf({
  path: pdfPath,
  format: 'A4',
  printBackground: true,
  margin: { top: 0, right: 0, bottom: 0, left: 0 },
  preferCSSPageSize: true,
});

// PDF page count: look for /Type /Page (not /Pages)
const { readFileSync } = await import('node:fs');
const pdf = readFileSync(pdfPath);
const pdfLatin = pdf.toString('latin1');
const pageCount = (pdfLatin.match(/\/Type\s*\/Page[^s]/g) || []).length;

const pageH = 297;
console.log(JSON.stringify({
  ...metrics,
  estimatedPagesFromHeight: +(metrics.contentHeightMm / pageH).toFixed(2),
  pdfPageCount: pageCount,
  pdfBytes: pdf.length,
  pdfPath,
  fitsOneA4: metrics.contentHeightMm <= pageH,
}, null, 2));

await browser.close();
