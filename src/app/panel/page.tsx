import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/server";
import Workspace from "@/components/Workspace";

export default async function PanelPage() {
  const { user, profile } = await getSessionProfile();
  if (!user) redirect("/login");
  if (profile?.role !== "admin" && profile?.role !== "collaborator") redirect("/espacio");
  return <Workspace mode="kairea" userId={user.id} email={user.email ?? ""} isAdmin={profile.role === "admin"} />;
}
