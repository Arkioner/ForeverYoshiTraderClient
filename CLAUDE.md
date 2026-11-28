# ForeverYoshiTraderClient

Web (GitHub Pages) para analizar las subastas de WoW Forever (casas Horda 113 y Aguasnegras 116) que recoge Supabase,
y más adelante dejar órdenes de compra/venta que el addon ForeverYoshiTrader ejecuta en el juego.

- Interfaz y textos en **español**.
- Vite + React + TypeScript. `npm run dev`, `npm run build`.
- Datos: ver `docs/datos.md`. En el frontend solo la clave publicable; nunca la service key.
- Fases: 1 lectura y análisis (ahora); 2 órdenes con login y límites (precio máximo, cantidad, aviso de dato viejo); 3 el addon muestra "lo que toca hoy".

## Forma de trabajar
El agente principal (Opus) lidera: planifica, revisa y habla con el usuario. Delega en `.claude/agents/`:
- `explore` (haiku, solo lectura) para investigar.
- `implementer` (sonnet) para escribir código según un plan.
Los commits, el push y los cambios en Supabase los hace el agente principal.
