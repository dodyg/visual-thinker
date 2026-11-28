import { CURRENT_SCHEMA_VERSION } from "./types";
import { validateDoc, type ValidationResult } from "./validate";

export class TooNewError extends Error {
  readonly found: number;
  constructor(found: number) {
    super(`This board was made by a newer version of the app (schema ${found}). Update the app to open it.`);
    this.name = "TooNewError";
    this.found = found;
  }
}

type Migration = (raw: Record<string, unknown>) => Record<string, unknown>;

/** Migrations keyed by the version they upgrade FROM. v0 is a pre-release shape with no schemaVersion field. */
const MIGRATIONS: Record<number, Migration> = {
  0: (raw) => ({ ...raw, schemaVersion: 1 }),
};

/** Upgrades untrusted input to the current schema, validates it, and always returns CURRENT. */
export function migrate(raw: unknown): ValidationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new Error("Board file is not a JSON object.");
  }
  let cur = raw as Record<string, unknown>;
  const v = cur.schemaVersion;
  let version = typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : 0;
  if (version > CURRENT_SCHEMA_VERSION) throw new TooNewError(version);
  while (version < CURRENT_SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new Error(`No migration from schema ${version}.`);
    cur = step(cur);
    version++;
  }
  return validateDoc(cur);
}
