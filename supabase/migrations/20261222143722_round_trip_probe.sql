-- Temporary probe for the migrations CI job. Reverted before merge.
create table round_trip_probes (
  id bigint generated always as identity primary key
);

alter table round_trip_probes enable row level security;

-- Roles aren't in the schema dump, so a rollback that leaves this behind
-- passes the comparison and fails only on the second apply.
create role round_trip_probe_role nologin;
