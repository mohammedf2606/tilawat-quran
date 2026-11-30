import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      // @tilawa/core imports the full onnxruntime-web build (WebGPU + WASM). The app
      // runs WASM only, so use the WASM-only build, in the variant that loads its
      // runtime files from `wasmPaths` (public/tilawa/v1/runtime/ort/) instead of
      // having Vite emit another copy.
      "onnxruntime-web/all": fileURLToPath(new URL("node_modules/onnxruntime-web/dist/ort.wasm.min.mjs", import.meta.url)),
    },
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
  build: { target: "es2022", chunkSizeWarningLimit: 4096 },
});
