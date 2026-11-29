"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { chooseUsername, type WelcomeFormState } from "@/app/welcome/actions";

export function UsernameForm({ redirectTo }: { redirectTo: string }) {
  const [state, formAction, loading] = useActionState(chooseUsername, {} as WelcomeFormState);

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <FieldGroup>
        <div className="flex flex-col items-center gap-1 text-center">
          <h1 className="text-2xl font-bold">Choose a username</h1>
          <p className="text-muted-foreground text-sm text-balance">Your account needs a username before you continue</p>
        </div>
        <input type="hidden" name="redirect" value={redirectTo} />
        <Field>
          <FieldLabel htmlFor="username">Username</FieldLabel>
          <Input name="username" id="username" required disabled={loading} defaultValue={state.values?.username ?? ""} />
          {state.fieldErrors?.username && <p className="text-sm text-destructive mt-1">{state.fieldErrors.username}</p>}
        </Field>
        {state.formError && <p className="text-sm text-destructive">{state.formError}</p>}
        <Field>
          <Button type="submit" disabled={loading} aria-busy={loading}>
            {loading ? (
              <>
                Saving... <Spinner />
              </>
            ) : (
              "Continue"
            )}
          </Button>
        </Field>
      </FieldGroup>
    </form>
  );
}
