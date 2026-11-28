# Forever Yoshi Trader (cliente web)

Web estática de solo lectura para analizar las subastas de WoW Forever de dos casas:
113 Horda (comisión 5 %) y 116 Aguasnegras (comisión 15 %). Los datos salen de Supabase
(ver `docs/datos.md`). Todo en español.

## Arrancar

```
npm ci
npm run dev       # desarrollo
npm run build     # comprueba tipos y genera dist/
npm run preview   # sirve dist/ en local
```

## Publicación

Cada push a `main` ejecuta `.github/workflows/pages.yml`, que compila y publica `dist/`
en GitHub Pages (en Settings > Pages, origen: GitHub Actions).
La web solo usa la clave publicable de Supabase (`src/config.ts`).
