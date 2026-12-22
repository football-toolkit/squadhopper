import { describe, expect, test } from "vitest";
import {
  findProblems,
  pickRoundTrip,
  type MigrationFolders,
} from "../check-migration-files";

// Every rollback starts with a valid data-loss line unless a test says
// otherwise, and the rollbacks match the migrations unless given.
function folders({
  migrations = [],
  rollbacks = migrations,
  firstLines = {},
  texts = {},
  onMain = [],
}: {
  migrations?: string[];
  rollbacks?: string[];
  firstLines?: Record<string, string>;
  texts?: Record<string, string>;
  onMain?: string[];
}): MigrationFolders {
  const rollbackFirstLines: Record<string, string> = {};
  for (const name of rollbacks) {
    rollbackFirstLines[name] = firstLines[name] ?? "-- Data loss: no.";
  }
  return {
    migrations,
    rollbacks,
    rollbackFirstLines,
    fileTexts: texts,
    migrationsOnMain: onMain,
  };
}

const TEAMS = "20261215120000_add_teams.sql";
const PLAYERS = "20261214120000_add_players.sql";

test("passes with no migrations", () => {
  expect(findProblems(folders({}))).toEqual([]);
  expect(pickRoundTrip(folders({}))).toEqual([]);
});

test("ignores dotfiles such as .gitkeep", () => {
  const input = folders({ migrations: [".gitkeep"], rollbacks: [".gitkeep"] });
  expect(findProblems(input)).toEqual([]);
  expect(pickRoundTrip(input)).toEqual([]);
});

test("names a migration without a rollback", () => {
  const problems = findProblems(
    folders({ migrations: [TEAMS], rollbacks: [] }),
  );
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(TEAMS);
  expect(problems[0]).toContain("supabase/rollbacks/");
});

test("names a rollback without a migration", () => {
  const problems = findProblems(
    folders({ migrations: [], rollbacks: [TEAMS] }),
  );
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(TEAMS);
  expect(problems[0]).toContain("supabase/migrations/");
});

describe("rejects file names that are not <14 digits>_<snake_case>.sql", () => {
  test.each([
    "2026121512000_add_teams.sql",
    "20261215120000_Add-Teams.sql",
    "20261215120000_add_teams.txt",
  ])("%s", (name) => {
    const problems = findProblems(folders({ migrations: [name] }));
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.every((problem) => problem.includes(name))).toBe(true);
  });
});

describe("checks the data-loss line of each rollback", () => {
  test.each([
    "-- Data loss: yes. Drops the teams table.",
    "-- Data loss: no.",
    "-- Data loss: no.\r",
  ])("accepts %j", (line) => {
    const input = folders({
      migrations: [TEAMS],
      firstLines: { [TEAMS]: line },
    });
    expect(findProblems(input)).toEqual([]);
  });

  test.each(["-- Drops the teams table", "-- Data loss: maybe"])(
    "rejects %j",
    (line) => {
      const input = folders({
        migrations: [TEAMS],
        firstLines: { [TEAMS]: line },
      });
      const problems = findProblems(input);
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(TEAMS);
      expect(problems[0]).toContain("-- Data loss: yes");
      expect(problems[0]).toContain("-- Data loss: no");
    },
  );
});

describe("rejects statements that can't run in a transaction", () => {
  test.each([
    [
      "supabase/migrations",
      "create index concurrently teams_name on teams (name);",
      "CONCURRENTLY",
    ],
    ["supabase/migrations", "VACUUM ANALYZE teams;", "VACUUM"],
    [
      "supabase/rollbacks",
      "drop index Concurrently teams_name;",
      "CONCURRENTLY",
    ],
  ])("%s: %j", (folder, text, keyword) => {
    const input = folders({
      migrations: [TEAMS],
      texts: { [`${folder}/${TEAMS}`]: text },
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`${folder}/${TEAMS}`);
    expect(problems[0]).toContain(keyword);
    expect(problems[0]).toContain("not allowed for now");
  });

  test("accepts names that only contain the word", () => {
    const input = folders({
      migrations: [TEAMS],
      texts: {
        [`supabase/migrations/${TEAMS}`]:
          "create table vacuum_cleaners (id bigint);",
      },
    });
    expect(findProblems(input)).toEqual([]);
  });
});

test("rejects an added migration older than one on main", () => {
  const input = folders({ migrations: [TEAMS, PLAYERS], onMain: [TEAMS] });
  const problems = findProblems(input);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(PLAYERS);
  expect(problems[0]).toContain(TEAMS);
});

test("round-trips the added migrations, newest first", () => {
  const input = folders({
    migrations: [
      "20261201000000_a.sql",
      "20261210000000_b.sql",
      "20261211000000_c.sql",
    ],
    onMain: ["20261201000000_a.sql"],
  });
  expect(findProblems(input)).toEqual([]);
  expect(pickRoundTrip(input)).toEqual(["20261211000000", "20261210000000"]);
});

test("round-trips the newest migration when the PR adds none", () => {
  const both = ["20261201000000_a.sql", "20261210000000_b.sql"];
  const input = folders({ migrations: both, onMain: both });
  expect(findProblems(input)).toEqual([]);
  expect(pickRoundTrip(input)).toEqual(["20261210000000"]);
});
