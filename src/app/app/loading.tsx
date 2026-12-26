import { LoadingMountain } from "@/components/app/LoadingMountain";
import { getT } from "@/lib/i18n/server";

export default async function AppLoading() {
  const t = await getT();
  return <LoadingMountain label={t("Loading")} />;
}
