-- Estado de la ingesta (Edge Function "ingerir") por fuente: último lm procesado, último fichero y errores.
-- La lógica de procesado está en nube/capa2.sql (fyt.procesar_foto); esto solo apunta por dónde va la ingesta.
create table if not exists fyt.ingesta (
  casa smallint not null, tipo char(1) not null,
  ultimo_lm text, ultimo_t timestamptz, ultimo_fichero text, ultimo_origen text,
  procesadas bigint not null default 0, errores int not null default 0,
  ultimo_error text, error_en timestamptz, actualizado timestamptz default now(),
  primary key (casa, tipo)
);
alter table fyt.ingesta enable row level security;
revoke all on fyt.ingesta from public, anon, authenticated;
