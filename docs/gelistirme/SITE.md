# The public site: working rules

`web/src/site/` is the site around the program: the opening page in three languages and the calculators. It is a separate static build. The program itself is copied into it unchanged, below `program/`. The rules of [WEB.md](WEB.md) hold here too: words, look, no request to any other host.

## How it is built

`npm run site` builds the program, then the site into `web/dist-site`. `node tools/site.mjs` builds the site alone around the last program, in a few seconds. Every page is written to HTML while it is built, so search engines and readers without scripts get the whole text. Turkish stands at the root, English and German below `en/` and `de/`.

| File in `web/src/site/` | What |
|---|---|
| `config.ts` | Where site and program stand on the internet (`VITE_SITE`, `VITE_APP`); pages must read well with both empty |
| `pages/<folder>/page.tsx` | One page: `export default { tr: {...}, en: {...} } satisfies Sheets` (`sheet.ts` explains every field). It is found by itself, gets its place in menus, lists, foot, `sitemap.xml`, and its facts for search engines |
| `pages/<folder>/island.tsx` | The part of that page that calculates. `<Island name="<folder>" is={Calculator} ask={{...}} />` in the page; the same component is drawn into the HTML and again in the browser |
| `pages/<folder>/style.css` | Rules only this page needs. Linked by itself, never imported. Class names start with the folder's own word |
| `calc/` | What calculators share. `now.ts`: the engine while the site is built and in tests. `ask.ts`: the hook that keeps the answer in step with the fields. `tool.tsx`: `Tool` and `Out`, the paper form around fields and answer. `share.tsx`: «Sonucu kopyala» and the address that opens a calculation again. `fleet.tsx`: vehicles by their id, `PickVehicle`. `sight.tsx`: the loaded vehicle as a flat picture. `open.ts`: hands a plan over to the program |
| `sub.css`, `frame.css` | Rules all pages share: `page-head`, `tool-band` › `sheet-in` › `tool` › `tool-in` (fields), `tool-out` (answer), `tool-more` (what follows from it; below the fields on a wide screen), `tool-wide` (tables); in them `form c3`, `span2`, `tool-answer`, `sight`, `tool-do`, `hint`; outside `prose`, `figures`, `sources` |
| `to.ts` | Addresses between pages: `to('hesaplar')`, `to('en#ask')`, `program('#p=...')`. Never write an address by hand |
| `article.tsx`, `shell.tsx` | What stands around the content: questions, the way into the program, other calculators; bar, menu, foot |

A page that only one language needs has only that language.

## A calculator

`pages/koli-konteyner/` is the model; read it before writing another one. `count.ts` holds the question with its first values and one function `answer(question, call)` that asks the engine. `page.tsx` calls it with `now` and writes the result into the page, `island.tsx` calls it with the worker through `useAnswer`. So the page and the browser cannot disagree, and every number in the text below comes from the same function.

* The answer is there at once: sensible values are filled in, the HTML already holds the answer to them, and every change gives a new one without a button. No account, no e-mail.
* The first screen of a phone (390 × 740) shows the question as the heading, the fields begin on it, and the answer follows without a search.
* One number is the answer (`tool-answer`), in words that say what it is a number of. Below it: what limits it (length, weight, door), the drawing, then the assumptions in plain sentences.
* Calculations come from the program's engine: `tool()` in `engine/tools.ts` in the browser. No second formula in TypeScript where the engine has one. The engine arrives after the page; until then the answer from the HTML stands.
* The answer in the HTML is computed while the site is built or stands in the page with a test that computes it again with the engine and compares. A number that nobody recomputes will be wrong one day.
* «Bu planı programda aç» hands the plan over: `program('#p=' + pack(...))` (`io/link.ts`). The visitor lands in the program with this load, not with the sample.
* Text below the calculator answers what people type into a search: a table of common cases (computed, not copied), how it is calculated, where practice differs. Facts from outside carry their source. No filler: every paragraph tells the reader something they can use on the next truck.
* Until a new answer is there, the old one stays, together with the question it was asked for: `useAnswer` returns `asked`. The fields show the question of the visitor (`q`); every number, name, drawing, table and button beside them is built from `asked`. Otherwise a slow line shows «33 palet» next to a van.
* A result can be sent: `<Share q={asked} busy={busy} lines={[...]} />` beside «Bu planı programda aç». The lines say what was asked and what came out, so that they can be read without the page. `useQuestion(question, read)` opens the calculation of such a link; `read` in `count.ts` takes over what the fields would allow and gives null for everything else, field by field, never the object as it came.
* What a visitor types is untrusted: bound sizes, counts and the time of a search. An impossible entry gets a sentence that says what to change.
* Weight of a page without engine and type: `node deploy/size.mjs` allows 90 kB. Load a drawing or a list only when it is needed.

## The film

`web/src/site/film/` holds the film of the opening page in three languages and two sizes. It is not cut by hand: `tools/film/film.mjs` draws every picture with the 3D view, the planner, the calculations and the braking test of the program, and `sound.mjs` works out the music, so nobody else has a right in any of it. `page/story.ts` says what comes when and in which words; every number on the screen comes from the engine, and the film is not made where the engine does not bear it out. After a change that shows:

```bash
cd web && VITE_SITE=https://… npm run site && cd ..
node tools/film/film.mjs --still 11,26,38 --site https://…   # judge the design first
node tools/film/film.mjs --site https://…                    # a quarter of an hour
node tools/film/film.mjs --publish                           # into the site and docs/resimler
node tools/film/film.mjs --cover --site https://…            # head of the README, picture for chats
```

GitHub Pages gets the site from the last job of `.github/workflows/ci.yml`, after all tests have passed. The files for other hosts are in `deploy/`; a film needs `media-src 'self'` in the security policy, which stands in all of them.

## Words that are not allowed

"ilk", "tek", "en iyi", "yalnız bizde", promises of savings, names of competitors, invented customers, reviews or numbers.

## Tests

`e2e/site-pages.spec.ts` checks every page by itself: opens without a fault, fits 320 px, has one heading, a title and a description of the right length, and no dead link. Whatever a page calculates gets a test of its own: numbers in `test/site-<folder>.test.ts` (`site-kit.ts`: `landed(address)` opens a plan handed to the program and returns what the engine finds wrong with it), use in `e2e/site-<folder>.spec.ts` (`program.field('Boy')` finds a field by the word above it). All of them run on `deploy/serve.mjs`, which sends the same headers as the internet does: an element with a `style="..."` attribute in the HTML or a script inside a page does not work there.
