// Clave publicable de Supabase: es pública por diseño. Nunca pongas aquí la service key.
// Para apuntar la web a la base local (Docker, ver local/LEEME.md) crea .env.local en la raíz con
//   VITE_SUPABASE_URL=http://localhost:8000
//   VITE_SUPABASE_KEY=<ANON_KEY de local/.env>
// y arranca con npm run dev. Sin esas variables se usa la nube de siempre.
const urlLocal = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const claveLocal = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const SUPABASE_URL = urlLocal || 'https://epudjyptckzvhganqtsx.supabase.co';
export const SUPABASE_KEY = claveLocal || 'sb_publishable_OFeBdQOOoQgK8MWM2Jeq3A_HWhKaneA';
