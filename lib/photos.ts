import "server-only";
import { supabase } from "./supabase";
/** Private photo links that stop working after an hour. */
export async function photoLinks(paths: (string | null)[]): Promise<Record<string, string>> {
  const list = paths.filter((p): p is string => !!p);
  if (!list.length) return {};
  const { data } = await (await supabase()).storage.from("member-photos").createSignedUrls(list, 3600);
  return Object.fromEntries((data ?? []).filter((d) => d.path && d.signedUrl).map((d) => [d.path, d.signedUrl]));
}
