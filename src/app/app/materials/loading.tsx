import { LoadingMountain } from "@/components/app/LoadingMountain";
import { getT } from "@/lib/i18n/server";

// A boundary that mounts with this segment, for the reason written out in
// src/app/app/past-papers/loading.tsx.
export default async function MaterialsLoading() {
  const t = await getT();
  return <LoadingMountain label={t("Loading materials")} />;
}
