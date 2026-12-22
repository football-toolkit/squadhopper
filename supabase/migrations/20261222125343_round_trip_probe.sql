-- Temporary probe for the migrations CI job. Reverted before merge.
create table round_trip_probes (
  id bigint generated always as identity primary key
);

alter table round_trip_probes enable row level security;

create function round_trip_probe_count() returns bigint
language sql
as $$ select count(*) from round_trip_probes $$;
