import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 px-6 py-16">
      <h1 className="font-heading text-2xl text-text">SAT TOP</h1>
      <SignIn withSignUp fallbackRedirectUrl="/app" />
    </div>
  );
}
