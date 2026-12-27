// The speed check of `src/main.rs`, run in WebAssembly by node. Same options, same output.
//
//   cargo build --release -p loadplan-speed --lib --target wasm32-unknown-unknown
//   node bench/speed/speed.mjs --set BR7,CARTONS --limit 5 --rolls 1000 --support
//
// With `--native` the native program (`cargo build --release -p loadplan-speed`) solves the same
// problems afterwards. The script fails unless both arrive at the same plans.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, otherwise) => {
  const i = args.indexOf(name);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : otherwise;
};
const sets = opt('--set', 'BR1,BR7,BR15,CARTONS,TRAILER,STOPS').split(',');
const skip = Number(opt('--skip', 0));
const limit = Number(opt('--limit', 5));
const rolls = Number(opt('--rolls', 300));
const dir = opt('--data', `${root}bench/data`);
const full = args.includes('--support') ? 1 : 0;
const each = args.includes('--each');
const target = process.env.CARGO_TARGET_DIR ?? `${root}target`;
const file = opt('--wasm', `${target}/wasm32-unknown-unknown/release/loadplan_speed.wasm`);

const generated = ['CARTONS', 'TRAILER', 'STOPS'];

const { instance } = await WebAssembly.instantiate(readFileSync(file), {});
const engine = instance.exports;

// Processor time in milliseconds, so that other work on the machine does not count. Older
// versions of node only know the time of all threads together. Linux brings the time of a
// single thread up to date a few hundred times per second, or when somebody asks for the
// whole process, which is why that comes first.
const now = () => {
  const all = process.cpuUsage();
  const t = process.threadCpuUsage?.() ?? all;
  return (t.user + t.system) / 1000;
};

function open(set) {
  const g = generated.indexOf(set) + 1;
  if (g > 0) return g;
  const k = Number(/^BR(\d+)$/.exec(set)?.[1]);
  if (!k) throw new Error(`no set ${set}`);
  const text = readFileSync(k <= 7 ? `${dir}/thpack${k}.txt` : `${dir}/BR${k}.txt`);
  const at = engine.file_buffer(text.length);
  new Uint8Array(engine.memory.buffer, at, text.length).set(text);
  return 0;
}

// Browsers and node start with quickly compiled code and swap in the optimised version
// while it runs. One problem is solved beforehand so that this is not what gets measured.
for (const support of [0, 1]) {
  engine.pick(2, 0, support);
  engine.set_up();
  engine.roll(200);
}

const pad = (v, n) => String(v).padStart(n);
const hex = (v) => (v >>> 0).toString(16).padStart(8, '0');
const results = [];

for (const set of sets) {
  const g = open(set);
  let [n, setup, longest, search, done, fill, code] = [0, 0, 0, 0, 0, 0, 0];
  for (let i = skip; i < skip + limit; i++) {
    if (!engine.pick(g, i, full)) break;
    let t = now();
    const blocks = engine.set_up();
    const a = now() - t;
    t = now();
    const r = engine.roll(rolls);
    const b = now() - t;
    const plan = engine.plan_code();
    if (each) {
      console.log(`  ${set} ${String(i + 1).padEnd(3)} blocks ${pad(blocks, 5)}  setup ${pad(a.toFixed(1), 6)} ms  ${pad(((1000 * r) / b).toFixed(0), 8)} rollouts/s  fill ${engine.fill().toFixed(4)} %  plan ${hex(plan)}`);
    }
    n += 1;
    setup += a;
    longest = Math.max(longest, a);
    search += b;
    done += r;
    fill += engine.fill();
    code = ((code << 5) | (code >>> 27)) ^ plan;
  }
  const k = Math.max(n, 1);
  const speed = (1000 * done) / Math.max(search, 1e-6);
  console.log(`${set.padEnd(8)} n=${String(n).padEnd(3)} setup ${pad((setup / k).toFixed(1), 6)} ms, at most ${pad(longest.toFixed(1), 6)}   ${pad(speed.toFixed(0), 8)} rollouts/s   fill ${(fill / k).toFixed(4)} %   plans ${hex(code)}`);
  results.push({ speed, plans: hex(code) });
}
// Memory of a WebAssembly module only ever grows, so this is the most it took.
console.log(`memory   ${(engine.memory.buffer.byteLength / 2 ** 20).toFixed(0)} MB`);

if (args.includes('--native')) {
  const shared = args.filter((a) => a !== '--native' && a !== '--each');
  const lines = execFileSync(`${target}/release/loadplan-speed`, shared, { cwd: root, encoding: 'utf8' }).trim().split('\n');
  console.log('\nset          native      wasm   rollouts/s');
  results.forEach(({ speed, plans }, i) => {
    const native = Number(/(\d+) rollouts\/s/.exec(lines[i])[1]);
    const same = lines[i].endsWith(plans);
    console.log(`${sets[i].padEnd(8)} ${pad(native, 10)} ${pad(speed.toFixed(0), 9)}   ${((100 * speed) / native).toFixed(0)} %, ${same ? 'same plans' : 'DIFFERENT PLANS'}`);
    if (!same) process.exitCode = 1;
  });
}
