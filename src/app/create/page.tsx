import { studioParams } from "@/platform/studio";
import CreateStudio from "@/components/studio/create";

export default async function Create({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const values = await searchParams;
  const query = new URLSearchParams();
  for (const key of studioParams) {
    const value = values[key];
    if (typeof value === "string") query.set(key, value);
  }
  return <CreateStudio key={query.toString()} initialQuery={query.toString()} />;
}
