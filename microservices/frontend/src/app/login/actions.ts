"use server";

import { LoginSchema } from "./validation";

import { ensureProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { baseUrl } from "@/lib/utils/client/utils";






export type LoginFormState = {
  fieldErrors?: Partial<Record<"email" | "password", string>>;
  formError?: string;
  values?: {
    email?: string;
    password?: string;
    redirectUrl?: string
  };
  success?: boolean;
};

export async function login(
  _: LoginFormState,
  formData: FormData
): Promise<LoginFormState> {
  const supabase = await createClient();

  const redirectUrl = formData.get("redirectUrl")?.toString();

  const raw = {
    email: formData.get("email"),
    password: formData.get("password")
  };

  const parsed = LoginSchema.safeParse(raw);
  if (!parsed.success) {
    const flat = parsed.error.flatten().fieldErrors;
    return {
      fieldErrors: {
        email: flat.email?.[0],
        password: flat.password?.[0],
      },
      values: {
        email: typeof raw.email === "string" ? raw.email : "",
        password: typeof raw.password === "string" ? raw.password : "",
      },
    };
  }

  const { email, password } = parsed.data;

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if(error?.code === "email_not_confirmed") { // supabase error code
    await resendEmailConfirmation(email, supabase);
    error.message += ". The confirmation email has been resend.";
  }
 

  // If sign in failed, return immediately
  if (error) {
    return {
      formError: error.message,
      values: { email, password },
    };
  }

  return {
    success: true,
    values: {
      email,
      password,
      redirectUrl: await afterLogin(redirectUrl || "/"),
    },
  };
}

//---------------------------- helper functions ----------------------------

async function resendEmailConfirmation(recipientEmail: string, supabase: Awaited<ReturnType<typeof createClient>>): Promise<void> {
  const {error} = await supabase.auth.resend({
    type: "signup",
    email: recipientEmail,
    options: {
      emailRedirectTo: `${baseUrl}/`
    }
  });
  
  if(error) throw error;
}

async function afterLogin(target: string): Promise<string> {
  try {
    const status = await ensureProfile();
    if (status.kind === "needs_username") return `/welcome?redirect=${encodeURIComponent(target)}`;
  } catch (e) {
    console.error("Could not check the profile after login", e);
  }
  return target;
}
