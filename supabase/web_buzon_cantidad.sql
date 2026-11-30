-- Addon 0.10.22: la factura de venta trae por fin la cantidad. Antes las ventas llegaban con n = 1;
-- al releer el correo el addon corrige su n y la vuelve a subir. Como n es parte de la clave, la fila
-- vieja (n = 1) quedaría duplicada: este trigger la borra al entrar la corregida.
create or replace function public.buzon_quitar_n1() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.tipo = 'vendida' and new.n > 1 then
    delete from public.buzon b
     where b.usuario = new.usuario and b.pj = new.pj and b.t = new.t and b.tipo = 'vendida'
       and b.nombre = new.nombre and b.dinero = new.dinero and b.n = 1;
  end if;
  return null;
end $$;
drop trigger if exists buzon_quitar_n1 on public.buzon;
create trigger buzon_quitar_n1 after insert on public.buzon for each row execute function public.buzon_quitar_n1();
