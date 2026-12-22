import { LoadingMountain } from "@/components/app/LoadingMountain";

// A boundary that mounts with this segment, for the reason written out in
// src/app/app/past-papers/loading.tsx.
export default function MaterialsLoading() {
  return <LoadingMountain label="Loading materials" />;
}
