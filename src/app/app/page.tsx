import { currentUser } from "@clerk/nextjs/server";
import { UserButton } from "@clerk/nextjs";

// Placeholder landing for /app. Step 2 replaces this with the real
// sidebar + content shell; this page only exists to prove sign-in,
// route protection, and sign-out work end to end.
export default async function AppHomePage() {
  const user = await currentUser();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6 text-center">
      <UserButton />
      <h1 className="font-heading text-2xl text-text">
        Welcome{user?.firstName ? `, ${user.firstName}` : ""}
      </h1>
      <p className="max-w-sm text-text-2">
        You&apos;re signed in. The practice engine shell lands in Step 2.
      </p>
    </div>
  );
}
