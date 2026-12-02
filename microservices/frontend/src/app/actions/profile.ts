"use server";

import { getMyProfile, type Profile } from "@/lib/profile";

export async function loadMyProfile(): Promise<Profile | null> {
  return getMyProfile();
}
