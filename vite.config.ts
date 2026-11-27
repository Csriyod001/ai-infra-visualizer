/// <reference types="vitest/config" />
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: {
    // Read-only access to the handbook SSOT (never written to).
    fs: { allow: [path.resolve(import.meta.dirname), path.resolve(import.meta.dirname, "../handbook")] },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react-vendor",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|zustand)[\\/]/,
            },
            {
              name: "katex-vendor",
              test: /[\\/]node_modules[\\/]katex[\\/]/,
            },
            {
              name: "markdown-vendor",
              test: /[\\/]node_modules[\\/](react-markdown|remark-|rehype-|micromark|mdast|hast|unist|vfile|property-information|comma-separated-tokens|space-separated-tokens|decode-named-character-reference|character-entities)/,
            },
            {
              name: "radix-ui",
              test: /[\\/]node_modules[\\/](radix-ui|@radix-ui)[\\/]/,
            },
            {
              name: "lucide-icons",
              test: /[\\/]node_modules[\\/]lucide-react[\\/]/,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
