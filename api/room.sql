create unlogged table if not exists pl (
  id text primary key,
  room text not null,
  name text not null default '',
  k smallint not null default 0,
  st text not null default 'wait',
  start_at bigint,
  x real not null default 0, y real not null default 0, vx real not null default 0, vy real not null default 0,
  s smallint not null default 0, score integer not null default 0, lives smallint not null default 3,
  bugs jsonb not null default '[]',
  updated_at timestamptz not null default now()
);
create index if not exists pl_room on pl (room, updated_at)
