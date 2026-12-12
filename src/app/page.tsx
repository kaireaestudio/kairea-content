import { redirect } from "next/navigation";
import { getSessionProfile } from "@/lib/supabase/server";

export default async function Home() {
  const { user, profile } = await getSessionProfile();
  if (!user) redirect("/login");
  if (profile?.role === "admin" || profile?.role === "collaborator") redirect("/panel");
  redirect("/espacio");
}
