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
  changed = [],
  rollbacksChanged = [],
  subfolders = [],
}: {
  migrations?: string[];
  rollbacks?: string[];
  firstLines?: Record<string, string>;
  texts?: Record<string, string>;
  onMain?: string[];
  changed?: string[];
  rollbacksChanged?: string[];
  subfolders?: string[];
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
    migrationsChangedFromMain: changed,
    rollbacksChangedFromMain: rollbacksChanged,
    subfolders,
  };
}

const TEAMS = "20261215120000_add_teams.sql";
const PLAYERS = "20261214120000_add_players.sql";
const SQUADS = "20261215120000_add_squads.sql"; // same version as TEAMS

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

  test("names a byte-order mark at the start", () => {
    const input = folders({
      migrations: [TEAMS],
      firstLines: { [TEAMS]: "\uFEFF-- Data loss: no." },
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(TEAMS);
    expect(problems[0]).toContain("byte-order mark");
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

describe("rejects changes to a migration already on main", () => {
  test("edited", () => {
    const input = folders({
      migrations: [TEAMS],
      onMain: [TEAMS],
      changed: [TEAMS],
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(TEAMS);
    expect(problems[0]).toContain("already on main");
    expect(problems[0]).toContain("add a new migration");
  });

  test("deleted", () => {
    const input = folders({
      migrations: [],
      onMain: [TEAMS],
      changed: [TEAMS],
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(TEAMS);
    expect(problems[0]).toContain("already on main");
  });

  test("replaced by one with the same version", () => {
    const input = folders({
      migrations: [SQUADS],
      onMain: [TEAMS],
      changed: [TEAMS],
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(2);
    expect(
      problems.some((p) => p.includes(TEAMS) && p.includes("already on main")),
    ).toBe(true);
    expect(
      problems.some((p) => p.includes(SQUADS) && p.includes("same version")),
    ).toBe(true);
  });

  test("ignores dotfiles", () => {
    const input = folders({ onMain: [".gitkeep"], changed: [".gitkeep"] });
    expect(findProblems(input)).toEqual([]);
  });

  test("passes an unchanged migration", () => {
    const input = folders({
      migrations: [TEAMS, "20261216120000_add_matches.sql"],
      onMain: [TEAMS],
    });
    expect(findProblems(input)).toEqual([]);
  });
});

describe("rejects changes to a rollback already on main", () => {
  test("edited", () => {
    const input = folders({
      migrations: [TEAMS],
      onMain: [TEAMS],
      rollbacksChanged: [TEAMS],
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`supabase/rollbacks/${TEAMS}`);
    expect(problems[0]).toContain("already on main");
  });

  test("deleted", () => {
    const input = folders({
      migrations: [TEAMS],
      rollbacks: [],
      onMain: [TEAMS],
      rollbacksChanged: [TEAMS],
    });
    const problems = findProblems(input);
    expect(
      problems.some(
        (p) =>
          p.includes(`supabase/rollbacks/${TEAMS}`) &&
          p.includes("already on main"),
      ),
    ).toBe(true);
  });

  test("passes an unchanged rollback", () => {
    const input = folders({ migrations: [TEAMS], onMain: [TEAMS] });
    expect(findProblems(input)).toEqual([]);
  });
});

describe("rejects transaction control statements", () => {
  test.each([
    ["BEGIN;", "BEGIN"],
    ["begin work;", "BEGIN WORK"],
    ["Begin Transaction;", "BEGIN TRANSACTION"],
    ["create table c1 (id int); commit; create table c2 (id int);", "COMMIT"],
    ["commit work;", "COMMIT WORK"],
    ["COMMIT TRANSACTION;", "COMMIT TRANSACTION"],
    ["rollback;", "ROLLBACK"],
    ["ROLLBACK WORK;", "ROLLBACK WORK"],
    ["rollback transaction;", "ROLLBACK TRANSACTION"],
    ["start transaction;", "START TRANSACTION"],
    ["START TRANSACTION ISOLATION LEVEL SERIALIZABLE;", "START TRANSACTION"],
    ["create table c1 (id int);\nCOMMIT", "COMMIT"],
  ])("%j", (text, statement) => {
    const input = folders({
      migrations: [TEAMS],
      texts: { [`supabase/migrations/${TEAMS}`]: text },
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`supabase/migrations/${TEAMS}`);
    expect(problems[0]).toContain(statement);
  });

  test("in a rollback too", () => {
    const input = folders({
      migrations: [TEAMS],
      texts: { [`supabase/rollbacks/${TEAMS}`]: "drop table teams;\ncommit;" },
    });
    const problems = findProblems(input);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(`supabase/rollbacks/${TEAMS}`);
    expect(problems[0]).toContain("COMMIT");
  });

  test("accepts PL/pgSQL bodies, BEGIN ATOMIC, comments and strings", () => {
    const text = [
      "create function touch() returns trigger language plpgsql as $$",
      "begin",
      "  new.updated_at := now();",
      "  return new;",
      "end;",
      "$$;",
      "do $body$ begin perform 1; end $body$;",
      "create function one() returns int language sql",
      "begin atomic",
      "  select 1;",
      "end;",
      "-- commit;",
      "/* rollback; */",
      "comment on table teams is 'begin; commit;';",
    ].join("\n");
    const input = folders({
      migrations: [TEAMS],
      texts: { [`supabase/migrations/${TEAMS}`]: text },
    });
    expect(findProblems(input)).toEqual([]);
  });
});

test("rejects an added migration with the same version as one on main", () => {
  const input = folders({ migrations: [TEAMS, SQUADS], onMain: [TEAMS] });
  const problems = findProblems(input);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(SQUADS);
  expect(problems[0]).toContain(TEAMS);
  expect(problems[0]).toContain("same version");
});

test("rejects two added migrations with the same version", () => {
  const input = folders({ migrations: [TEAMS, SQUADS] });
  const problems = findProblems(input);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain(TEAMS);
  expect(problems[0]).toContain(SQUADS);
  expect(problems[0]).toContain("same version");
});

describe("names a subfolder instead of crashing", () => {
  test.each(["supabase/migrations/old", "supabase/rollbacks/old"])(
    "%s",
    (path) => {
      const problems = findProblems(folders({ subfolders: [path] }));
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain(path);
      expect(problems[0]).toContain("folder");
    },
  );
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
