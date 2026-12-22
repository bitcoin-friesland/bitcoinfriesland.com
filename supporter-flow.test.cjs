// Optional browser tests: requires Playwright, not a website runtime dependency.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

let browser;
before(async () => {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
  });
});
after(async () => { if (browser) await browser.close(); });

// `api` maps an external URL prefix to a handler that returns a synthetic response
// (or null to fail). Live price providers are never contacted.
async function openPage(t, pathname, javaScriptEnabled = true, api = {}, setup = null) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, javaScriptEnabled });
  page.setDefaultTimeout(5000);
  t.after(() => page.close());
  if (setup) await setup(page);
  // All requests stay in this fixture. No personal data reaches a live service.
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    const prefix = Object.keys(api).find(key => route.request().url().startsWith(key));
    if (prefix) {
      const body = api[prefix]();
      if (body === null) return route.abort();
      return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    }
    if (url.origin !== 'https://fixture.test' || route.request().method() !== 'GET') return route.abort();
    const file = path.resolve(__dirname, '.' + url.pathname);
    if (!file.startsWith(__dirname + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.abort();
    await route.fulfill({ path: file });
  });
  await page.goto(`https://fixture.test/${pathname}`);
  return page;
}

async function openFlow(t, language) {
  const page = await openPage(t, `${language}/support.html`);
  await page.locator('[data-supporter-open]').first().click();
  const form = page.locator('form[name="supporter-signup"]');
  await form.locator('[name="name"]').fill('Test Supporter');
  await form.locator('[name="email"]').fill('supporter@example.invalid');
  await form.locator('[name="telegram_username"]').fill('@test_supporter');
  return { page, form };
}

// The supporter-signup dialog is off the pages until payment and organisation are in place.
const PAUSED = 'supporter signup paused; waitlist form only';

for (const language of ['nl', 'en', 'fy']) {
  test(`${language}: hero scroll control works with keyboard`, async (t) => {
    const page = await openPage(t, `${language}/index.html`);
    const arrow = page.locator('a[href="#why-join"]');
    assert.equal(await arrow.count(), 1);
    assert.ok(await arrow.getAttribute('aria-label'));
    await arrow.focus();
    await page.keyboard.press('Enter');
    assert.equal(new URL(page.url()).hash, '#why-join');
    assert.equal(await page.locator('#why-join').evaluate(el => el === document.activeElement), true);
  });

  test(`${language}: resizing preserves visible navigation focus`, async (t) => {
    const page = await openPage(t, `${language}/index.html`);
    await page.locator('[onclick="toggleMobileMenu()"]').click();
    await page.locator('#mobile-menu a').first().focus();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('.nav-menu a').first().evaluate(el => el === document.activeElement), true);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(100);
    assert.equal(await page.locator('[onclick="toggleMobileMenu()"]').evaluate(el => el === document.activeElement), true);
  });

  test(`${language}: navigation dropdowns close when keyboard focus leaves`, async (t) => {
    const page = await openPage(t, `${language}/index.html`);
    for (const [trigger, menu] of [['toggleLanguageDropdown()', '#language-dropdown'], ['toggleMobileMenu()', '#mobile-menu']]) {
      await page.locator(`[onclick="${trigger}"]`).click();
      await page.locator(`${menu} a`).last().focus();
      await page.keyboard.press('Tab');
      assert.equal(await page.locator(menu).isVisible(), false);
      assert.equal(await page.locator(`[onclick="${trigger}"]`).getAttribute('aria-expanded'), 'false');
    }
  });

  test(`${language}: keyboard skip link reaches the homepage content`, async (t) => {
    const page = await openPage(t, `${language}/index.html`);
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('.bf-skip-link').evaluate(el => el === document.activeElement), true);
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#main-content').evaluate(el => el === document.activeElement), true);
  });

  test(`${language}: business search filters, survives sorting, clears and reports no matches`, async (t) => {
    const page = await openPage(t, `${language}/map.html`);
    const rows = page.locator('#businessTable tbody tr');
    const total = await rows.count();
    assert.ok(total > 0);
    const town = (await rows.first().locator('td').nth(3).textContent()).trim();
    const search = page.locator('[data-business-search]');
    await search.fill(town.toUpperCase());
    const visible = page.locator('#businessTable tbody tr:not([hidden])');
    const count = await visible.count();
    assert.ok(count > 0 && count <= total);
    await page.locator('#businessTable th').first().click();
    assert.equal(await visible.count(), count);
    await search.fill('zz-no-such-business-zz');
    assert.equal(await visible.count(), 0);
    assert.equal(await page.locator('[data-business-search-empty]').isVisible(), true);
    await search.fill('');
    assert.equal(await visible.count(), total);
    assert.equal(await page.locator('[data-business-search-empty]').isVisible(), false);
  });

  test(`${language}: business listings remain visible without JavaScript`, async (t) => {
    const page = await openPage(t, `${language}/map.html`, false);
    assert.equal(await page.locator('[data-business-search-controls]').isVisible(), false);
    assert.ok(await page.locator('#businessTable tbody tr:not([hidden])').count() > 0);
  });

  test(`${language}: generic form uses the shared localized busy state`, async (t) => {
    const page = await openPage(t, `${language}/support.html`);
    const form = page.locator('form[name="support-interest"]');
    await form.locator('[name="name"]').fill('Test Supporter');
    await form.locator('[name="email"]').fill('supporter@example.invalid');
    await form.locator('[name="interest"]').selectOption('other');
    await form.evaluate(f => f.addEventListener('submit', event => event.preventDefault()));
    const button = form.locator('[type="submit"]');
    const originalText = await button.textContent();
    const busyText = await button.getAttribute('data-submitting-text');
    await button.click();
    assert.equal(await button.isDisabled(), true);
    assert.equal(await button.getAttribute('aria-busy'), 'true');
    assert.equal(await button.textContent(), busyText);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    assert.equal(await button.isEnabled(), true);
    assert.equal(await button.textContent(), originalText);
    assert.equal(await button.getAttribute('aria-busy'), null);
  });

  test(`${language}: Enter and buttons share mail review and back navigation`, { skip: PAUSED }, async (t) => {
    const { page, form } = await openFlow(t, language);
    await form.locator('[name="email"]').press('Enter');
    await form.locator('label:has([name="payment_timing"][value="next_meetup"])').click();
    await form.locator('label:has([name="sticker_delivery"][value="mail"])').click();
    for (const [name, value] of Object.entries({ address_line1: 'Teststraat 1', postal_code: '1234 AB', city: 'Teststad' })) {
      await form.locator(`[name="${name}"]`).fill(value);
    }
    await form.locator('[name="city"]').press('Enter');
    assert.equal(await page.locator('[data-supporter-step="3"]').isVisible(), true);
    assert.match(await page.locator('[data-review="address"]').textContent(), /Teststraat 1/);
    await page.locator('[data-supporter-step="3"] [data-supporter-back]').click();
    await form.locator('[name="city"]').fill('Andere stad');
    await page.locator('[data-supporter-step="2"] [data-supporter-next]').click();
    assert.match(await page.locator('[data-review="address"]').textContent(), /Andere stad/);
    await form.evaluate(f => f.addEventListener('submit', event => {
      event.preventDefault();
      window.testSubmission = Object.fromEntries(new FormData(f));
    }));
    const button = page.locator('[data-supporter-submit]');
    const busyText = await button.getAttribute('data-submitting-text');
    await button.click();
    const payload = await page.evaluate(() => window.testSubmission);
    assert.equal(payload.address_line1, 'Teststraat 1');
    assert.equal(payload.city, 'Andere stad');
    assert.equal(payload.payment_timing, 'next_meetup');
    assert.equal(await button.isDisabled(), true);
    assert.equal(await button.getAttribute('aria-busy'), 'true');
    assert.equal(await button.textContent(), busyText);
  });

  test(`${language}: invalid details and missing preferences still block progress`, { skip: PAUSED }, async (t) => {
    const { page, form } = await openFlow(t, language);
    const next = page.locator('[data-supporter-step="1"] [data-supporter-next]');
    await form.locator('[name="email"]').fill('invalid');
    await next.click();
    assert.equal(await page.locator('[data-supporter-step="1"]').isVisible(), true);
    await form.locator('[name="email"]').fill('supporter@example.invalid');
    await form.locator('[name="telegram_username"]').fill(' ');
    await next.click();
    assert.equal(await page.locator('[data-supporter-error]').isVisible(), true);
    await form.locator('[name="signal_username"]').fill('test.00');
    await next.click();
    await page.locator('[data-supporter-step="2"] [data-supporter-next]').click();
    assert.equal(await page.locator('[data-supporter-step="2"]').isVisible(), true);
    assert.equal(await page.locator('[data-supporter-error]').isVisible(), true);
  });

  test(`${language}: Enter advances details without validating hidden preferences`, { skip: PAUSED }, async (t) => {
    const { page, form } = await openFlow(t, language);
    await form.locator('[name="email"]').press('Enter');
    assert.equal(await page.locator('[data-supporter-step="2"]').isVisible(), true);
  });

  test(`${language}: whitespace-only names are rejected`, { skip: PAUSED }, async (t) => {
    const { page, form } = await openFlow(t, language);
    await form.locator('[name="name"]').fill('   ');
    await page.locator('[data-supporter-step="1"] [data-supporter-next]').click();
    assert.equal(await page.locator('[data-supporter-step="1"]').isVisible(), true);
  });

  test(`${language}: pickup excludes a previously entered postal address`, { skip: PAUSED }, async (t) => {
    const { page, form } = await openFlow(t, language);
    await page.locator('[data-supporter-step="1"] [data-supporter-next]').click();
    await form.locator('label:has([name="payment_timing"][value="online"])').click();
    await form.locator('label:has([name="sticker_delivery"][value="mail"])').click();
    for (const [name, value] of Object.entries({ address_line1: 'Teststraat 1', postal_code: '1234 AB', city: 'Teststad' })) {
      await form.locator(`[name="${name}"]`).fill(value);
    }
    assert.equal(await form.evaluate(f => new FormData(f).get('address_line1')), 'Teststraat 1');
    await form.locator('label:has([name="sticker_delivery"][value="pickup"])').click();
    await form.locator('label:has([name="sticker_delivery"][value="mail"])').click();
    assert.equal(await form.locator('[name="address_line1"]').inputValue(), 'Teststraat 1');
    assert.equal(await form.locator('[name="address_line1"]').isEnabled(), true);
    await form.locator('[name="address_line1"]').fill('   ');
    await page.locator('[data-supporter-step="2"] [data-supporter-next]').click();
    assert.equal(await page.locator('[data-supporter-step="2"]').isVisible(), true);
    await form.locator('label:has([name="sticker_delivery"][value="pickup"])').click();
    await page.locator('[data-supporter-step="2"] [data-supporter-next]').click();
    await form.evaluate(f => f.addEventListener('submit', event => {
      event.preventDefault();
      window.testSubmission = Object.fromEntries(new FormData(f));
    }));
    await page.locator('[data-supporter-submit]').click();
    const payload = await page.evaluate(() => window.testSubmission);
    assert.equal(payload.sticker_delivery, 'pickup');
    for (const name of ['address_line1', 'postal_code', 'city', 'country']) assert.equal(name in payload, false, name);
    assert.equal(payload['form-name'], 'supporter-signup');
    assert.equal(payload.email, 'supporter@example.invalid');
    assert.equal(payload.payment_currency, 'sats');
    assert.ok(payload.submitted_at);
  });
}

// QA regressions for issues #29 to #33.
const MEMPOOL = 'https://mempool.space/api/v1/prices';
const COINGECKO = 'https://api.coingecko.com/api/v3/simple/price';

async function calculatorState(page) {
  return page.evaluate(() => ({
    error: document.querySelector('[data-sats-calculator]').classList.contains('is-error'),
    loading: document.querySelector('[data-sats-calculator]').classList.contains('is-loading'),
    eur: document.querySelector('[data-sats-row="1000"] [data-cell="EUR"]').textContent,
    usd: document.querySelector('[data-sats-row="1000"] [data-cell="USD"]').textContent,
    caption: document.querySelector('[data-table-caption]').textContent,
    noteHidden: document.querySelector('[data-sats-note]').hidden,
    note: document.querySelector('[data-sats-note]').textContent,
    btc: document.querySelector('[data-sats-row="1000"] .st-col-btc').textContent,
  }));
}
async function waitForPrices(page) {
  await page.waitForFunction(() => !document.querySelector('[data-sats-calculator]').classList.contains('is-loading'));
}

for (const language of ['nl', 'en', 'fy']) {
  test(`${language}: unscrolled reveal cards are visible in print (#29)`, async (t) => {
    const page = await openPage(t, `${language}/what-is-bitcoin.html`);
    const hiddenCount = () => page.evaluate(() => [...document.querySelectorAll('.bf-reveal')].filter(el => parseFloat(getComputedStyle(el).opacity) < 1).length);
    await page.waitForTimeout(800); // let the fade-out transition settle
    const onScreen = await hiddenCount();
    assert.ok(onScreen > 0, 'off-screen cards still animate in on screen');
    await page.emulateMedia({ media: 'print' });
    assert.equal(await hiddenCount(), 0);
    await page.emulateMedia({ media: 'screen' });
    await page.waitForTimeout(800);
    assert.equal(await hiddenCount(), onScreen, 'screen animation is unchanged after printing');
  });

  test(`${language}: failed refresh never keeps a live label on old values (#30)`, async (t) => {
    let primary = { EUR: 100000, USD: 110000 };
    let fallback = null;
    const page = await openPage(t, `${language}/sats-calculator.html`, true, { [MEMPOOL]: () => primary, [COINGECKO]: () => fallback });
    await waitForPrices(page);
    let state = await calculatorState(page);
    assert.equal(state.error, false);
    assert.match(state.eur, /1[.,]00/);
    assert.match(state.usd, /1[.,]10/);
    assert.match(state.caption, /mempool\.space/);
    assert.equal(state.noteHidden, false);

    primary = null; // both providers down
    await page.locator('[data-refresh]').click();
    await waitForPrices(page);
    state = await calculatorState(page);
    assert.equal(state.error, true);
    assert.equal(state.eur, '–');
    assert.equal(state.usd, '–');
    assert.doesNotMatch(state.caption, /mempool|CoinGecko|Live/);
    assert.equal(state.noteHidden, true);
    assert.ok(state.btc.length > 1, 'bitcoin amounts stay visible');

    fallback = { bitcoin: { eur: 50000, usd: 55000 } }; // recovery through the fallback
    await page.locator('[data-refresh]').click();
    await waitForPrices(page);
    state = await calculatorState(page);
    assert.equal(state.error, false);
    assert.match(state.eur, /0[.,]50/);
    assert.match(state.caption, /CoinGecko/);
    assert.doesNotMatch(state.caption, /mempool/);
    assert.equal(state.noteHidden, false);
  });

  test(`${language}: initial outage shows the unavailable state (#30)`, async (t) => {
    const page = await openPage(t, `${language}/sats-calculator.html`, true, { [MEMPOOL]: () => null, [COINGECKO]: () => null });
    await waitForPrices(page);
    const state = await calculatorState(page);
    assert.equal(state.error, true);
    assert.equal(state.eur, '–');
    assert.equal(state.noteHidden, true);
  });

  for (const [name, bad] of [['zero', 0], ['negative', -5], ['text', '100000'], ['missing', undefined]]) {
    test(`${language}: ${name} prices never render as a quote (#33)`, async (t) => {
      const page = await openPage(t, `${language}/sats-calculator.html`, true, {
        [MEMPOOL]: () => ({ EUR: bad, USD: bad }),
        [COINGECKO]: () => ({ bitcoin: { eur: bad, usd: bad } }),
      });
      await waitForPrices(page);
      const state = await calculatorState(page);
      assert.equal(state.error, true);
      const text = await page.locator('main').textContent();
      assert.doesNotMatch(text, /∞|NaN|Infinity/);
      assert.equal(state.eur, '–');
    });
  }

  test(`${language}: invalid primary data falls back to a valid provider (#33)`, async (t) => {
    const page = await openPage(t, `${language}/sats-calculator.html`, true, {
      [MEMPOOL]: () => ({ EUR: 0, USD: 0 }),
      [COINGECKO]: () => ({ bitcoin: { eur: 100000, usd: 110000 } }),
    });
    await waitForPrices(page);
    const state = await calculatorState(page);
    assert.equal(state.error, false);
    assert.match(state.eur, /1[.,]00/);
    assert.match(state.caption, /CoinGecko/);
  });

  test(`${language}: only the map table offers sort controls (#31)`, async (t) => {
    const calc = await openPage(t, `${language}/sats-calculator.html`, true, { [MEMPOOL]: () => null, [COINGECKO]: () => null });
    assert.equal(await calc.locator('.st-table th[tabindex], .st-table th[aria-sort], .st-table .sort-indicator').count(), 0);
    const map = await openPage(t, `${language}/map.html`);
    const header = map.locator('#businessTable th').first();
    assert.equal(await header.getAttribute('tabindex'), '0');
    await header.focus();
    await map.keyboard.press('Enter');
    assert.equal(await header.getAttribute('aria-sort'), 'ascending');
    await map.keyboard.press(' ');
    assert.equal(await header.getAttribute('aria-sort'), 'descending');
  });

  test(`${language}: rapid copy clicks restore the default label (#32)`, async (t) => {
    const page = await openPage(t, `${language}/index.html`, true, {}, async (p) => {
      await p.addInitScript(() => {
        window.__copied = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: (v) => { window.__copied.push(v); return Promise.resolve(); } } });
      });
    });
    const button = page.locator('[data-copy^="npub"]');
    const label = button.locator('span');
    const original = await label.textContent();
    await button.click();
    await page.waitForTimeout(150);
    await button.click();
    assert.equal(await label.textContent(), await button.getAttribute('data-copied-text'));
    await page.waitForTimeout(2300);
    assert.equal(await label.textContent(), original);
    const copied = await page.evaluate(() => window.__copied);
    assert.equal(copied.length, 2);
    assert.ok(copied.every(v => v.startsWith('npub1')));
  });

  test(`${language}: a failed copy never reports success (#32)`, async (t) => {
    const page = await openPage(t, `${language}/index.html`, true, {}, async (p) => {
      await p.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } });
      });
    });
    const button = page.locator('[data-copy^="npub"]');
    const original = await button.locator('span').textContent();
    await button.click();
    await page.waitForTimeout(200);
    assert.equal(await button.locator('span').textContent(), original);
  });
}

// Phone keyboards often offer only a dot or only a comma.
for (const [language, cases] of [
  ['nl', { '1,5': '1.500', '1.5': '1.500', '1.000': '1.000.000', '1.234,50': '1.234.500', '0.01': '10' }],
  ['en', { '1.5': '1,500', '1,5': '1,500', '1,000': '1,000,000', '1,234.50': '1,234,500', '0.01': '10' }],
]) {
  test(`${language}: calculator accepts a dot or a comma as decimal mark`, async (t) => {
    const page = await openPage(t, `${language}/sats-calculator.html`, true, { [MEMPOOL]: () => ({ EUR: 100000, USD: 110000 }) });
    await waitForPrices(page);
    for (const [typed, expected] of Object.entries(cases)) {
      await page.locator('[data-field="fiat"]').fill(typed);
      assert.equal(await page.locator('[data-field="sats"]').inputValue(), expected, `typed ${typed}`);
    }
  });
}
