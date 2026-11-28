-- La web solo enseña datos con sesión: anon pierde la lectura (decisión del usuario 2026-11-28).
-- El bucket público "datos" (113.lua, 116.lua) sigue abierto porque lo baja descargar.ps1.
drop policy if exists lectura on public.objeto;
create policy lectura on public.objeto for select to authenticated using (true);
revoke select on public.objeto from anon;
drop policy if exists lectura on public.resumen;
create policy lectura on public.resumen for select to authenticated using (true);
revoke select on public.resumen from anon;
revoke execute on function public.web_estado(), public.web_historial(int, int) from anon, public;
grant execute on function public.web_estado(), public.web_historial(int, int) to authenticated;
