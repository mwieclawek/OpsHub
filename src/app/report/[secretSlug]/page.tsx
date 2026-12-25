import { notFound } from "next/navigation";
import { getWorkspaceConfig } from "@/lib/workspace";
import { QrReportForm } from "@/components/report/QrReportForm";

export const dynamic = "force-dynamic";

export default async function QrReportPage({
  params,
}: {
  params: Promise<{ secretSlug: string }>;
}) {
  const { secretSlug } = await params;
  const config = await getWorkspaceConfig();

  if (!secretSlug || secretSlug !== config.qrReportSecretSlug) {
    notFound();
  }

  return (
    <QrReportForm
      secretSlug={secretSlug}
      venueName={config.venueName}
      logoUrl={config.logoUrl}
      accentColorHex={config.accentColorHex}
      categories={config.taskCategoriesJson}
    />
  );
}
