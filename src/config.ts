// Desde el 2026-12-03 la base vive en el Docker del PC (local/, ver local/LEEME.md) y la web la sirve ese mismo Docker
// (servicio web, construido con VITE_SUPABASE_URL y VITE_SUPABASE_KEY). Por defecto, http://localhost:8000.
// La clave es la ANON_KEY de esa instalación local (local/.env): es pública por diseño, como la publicable de Supabase.
// Nunca pongas aquí la SERVICE_ROLE_KEY.
// Para otra instalación, crea .env.local en la raíz con VITE_SUPABASE_URL y VITE_SUPABASE_KEY y arranca con npm run dev.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const clave = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const SUPABASE_URL = url || 'http://localhost:8000';
export const SUPABASE_KEY =
  clave ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk2MzExNTI2LCJleHAiOjIxMTE2NzE1MjZ9.p6zSIg6CdTW_rHIDMosLTIRrn1bI7Yl_5_nVkdFObds';
