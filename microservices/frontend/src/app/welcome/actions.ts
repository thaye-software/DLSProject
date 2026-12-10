"use server";

import { redirect } from "next/navigation";
import { UsernameSchema } from "@/app/signup/validation";
import { createProfile } from "@/lib/profile";
import { problemMessage } from "@/lib/problemMessage";
import { safePath } from "@/lib/safeRedirect";

export type WelcomeFormState = {
  fieldErrors?: { username?: string };
  formError?: string;
  values?: { username?: string };
};

export async function chooseUsername(_: WelcomeFormState, formData: FormData): Promise<WelcomeFormState> {
  const username = formData.get("username")?.toString() ?? "";
  const values = { username };

  const parsed = UsernameSchema.safeParse(username);
  if (!parsed.success) return { fieldErrors: { username: parsed.error.issues[0]?.message }, values };

  let result: Awaited<ReturnType<typeof createProfile>>;
  try {
    result = await createProfile(parsed.data);
  } catch (e) {
    return { formError: problemMessage(e, "Could not create your profile. Try again.", "create profile failed"), values };
  }
  if (!result.ok) return { fieldErrors: { username: "That username is taken" }, values };

  redirect(safePath(formData.get("redirect")));
}
