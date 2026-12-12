import { serviceKey } from "@/lib/env";
import { NextResponse, type NextRequest } from "next/server";
import { getSessionProfile } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Invita a una persona al espacio de un cliente. Solo admin.
export async function POST(request: NextRequest) {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || profile?.role !== "admin") return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const body = await request.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  const email = String(body.email || "").trim().toLowerCase();
  if (!clientId || !/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "Email no válido" }, { status: 400 });

  const { data: client } = await supabase.from("clients").select("id").eq("id", clientId).single();
  if (!client) return NextResponse.json({ error: "Cliente no encontrado" }, { status: 404 });

  if (!serviceKey()) {
    return NextResponse.json({ error: "Falta la clave secreta de Supabase en Vercel" }, { status: 500 });
  }
  const admin = createAdminClient();
  const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;

  // ¿Ya existe esa persona?
  const { data: existing } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  let userId = existing?.id as string | undefined;
  let sent = "invite";

  if (!userId) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${origin}/crear-contrasena` });
    if (error || !data.user) return NextResponse.json({ error: "No se pudo enviar la invitación: " + (error?.message ?? "") }, { status: 500 });
    userId = data.user.id;
  } else {
    // Ya tiene cuenta: solo se le da acceso a este cliente (no se cambia su contraseña).
    sent = "access";
  }

  await admin.from("client_members").upsert({ client_id: clientId, user_id: userId }, { onConflict: "client_id,user_id" });
  await admin.from("client_invites").insert({ client_id: clientId, email, invited_by: user.id });

  return NextResponse.json({ ok: true, sent });
}
