# AGENTS.md — Rules for AI Coding Agents

You are one of several AI agents working in this repository alongside 3 human maintainers. These rules exist so concurrent work does not collide and the live site does not break. **Read this file fully before making any change.** Then read [AI_CONTEXT.md](AI_CONTEXT.md) for site internals.

## 0. Read order (mandatory)

1. `AGENTS.md` (this file) — the rules
2. `AI_CONTEXT.md` — runtime behavior, content patterns, maintenance scripts
3. Open pull requests and existing branches — another agent may already be working on your task

## 1. Git workflow (non-negotiable)

- **`main` is live.** Pushing to `main` publishes bitcoinfriesland.com. Never push directly to `main`.
- Always work on a dedicated branch: `feature/<slug>`, `fix/<slug>`, or `docs/<slug>`.
- **Before creating a branch, check whether it already exists** — a previous agent run may have left one behind. If it exists, inspect its commits before adding your own.
- Open a pull request when done. **Never merge a PR yourself** — merging is a human decision.
- In the PR body, state: what changed, which files, which pages, which languages, and what you could **not** verify.

## 2. The three-language rule (most common mistake)

The site is trilingual (`nl/`, `en/`, `fy/`) with language parity. When you add or change content:

- Apply the change to **all three language folders** with identical structure.
- Write genuine Frisian (`fy`) translations — never leave Dutch or English text in `fy/` pages.
- Navigation, hero blocks, CTAs and footers stay structurally identical across languages.
- **The footer is sacred**: it must keep the risk warning block (all three languages) and the credit line (Noderunners badge, live block height and the StudioFab.nl webdesign credit), and is always updated across all pages together. The GitHub source link lives on the About pages, not in the footer. Read [the legacy script limitations](MAINTENANCE.md#legacy-editing-scripts) first: `maintain-footer.cjs` is a historical replacement helper, not a general footer synchronizer.

## 3. Code conventions

- **No build step.** Edit HTML/CSS/JS directly. Do not introduce frameworks, bundlers or package.json.
- **Never edit `assets/styles.css`** (compiled Tailwind output). Only classes already used on the site exist in it — do not rely on new Tailwind classes.
- Custom CSS goes at the bottom of **`assets/enhancements.css`** in a commented block. The site uses the **sticker design system** (`body.st`, `st-*` classes): read **[DESIGN.md](DESIGN.md)** before any visual change and reuse its components and tokens. No emojis; use inline SVG icons.
- New JS behavior goes in **`assets/main.js`**, dependency-free.
- Brand colors: `--bf-blue: #0066cc`, `--bf-orange: #f97316`, `--bf-red: #ea384c`.
- Images: `<picture>` with WebP + fallback, explicit `width`/`height`; photos get 320/480/640/960/1280 variants (see CONTRIBUTING.md).
- Documentation and code comments in **English**, unless the user explicitly asks otherwise.

- **Never delete the search-engine verification files**: `functions/googleb3d0f0d3587596d4.html.js`, `BingSiteAuth.xml`, the `msvalidate.01` meta tags on the homepages, and the IndexNow key file `0655de585572012ffeb84d2c23e0bdf2.txt`. Without them the site loses its Google Search Console and Bing verification.
- Meetup cards follow the fixed `st-event` structure in [DESIGN.md](DESIGN.md#meetup-cards-meetings-pages); every page has its own share card in `assets/images/og/`.

## 4. Housekeeping duties (part of every content PR)

- New public page → add it to `sitemap.xml` and `llms.txt`.
- Every URL you write (canonical, hreflang, sitemap, JSON-LD, links) is the clean form without `.html`; the host redirects `.html`. Edited a `.html.md` summary? Run `node maintain-llms-full.cjs`.
- New/changed event, offer or key page → update `llms.txt` (AI assistants read it).
- User-facing or structural change → add a plain-language entry to `CHANGES.md` under the latest round (or start a new round).

## 5. Verification & honesty

- Run the [local checks](MAINTENANCE.md#verification) from the repository root. The [Site quality workflow](.github/workflows/site-quality.yml) uses Node.js 22 and includes the support form tests.
- For visual or interaction changes, also run the [browser suites](MAINTENANCE.md#supporter-flow-regression-tests). Record which checks ran, which languages you inspected and any gaps in the PR.
- Test by serving the repo (`npx serve .`) and clicking through all three languages when possible.
- If you cannot run or render something, **say so explicitly in the PR body** — never claim a page "works" without verification.
- Do not invent dates, URLs, prices or statistics. Fetch and verify external facts, or omit them.
- This is a public repo, but still: summarize in conversations, don't paste large blobs of file content into chat output.

## 6. When unsure

Stop and ask the human. A small, correct PR beats an ambitious wrong one.
