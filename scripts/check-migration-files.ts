// Checks supabase/migrations and supabase/rollbacks for the CI job
// `migrations`, and picks the migrations to round-trip. Rules:
// supabase/AGENTS.md. Run with
// `node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-migration-files.ts`.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export type MigrationFolders = {
  /** File names in supabase/migrations on this commit. */
  migrations: string[];
  /** File names in supabase/rollbacks on this commit. */
  rollbacks: string[];
  /** Rollback file name → its first line. */
  rollbackFirstLines: Record<string, string>;
  /** "supabase/<folder>/<name>" → the file's text. */
  fileTexts: Record<string, string>;
  /** File names in supabase/migrations at HEAD^1, the tip of main on a PR. */
  migrationsOnMain: string[];
};

const MIGRATIONS = "supabase/migrations";
const ROLLBACKS = "supabase/rollbacks";
const FILE_NAME = /^(\d{14})_([a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.sql$/;
const DATA_LOSS_LINE = /^-- Data loss: (yes|no)\b/;
// Postgres refuses these inside a transaction, and the round trip runs
// each file in one. Not allowed for now: our tables are small.
const NO_TRANSACTION = /\b(concurrently|vacuum)\b/i;

const visible = (names: string[]) =>
  names.filter((name) => !name.startsWith("."));
const versionOf = (name: string) => name.slice(0, 14);

export function findProblems(folders: MigrationFolders): string[] {
  const migrations = visible(folders.migrations);
  const rollbacks = visible(folders.rollbacks);
  const problems: string[] = [];

  for (const [folder, names] of [
    [MIGRATIONS, migrations],
    [ROLLBACKS, rollbacks],
  ] as const) {
    for (const name of names) {
      if (!FILE_NAME.test(name)) {
        problems.push(
          `${folder}/${name}: rename it to <14-digit UTC timestamp>_<snake_case_name>.sql, such as 20261215120000_add_teams.sql.`,
        );
      }
    }
  }

  for (const [folder, names] of [
    [MIGRATIONS, migrations],
    [ROLLBACKS, rollbacks],
  ] as const) {
    for (const name of names) {
      const match = NO_TRANSACTION.exec(
        folders.fileTexts[`${folder}/${name}`] ?? "",
      );
      if (match) {
        problems.push(
          `${folder}/${name}: ${match[1].toUpperCase()} is not allowed for now. It can't run inside a transaction, and CI runs each file in one; our tables are small enough to do without it. Remove it.`,
        );
      }
    }
  }

  for (const name of migrations) {
    if (!rollbacks.includes(name)) {
      problems.push(
        `${MIGRATIONS}/${name} has no rollback: add ${ROLLBACKS}/${name}, with the same name, that undoes it.`,
      );
    }
  }
  for (const name of rollbacks) {
    if (!migrations.includes(name)) {
      problems.push(
        `${ROLLBACKS}/${name} has no migration: add ${MIGRATIONS}/${name}, or remove the rollback.`,
      );
    }
  }

  for (const name of rollbacks) {
    const firstLine = folders.rollbackFirstLines[name] ?? "";
    if (!DATA_LOSS_LINE.test(firstLine)) {
      problems.push(
        `${ROLLBACKS}/${name}: start its first line with "-- Data loss: yes" or "-- Data loss: no", then a short reason.`,
      );
    }
  }

  const onMain = visible(folders.migrationsOnMain).filter((name) =>
    FILE_NAME.test(name),
  );
  const newestOnMain = onMain.toSorted().at(-1);
  if (newestOnMain !== undefined) {
    const valid = migrations.filter((name) => FILE_NAME.test(name));
    for (const name of added(valid, onMain)) {
      if (versionOf(name) < versionOf(newestOnMain)) {
        problems.push(
          `${MIGRATIONS}/${name} is older than ${newestOnMain}, already on main, so db push would refuse it: give it and its rollback a new timestamp.`,
        );
      }
    }
  }

  return problems;
}

/** The versions to round-trip, newest first: those the PR adds, or the newest one. */
export function pickRoundTrip(folders: MigrationFolders): string[] {
  const migrations = visible(folders.migrations).filter((name) =>
    FILE_NAME.test(name),
  );
  const onMain = visible(folders.migrationsOnMain);
  const newAdded = added(migrations, onMain);
  const picked =
    newAdded.length > 0 ? newAdded : migrations.toSorted().slice(-1);
  return picked.map(versionOf).toSorted().reverse();
}

function added(migrations: string[], onMain: string[]): string[] {
  return migrations.filter((name) => !onMain.includes(name));
}

function listFolder(folder: string): string[] {
  return existsSync(folder) ? readdirSync(folder) : [];
}

function readFolders(): MigrationFolders {
  const migrations = listFolder(MIGRATIONS);
  const rollbacks = listFolder(ROLLBACKS);
  const fileTexts: Record<string, string> = {};
  for (const [folder, names] of [
    [MIGRATIONS, migrations],
    [ROLLBACKS, rollbacks],
  ] as const) {
    for (const name of visible(names)) {
      fileTexts[`${folder}/${name}`] = readFileSync(join(folder, name), "utf8");
    }
  }
  const rollbackFirstLines: Record<string, string> = {};
  for (const name of visible(rollbacks)) {
    rollbackFirstLines[name] = fileTexts[`${ROLLBACKS}/${name}`].split("\n")[0];
  }
  const onMain = execFileSync(
    "git",
    ["ls-tree", "--name-only", "HEAD^1", "--", `${MIGRATIONS}/`],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter((line) => line !== "")
    .map((path) => path.slice(path.lastIndexOf("/") + 1));
  return {
    migrations,
    rollbacks,
    rollbackFirstLines,
    fileTexts,
    migrationsOnMain: onMain,
  };
}

function main(): void {
  const folders = readFolders();
  const problems = findProblems(folders);
  if (problems.length > 0) {
    for (const problem of problems) console.error(`::error::${problem}`);
    process.exit(1);
  }
  const versions = pickRoundTrip(folders);
  console.log(
    versions.length > 0
      ? `Migrations to round-trip, newest first: ${versions.join(" ")}`
      : "No migrations to check",
  );
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      `versions=${versions.join(" ")}\n`,
    );
  }
}

if (import.meta.main) main();
