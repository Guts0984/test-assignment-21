import { chromium, type Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import type { Context } from '../context';
import { round, summary } from '../load/stats';
import type { Result } from '../report/report';
import { drained, readerId } from './shared';

const DEBUG_PORT = 9333;
const SCORE = 90;
const SCRIPT_KB = 170;
const NODES = 1_500;
const POSTS = 1_000;
const LIGHTHOUSE_RUNS = 3;

const lighthouseScores = async (url: string, cookie: string) => {
  const { default: lighthouse } = await import('lighthouse');
  const runs: { score: number; lcp: number; tbt: number; cls: number }[] = [];
  for (let i = 0; i < LIGHTHOUSE_RUNS; i += 1) {
    // The default configuration is a mid-range phone on a slow network.
    const run = await lighthouse(url, {
      port: DEBUG_PORT,
      onlyCategories: ['performance'],
      extraHeaders: { Cookie: cookie },
      logLevel: 'error',
    });
    const audit = (id: string) => run?.lhr.audits[id]?.numericValue ?? Number.NaN;
    runs.push({
      score: Math.round((run?.lhr.categories['performance']?.score ?? 0) * 100),
      lcp: audit('largest-contentful-paint'),
      tbt: audit('total-blocking-time'),
      cls: audit('cumulative-layout-shift'),
    });
  }
  const median = runs.sort((a, b) => a.score - b.score)[Math.floor(runs.length / 2)];
  if (!median) throw new Error('Lighthouse did not run');
  return median;
};

/** Gzip size of every script the feed page loads, including those loaded after paint. */
const scriptSizes = (page: Page) => {
  const sizes: Promise<number>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() !== 'script') return;
    sizes.push(response.body().then((body) => gzipSync(body).length));
  });
  return async () => (await Promise.all(sizes)).reduce((a, b) => a + b, 0) / 1024;
};

const scrollThrough = async (page: Page) => {
  let loaded = 20;
  page.on('response', (response) => {
    if (response.url().includes('/api/feed?')) loaded += 20;
  });
  let peak = 0;
  const times: number[] = [];
  const deadline = Date.now() + 180_000;
  while (loaded < POSTS + 20 && Date.now() < deadline) {
    const from = performance.now();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.scrollBy(0, 1200);
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );
    times.push(performance.now() - from);
    peak = Math.max(peak, await page.evaluate(() => document.getElementsByTagName('*').length));
  }
  return { loaded, peak, frame: summary(times).p95 };
};

const backKeepsPlace = async (page: Page) => {
  const button = page.getByTestId('open-post').nth(2);
  await button.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await button.click();
  await page.getByRole('dialog').getByTestId('post-card').waitFor();
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.resourceType() === 'document' || pathname.startsWith('/api/feed')) {
      asked.push(pathname);
    }
  });
  await page.goBack();
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  const moved = Math.abs((await page.evaluate(() => window.scrollY)) - before);
  return { moved, requests: asked.length };
};

export const p10 = async (context: Context): Promise<Result> => {
  await drained(context);
  const base = `http://127.0.0.1:${context.port}`;
  const token = await context.token(readerId(0));
  const browser = await chromium.launch({
    channel: 'chromium',
    args: [`--remote-debugging-port=${DEBUG_PORT}`],
  });
  try {
    const score = await lighthouseScores(`${base}/`, `at=${token}`);
    const phone = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
    });
    await phone.addCookies([{ name: 'at', value: token, url: base }]);
    const page = await phone.newPage();
    const scripts = scriptSizes(page);
    await page.goto(`${base}/`);
    await page.locator('html[data-socket="connected"]').waitFor({ state: 'attached' });
    const kilobytes = await scripts();
    const scroll = await scrollThrough(page);
    const back = await backKeepsPlace(page);
    return {
      id: '10',
      name: 'Web feed on a phone',
      p50: null,
      p95: null,
      budget: 'Lighthouse ≥ 90; JS ≤ 170 KB; ≤ 1,500 nodes; Back: same place, 0 requests',
      pass:
        score.score >= SCORE &&
        kilobytes <= SCRIPT_KB &&
        scroll.peak <= NODES &&
        scroll.loaded >= POSTS &&
        back.moved <= 1 &&
        back.requests === 0,
      details: {
        'Lighthouse performance (median of 3)': score.score,
        'largest contentful paint ms': round(score.lcp),
        'total blocking time ms': round(score.tbt),
        'layout shift': Math.round(score.cls * 1000) / 1000,
        'feed JS gzip KB': round(kilobytes),
        'posts scrolled': scroll.loaded,
        'most DOM nodes': scroll.peak,
        'scroll step p95 ms': round(scroll.frame),
        'scroll moved by Back px': back.moved,
        'requests caused by Back': back.requests,
      },
    };
  } finally {
    await browser.close();
  }
};
