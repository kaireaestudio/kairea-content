import { serviceKey } from "@/lib/env";
import { NextResponse, type NextRequest } from "next/server";
import { getSessionProfile } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// Personas con acceso al espacio de un cliente. Solo admin.
// GET  ?clientId=…                      → lista de cuentas con acceso
// DELETE { clientId, userId }           → quita el acceso y borra la cuenta si ya no tiene otro cliente
// DELETE { clientId, all: true }        → lo mismo con todas las cuentas del cliente (al borrar el cliente)

async function guard() {
  const { user, profile } = await getSessionProfile();
  if (!user || profile?.role !== "admin") return { error: NextResponse.json({ error: "No autorizado" }, { status: 403 }) };
  if (!serviceKey()) return { error: NextResponse.json({ error: "Falta la clave secreta de Supabase en Vercel" }, { status: 500 }) };
  return { me: user.id, admin: createAdminClient() };
}

export async function GET(request: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const clientId = new URL(request.url).searchParams.get("clientId") || "";
  if (!clientId) return NextResponse.json({ error: "Falta el cliente" }, { status: 400 });

  const { data: rows, error } = await g.admin.from("client_members").select("user_id, created_at").eq("client_id", clientId).order("created_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const ids = (rows ?? []).map((r) => r.user_id);
  const { data: profs } = ids.length
    ? await g.admin.from("profiles").select("id, email, role").in("id", ids)
    : { data: [] as { id: string; email: string | null; role: string }[] };

  const members = await Promise.all((rows ?? []).map(async (r) => {
    const p = (profs ?? []).find((x) => x.id === r.user_id);
    const { data: u } = await g.admin.auth.admin.getUserById(r.user_id);
    return {
      user_id: r.user_id,
      email: p?.email ?? u?.user?.email ?? "(sin email)",
      role: p?.role ?? "client",
      since: r.created_at,
      last_sign_in: u?.user?.last_sign_in_at ?? null,
      pending: !u?.user?.last_sign_in_at,
    };
  }));
  return NextResponse.json({ members });
}

export async function DELETE(request: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const body = await request.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  if (!clientId) return NextResponse.json({ error: "Falta el cliente" }, { status: 400 });

  let ids: string[];
  if (body.all) {
    const { data } = await g.admin.from("client_members").select("user_id").eq("client_id", clientId);
    ids = (data ?? []).map((r) => r.user_id);
  } else {
    const userId = String(body.userId || "");
    if (!userId) return NextResponse.json({ error: "Falta la cuenta" }, { status: 400 });
    ids = [userId];
  }

  const deleted: string[] = [];
  const kept: string[] = [];
  for (const uid of ids) {
    await g.admin.from("client_members").delete().eq("client_id", clientId).eq("user_id", uid);
    const { data: prof } = await g.admin.from("profiles").select("role, email").eq("id", uid).maybeSingle();
    const { count } = await g.admin.from("client_members").select("client_id", { count: "exact", head: true }).eq("user_id", uid);
    // Nunca se borra al propio equipo (admin/colaboradores) ni a quien aún tiene acceso a otro cliente.
    if (uid === g.me || (prof && prof.role !== "client") || (count ?? 0) > 0) {
      kept.push(prof?.email ?? uid);
      continue;
    }
    const { error } = await g.admin.auth.admin.deleteUser(uid);
    if (error) return NextResponse.json({ error: "No se pudo borrar la cuenta: " + error.message, deleted, kept }, { status: 500 });
    deleted.push(prof?.email ?? uid);
  }
  return NextResponse.json({ ok: true, deleted, kept });
}

// PATCH { clientId, userId, password } → el admin pone una contraseña nueva a una cuenta de cliente
// (para cuando el cliente la ha perdido y no puede usar el correo). Nunca a cuentas del equipo.
export async function PATCH(request: NextRequest) {
  const g = await guard();
  if (g.error) return g.error;
  const body = await request.json().catch(() => ({}));
  const clientId = String(body.clientId || "");
  const userId = String(body.userId || "");
  const password = String(body.password || "");
  if (!clientId || !userId) return NextResponse.json({ error: "Faltan datos" }, { status: 400 });
  if (password.length < 8) return NextResponse.json({ error: "La contraseña debe tener al menos 8 caracteres." }, { status: 400 });

  const { data: member } = await g.admin.from("client_members").select("user_id").eq("client_id", clientId).eq("user_id", userId).maybeSingle();
  if (!member) return NextResponse.json({ error: "Esa cuenta no tiene acceso a este cliente." }, { status: 404 });
  const { data: prof } = await g.admin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (userId === g.me || (prof && prof.role !== "client")) {
    return NextResponse.json({ error: "Desde aquí solo se cambian contraseñas de clientes, no del equipo." }, { status: 403 });
  }
  // email_confirm: si aún no había entrado nunca, queda confirmada y puede entrar ya con esta contraseña
  const { error } = await g.admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
  if (error) {
    const weak = /weak|password/i.test(error.message);
    return NextResponse.json({ error: weak ? "La contraseña es demasiado débil. Usa al menos 8 caracteres combinando letras y números." : "No se ha podido cambiar: " + error.message }, { status: 400 });
  }
  return NextResponse.json({ ok: true });
}
