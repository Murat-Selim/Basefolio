import { notFound } from "next/navigation";
import { Workspace, type PageKey } from "@/components/workspace";

const pages: readonly string[] = ["discover", "wallet", "target"] satisfies PageKey[];
export default async function Page({ params, searchParams }: { params: Promise<{ view?: string[] }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { view } = await params, query = await searchParams, page = view?.[0] ?? "discover";
  if ((view?.length ?? 0) > 1 || !pages.includes(page)) notFound();
  const one = (k: string) => (typeof query[k] === "string" ? query[k] : undefined);
  return <Workspace page={page as PageKey} query={{ template: one("template"), t: one("t"), risk: one("risk") }} />;
}
