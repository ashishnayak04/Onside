import { AppShell } from "@/components/AppShell";
import { TrackRecordClient } from "@/components/TrackRecordClient";
import { getHubSummary, getTrackRecordData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function TrackRecordPage() {
  const [summary, data] = await Promise.all([
    getHubSummary(),
    getTrackRecordData(200),
  ]);

  return (
    <AppShell summary={summary}>
      <TrackRecordClient records={data.records} stats={data.stats} />
    </AppShell>
  );
}
