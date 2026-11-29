# ForeverYoshiTraderClient

Web (GitHub Pages) para analizar las subastas de WoW Forever (casas Horda 113 y Aguasnegras 116) que recoge Supabase,
y más adelante dejar órdenes de compra/venta que el addon ForeverYoshiTrader ejecuta en el juego.

- Interfaz en **español e inglés** (`src/i18n.ts`, `src/en.ts`): todo texto nuevo va con `tr()` y su traducción.
- Vite + React + TypeScript. `npm run dev`, `npm run build`.
- Datos: ver `docs/datos.md`. En el frontend solo la clave publicable; nunca la service key.
- Fases: 1 lectura y análisis (ahora); 2 órdenes con login y límites (precio máximo, cantidad, aviso de dato viejo); 3 el addon muestra "lo que toca hoy".

## Forma de trabajar (agentes)
Hay tres roles en `.claude/agents/`:

| rol | modelo | hace |
|---|---|---|
| `lead` | Opus | Es el agente principal. Planifica, delega, revisa la calidad, habla con el usuario. Hace él los commits, el push y los cambios en Supabase. |
| `explore` | Haiku | Solo lectura (Read, Grep, Glob). Investiga código o docs y devuelve conclusiones con rutas. |
| `implementer` | Sonnet | Escribe código siguiendo el plan del lead y deja `npm run build` en verde. No hace commits. |

Flujo de una tarea:
1. El lead entiende la petición y escribe un plan corto.
2. Si hace falta conocer el código, lo pregunta a `explore`.
3. Pasa el plan completo a `implementer` (el subagente solo sabe lo que se le cuenta).
4. El lead revisa: diff, build, prueba en el navegador. Si algo no cuadra, lo devuelve con el fallo concreto.
5. El lead solo escribe código él mismo si el implementer se queda dando vueltas.
6. El lead hace commit y push y cuenta el resultado al usuario.
