# Maintenance guide

This is a hand-maintained static website. There is no generator, package manifest or build step. HTML files are the source, not generated output.

## Where to make changes

| Change | Source of truth | Keep in sync |
| --- | --- | --- |
| Page content and shared navigation/footer | HTML in `nl/`, `en/`, `fy/` | All three languages, including nested pages for shared elements |
| Interactive behavior | `assets/main.js` | Matching HTML hooks and localized labels |
| Custom styles | `assets/enhancements.css` | Leave compiled `assets/styles.css` untouched |
| Search and social metadata | Each HTML document's head | Canonical URL, language alternatives, social cards and visible content |
| Public URL inventory | `sitemap.xml` | Canonical, indexable pages only |
| AI-readable summaries | `llms.txt` and `*.html.md` | Actual visible HTML content and alternate links |

When shared assets change, update their date-based `?v=` references across all language pages. Keep each asset's version consistent across pages. Do not change sitemap dates for unrelated tooling or documentation changes.

Dutch blog and event pages currently have no English or Frisian translations. `audit-site.cjs` explicitly lists these existing exceptions; other pages must have all three translations. Do not add an exception merely to silence a missing-translation failure.

## Verification

Use Node.js 20 or newer. No dependency installation is necessary:

```sh
node audit-site.cjs
node --test audit-site.test.cjs maintenance.test.cjs forms-function.test.cjs
node --check assets/main.js
git diff --check
```

The audit is read-only and resolves files relative to its own location, not the terminal's working directory. It checks all HTML under the three language folders. It reports missing translations, metadata, local file references, image attributes, JSON-LD syntax, duplicate sitemap URLs, versioned shared assets and LLM discovery links.

The regression tests copy relevant site files into temporary directories and intentionally introduce failures. Assets are linked, not copied; neither the tests nor audit writes to them. Temporary fixtures are removed after each test; the working site is not edited.

### What the audit does not prove

- It uses targeted patterns for this site's HTML conventions, not a full HTML/XML parser. Metadata attribute order and double quotes matter to some checks.
- It validates same-page fragment targets and duplicate IDs, but not fragment targets on other pages, external URLs, `srcset` candidates, or the meaning of structured data.
- It does not exercise JavaScript, verify translation accuracy, or measure accessibility, performance or search ranking.
- Root redirect and 404 pages are outside its language-page checks.
- It does not verify deployed redirects, form delivery, payment status or any backend service.

For visitor-facing changes, serve the root with `python3 -m http.server 8000 --bind 127.0.0.1`. Open the changed NL/EN/FY pages on desktop and mobile. Check navigation, language switching, keyboard focus and affected interactions. Local static serving does not reproduce hosted form processing. The server exposes repository files, so keep it bound to localhost and never use it as a public preview.

## Legacy editing scripts

`maintain-*.cjs` and `translations-*.cjs` are historical text-replacement helpers, not general-purpose formatters or safe automatic synchronization. Run them from the repository root on a clean feature branch, inspect their code first, and review `git diff` afterward.

- `maintain-footer.cjs text` only updates matching old copyright strings in the three **map** pages; it does not synchronize every footer.
- `maintain-footer.cjs warning` recursively scans language HTML but relies on specific text and markup. Its success message is not proof that every footer was changed.
- `maintain-pages.cjs` applies terminology and link substitutions. Do not repeatedly run it as a routine check: regex replacements can interact with existing markup.
- Translation scripts replace known strings; they do not translate new content or verify language quality.

Both maintenance helpers support `--help` and reject unknown or extra arguments with exit code 1. Their generated new-tab links include opener protection. Valid editing commands still write files and have no dry-run mode. Run the read-only audit after any use, then inspect the affected pages in a browser.

## Supporter flow regression tests

Despite its original name, this suite also covers homepage scroll/skip links, responsive navigation focus, dropdown dismissal and business search. Keep this coverage when changing shared JavaScript.

`supporter-flow.test.cjs` (interaction) and `accessibility.test.cjs` (axe-core on every page at 320 and 1440 pixels: WCAG 2.2 AA, script errors, sideways scroll) are Playwright browser suites. CI runs both in its `browser` job. Playwright and axe-core are development tools only, not site dependencies: install them outside the repository, as the workflow does. Then run `node --test accessibility.test.cjs supporter-flow.test.cjs`. Automated accessibility checks do not find every problem, so still test with a keyboard. You can point `BROWSER_EXECUTABLE` at an installed Chrome/Chromium executable instead. The dependency-free audit tests remain separate.

The suite intercepts all network requests, serves local fixture files and prevents real submissions. It tests Enter navigation, required email and chat contact, whitespace-only names/addresses, missing preferences, switching delivery methods and pickup payloads in all three languages. It does not prove Telegram delivery, payment success or backend activation. Keep the `form-name` values, honeypot and field names intact: the Cloudflare Pages Function in `functions/[lang]/support.js` validates exactly those.

It also covers successful postal submissions, back-and-edit review updates and localized busy states for both forms. When changing the flow, keep `advanceStep` as the single next-step path for buttons and Enter. Required-field normalization and focus belong in `validateFields`; submission presentation belongs in `markFormSubmitting`. Business validation stays in the individual form handlers. No framework, build pipeline or production dependency is needed for this separation.

## Support forms (Cloudflare Pages Function)

The site is hosted on Cloudflare Pages, which does not process HTML forms by itself. Both support forms (`support-interest` and `supporter-signup`, in nl/en/fy) post as ordinary HTML forms to `/nl/support`, `/en/support` and `/fy/support`. The Pages Function in `functions/[lang]/support.js` validates the submission, sends it to a private Telegram chat and redirects back to the page, which shows the confirmation. Without the function those URLs answer 405 and submissions are lost.

One-time setup by a maintainer (nothing is stored in this public repository):

1. In Telegram, create a bot with [@BotFather](https://t.me/BotFather) and copy its token. Add the bot to a **private** chat or group that only maintainers can read; submissions contain names, e-mail addresses and sometimes postal addresses. For a forum group, note the topic id as well.
2. In Cloudflare: Workers & Pages > `bitcoinfriesland-com` > Settings > Variables and Secrets, for **Production** and **Preview**, add `TELEGRAM_BOT_TOKEN` (type Secret) and `TELEGRAM_CHAT_ID` (for a group this is a negative number such as `-100...`). Optional: `TELEGRAM_THREAD_ID`.
3. Redeploy, then submit both forms once on the live site and confirm two messages arrive. Repeat after changing the token, the chat or the forms.

Behaviour that keeps it dependable:

- A visitor only sees the confirmation after Telegram accepted the message. If the variables are missing, the token is revoked or Telegram is down, the visitor gets a clear error page with `info@bitcoinfriesland.com` instead of a false success; Cloudflare logs record `support form: ...` lines (never submitted values). Check those logs when nobody has received a request for a while.
- Temporary Telegram failures are retried once. Bad tokens are not.
- The hidden `bot-field` honeypot, a same-site `Origin` check, a body-size limit and per-field length caps reduce spam. If spam still reaches the chat, add a Cloudflare rate-limiting rule for POST `/*/support` or Turnstile.
- Nothing is stored. Telegram is the only copy, so keep the chat history and do not delete the bot.

`forms-function.test.cjs` covers the function and, for all three languages, checks that every form field, action and hidden `form-name` still matches what the function accepts. Rename a field or change an action in the HTML and the function together. To try it locally with the real Pages runtime: `npx wrangler pages dev . --binding TELEGRAM_BOT_TOKEN=x --binding TELEGRAM_CHAT_ID=1 --binding TELEGRAM_API_BASE=http://127.0.0.1:9999` with a mock server on port 9999 (`TELEGRAM_API_BASE` exists only for this).

## Loading and runtime performance

The shared script is deferred in the head on all 30 language pages. This lets the browser discover it early without blocking HTML parsing. Keep initialization on DOMContentLoaded; do not change it to `async`. The audit checks this loading convention.

Only the first visible meeting poster has high fetch priority. Keep below-the-fold photos lazy; do not preload every image. Map iframes use native lazy loading, which browsers may still load immediately when near the viewport. Header shadow updates avoid repeated DOM queries/class changes; navigation updates on breakpoint transitions rather than every resize event.

Verification for this change: local Chromium tests at 390px and 1300px passed for NL/EN/FY navigation, scroll state and supporter-dialog opening. A burst of 100 same-state scroll events caused zero header class mutations. The shared-script tag moved from byte 52,910 to 7,457 on the Dutch homepage and from byte 126,791 to 3,734 on the Dutch map page. These are discovery/work reductions, not measured real-world load-time improvements. Font requests were stubbed for deterministic interaction checks; external map behavior and live Core Web Vitals were not tested.

Fonts are self-hosted (decided in #20/#9, October 2026). `assets/fonts/` holds the latin and latin-ext subsets of Bricolage Grotesque (600-800, `opsz` axis) and Inter (300-800) as variable WOFF2 files, with their SIL Open Font License texts. The `@font-face` rules are at the top of `assets/enhancements.css`; every page preloads the two latin files. No page loads Google Fonts any more: no third-party request before text renders, and no visitor IP addresses sent to Google. The one-line Google Fonts `@import` at the start of the compiled `assets/styles.css` was removed on purpose, as a documented, approved exception to the "never edit styles.css" rule; nothing else in that file changed. If a font is ever updated, give the file a new name, because `/assets/fonts/*` is cached for a year. Compare cold-cache mobile runs and field data before claiming a timing improvement.

## URL convention

The bare domain `/` answers with a 301 redirect to `/nl/` (`_redirects`); root `index.html` and its meta refresh stay only as a fallback. The production host serves every page at its clean URL and answers `*.html` requests with a 308 redirect (`/nl/about.html` → `/nl/about`, `/nl/index.html` → `/nl/`). Files stay named `about.html`, but everything a crawler can read must use the clean form: canonical, `og:url`, `hreflang`, JSON-LD `url`/`@id`, `sitemap.xml`, `llms.txt`, Markdown summaries, the RSS feed and internal `<a href>` links. Home pages are `/nl/`, `/en/`, `/fy/` and the blog list is `/nl/blog/`. Pointing signals at a URL that redirects splits them across two addresses and sends crawlers through a redirect on every visit. `node audit-site.cjs` fails on any advertised `.html` URL. Serve locally with `npx serve .`, which resolves clean URLs; `python3 -m http.server` does not.

## Search and AI visibility

Use `https://bitcoinfriesland.com/#organization` for every structured-data reference to the community, including article authors/publishers and event organizers. The organization homepage is `https://bitcoinfriesland.com/`; individual page canonicals remain language-specific. Do not attach this identity to external event organizers. Organization descriptions should describe the community, not the page's subject. The site audit guards the shared identifier and homepage.

Events in structured data (decided in #21): an `Event` object only belongs on a page about that single event (`nl/evenementen/…`). The meetings pages are archives: their `CollectionPage` carries an `ItemList` of the visible cards (name, date and the card's own link), built from the HTML. Every `Event` fact must be visible on the page: name, date, venue, and for `offers` a price in an ISO 4217 currency (EUR, not BTC) that appears in the text. Leave optional fields such as `performer` out unless the page names real performers; never fill them just to silence a Search Console warning. `node audit-site.cjs` enforces the page type, currency and visible price, and checks that hreflang links are reciprocal.

Map summary for AI assistants: `nl|en|fy/map.html.md` end with a generated list of every business by town (between the `businesses:start` and `businesses:end` comments). After any change to the business table run `node maintain-map-md.cjs` and then `node maintain-llms-full.cjs`; the audit fails when the list is stale. Town names in the Frisian table must be Frisian (Ljouwert, Snits, Twellingea), or the list splits one town in two.

Use `data-listed="yes"` for a recorded BTC Map listing or payment method and `data-listed="unknown"` when it is not listed. Keep the localized cell text in sync. Only change the verification date after a real check. The directory can differ from the embedded map.

Markdown versions exist for the core pages, the sats calculator (three languages), the four Dutch guides and the Heerenveen event archive. The guide files are the full article text: update `nl/blog/<slug>.html.md` when you edit a guide. `maintain-llms-full.cjs` lists which files go into `llms-full.txt`; add a new guide or event there.

Search data (first review 10 November 2026, 28 days): most impressions go to `/nl/what-is-bitcoin` ("wat is bitcoin", "bitcoin uitleg", "hoe werkt bitcoin", position about 83) and `/en/sats-calculator` ("sats calculator", "1000 sats", position about 37); the homepages rank around position 2 for the brand. Round 48 extended those two pages. Compare again after 28 days before changing them further.

Bitcoin map checks (decided in #22): the "Laatst bijgewerkt" date under the business list may only change after the list was actually checked. A maintainer checks entries at least every three months, and straight away when someone reports a change via info@bitcoinfriesland.com or Telegram. Good evidence: a recent payment at the business, a message from the business itself, or a recent verification on BTC Map. Write the checked businesses, the date and the kind of evidence in the pull request. An entry that cannot be confirmed for twelve months is first raised with the business, then removed. Never set the date to today without a check.

Map check log:

- **2026-10-12**, all 43 entries against the BTC Map API (`/v4/places/search`, `verified_at`) and the OpenStreetMap tags behind it (`payment:onchain`, `payment:lightning`, `check_date`). Result: all 40 entries marked "on BTC Map" are there; the 3 others (Draaiorgelman Marwan Fouwels, Terschelling Bricks, Winged-Dutchman Aero Service) are not, as marked. Payment methods match for 39 of 40. Fixed: Sipke accepts on-chain too (BTC Map, verified 2026-03-12); Vliegclub Fryslân is De Knobben 100-A, not 110-A. Last verified on BTC Map more than 12 months ago, so contact these first at the next check: Museum Warkums Erfskip (2024-06-08), FlyFix and MiGems (2025-05-16), Perron 28 (2025-05-19), NOP design (2025-06-13), Fryske Fermanje (2025-06-20), Autobedrijf André Flapper and Nautisch Breed (2025-07-27), Copy To Print and Bouwservice Wagenaar (2025-09-22). An old BTC Map date does not mean the entry is wrong. Contacting them is on hold in issue #25 until the collaborators agree on who does it.

Prioritize useful, verifiable local information: actual meetup reports, organizer links, accurate business listings and clear contact/correction routes. Never fabricate reviews, authors, verification dates or first-hand experience. Keep Markdown summaries subordinate to the visible HTML and update both when facts change. `llms.txt` is an optional discovery aid, not a ranking promise; [Google explicitly says it does not use it for Search visibility](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide).

Search snippets: keep titles under 65 characters and descriptions at 90-160, unique per page; the audit enforces both. Every page needs a `BreadcrumbList`. Do not add `SearchAction` markup unless the site gains a real site-wide search (the map filter only filters one list). Share cards use `assets/images/bitcoin-friesland-og-1200x630.jpg` (1200x630); pages with their own photo should keep declaring `og:image:width`/`height`.

IndexNow: the key file `0655de585572012ffeb84d2c23e0bdf2.txt` in the repository root proves ownership. After a human deploys changed pages, notify Bing and other participating engines (Google ignores IndexNow) with one request listing the changed clean URLs:

```bash
curl -X POST https://api.indexnow.org/indexnow -H 'Content-Type: application/json; charset=utf-8' -d '{"host":"bitcoinfriesland.com","key":"0655de585572012ffeb84d2c23e0bdf2","keyLocation":"https://bitcoinfriesland.com/0655de585572012ffeb84d2c23e0bdf2.txt","urlList":["https://bitcoinfriesland.com/nl/","https://bitcoinfriesland.com/llms.txt"]}'
```

Search Console and Bing Webmaster Tools: `https://bitcoinfriesland.com/` is verified in both (October 2026), and `sitemap.xml` is submitted to both. Verification depends on three things that must stay in place: `functions/googleb3d0f0d3587596d4.html.js` (Google HTML file; served by a Function because Pages redirects static `.html` paths, which Google rejects), `BingSiteAuth.xml` and the `msvalidate.01` meta tag on the three homepages and root `index.html`. Keep the IndexNow key file as well. A sitemap only needs resubmitting when its URL changes; new pages are picked up from the sitemap and an IndexNow ping.

After a human approves and publishes changes, a verified site owner can inspect indexing in Search Console and review URL citations in [Bing Webmaster Tools AI Performance](https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview). Record a baseline and compare the same date ranges, URLs and queries over time. Track citations and useful visits separately; audit passes do not demonstrate increased AI visibility. Account verification, reporting access and real-world business/event facts require the maintainers; this repository cannot establish them automatically.

## Branch and deployment handoff

The [`Site quality` workflow](.github/workflows/site-quality.yml) runs the site audit, dependency-free regression tests, runtime syntax check and browser suites on pull requests, pushes to `main`, and manual dispatch. Feature-branch pushes alone do not trigger it. It uses pinned action commits and read-only repository permissions. It does not run the optional Playwright suite, deploy or test external services. Making its status a required merge check is a repository-owner setting.

Previews: Cloudflare Pages builds every pushed branch automatically at `https://<branch-name>.bitcoinfriesland-com.pages.dev` (Cloudflare shortens long branch names) and reports the URL as a check on the pull request. Use that URL to review a change; it is not production. `node prepare-preview.cjs` still creates a clean staging copy with noindex headers if a separate manual preview is ever needed; never deploy that copy to production.

Work on a feature branch; `main` publishes the live site. Include changed pages/languages, checks performed and anything unverified in the PR. A preview is separate from production: never assume a local edit or pushed branch has deployed. Record the actual preview URL only after a successful deployment. Never put supporter personal data, credentials or payment records in this public repository.
