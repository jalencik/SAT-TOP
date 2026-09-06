import Image from "next/image";
import { SignOutButton } from "@clerk/nextjs";
import { currentUser } from "@clerk/nextjs/server";
import { syncCurrentProfile } from "@/lib/profile";

export default async function ProfilePage() {
  const [profile, user] = await Promise.all([syncCurrentProfile(), currentUser()]);
  const memberSince = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : null;

  return (
    <div className="mx-auto w-full max-w-lg flex-1 px-4 py-8">
      <h1 className="font-heading text-2xl text-text">Profile</h1>

      <div className="mt-6 flex items-center gap-4 rounded-[2px] border border-divider bg-surface p-5">
        {profile.avatarUrl ? (
          <Image
            src={profile.avatarUrl}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-button text-lg font-medium text-on-accent">
            {(profile.name || profile.email || "?").charAt(0).toUpperCase()}
          </span>
        )}
        <div className="min-w-0">
          {/* || throughout: a placeholder row stores "" rather than null, and ??
              only falls through on null - so this card showed a blank name above
              a blank email, on the one screen whose whole job is to tell a
              student who they are signed in as. */}
          <p className="font-medium text-text">{profile.name || "SAT TOP student"}</p>
          <p className="text-sm text-text-2 break-all">{profile.email || "Email not available yet"}</p>
          {memberSince && <p className="text-sm text-text-3">Member since {memberSince}</p>}
        </div>
      </div>

      <div className="mt-6">
        <SignOutButton>
          <button className="flex min-h-11 w-full items-center justify-center rounded-[2px] border border-divider px-4 text-sm text-text-2 hover:text-text">
            Sign out
          </button>
        </SignOutButton>
      </div>
    </div>
  );
}
