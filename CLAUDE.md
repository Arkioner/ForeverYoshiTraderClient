# ForeverYoshiTraderClient

Web (GitHub Pages) para analizar las subastas de WoW Forever (casas Horda 113 y Aguasnegras 116) que recoge Supabase,
y más adelante dejar órdenes de compra/venta que el addon ForeverYoshiTrader ejecuta en el juego.

- Interfaz en **español e inglés** (`src/i18n.ts`, `src/en.ts`): todo texto nuevo va con `tr()` y su traducción.
- Vite + React + TypeScript. `npm run dev`, `npm run build`.
- Datos: ver `docs/datos.md`. En el frontend solo la clave publicable; nunca la service key.
- **README.md lista todas las funciones agrupadas por temas** (web, nube, addon): cada función nueva o cambiada se apunta allí en el mismo commit.
- Fases: 1 lectura y análisis (ahora); 2 órdenes con login y límites (precio máximo, cantidad, aviso de dato viejo); 3 el addon muestra "lo que toca hoy".

## Forma de trabajar (agentes)
Hay cuatro roles en `.claude/agents/`:

| rol | modelo | hace |
|---|---|---|
| `lead` | el de la sesión principal | Planifica, delega, revisa la calidad, escala y habla con el usuario. Hace él los commits, el push, los cambios en Supabase y lo que toque secretos o el PC del usuario. |
| `implementer` | Sonnet | Escribe código siguiendo el plan del lead y deja `npm run build` en verde. No hace commits. |
| `explore` | Haiku | **Opcional.** Solo lectura (Read, Grep, Glob). Úsalo solo cuando ahorre trabajo, por ejemplo una pregunta amplia sobre muchos archivos. |
| `expert` | Fable | Solo por escalado: problemas que ni el implementer ni el lead han resuelto. No hace commits ni toca Supabase. |

Flujo de una tarea:
1. El lead entiende la petición y escribe un plan corto.
2. Si hace falta conocer el código y ahorra trabajo, pregunta a `explore`; si no, lo mira él.
3. Pasa el plan completo a `implementer` (el subagente solo sabe lo que se le cuenta).
4. El lead revisa: diff, build, capturas y, si toca datos, prueba contra Supabase real con la cuenta de pruebas. Si algo no cuadra, lo devuelve con el fallo concreto.
5. El lead hace commit y push y cuenta el resultado al usuario.

### Escalera cuando algo no sale
1. **Implementer, dos intentos.** Si falla dos veces en la misma tarea (mismo error o sin avanzar), no hay tercer intento.
2. **Lead.** La sesión principal coge la tarea y la intenta ella misma.
3. **Expert.** Si el lead tampoco lo resuelve, se lo pasa a `expert` con todo el contexto: objetivo, plan, archivos implicados, cada intento y su error exacto, hipótesis descartadas y cómo reproducirlo. El expert devuelve la solución probada o un diagnóstico; el lead revisa, aplica lo sensible (SQL, despliegues) y hace el commit.

Cada escalado se cuenta en una línea al usuario cuando se le da el resultado.
