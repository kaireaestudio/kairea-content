import { NextResponse, type NextRequest } from "next/server";
import { getSessionProfile } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serviceKey } from "@/lib/env";

// Personas con acceso al espacio de un cliente. Solo admin.
async function guard() {
  const { supabase, user, profile } = await getSessionProfile();
  if (!user || profile?.role !== "admin") return { error: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
  if (!serviceKey()) return { error: NextResponse.json({ error: "Falta la clave secreta de Supabase en Vercel" }, { status: 500 }) };
  return { supabase, user };
}

export async function GET(request: NextRequest) {
  const g = await guard();
  if ("error" in g) return g.error;
  const clientId = new URL(request.url).searchParams.get("clientId") || "";
  const admin = createAdminClient();
  const { data: rows } = await admin.from("client_members").select("user_id, created_at").eq("client_id", clientId);
  const members = [];
  for (const r of rows ?? []) {
    const { data } = await admin.auth.admin.getUserById(r.user_id);
    const u = data?.user;
    if (!u) continue;
    members.push({
      userId: u.id,
      email: u.email,
      since: r.created_at,
      active: !!u.last_sign_in_at,
      lastSignIn: u.last_sign_in_at ?? null,
    });
  }
  members.sort((a, b) => (a.email || "").localeCompare(b.email || ""));
  return NextResponse.json({ members });
}

export async function DELETE(request: NextRequest) {
  const g = await guard();
  if ("error" in g) return g.error;
  const body = await request.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  const userId = String(body.userId || "");
  if (!clientId || !userId) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (userId === g.user.id) return NextResponse.json({ error: "No puedes quitarte el acceso a ti misma" }, { status: 400 });

  const admin = createAdminClient();
  const { error } = await admin.from("client_members").delete().eq("client_id", clientId).eq("user_id", userId);
  if (error) return NextResponse.json({ error: "No se ha podido quitar el acceso: " + error.message }, { status: 500 });

  // Si era un usuario cliente y ya no tiene ningún otro espacio, se borra su cuenta para que no pueda entrar.
  const [{ data: profile }, { count }] = await Promise.all([
    admin.from("profiles").select("role").eq("id", userId).maybeSingle(),
    admin.from("client_members").select("client_id", { count: "exact", head: true }).eq("user_id", userId),
  ]);
  let deleted = false;
  if (profile?.role === "client" && (count ?? 0) === 0) {
    const r = await admin.auth.admin.deleteUser(userId);
    deleted = !r.error;
  }
  return NextResponse.json({ ok: true, deleted });
}
