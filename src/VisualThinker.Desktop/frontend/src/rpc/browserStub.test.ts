import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { stubCommands } from "./browserStub";

const manifestPath = resolve(process.cwd(), "../obj/neoastra/neoastra.manifest.json");

test.skipIf(!existsSync(manifestPath))("every stubbed command exists in the NeoAstra manifest", () => {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    services: { name: string; commands: { name: string }[] }[];
  };
  // The debug service exists in Debug builds only, so it is neither required nor forbidden.
  const real = new Set(
    manifest.services.flatMap((s) => s.commands.map((c) => `${s.name}.${c.name}`)).filter((n) => !n.startsWith("debug.")),
  );
  for (const name of Object.keys(stubCommands).filter((n) => !n.startsWith("debug."))) expect(real.has(name), name).toBe(true);
  // And the other way round: every real command has a stub, so the browser preview never hits a missing one.
  for (const name of real) expect(name in stubCommands, `stub is missing ${name}`).toBe(true);
});
