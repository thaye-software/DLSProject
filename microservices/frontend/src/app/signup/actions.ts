"use server";

import { gatewayFetch } from "@/lib/gateway";
import { problemMessage } from "@/lib/problemMessage";
import { createClient } from "@/lib/supabase/server";
import { baseUrl } from "@/lib/utils/client/utils";
import { SignupSchema } from "./validation";

export type SignupFormState = {
  fieldErrors?: Partial<Record<"username" | "email" | "password" | "confirmPassword", string>>;
  formError?: string;
  values?: { username?: string; email?: string };
  success?: boolean;
};

const text = (formData: FormData, name: string) => formData.get(name)?.toString() ?? "";

export async function signup(_: SignupFormState, formData: FormData): Promise<SignupFormState> {
  const raw = {
    username: text(formData, "username"),
    email: text(formData, "email"),
    password: text(formData, "password"),
    confirmPassword: text(formData, "confirmPassword"),
  };
  const values = { username: raw.username, email: raw.email };

  const parsed = SignupSchema.safeParse(raw);
  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors;
    return {
      fieldErrors: {
        username: flat.username?.[0],
        email: flat.email?.[0],
        password: flat.password?.[0],
        confirmPassword: flat.confirmPassword?.[0],
      },
      values,
    };
  }
  const { username, email, password } = parsed.data;

  try {
    const { available } = await gatewayFetch<{ available: boolean }>("/v1/users/username-available", {
      auth: false,
      query: { username },
    });
    if (!available) return { fieldErrors: { username: "That username is taken" }, values };
  } catch (e) {
    return { formError: problemMessage(e, "Could not check the username. Try again.", "username check failed"), values };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${baseUrl}/`, data: { username } },
  });
  if (error) return { formError: error.message, values };

  return { success: true, values };
}
