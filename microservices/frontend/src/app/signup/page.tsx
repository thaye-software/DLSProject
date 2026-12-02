import Logo from "@/components/Home/Logo";
import BackButton from "@/components/Miscellaneous/BackButton";
import { SignupForm } from "@/components/Signup/SignupForm";

export default function SignupPage() {
  return (
    <div className="flex min-h-screen flex-col gap-4 p-6 md:p-10 bg-background text-foreground">
      <div className="flex justify-between items-center gap-2">
        <BackButton />
        <div className="flex items-center justify-end flex-1">
          <Logo className="h-8 w-8 dark:text-white mr-2" />
          <span className="text-2xl font-seasons font-semibold">Finite Watches</span>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <div className="w-full max-w-xs mb-12">
          <SignupForm />
        </div>
      </div>
    </div>
  );
}
