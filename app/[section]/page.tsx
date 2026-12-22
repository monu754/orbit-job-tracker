import { notFound } from "next/navigation";
import Shell from "../shell";
import { sections, sectionForSlug } from "../routes";

export const dynamicParams = false;
export function generateStaticParams() {
  return Object.values(sections)
    .filter((path) => path !== "/")
    .map((path) => ({ section: path.slice(1) }));
}
export default async function SectionPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const section = sectionForSlug((await params).section);
  if (!section) notFound();
  return <Shell initialPage={section} />;
}
