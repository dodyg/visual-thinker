import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import base from "./vite.config.ts";

// Browser preview: same app, but `@neoastra/client` is replaced by the in-memory stub.
export default mergeConfig(base, {
  resolve: {
    alias: { "@neoastra/client": fileURLToPath(new URL("./src/rpc/browserStub.ts", import.meta.url)) },
  },
  server: { port: 5174 },
  build: { outDir: "dist-browser" },
});
