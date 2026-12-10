import "server-only";
import { ensureProfile } from "@/lib/profile";

// Where a user goes right after any sign-in (password, Google, email link). A user without a profile picks a
// username on /welcome first. `target` must already be a safe local path (see safePath).
export async function landingAfterSignIn(target: string): Promise<string> {
  try {
    const status = await ensureProfile();
    if (status.kind === "needs_username") return `/welcome?redirect=${encodeURIComponent(target)}`;
  } catch (e) {
    console.error("Could not check the profile after sign-in", e);
  }
  return target;
}
