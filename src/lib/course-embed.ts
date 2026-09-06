// The YouTube embed URL, in a module a CLIENT component can import.
//
// It used to live in src/lib/courses.ts, which imports the service-role
// Supabase client at the top level - so importing even this one pure function
// from a client component would pull the whole server module, and its
// service-role key, toward the browser bundle. src/lib/site-content-format.ts
// exists for exactly this reason and says so; this is the same split for the
// same reason.
//
// youtube-nocookie, not youtube.com: CLAUDE.md forbids third-party tracking,
// and the nocookie host is the only embed that does not set advertising
// cookies on a student's device.

export function buildEmbedUrl(videoId: string, startTimeSec: number): string {
  const params = new URLSearchParams({
    start: String(startTimeSec),
    modestbranding: "1",
    rel: "0",
  });
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}
