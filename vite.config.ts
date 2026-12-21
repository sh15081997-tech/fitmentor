import { defineConfig } from "vite";
import preact from "@preact/preset-vite";

// base "./": the site may live in a sub-folder (GitHub Pages: /fitmentor/).
export default defineConfig({
  base: "./",
  plugins: [preact()],
  // The project sits on a substituted drive (P:); its real path has Cyrillic letters, so keep the P: path.
  resolve: { preserveSymlinks: true },
  build: { target: "safari15", assetsInlineLimit: 0 },
  test: { environment: "node" },
} as any);