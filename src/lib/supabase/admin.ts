import "server-only";
import { SUPABASE_URL, serviceKey } from "@/lib/env";
import { createClient } from "@supabase/supabase-js";

// Solo en el servidor. Usa la clave secreta (service role), que nunca llega al navegador.
export function createAdminClient() {
  return createClient(SUPABASE_URL, serviceKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
