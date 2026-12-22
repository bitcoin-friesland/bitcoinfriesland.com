const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { preparePreview } = require('./prepare-preview.cjs');

function structuredData(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map(match => JSON.parse(match[1]));
}

for (const locale of ['nl', 'en', 'fy']) {
  const read = file => fs.readFileSync(path.join(__dirname, locale, file), 'utf8');

  test(`${locale}: past meetup links and order match the archive metadata`, () => {
    const meetings = read('meetings.html');
    const archive = meetings.split('id="past-events"')[1].split('</section>')[0];
    const cards = [...archive.matchAll(/<article class="st-event"[^>]*>([\s\S]*?)<\/article>/g)];
    const list = structuredData(meetings).flatMap(data => data['@graph'] || [])
      .find(node => node.mainEntity?.['@type'] === 'ItemList').mainEntity;
    assert.equal(list.numberOfItems, cards.length);
    assert.equal(list.itemListElement.length, cards.length);
    cards.forEach(([, card], i) => {
      const item = list.itemListElement[i];
      assert.equal(item.position, i + 1);
      const href = card.match(/class="st-event-cta"><a [^>]*href="([^"]+)"/)?.[1];
      if (href) assert.equal(new URL(href, `https://bitcoinfriesland.com/${locale}/meetings`).href, new URL(item.url).href);
    });
    const slug = 'bitcoin-meeting-heerenveen-11-december-2026';
    assert.ok(archive.includes(slug));
    assert.ok(!meetings.split('id="upcoming-events"')[1].split('</section>')[0].includes(slug));
    assert.ok(!read('index.html').includes(slug));
    assert.ok(!read('meetings.html.md').split('## ')[1].includes(slug));
  });

  test(`${locale}: homepage tax answers match visible text and cite official guidance`, () => {
    const home = read('index.html');
    const faq = structuredData(home).find(data => data['@type'] === 'FAQPage');
    const answers = [...home.matchAll(/<p>([^<]+)<\/p>\s*<p[^>]*><a [^>]*href="https:\/\/www\.belastingdienst\.nl\//g)];
    assert.equal(answers.length, 2);
    for (const [, answer] of answers) assert.ok(faq.mainEntity.some(q => q.acceptedAnswer.text === answer));
  });
}

test('map status labels describe the same listings across languages', () => {
  const labels = { nl: ['Ja', 'Niet vermeld'], en: ['Yes', 'Not listed'], fy: ['Ja', 'Net fermeld'] };
  let reference;
  for (const [locale, [yes, unknown]] of Object.entries(labels)) {
    const html = fs.readFileSync(path.join(__dirname, locale, 'map.html'), 'utf8');
    const rows = [...html.matchAll(/<tr\b[^>]*>\s*<td\b([\s\S]*?)<\/tr>/g)];
    const statuses = rows.map(([, row]) => {
      const fields = [...row.matchAll(/data-listed="(yes|unknown)">([^<]+)<\/td>/g)];
      assert.equal(fields.length, 3);
      for (const [, value, label] of fields) assert.equal(label, value === 'yes' ? yes : unknown);
      return fields.map(field => field[1]);
    });
    assert.ok(statuses.length > 0);
    reference ??= statuses;
    assert.deepEqual(statuses, reference);
  }
});

for (const locale of ['nl', 'en', 'fy']) {
  test(`${locale}: finished conference is archived without expired ticket promotions`, () => {
    const read = file => fs.readFileSync(path.join(__dirname, locale, file), 'utf8');
    const meetings = read('meetings.html');
    const upcoming = meetings.split('id="upcoming-events"')[1].split('id="past-events"')[0];
    const past = meetings.split('id="past-events"')[1];
    assert.doesNotMatch(upcoming, /Noderunners Conference/i);
    assert.match(past, /data-event-end="2026-09-19T18:00:00\+02:00"/);
    assert.match(past, /Noderunners Conference 2026/);
    for (const file of ['index.html', 'meetings.html', 'meetings.html.md']) {
      assert.doesNotMatch(read(file), /conf2026\.noderunners\.network\/BITCOINFRIESLAND|nr-discount-tag|nr-promo-code/);
    }
  });
}

for (const script of ['maintain-pages.cjs', 'maintain-footer.cjs']) {
  test(`${script}: help and invalid arguments never run updates`, () => {
    const help = spawnSync(process.execPath, [path.join(__dirname, script), '--help'], { encoding: 'utf8' });
    assert.equal(help.status, 0);
    assert.ok(help.stdout.includes(`node ${script}`));
    for (const args of [['typo'], ['all', 'unexpected']]) {
      const result = spawnSync(process.execPath, [path.join(__dirname, script), ...args], { encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.doesNotMatch(result.stdout, /completed|Processing/);
    }
  });
}

test('preview staging excludes tooling and has preview-only noindex headers', t => {
  const output = preparePreview();
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  for (const file of ['nl/support.html', 'en/map.html', 'fy/index.html', 'nl/index.html.md', 'nl/blog/rss.xml', 'assets/main.js']) {
    assert.ok(fs.existsSync(path.join(output, file)), file);
  }
  for (const file of ['AGENTS.md', '.git', '.netlify', 'audit-site.cjs', 'supporter-flow.test.cjs', 'nl/blog/HOW-TO-ADD-A-POST.md']) {
    assert.equal(fs.existsSync(path.join(output, file)), false, file);
  }
  assert.match(fs.readFileSync(path.join(output, '_headers'), 'utf8'), /X-Robots-Tag: noindex, nofollow/);
  assert.equal(fs.readFileSync(path.join(output, 'robots.txt'), 'utf8'), fs.readFileSync(path.join(__dirname, 'robots.txt'), 'utf8'));
});

// The map hero shows counts and a dot per town. Keep them in step with the business table.
test('map hero numbers and town dots match the business list', () => {
  const towns = (html) => {
    const body = html.match(/<tbody[\s\S]*?<\/tbody>/)[0];
    return [...body.matchAll(/<tr\b[\s\S]*?<\/tr>/g)].map((row) => {
      const cells = [...row[0].matchAll(/<td\b[\s\S]*?<\/td>/g)].map((cell) => cell[0].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      return cells[3].replace(' (SWF)', '');
    });
  };
  const dutch = towns(fs.readFileSync(path.join(__dirname, 'nl', 'map.html'), 'utf8'));
  const unique = new Set(dutch);
  const count = (name) => dutch.filter((town) => town === name).length;
  const sentence = `${dutch.length} plekken in ${unique.size} Friese plaatsen, waarvan ${count('Sneek')} in Sneek en ${count('Leeuwarden')} in Leeuwarden`;
  for (const file of ['betalen-met-lightning.html', 'betalen-met-lightning.html.md']) {
    assert.ok(fs.readFileSync(path.join(__dirname, 'nl/blog', file), 'utf8').includes(sentence), `${file}: update the map numbers`);
  }
  for (const language of ['nl', 'en', 'fy']) {
    const html = fs.readFileSync(path.join(__dirname, language, 'map.html'), 'utf8');
    const stat = (name) => Number(html.match(new RegExp(`data-stat="${name}">(\\d+)<`))[1]);
    assert.equal(towns(html).length, dutch.length, `${language}: same number of businesses as the Dutch list`);
    assert.equal(stat('places'), dutch.length, `${language}: places count`);
    assert.equal(stat('towns'), unique.size, `${language}: towns count`);
    assert.equal(stat('sneek'), dutch.filter((town) => town === 'Sneek').length, `${language}: Sneek count`);
    const dots = new Set([...html.matchAll(/data-town="([^"]+)"/g)].map((match) => match[1]));
    const perTown = new Map();
    for (const town of towns(html)) perTown.set(town, (perTown.get(town) || 0) + 1);
    const listed = [...html.match(/<p data-towns[^>]*>([^<]*)<\/p>/)[1].split(': ')[1].matchAll(/(?:^|, | en | and )([^,()]+?) \((\d+)\)/g)].map((match) => [match[1], Number(match[2])]);
    assert.deepEqual(listed.sort(), [...perTown].sort(), `${language}: the list of towns above the table matches the table`);
    for (const town of unique) assert.ok(dots.has(town), `${language}: no map dot for ${town}; add its coordinates to the hero map`);
  }
});

// The site names the same three exchanges and brokers on every page. Peer-to-peer marketplaces are
// a separate option on the consumer pages. See DESIGN.md before changing this.
test('pages name only Strike, wave.space and Bitonic as exchange or broker', () => {
  const walk = (directory) => fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(child) : /\.(html|md|xml)$/.test(entry.name) ? [child] : [];
  });
  const files = [...['nl', 'en', 'fy'].flatMap((language) => walk(path.join(__dirname, language))), path.join(__dirname, 'llms.txt')];
  for (const file of files) {
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /\b(Bitvavo|Coinbase|Kraken|Binance|Bitpanda|Revolut)\b/, path.relative(__dirname, file));
  }
  for (const page of ['nl/index.html', 'en/index.html', 'fy/index.html', 'nl/consumers.html', 'en/consumers.html', 'fy/consumers.html', 'nl/links.html', 'en/links.html', 'fy/links.html', 'nl/blog/beginnen-met-bitcoin-in-friesland.html',
    'nl/consumers.html.md', 'en/consumers.html.md', 'fy/consumers.html.md', 'nl/blog/beginnen-met-bitcoin-in-friesland.html.md']) {
    const text = fs.readFileSync(path.join(__dirname, page), 'utf8');
    for (const name of ['Strike', 'wave.space', 'Bitonic']) assert.ok(text.includes(name), `${page}: missing ${name}`);
  }
});
