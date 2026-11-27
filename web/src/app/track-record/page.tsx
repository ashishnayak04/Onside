import { AppShell } from "@/components/AppShell";
import { TrackRecordClient } from "@/components/TrackRecordClient";
import { getBetLog, getHubSummary, getRLStats, getTrackRecordData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function TrackRecordPage() {
  const [summary, data, rlStats, betData] = await Promise.all([
    getHubSummary(),
    getTrackRecordData(200),
    getRLStats(),
    getBetLog(),
  ]);

  return (
    <AppShell summary={summary}>
      <TrackRecordClient
        records={data.records}
        stats={data.stats}
        rlStats={rlStats}
        initialBets={betData.bets}
        betSummary={betData.summary}
      />
    </AppShell>
  );
}
