#!/usr/bin/env bash
# Lays out the Tilawa 1.x assets under public/tilawa/v1/ (the same layout as
# https://tilawa.dev/v1/) so they ship inside the app and nothing is fetched at
# runtime: both model tiers, the Quran reference and the onnxruntime-web files.
# Models are CC BY 4.0, credit "Tilawa (tilawa.dev)"; see NOTICE.md.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=public/tilawa/v1
ORT_VERSION=$(node -p 'JSON.parse(require("fs").readFileSync("node_modules/onnxruntime-web/package.json", "utf8")).version')

fetch() {
  local url=$1 out=$2 sha=$3
  mkdir -p "$(dirname "$out")"
  if [[ -f $out ]] && echo "$sha  $out" | shasum -a 256 -c --status; then return; fi
  echo "Downloading $out"
  curl -sSfL -o "$out" "$url"
  echo "$sha  $out" | shasum -a 256 -c
}

base=https://github.com/yazinsai/tilawa/releases/download/models-v1
fetch "$base/spliced-clean-1-int8.onnx" "$OUT/models/spliced-clean/1-int8/model.onnx" 714e98addee73b1b8781ad7d99b6d3c745acd9116638baf4e12891f53a15af1b
fetch "$base/spliced-clean-lite-1-int8.onnx" "$OUT/models/spliced-clean-lite/1-int8/model.onnx" 4974de78d3c35d2542e7a24d99b747e1160d6e31e366fb68492b74a789890f1b

# The reference ships inside @tilawa/core; the reader also renders its words.
mkdir -p "$OUT/reference"
cp node_modules/@tilawa/core/assets/ref-v2.json "$OUT/reference/ref-v2.json"

# onnxruntime-web's plain WASM build (the app runs the CPU/WASM backend).
rm -rf "$OUT/runtime/ort" && mkdir -p "$OUT/runtime/ort/$ORT_VERSION"
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.{mjs,wasm} "$OUT/runtime/ort/$ORT_VERSION/"
