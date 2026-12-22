import { notFound } from "next/navigation";

// AN ADDRESS INSIDE THE APP THAT DOES NOT EXIST: an old bookmark, a typo.
// Next hands those to the public 404 page, which has no menu, so a signed-in
// student was suddenly outside the app. Every real page wins over this one, and
// what is left ends at ../not-found.tsx, with the menu still there.
export const metadata = { title: "Page not found" };

export default function MissingAppPage() {
  notFound();
}
