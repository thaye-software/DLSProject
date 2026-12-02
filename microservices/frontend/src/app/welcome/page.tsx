import { redirect } from "next/navigation";
import { UsernameForm } from "@/components/Signup/UsernameForm";
import { ensureProfile } from "@/lib/profile";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ redirect?: string }> }) {
  const requested = (await searchParams).redirect ?? "/";
  const redirectTo = requested.startsWith("/") && !requested.startsWith("//") ? requested : "/";

  const status = await ensureProfile();
  if (status.kind === "signed_out") redirect(`/login?redirect=${encodeURIComponent(`/welcome?redirect=${redirectTo}`)}`);
  if (status.kind === "ready") redirect(redirectTo);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-xs">
        <UsernameForm redirectTo={redirectTo} />
      </div>
    </div>
  );
}
