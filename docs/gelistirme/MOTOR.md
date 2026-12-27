# The engine

For whoever has to change `loadplan-core`. It says what the parts are for, what they promise,
where the traps are and how to tell whether a change helped. Details are in the module
comments; the papers are listed in `research/kaynaklar.md` and
`research/akademik.md`.

## Layers

| Layer | Files (`crates/loadplan-core/src`) | Job |
|---|---|---|
| Engine | `engine/` | Put as much value as possible into **one** box shaped hold |
| Planner | `planner.rs`, `planner/held.rs` | Turn a load into vehicles: which goods, which vehicle, in what order |
| Finishing | `balance.rs`, `order.rs`, `axle.rs` | Axle loads, centre of gravity, a loading order a crew can follow |
| Checker | `verify.rs` | Judge a finished plan. Shares **no code** with the engine, on purpose |
| Tools | `advise*`, `pallet.rs`, `secure/` | Carton advice, fill-up, pallet building, cargo securing |

`loadplan-core` has no unsafe code, no dependencies beyond serde, and builds for
`wasm32-unknown-unknown`. Lengths are whole millimetres. `x` runs from the front wall to the
doors, `y` across, `z` up. The public surface other crates use: `EngineInput`, `Params`,
`Solver::{new, step, best, best_groups, rollouts}`, `Planner`, the model types.

## The search (engine)

One vehicle. **Anytime beam search over blocks on maximal spaces.**

* A **block** is a tight arrangement of boxes: a grid of one kind, or two blocks joined
  side by side or on top when at least `min_fill` (98 %) of the result is solid.
* The free room is a set of **maximal spaces** (they overlap). A step takes the space nearest
  to the anchor corner (front wall, side, floor, weighted by `Params::near`), scores every
  block that fits and places the best one at the space's corner.
* **Score** = block value^delta x (usable share of the space)^beta x (surface in contact)^alpha
  / (number of boxes)^gamma. "Usable" uses a table of reachable lengths: a gap no box
  combination can fill is counted as lost before it happens.
* A partial plan is **judged by finishing it greedily**. A round keeps the best `w` partial
  plans per depth; then `w` grows by `grow` (sqrt 2) and the search starts again. Judged
  plans are memoised by a hash of (block rank, position), independent of placing order.
* Rounds with and without blocks that have voids take turns for loads of few kinds
  (`strict_kinds`).
* Now and then the best finished plans are **repaired box by box** (`polish.rs`): push out up to
  six boxes where there is air, refill, keep the move if the value grows.

The same number of rollouts always gives the same plan, however the calls to `step` cut it up.

### Pallets

Goods of the kind `pallet` are moved by forklift, so two rules hold wherever boxes have to be
supported, without a switch: a pallet stands on the floor or wholly on pallets, and pallets that
stand on one another are no higher than the clear height of the door. Cartons on a pallet may
reach the ceiling.

* **Spaces** carry a flag in the spare lane of their lower corner: something other than a pallet
  lies under the floor. Where pallets and other goods make one level surface, the part made by
  pallets alone is a space of its own, and of two spaces that are equally close that one is filled
  first. A space never counts as covering one that takes pallets when it does not.
* **Blocks** say whether a pallet is at their bottom, how high their highest pallet reaches and
  whether their lid is all pallets; stacks on the spot and the repair ask the same questions.
* Without any pallet in the load no flag is ever set, and plans are those of a search without
  these rules, byte for byte.
* The advice (`Carton::pallet`) lowers the ceiling to the door, which comes to the same.
* The checker warns (`PalletBase`, `StackDoor`): a person may place by hand what the search never
  does. `know` refuses a plan with either unless the goods concerned were loaded by hand.

### Two ways to get blocks

`Task::new` picks one. Getting this wrong costs fill, so know which path a change touches.

* **Listed blocks** (`blocks.rs`, `pairs.rs`): generated up front, at most `max_blocks`
  (10 000). Used by the public benchmarks (corner growth) and for a single kind of goods
  without axle limits.
* **Stacks on the spot** (`search/stacks.rs`): for real loads (front wall growth with several
  kinds or limits, or partial support). No list; each space is offered every grid that fits
  it. Supports goods that stick out, level tolerance and the spare length. A stack gets a
  block the first time it is picked, so the block list grows during the search.

### Data structures

* `index.rs`: the candidate list as bit sets over block ranks (best base score first). "Fits,
  enough boxes left, not too heavy" is a few ANDs; the walk stops at the first rank that
  cannot win any more.
* `space.rs`, `slab.rs`: maximal spaces; a cuboid is laid out so that "meets" and "inside" are
  single vector compares. The fourth lane carries the pressure a surface can still take.
* `contact.rs`: what touches the six sides of a space, collected once per space.
* `pairs.rs`: finds joinable partners through a grid over the cross sections.
* `keys.rs`: hashing for keys that are already mixed; `Memo` is a flat table (30 MB full).

Strength is **pressure**, not weight: `top_load / footprint`, carried down as the minimum
over everything a block stands on. It is conservative where a person could put a heavy box
on one spot (`planner/held.rs::allow_for` handles goods placed by hand).

## The planner

`Planner::step(stop)` runs **jobs** until `stop` says so:

1. **Pass**: fill vehicle after vehicle from scratch. With several vehicle kinds each is
   tried on what is left and one is picked (cheapest that takes all, else most value per
   cost or most volume). A vehicle that came out well is repeated while goods last. Each pass
   has twice the rollouts of the one before (1, 60, ...), and goods that ended up in a poor
   last vehicle weigh more next time (`boost`).
2. **Refill**: refill one vehicle of the best plan with its own goods plus those of the last.
3. **Tighten**: pack the last vehicle into a shorter hold, using `spare_length` to see how
   long a hold would take everything.

`next_job` shares rollouts between them; a kind that saw everything and gained nothing
`PATIENCE` times stops. `Score` is compared field by field: goods left (volume), cost,
vehicles, length of the last vehicle plus `GROUP_PRICE` per block.

Each job takes the next of eight `variant(k)` parameter sets, unless `with_params` fixed one.
They are **not** the benchmark defaults: real crews work block by block (gamma 0.2) and the
usable room counts in proportion (beta 1.0).

Every candidate goes through `finish`: merge, balance, take goods off if a hard limit is still
broken, order for loading. `offer` computes the figures and runs the checker on every vehicle.

Balancing (`balance.rs`) cuts the load across wherever no piece crosses the cut; each section
moves as a whole, so what stands on what does not change. In this order:

1. Mirror one run of neighbouring sections from left to right. Goods stay at a side wall.
2. Swap sections of one loading stage, when an axle or balance limit asks for it.
3. When the centre of gravity is still more than 4.5 % of the width off the middle, move the
   sections that do not fill the width away from their wall, on the heavy side only and all by
   the same part of their way. A single piece or a single row ends up in the middle. Below
   that share goods stay against the wall, which holds them on the road. Blocked parts and the
   unloading order stop the move.
4. Push the load towards the doors as far as the axle limits ask.

Vehicles with goods placed by hand are not balanced at all.

## Promises

The fuzzer (`loadplan fuzz`) checks most of these; keep it that way.

* A plan never has a checker **Error** that the planner could avoid. Axle and balance rules
  only bind when `rules.use_axles` is on.
* Goods placed by hand (`with_loaded`) stay exactly where they are, and vehicles opened by
  hand stay in the plan, empty or not.
* A plan of the search never has a pallet on other goods or a stack of pallets above the door.
* `know(plan)` accepts a plan exactly if nothing is wrong with it, shows it unchanged and only
  replaces it with a better one.
* Same load, seed and sequence of `stop` answers: same plan.
* `step` returns after at most one unit of work beyond the request. A unit is one rollout,
  one search setup, or one repair. Setups are lazy (`Trial::solver`) for this reason; never
  create all of them at once.
* `spare_length > 0`: `best()` holds only goods inside the hold, `shortest()` may use more.

## Traps

* **Planner and checker must agree** on what support, level, gap, pressure and the pallet rules
  mean. Change one side, read the other. The gap is part of a piece's *room* behind its length and beside its
  width; holds are widened by one gap; the engine's centre of gravity is corrected by half a
  gap (`in_rooms`).
* **Level tolerance** is clamped below the thinnest piece (`Load::level`), or a piece and what
  lies on it would seem to touch.
* **Widths of numbers.** Boxes of a kind are `u16` in the engine, kinds up to 65 536, but kinds
  x orientations is larger (`u32`). Coordinates from files are unchecked: clamp or saturate.
* **Anything quadratic or worse in pieces or sections** will meet 60 000 thin goods. This
  has bitten balancing (sections), unloading (stacks) and the checker (overlapping piles:
  ways down double per layer, hence `Todo`). Files from users may overlap, float or stick out.
* **Weights are summed in `f32`** in the engine; keep the slack factors (`1.000_001`,
  `WEIGHT_SLACK`).
* Sort keys need a tie break. Iterating a `HashMap` must never decide anything.
* Panics abort in release and kill a browser worker. Indexing with data from a file needs a
  check first.
* Memory: a solver is some tens of MB after a long run (memo, beam states, on-the-spot
  blocks). Nothing bounds the last of these but time.

## Known gaps

* Axle limits are only a price inside the engine; `finish` enforces them.
* Nothing tells the search that floor is what pallets run short of: it may fill a strip beside
  them with cartons that could have ridden on top. Raising the worth of pallets, or offering
  them the floor first, in every second pass was tried and saved no vehicle on 200 random
  loads of pallets and cartons.
* Balancing moves whole sections only. A load whose pieces interlock along its whole length is
  one section, and goods for different stops that stand in lanes side by side stay where they
  are: there the centre of gravity can remain to one side, also after a stop.
* Hand-placed goods that are thinner than the gap and drawn larger than ordered can get a
  loading order the checker rejects although one exists.
* Goods placed by hand so that they overlap, or stand closer than the gap: what the planner
  puts on or around them may load them more than the checker allows (the fuzzer reports it
  now and then as `Crushed`).
* Unloading (`balance::unload`) around hand-placed goods is slow for about 100 000 pieces
  that weigh next to nothing (minutes).
* `step` can take about 200 ms with 2 000 kinds, and seconds when a plan has hundreds of
  thousands of vehicles.

## Measuring

```sh
cargo build --release
# Public benchmarks (Bischoff/Ratcliff and Davies, BR1-BR15, 100 problems each)
./target/release/loadplan bench --set BR1,BR5,BR9,BR15 --skip 50 --limit 10 --time 4 --threads 2 [--support]
./target/release/loadplan bench --imm --time 5 --threads 2 [--support]   # fewest containers
# Realistic loads: vehicles, cost, quality, faults
./target/release/loadplan real --time 3 --threads 2 --set 2 --brief [--support 0.75 --level 4]
# Speed without time limits: setup and a fixed number of rollouts
cargo run --release -p loadplan-speed -- --rolls 1000 --limit 5
# WebAssembly against native; fails unless both make the same plans
cargo build --release -p loadplan-speed
cargo build --release -p loadplan-speed --lib --target wasm32-unknown-unknown
node bench/speed/speed.mjs --native --rolls 1000 --limit 5
# Robustness; the fuzz profile catches panics and overflows
cargo build --profile fuzz -p loadplan-cli && ./target/fuzz/loadplan fuzz --seconds 80 --seed 1
cargo test --release --workspace && cargo clippy --all-targets && cargo fmt --check
```

### How not to fool oneself

* **Tune on problems 1-20, validate on 51-70** (`--skip 50`), real loads: tune on set 1,
  validate on others. A set that has chosen anything is no longer a validation set.
* One run of ten problems per set moves by some tenths of a percent. Do not believe smaller
  differences; report no standard error you have not computed.
* `--time` limits processor time per thread, so other load on the machine hardly matters.
  Still run one measurement at a time.
* `--rolls N` is deterministic: use it to see whether a change altered results at all, and
  `--time` to see whether it pays. A faster engine gains at equal time only.
* Rollout counts of different versions are not comparable if they count reused greedy
  completions differently.
* Full support and no support are different problems. Never mix their numbers.
* Every fix for a defect comes with a test that failed before it.

## Papers

* Fanslau, Bortfeldt, "A tree search algorithm for solving the container loading problem",
  INFORMS J. Computing 22(2), 2010: general blocks, iterative doubling.
* Zhu, Lim, "A new iterative-doubling greedy-lookahead algorithm for the single container
  loading problem", EJOR 222(3), 2012: maximal spaces, reachable lengths.
* Araya, Riff, "A beam search approach to the container loading problem", Computers &
  Operations Research, 2014: every child completed greedily.
* Araya, Guerrero, Nunez, VCS block score, 2017: contact, loss, number of boxes.
* Guesser, de Queiroz, Miyazawa, "A tree search-based heuristic for the three-dimensional
  single container loading problem", EJOR 333(2), 2025/26: tuned exponents, memory of states.
* Araya, "Beam search with pool-based repair for the single container loading problem", 2026:
  block limits, final repair (code and data). Its program is under GPL v3: the notes the engine
  was written from describe it, nothing of it was copied.
* Liu, Smith-Miles, Wauters, Costa, Computers & Operations Research 182, 2025: comparison
  with full support.
* Bischoff, Ratcliff (1995) and Davies, Bischoff (1999): the BR1-BR15 problems.
