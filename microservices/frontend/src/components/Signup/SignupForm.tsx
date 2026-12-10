"use client";

import { useActionState } from "react";
import { cn } from "@/lib/tailwindUtils";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { signup, type SignupFormState } from "@/app/signup/actions";
import { GoogleButton, OrDivider } from "@/components/Login/GoogleButton";

const FIELDS = [
  { name: "username", label: "Username", type: "text", placeholder: "mette_h" },
  { name: "email", label: "Email", type: "email", placeholder: "m@example.com" },
  { name: "password", label: "Password", type: "password", placeholder: "********" },
  { name: "confirmPassword", label: "Repeat password", type: "password", placeholder: "********" },
] as const;

export function SignupForm({ className, ...props }: React.ComponentProps<"form">) {
  const [state, formAction, loading] = useActionState(signup, {} as SignupFormState);

  if (state.success) {
    return (
      <div className={cn("flex flex-col gap-2 text-center", className)}>
        <h1 className="text-2xl font-bold">Check your email</h1>
        <p className="text-muted-foreground text-sm text-balance">
          We sent a confirmation link to {state.values?.email}. Confirm your email, then log in to finish setting up
          your account.
        </p>
        <a href="/login" className="text-sm underline underline-offset-4">
          Go to login
        </a>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-6", className)}>
    <form action={formAction} className="flex flex-col gap-6" {...props}>
      <FieldGroup>
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-2xl font-bold">Create an account</h1>
          <p className="text-muted-foreground text-sm text-balance">Choose a username and sign up with your email</p>
        </div>

        {FIELDS.map(({ name, label, type, placeholder }) => (
          <Field key={name}>
            <FieldLabel htmlFor={name}>{label}</FieldLabel>
            <Input
              name={name}
              id={name}
              type={type}
              placeholder={placeholder}
              required
              disabled={loading}
              defaultValue={name === "username" || name === "email" ? state.values?.[name] ?? "" : ""}
            />
            {state.fieldErrors?.[name] && <p className="text-sm text-destructive mt-1">{state.fieldErrors[name]}</p>}
          </Field>
        ))}

        {state.formError && <p className="text-sm text-destructive">{state.formError}</p>}
        <Field>
          <Button type="submit" disabled={loading} aria-busy={loading}>
            {loading ? (
              <>
                Signing up... <Spinner />
              </>
            ) : (
              "Sign up"
            )}
          </Button>
        </Field>
      </FieldGroup>
    </form>
    {/* Supabase creates the account on the first Google sign-in; the username is chosen on /welcome. */}
    <OrDivider />
    <GoogleButton redirect="/" />
    <p className="text-center text-sm">
      Already have an account?{" "}
      <a href="/login" className="underline underline-offset-4">
        Log in
      </a>
    </p>
    </div>
  );
}
