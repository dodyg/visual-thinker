import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "#neoastra": fileURLToPath(new URL("../obj/neoastra/neoastra.ts", import.meta.url)), "@neoastra/client": fileURLToPath(new URL("./src/rpc/browserStub.ts", import.meta.url)), "@": fileURLToPath(new URL("./src", import.meta.url)), "@fonts": fileURLToPath(new URL("../../../fonts", import.meta.url)) } },
  test: { environment: "jsdom", setupFiles: ["./src/test-setup.ts"], include: ["src/**/*.test.{ts,tsx}"] },
});
