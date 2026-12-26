import { LoadingMountain } from "@/components/app/LoadingMountain";
import { getT } from "@/lib/i18n/server";

// Same reason as the boundaries under /app: src/app/loading.tsx is already
// mounted and resolved by the time someone navigates from the landing page
// into /courses, and React does not re-show a mounted boundary's fallback
// during a router transition - so the previous page stayed up until this
// one's data arrived. A boundary that mounts with this segment does not.
export default async function CoursesLoading() {
  const t = await getT();
  return <LoadingMountain label={t("Loading courses")} />;
}
