# Web de ForeverYoshiTrader servida desde este PC (sustituye a GitHub Pages). Se construye apuntando a la base local.
# Contexto: la raíz del repositorio (lo que entra lo limita web/Dockerfile.dockerignore).
FROM node:22-alpine AS build
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
# La ANON_KEY es pública por diseño (va en el JavaScript de la web); nunca la SERVICE_ROLE_KEY.
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_KEY
RUN test -n "$VITE_SUPABASE_URL" && test -n "$VITE_SUPABASE_KEY" && npm run build

FROM nginx:1.29-alpine
COPY local/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /web/dist /usr/share/nginx/html/ForeverYoshiTraderClient
