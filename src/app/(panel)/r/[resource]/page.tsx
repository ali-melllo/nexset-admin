import { notFound } from "next/navigation";
import ResourcePage from "@/components/resource-page";
import { RESOURCES } from "@/lib/resources";

export default async function Page({ params }: { params: Promise<{ resource: string }> }) {
  const { resource } = await params;
  if (!RESOURCES[resource]) notFound();
  return <ResourcePage resource={resource} />;
}
