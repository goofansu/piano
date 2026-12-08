import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { RegistryDatabasePath } from "../../../server/shared/registry/Registry.ts";

export const pianoFolder = (name: "prompts" | "skills", databasePath?: string) =>
  join(dirname(databasePath ?? RegistryDatabasePath.defaultValue()), name);

export const ensurePianoFolders = (databasePath?: string) => {
  for (const name of ["prompts", "skills"] as const)
    mkdirSync(pianoFolder(name, databasePath), { recursive: true });
  writeFileSync(
    join(pianoFolder("skills", databasePath), "package.json"),
    JSON.stringify({ private: true, pi: { skills: ["."] } }),
  );
};
