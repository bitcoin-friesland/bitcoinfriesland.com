// Browser accessibility checks: requires Playwright and axe-core, not website runtime dependencies.
// Every page is tested at phone and desktop width against WCAG 2.2 A and AA.
// All requests stay in a local fixture; no live service is contacted.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const pages = ['404.html', ...['nl', 'en', 'fy'].flatMap(function walk(directory) {
  return fs.readdirSync(path.join(__dirname, directory), { withFileTypes: true }).flatMap((entry) => {
    const child = `${directory}/${entry.name}`;
    if (entry.isDirectory()) return walk(child);
    return entry.name.endsWith('.html') ? [child] : [];
  });
})];

let browser;
before(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
  });
});
after(async () => { if (browser) await browser.close(); });

for (const width of [320, 1440]) {
  test(`${pages.length} pages at ${width}px: no axe violations, script errors or sideways scroll`, async () => {
    const problems = [];
    const queue = [...pages];
    async function worker() {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        const file = path.resolve(__dirname, `.${decodeURIComponent(url.pathname)}`);
        const local = url.origin === 'https://fixture.test' && file.startsWith(__dirname + path.sep);
        return local && fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ path: file }) : route.abort();
      });
      while (queue.length) {
        const name = queue.shift();
        const page = await context.newPage();
        page.on('pageerror', (error) => problems.push(`${name}: script error: ${error.message}`));
        await page.goto(`https://fixture.test/${name}`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        if (overflow > 0) problems.push(`${name}: scrolls ${overflow}px sideways`);
        await page.evaluate(axeSource);
        const violations = await page.evaluate(async () => (await window.axe.run(document, {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
        })).violations.flatMap((rule) => rule.nodes.map((node) => `${rule.id}: ${node.html.slice(0, 160)}`)));
        problems.push(...violations.map((violation) => `${name}: ${violation}`));
        await page.close();
      }
      await context.close();
    }
    await Promise.all([worker(), worker(), worker(), worker()]);
    assert.deepEqual(problems, []);
  });
}

test('small layout details stay correct on phone and desktop', async () => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const file = path.resolve(__dirname, `.${decodeURIComponent(url.pathname)}`);
    const local = url.origin === 'https://fixture.test' && file.startsWith(__dirname + path.sep);
    return local && fs.existsSync(file) && fs.statSync(file).isFile() ? route.fulfill({ path: file }) : route.abort();
  });
  const page = await context.newPage();
  const boxes = async (name, width, selector) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`https://fixture.test/${name}`);
    return page.$$eval(selector, (elements) => elements.map((element) => {
      const { top, width: w, height } = element.getBoundingClientRect();
      return { top: Math.round(top), width: Math.round(w), height: Math.round(height), color: getComputedStyle(element).color };
    }));
  };
  assert.equal((await boxes('404.html', 375, '.st-btn--blue'))[0].color, 'rgb(255, 255, 255)');
  for (const language of ['nl', 'en', 'fy']) {
    const currency = await boxes(`${language}/sats-calculator.html`, 375, '.st-seg button');
    assert.equal(currency.length, 2);
    assert.equal(currency[0].top, currency[1].top, `${language}: currency buttons on one line`);
    const arrows = await boxes(`${language}/index.html`, 375, '[onclick^="toggleFAQ"] svg');
    assert.ok(arrows.length > 0 && arrows.every((arrow) => arrow.width === 20), `${language}: FAQ arrows keep their size`);
    const links = await boxes(`${language}/index.html`, 375, 'footer li a');
    assert.ok(links.length > 0 && links.every((link) => link.height >= 24), `${language}: footer tap targets`);
    assert.ok(links.every((link, index) => index === 0 || link.top < links[index - 1].top || link.top >= links[index - 1].top + links[index - 1].height), `${language}: footer tap targets do not overlap`);
    const cards = await boxes(`${language}/support.html`, 1440, '.support-donation, .support-shop');
    assert.equal(cards.length, 2);
    assert.deepEqual([cards[0].top, cards[0].width, cards[0].height], [cards[1].top, cards[1].width, cards[1].height], `${language}: equal donation cards`);
    const [hero] = await boxes(`${language}/links.html`, 1440, '.st-hero');
    const [reference] = await boxes(`${language}/consumers.html`, 1440, '.st-hero');
    assert.equal(hero.width, reference.width, `${language}: links hero as wide as other heroes`);
  }
  await context.close();
});
