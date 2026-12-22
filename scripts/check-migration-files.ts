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
  /** Names of migrations on main that this commit edits, deletes or changes the type of. */
  migrationsChangedFromMain: string[];
  /** Names of rollbacks on main that this commit edits, deletes or changes the type of. */
  rollbacksChangedFromMain: string[];
  /** Paths of subfolders in either folder, such as "supabase/migrations/old". */
  subfolders: string[];
};

const MIGRATIONS = "supabase/migrations";
const ROLLBACKS = "supabase/rollbacks";
const FILE_NAME = /^(\d{14})_([a-z][a-z0-9]*(?:_[a-z0-9]+)*)\.sql$/;
const DATA_LOSS_LINE = /^-- Data loss: (yes|no)\b/;
// Postgres refuses these inside a transaction, and the round trip runs
// each file in one. Not allowed for now: our tables are small.
const NO_TRANSACTION = /\b(concurrently|vacuum)\b/i;
// The runner wraps each file in a transaction. A COMMIT inside it leaves the
// statements before it applied with no history row, so the retry fails.
const TRANSACTION_CONTROL =
  /^(?:begin|commit|rollback|abort|start\s+transaction)(?:\s+(?:work|transaction)\b)?/i;
const DOLLAR_QUOTE = /\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/y;

const visible = (names: string[]) =>
  names.filter((name) => !name.startsWith("."));
const versionOf = (name: string) => name.slice(0, 14);

/**
 * The top-level statements of a SQL file, with comments, quoted strings and
 * dollar-quoted bodies (such as PL/pgSQL functions) blanked out.
 */
export function topLevelStatements(sql: string): string[] {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    if (sql.startsWith("--", i)) {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end;
      out += " ";
    } else if (sql.startsWith("/*", i)) {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        if (sql.startsWith("/*", i)) {
          depth++;
          i += 2;
        } else if (sql.startsWith("*/", i)) {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      out += " ";
    } else if (sql[i] === "'" || sql[i] === '"') {
      const quote = sql[i];
      i++;
      while (i < sql.length) {
        if (sql[i] === quote && sql[i + 1] === quote) {
          i += 2;
        } else if (sql[i] === quote) {
          i++;
          break;
        } else {
          i++;
        }
      }
      out += " x ";
    } else {
      DOLLAR_QUOTE.lastIndex = i;
      const tag = DOLLAR_QUOTE.exec(sql)?.[0];
      if (tag === undefined) {
        out += sql[i];
        i++;
      } else {
        const end = sql.indexOf(tag, i + tag.length);
        i = end < 0 ? sql.length : end + tag.length;
        out += " x ";
      }
    }
  }
  return out
    .split(";")
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");
}

export function findProblems(folders: MigrationFolders): string[] {
  const migrations = visible(folders.migrations);
  const rollbacks = visible(folders.rollbacks);
  const problems: string[] = [];

  for (const path of folders.subfolders) {
    const parent = path.slice(0, path.lastIndexOf("/"));
    problems.push(
      `${path} is a folder: CI reads only the .sql files directly in ${parent}. Move its files up, or remove it.`,
    );
  }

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
      const control = topLevelStatements(
        folders.fileTexts[`${folder}/${name}`] ?? "",
      )
        .map((statement) => TRANSACTION_CONTROL.exec(statement)?.[0])
        .find((found) => found !== undefined);
      if (control !== undefined) {
        problems.push(
          `${folder}/${name}: ${control.toUpperCase().replace(/\s+/g, " ")} is not allowed. CI and db push run each file in one transaction, and ending it early leaves the statements before it applied with no history row, so the retry fails with "already exists". Remove it.`,
        );
      }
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
    if (firstLine.startsWith("\uFEFF")) {
      problems.push(
        `${ROLLBACKS}/${name} starts with a byte-order mark: save it as UTF-8 without one, so its first line starts with "-- Data loss: …".`,
      );
    } else if (!DATA_LOSS_LINE.test(firstLine)) {
      problems.push(
        `${ROLLBACKS}/${name}: start its first line with "-- Data loss: yes" or "-- Data loss: no", then a short reason.`,
      );
    }
  }

  // db push compares only versions: it never sees a changed file's new text.
  for (const name of visible(folders.migrationsChangedFromMain)) {
    problems.push(
      `${MIGRATIONS}/${name} is already on main, and this pull request edits, renames or deletes it. db push compares only versions, so production would never get the change: restore it as it is on main, and add a new migration instead.`,
    );
  }

  // CI round-trips only new migrations, so a changed rollback would never be tested.
  for (const name of visible(folders.rollbacksChangedFromMain)) {
    problems.push(
      `${ROLLBACKS}/${name} is already on main, and this pull request edits, renames or deletes it. CI round-trips only new migrations, so the change would never be tested: restore it as it is on main. To undo a released migration, add a revert migration (see supabase/AGENTS.md).`,
    );
  }

  const onMain = visible(folders.migrationsOnMain).filter((name) =>
    FILE_NAME.test(name),
  );
  const newestOnMain = onMain.toSorted().at(-1);
  const valid = migrations.filter((name) => FILE_NAME.test(name));
  const newlyAdded = added(valid, onMain);
  for (const name of newlyAdded) {
    const sameVersion = onMain.find(
      (other) => versionOf(other) === versionOf(name),
    );
    if (sameVersion !== undefined) {
      problems.push(
        `${MIGRATIONS}/${name} has the same version as ${sameVersion}, already on main, so db push would skip it: give it and its rollback a new timestamp.`,
      );
    } else if (
      newestOnMain !== undefined &&
      versionOf(name) < versionOf(newestOnMain)
    ) {
      problems.push(
        `${MIGRATIONS}/${name} is older than ${newestOnMain}, already on main, so db push would refuse it: give it and its rollback a new timestamp.`,
      );
    }
  }
  const byVersion = Map.groupBy(newlyAdded, versionOf);
  for (const names of byVersion.values()) {
    if (names.length > 1) {
      problems.push(
        `${names.map((name) => `${MIGRATIONS}/${name}`).join(" and ")} have the same version: give each one, and its rollback, its own timestamp.`,
      );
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

/** The entries of a folder, split into files and subfolders. A missing folder is empty. */
function listFolder(folder: string): { files: string[]; subfolders: string[] } {
  const entries = existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
    : [];
  return {
    files: entries
      .filter((entry) => !entry.isDirectory())
      .map((entry) => entry.name),
    subfolders: visible(
      entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name),
    ).map((name) => `${folder}/${name}`),
  };
}

function gitNames(args: string[]): string[] {
  return execFileSync("git", args, { encoding: "utf8" })
    .split("\n")
    .filter((line) => line !== "")
    .map((path) => path.slice(path.lastIndexOf("/") + 1));
}

function readFolders(): MigrationFolders {
  const migrationEntries = listFolder(MIGRATIONS);
  const rollbackEntries = listFolder(ROLLBACKS);
  const migrations = migrationEntries.files;
  const rollbacks = rollbackEntries.files;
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
  return {
    migrations,
    rollbacks,
    rollbackFirstLines,
    fileTexts,
    migrationsOnMain: gitNames([
      "ls-tree",
      "--name-only",
      "HEAD^1",
      "--",
      `${MIGRATIONS}/`,
    ]),
    // A rename shows as a deletion here, and its new name as an addition.
    migrationsChangedFromMain: gitNames([
      "diff",
      "--name-only",
      "--no-renames",
      "--diff-filter=MDT",
      "HEAD^1",
      "HEAD",
      "--",
      `${MIGRATIONS}/`,
    ]),
    rollbacksChangedFromMain: gitNames([
      "diff",
      "--name-only",
      "--no-renames",
      "--diff-filter=MDT",
      "HEAD^1",
      "HEAD",
      "--",
      `${ROLLBACKS}/`,
    ]),
    subfolders: [...migrationEntries.subfolders, ...rollbackEntries.subfolders],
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
