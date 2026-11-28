import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "#neoastra": fileURLToPath(new URL("../obj/neoastra/neoastra.ts", import.meta.url)),
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@fonts": fileURLToPath(new URL("../../../fonts", import.meta.url)),
    },
    dedupe: ["@neoastra/client"],
  },
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { fs: { allow: ["..", "../../../fonts"] }, host: "127.0.0.1", strictPort: true, port: 5173 },
  build: { sourcemap: false },
});
