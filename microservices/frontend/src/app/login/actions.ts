"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { LoginSchema } from "./validation";

import { landingAfterSignIn } from "@/lib/afterSignIn";
import { safePath } from "@/lib/safeRedirect";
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
      redirectUrl: await landingAfterSignIn(safePath(redirectUrl)),
    },
  };
}

// "Continue with Google": Supabase is the OAuth client (PKCE). The server client stores the code verifier in a
// cookie, and Supabase sends the browser back to /auth/confirm on the same origin, where that cookie is read.
// The origin comes from the browser's Origin header (Next.js already rejects actions whose Origin and Host differ),
// so the callback lands on the host the user is on; Supabase's redirect allow-list is the final check.
export async function signInWithGoogle(formData: FormData): Promise<void> {
  const next = safePath(formData.get("redirect"));
  const origin = (await headers()).get("origin") ?? baseUrl;

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/confirm?next=${encodeURIComponent(next)}`,
      queryParams: { prompt: "select_account" },
    },
  });

  if (error || !data?.url) {
    if (error) console.error("Could not start Google sign-in", error);
    redirect(`/login?error=oauth_unavailable&redirect=${encodeURIComponent(next)}`);
  }
  redirect(data.url);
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
