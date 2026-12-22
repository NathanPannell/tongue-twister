-- Table for the optional relay (api/room.js). The function creates it on first use, so running this by hand is only
-- needed when DATABASE_URL belongs to a role that may not create tables.
create unlogged table if not exists tt_net (
  room text not null,
  role text not null,
  id text not null,
  data jsonb not null,
  seen timestamptz not null default now(),
  primary key (room, role)
);
