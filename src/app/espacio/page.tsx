import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/server";
import Workspace from "@/components/Workspace";

export default async function EspacioPage() {
  const { user, profile } = await getSessionProfile();
  if (!user) redirect("/login");
  if (profile?.role === "admin" || profile?.role === "collaborator") redirect("/panel");
  return <Workspace mode="client" userId={user.id} email={user.email ?? ""} isAdmin={false} />;
}
