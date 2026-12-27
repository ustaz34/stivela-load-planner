#!/bin/bash
# Compiles the engine to WebAssembly and puts it where the web app expects it, as two modules:
# "planner" for the workers that search for a plan, and "loadplan" with everything else, which the
# page needs a moment later. So more tools do not make the first plan wait.
set -e
cd "$(dirname "$0")/.."
pkg=web/src/engine/pkg
build() { # <name> <feature>
  cargo build --profile web -p loadplan-wasm --target wasm32-unknown-unknown --no-default-features --features "$2"
  wasm-bindgen target/wasm32-unknown-unknown/web/loadplan_wasm.wasm --target web --out-dir $pkg --out-name "$1"
  if [ -x web/node_modules/.bin/wasm-opt ]; then
    web/node_modules/.bin/wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-reference-types --enable-multivalue "$pkg/$1_bg.wasm" -o "$pkg/$1_bg.wasm"
  fi
}
build planner plan
build loadplan tools
ls -la $pkg
