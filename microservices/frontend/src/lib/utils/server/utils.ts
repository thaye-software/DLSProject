import "server-only";

import { getMyProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export async function getAuthUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { user: null, loading: false, role: null, username: null };
  }

  const profile = await getMyProfile();

  return { user, loading: false, role: profile?.role ?? null, username: profile?.username ?? null };
}
