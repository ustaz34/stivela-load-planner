# Working on this repository

* Code, identifiers, comments and the notes in `docs/gelistirme` in English. Text the user reads and `docs/kurulum` in Turkish.
* `loadplan-core` has no `unsafe` and no dependency besides `serde`. It compiles to native and to `wasm32-unknown-unknown` (with `simd128`).
* Lengths are whole millimetres (`i32`), weights kilograms. Axes: `x` front wall to doors, `y` left to right, `z` up. See `crates/loadplan-core/src/model.rs`.
* Everything random is seeded. A run limited by rollouts must give the same result every time.
* Comments say why, not what. No comments about the change history.
* Every claim in the documentation must be reproducible by a command in the repository.

## Measuring the engine

`cargo build --release -p loadplan-cli`, then

* `./target/release/loadplan bench --set BR1,BR7,BR15 --limit 20 --time 4` : processor time per problem, one thread each
* `./target/release/loadplan plan load.json --out plan.json`, then `loadplan check load.json plan.json` : plans a load and lets the independent checker judge it
* `./target/release/loadplan pallets load.json --height 1800 --out new.json` : stacks loose goods on pallets; `new.json` is the load to plan next
* `./target/release/loadplan advise load.json --item 0` : how many of these cartons fill the vehicle, and which slightly different carton fills it better
* `--rolls 3000 --time 60` : fixed number of rollouts, independent of the speed of the machine
* `--support` : every box fully supported
* `--skip 50 --limit 20` : problems 51 to 70, kept for validation. Tune on 1 to 20 only.
* `loadplan bench --imm --time 5` : containers needed for the 47 problems of Ivancic, Mathur and Mohanty. The best results known add up to 688, with `--support` to 691. `--skip` and `--limit` split the run.

## Measuring the planner

The public problems are puzzles. `loadplan real` makes up loads as shippers have them, 48 from twelve trades with weights, limited stacking, several stops, axle limits and mixed fleets (`crates/loadplan-core/src/real.rs`), and plans each of them for the same processor time. The quality it reports is what the goods would cost by volume or by weight, whichever is more, divided by what the plan costs with the last vehicle charged by the metre. It serves to compare plans of the same loads: heavy goods that need only a few metres get beyond 1.

* `./target/release/loadplan real --time 1` : one line per load and a summary, on two threads
* `--support 0.75 --level 4` : with the rules the web app starts with. Without them every piece is fully supported.
* `--rolls 300` : fixed number of rollouts instead of a time
* `--only gida,kargo-3` : some of the loads
* `--workers 4` : several planners with different seeds, the best of which counts, as in the browser
* `--out rows.json --plans folder` : the figures and the plans
* `--engine` : how full the engine alone gets one hold, a steadier measure than whole plans. With `--cut 1.05` it is how short a load gets.
* `--alpha 3` and the other search settings (`FLAGS` in `crates/loadplan-cli/src/bench.rs`) replace the ones the planner would take turns with

Tune on `--set 1`, which is the default. Sets 2 and 3 are kept for validation.

The speed of the engine alone, without any time limit, is measured by `bench/speed`:

* `cargo run --release -p loadplan-speed -- --set BR7,CARTONS --limit 5 --rolls 1000 --support` : time to prepare a problem and rollouts per second of processor time, with `--each` for every problem. `CARTONS`, `TRAILER` and `STOPS` are generated loads for a 13.6 m trailer, described in `bench/speed/src/lib.rs`
* `cargo build --release -p loadplan-speed --lib --target wasm32-unknown-unknown`, then `node bench/speed/speed.mjs` with the same options : the same in WebAssembly
* `--native` after the options of the script : solves the problems with the native program as well, which `cargo build --release -p loadplan-speed` builds, and fails unless both arrive at the same plans

Every line ends with a code for the plans. A change that is only meant to make the engine faster must leave it alone.
