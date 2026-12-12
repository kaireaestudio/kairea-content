import "server-only";
import { createClient } from "@supabase/supabase-js";

// Solo en el servidor. Usa la clave secreta (service role), que nunca llega al navegador.
export function createAdminClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
