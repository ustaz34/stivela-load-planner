<p align="center"><a href="https://ustaz34.github.io/stivela-load-planner/en/"><img src="docs/resimler/kapak-en.jpg" alt="Stivela: load plans for trailers and containers. Runs in the browser, your list never leaves your device." width="100%"></a></p>

<p align="center">
<a href="https://github.com/ustaz34/stivela-load-planner/actions/workflows/ci.yml"><img src="https://github.com/ustaz34/stivela-load-planner/actions/workflows/ci.yml/badge.svg" alt="Tests"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/licence-PolyForm%20Strict%201.0.0-1f3fc8" alt="Licence: PolyForm Strict 1.0.0"></a>
<img src="https://img.shields.io/badge/engine-Rust%20%2B%20WebAssembly-1f3fc8" alt="Engine: Rust and WebAssembly">
<img src="https://img.shields.io/badge/languages-T%C3%BCrk%C3%A7e%20%C2%B7%20English%20%C2%B7%20Deutsch-1f3fc8" alt="Turkish, English, German">
</p>

<p align="center"><b><a href="https://ustaz34.github.io/stivela-load-planner/program/">Open the program</a></b> &nbsp;·&nbsp; <a href="https://ustaz34.github.io/stivela-load-planner/en/#film">Watch the film</a> &nbsp;·&nbsp; <a href="https://ustaz34.github.io/stivela-load-planner/en/">Site</a> &nbsp;·&nbsp; <a href="README.md">Türkçe</a></p>

Load planning and cargo securing for lorries, containers, trucks and vans. It reads your packing list from Excel, CSV or a message and works out how many vehicles are needed, where every carton goes, the axle loads, how many straps it takes and the loading order. It shows all of it in 3D and puts it on paper, on a phone or into a short video.

It runs in the browser: no server, no account, it opens without internet, and your loads are sent nowhere.

<p align="center"><a href="https://ustaz34.github.io/stivela-load-planner/en/#film"><img src="docs/resimler/yukleme-en.webp" alt="An empty trailer is filled with 1,060 cartons, block by block; the list on the left counts what is on board, and the trailer ends up 91.8% full" width="100%"></a></p>

<p align="center"><a href="https://ustaz34.github.io/stivela-load-planner/en/#film">The whole film: 58 seconds, with sound</a></p>

> [!NOTE]
> **Source-available, not open source.** Everybody may read the code and run it for personal and other noncommercial purposes. Using it in a business, changing it and passing it on need permission. See [Licence](#licence).

## In four pictures

<table>
<tr>
<td width="50%"><img src="docs/resimler/dingil-en.jpg" alt="The loaded trailer from the side, below it the load and the limit of steering axle, drive axle and trailer axles"><br><b>Axle loads</b><br>Before the weighbridge, against the limits of Türkiye and the EU, after every stop.</td>
<td width="50%"><img src="docs/resimler/fren-en.jpg" alt="The same load twice in an emergency stop: without straps it hits the front wall, with eight straps it stays in place"><br><b>Securing and braking</b><br>Number of straps after EN 12195-1. The braking test shows the difference.</td>
</tr>
<tr>
<td><img src="docs/resimler/depo-en.jpg" alt="The next block on the loader's phone, beside it the printed loading report"><br><b>Phone on the dock, and report</b><br>The loading order block by block in 14 languages; a PDF report with drawings to scale.</td>
<td><img src="docs/resimler/program.png" alt="The program: goods on the left, the loaded trailer in the middle, a summary of the plan on the right"><br><b>The program</b><br>Your goods on the left, the vehicle in the middle, summary and calculations on the right.</td>
</tr>
</table>

## What it does

| Part | What you get |
| --- | --- |
| Planning | Several vehicles, delivery order, stacking limits, "keep upright" and "nothing on top", axle and payload limits, all at once. Goods that do not fit or do not pass the door are named with the reason |
| By hand | Drag, turn and lock blocks and have the rest planned again. A misplaced block is marked at once |
| Fill-up | How many more cartons of which goods fit into the free space |
| Pallets | Stacks loose cartons on pallets and plans the pallets |
| Axles | Axle loads before the weighbridge, against the limits of Türkiye and the EU, after every stop |
| Securing | Number and places of straps after EN 12195-1 and the CTU Code, with the calculation line by line |
| Carton | A map of how many more cartons fit when the carton changes by a few centimetres, and the strength of the board |
| Braking | Puts the load through an emergency stop in a physics engine: without straps, with straps, and with what the calculation recommends |
| Loading dock | The loading order block by block on a phone, in 14 languages |
| Output | PDF report with drawings to scale, loading video (MP4), Excel, link and QR code |
| Server | Optional: an HTTP interface for other software, one file |

The program speaks Turkish, English and German. The calculators around it and the installation guide in [docs/kurulum](docs/kurulum/README.md) (server, command line) are in Turkish; code, comments and the notes for developers in [docs/gelistirme](docs/gelistirme/MOTOR.md) are in English.

## Trying it

[Open the program](https://ustaz34.github.io/stivela-load-planner/program/): nothing to install, a sample shipment is in it. F1 opens the guide.

### On your own computer

You need [Rust](https://rustup.rs) and [Node.js](https://nodejs.org) 22.12 or later, on Linux, macOS or WSL:

```bash
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --locked --version 0.2.130
cd web
npm ci
./build-engine.sh
npm run site
cd ..
node deploy/open.mjs
```

The site opens in your browser; the program stands below `/program/`.

## How good the packing is

Packing algorithms have been measured with the same 1,500 loads for thirty years (BR1–BR15: one container, 3 to 100 kinds of boxes). The engine packed all of them with every box fully supported, in 10 seconds of one processor core per load. Average share of the container's volume that is filled, in per cent:

| | Stivela, 10 s | Best published result we found |
| --- | --- | --- |
| BR1–BR7 | 95.67 | 95.52 |
| BR8–BR15 | 92.76 | 92.54 |
| **All** | **94.12** | **93.93** |

Without the support rule it is 96.51 after 10 seconds; the best peer-reviewed result we found is 96.37 (3,600 s), and a preprint reports 96.62 on 300 of the loads (500 s). The right column takes the best of every group; all but one of its values come from a method that ran for an hour per load, on other computers. The settings of the engine were chosen by looking at the first 20 loads of each group. Every packing was checked by a separate Python script. Results load by load are in [bench/results](bench/results), the publications in [research/akademik.md](research/akademik.md).

## Know its limits

- It is an aid. It does not replace the judgement of the person responsible for loading and securing.
- No company has used it in practice yet; all tests were run on computers.
- It does not read every list correctly. Of made-up texts it had never seen, about one message in four and one Excel sheet in five needed a correction. Compare the screen with your list.
- The texts of EN 12195-1 and EN 12642 were not bought. The formulas come from official guides and are tested with the examples published there ([sources](research/kaynaklar.md)).
- Vehicle data come from makers' documents, the axle shares of empty vehicles are estimates. Enter the figures of your own vehicle.
- The strength of the board is an estimate, and the braking test is an animation; the securing calculation is what counts.
- It was never tried on a real phone or in a real Safari. The tests run in Chromium; Safari's engine (WebKitGTK on Linux) and Firefox were tried by hand once. The oldest Safari is 16.4.
- English, German and the other languages of the loading dock were not read by native speakers.

## Licence

[PolyForm Strict 1.0.0](LICENSE). The source is visible, the rights are reserved.

You may read the code and run it for noncommercial purposes: personal use, study, research, schools, charities and public institutions. Without permission you may not use it in a business, change it, build on it, distribute it or sell it. This is a summary; the licence text is what counts. To ask for permission or to report a fault, [open an issue](../../issues). Because the licence does not allow changes, code contributions are not accepted.

Parts that belong to others keep their own licences: [THIRD-PARTY.md](THIRD-PARTY.md).
