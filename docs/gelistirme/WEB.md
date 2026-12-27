# Web app: working rules

Code, identifiers and comments in English. Everything the user sees in Turkish, English and German.

## Where things are

| Path | What |
|---|---|
| `web/src/model.ts` | The engine's documents in TypeScript. Millimetres, kilograms; x front wall → doors, y left → right, z up |
| `web/src/state/doc.ts` | The shipment. Read `doc.value`, change only through `edit()` / `editGoods()` (undo, saving and re-planning follow by themselves) |
| `web/src/state/plan.ts` | `planned` (newest plan with the load it belongs to), `vehicle`, `vehicleType`, `active`, `step`, `playing`. `busy` says whether the plan may still be replaced by itself, `atRest(then)` waits for the end of that, `adopt(plan)` takes over a plan made elsewhere |
| `web/src/state/edit.ts`, `web/src/edit/` | Moving, turning and locking blocks by hand, and planning the rest around them |
| `web/src/state/pallets.ts` | Loose cartons built into pallets: `Item.built` keeps what is inside. The planner sees only the finished pallet; the workers take `built` off before the engine reads the load |
| `web/src/state/stage.ts` | `stage` (the 3D view or null), `shown` (the plan the 3D view shows right now; use it for anything that names blocks) |
| `web/src/state/ui.ts` | Open tab, chosen goods row and block, dialogs (`openDialog('import')`), `toast()` |
| `web/src/engine/client.ts` | The planner in its workers: `plan`, `stop` (goods just changed still get a first plan), `drop` |
| `web/src/engine/tools.ts` | `await tool<T>('name', ...args)` calls any function exported by `crates/loadplan-wasm`, in a worker |
| `web/build-engine.sh` | Builds the engine for the browser as two modules: `planner` only searches, so that the first plan comes early; `loadplan` holds everything else. Run it after every change in `crates/` |
| `web/src/ui/primitives.tsx` | `Button Cell Text NumberField Select Tick Segmented Sheet`. Use them; do not make a second kind of button or field |
| `web/src/ui/icons.tsx` | Line icons on a 20-unit grid. Add new ones in the same hand |
| `web/src/ui/panels/*.tsx` | One file per tab on the right. Default export, no props |
| `web/src/ui/dialogs/*.tsx` | One file per dialog. Default export, gets `onClose` |
| `web/src/ui/dialogs/tour.tsx` | The welcome of a first visit and the tour. `data-tour` marks the parts it lights up; what has been seen is kept as `loadplan.tour` |
| `web/src/draw/flat.ts` | Side, top and rear drawings of a loaded vehicle as rectangles |
| `web/src/io/` | Lists from Excel, CSV, the clipboard, mails and forms ([LISTE.md](LISTE.md)), taken into the shipment by `intake.ts`, shipments in links (`link.ts`), files and the library (`library.ts`), writing Excel (`workbook.ts`). `save.ts` hands a file to the reader; `ui/hand.ts` does that with a message when it fails |
| `web/src/report/` | The PDF report, drawn on pages of its own (`compose.ts`) and written without a library (`pdf.ts`), in a worker |
| `web/src/film/` | The loading video: `script.ts` what happens when, `reel.ts` draws any second of it, `record.ts` encodes it with the browser's encoder, `mp4.ts` writes the file |
| `web/src/physics/` | The braking test with Rapier: `setup.ts` the bodies, `sim.ts` the run, `measure.ts` what moved |
| `web/src/data/guide/` | The user guide. Names of buttons stand in «…»; `test/guide.test.ts` fails when one is not on screen any more |
| `tools/film/` | The film about the program, drawn by the program: [SITE.md](SITE.md) |
| `web/src/site/`, `web/tools/site.mjs` | The public site around the program: [SITE.md](SITE.md) |
| `web/src/offline.ts`, `web/tools/offline.ts`, `web/tools/sw.js` | The program without internet, and its installation like any other program. `vite build --mode page` leaves both out, for hosts that do not allow them |
| `web/src/scene/` | The 3D view (three.js). `stage.extras` is a group in hold coordinates (metres) for your own objects, `stage.pin({at, el})` ties an HTML element to a point, `stage.tickers` runs per frame, `stage.touch()` / `stage.invalidate()` ask for a new picture |

## Words

Every file keeps its own words: `const words = strings({ tr: {...}, en: {...}, de: {...} })`, then `words().title`. Numbers go through `web/src/format.ts` (`num pct kg tonnes metres cm size cubic`, `read` for typed input). Never build a number with `toFixed` for display.

Write for a warehouse manager, not for a programmer. Plain, short, exact. The product's name comes from `NAME` in `web/src/brand.ts` and is never typed: it may still change. Labels in sentence case, never in capitals. A button says what happens ("Raporu indir"). An error says what is wrong and what to do. No exclamation marks, no praise of the product, no emoji. Turkish must read as if a Turkish logistics person wrote it: araç, dorse, koli, palet, istif, gergi kayışı (spanzet), dingil, irsaliye, sevkiyat.

## Look

Blueprint outside, paper forms inside. The stage is cobalt; everything else is a ruled form like a CMR waybill: white cells, thin blue rules, a small label in the corner of the cell and a large value below.

* Colours only from `styles/tokens.css`. `--accent` for actions and lines, `--strap` (orange) only for lashing straps, `--error`/`--warn`/`--ok` only for findings.
* Corners 2 px (`--r`). No shadows, no gradients, no cards inside cards, no coloured edge stripes, no pills, no capitals with letter spacing.
* Numbers in `class="n"` (condensed, tabular).
* Every feature has its own style sheet next to it or in `styles/`, imported by the component, with class names that start with the feature's name.
* Light and dark theme, 320 px to 1600 px wide, German words that are 40 % longer. Panels are 330–360 px wide on a desktop and the full width of a phone. Nothing may scroll sideways except a table inside its own scroller.
* Tap targets at least 44 px on touch screens (`--tap`), 16 px type in inputs. Everything reachable by keyboard, with names for screen readers. Motion respects `prefers-reduced-motion`.

## Hard limits

* The program runs without a server. No request to any other host, ever: no CDN, no web font service, no analytics. New npm packages only when there is no reasonable way without, permissive licence, and say so.
* It also runs inside a locked-down frame: no `alert`, `confirm`, `prompt`, `window.print`, service worker, or clipboard reading (the `paste` event works). Storage may throw; go through `state/storage.ts`. Downloads go through `web/src/io/save.ts`.
* Heavy work belongs in a worker. The page never blocks for more than 50 ms.
* User data never leaves the browser. Files from outside are untrusted: bound every size and count, never use `innerHTML` with foreign text.

## Trying things

`cd web && npx vite --port 5199` starts a development server.

* `http://127.0.0.1:5199/dev/part.html?panel=balance` shows one panel with a recorded plan, without the 3D view and the engine. `?dialog=report`, `?part=goods`, `&theme=dark`, `&lang=de`, `&w=330`, `&vehicle=1`, `&stage=1` (next to the 3D view), `&fixture=name` (`web/dev/name.json`).
* `cd web && node dev/shot.mjs '<url>' <out.png> --w 430 --h 900 [--dark] [--click 'css'] [--eval 'js']` takes a picture in about four seconds. `--gl` is needed for the 3D view and takes ten times as long: use it sparingly.
* `cd web && npx tsc --noEmit` checks types, `npx vitest run test/<yours>.test.ts` runs your tests.
* `npm run site && npm run e2e -- --project=desktop --project=phone` runs the tests in `web/e2e` in a real browser on the built pages; every push does the same on the real server. `--project=3d` runs the few that need the 3D view and takes minutes without a graphics card. `web/e2e/kit.ts` holds the moves the tests share; a test also fails on any error in the console.
* The tests run in Chromium. Before a release `tools/engines/walk.mjs` goes through the built site and the program in the engines of Safari and Firefox as well: all pages at two widths, a list pasted with the keys, plan, report, link, the loading page, a new version, no internet. How to start it stands at its top.

Look at your pictures. A panel is finished when it looks right in light and dark, at 330 px and on a phone (390 px), in Turkish and in German, empty and with an awkward load.
