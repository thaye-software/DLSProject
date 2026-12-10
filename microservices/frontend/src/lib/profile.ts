import "server-only";
import { gatewayFetch, isProblem } from "@/lib/gateway";
import { createClient } from "@/lib/supabase/server";

export type Profile = { username: string; role: "customer" | "admin" };

export type ProfileStatus = { kind: "ready"; profile: Profile } | { kind: "needs_username" } | { kind: "signed_out" };

type UserJson = { username: string; role: "customer" | "admin" };

const toProfile = ({ username, role }: UserJson): Profile => ({ username, role });

const postProfile = (username: string) => gatewayFetch<UserJson>("/v1/users", { method: "POST", body: { username } });

export async function ensureProfile(): Promise<ProfileStatus> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { kind: "signed_out" };

  try {
    return { kind: "ready", profile: toProfile(await gatewayFetch<UserJson>("/v1/users/me")) };
  } catch (e) {
    if (!isProblem(e, "profile_required")) throw e;
  }

  const username: unknown = user.user_metadata?.username;
  if (typeof username !== "string") return { kind: "needs_username" };
  try {
    return { kind: "ready", profile: toProfile(await postProfile(username)) };
  } catch (e) {
    if (isProblem(e, "username_taken")) return { kind: "needs_username" };
    throw e;
  }
}

export async function getMyProfile(): Promise<Profile | null> {
  try {
    return toProfile(await gatewayFetch<UserJson>("/v1/users/me"));
  } catch {
    return null;
  }
}

export async function createProfile(username: string): Promise<{ ok: true } | { ok: false; reason: "username_taken" }> {
  try {
    await postProfile(username);
    return { ok: true };
  } catch (e) {
    if (isProblem(e, "username_taken")) return { ok: false, reason: "username_taken" };
    throw e;
  }
}
