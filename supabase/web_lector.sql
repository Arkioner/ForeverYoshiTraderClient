-- Cuenta lectora: puede LEER los datos personales de todos los usuarios (para revisar y dar soporte), nunca escribir.
-- Pedido por el dueño el 2026-11-29 para la cuenta de pruebas. Se añade o quita con una fila en fyt.lector.
create table if not exists fyt.lector (usuario uuid primary key references auth.users(id) on delete cascade);
alter table fyt.lector enable row level security; -- sin políticas: solo se toca por SQL de administración

create or replace function public.es_lector() returns boolean
language sql stable security definer set search_path to 'public'
as $$ select exists (select 1 from fyt.lector l where l.usuario = auth.uid()) $$;
revoke all on function public.es_lector() from public, anon;
grant execute on function public.es_lector() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['buzon','buzon_oculto','buzon_tanda','inventario','movimiento','orden','receta_sabida','tanda','vigilado'] loop
    execute format('drop policy if exists lector on public.%I', t);
    execute format('create policy lector on public.%I for select to authenticated using (public.es_lector())', t);
  end loop;
end $$;
