import { notFound } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { MatchDetailClient } from "@/components/MatchDetailClient";
import { getBetLog, getHubSummary, getMatchDetail } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [summary, detail, betData] = await Promise.all([
    getHubSummary(),
    getMatchDetail(id),
    getBetLog(id),
  ]);

  if (!detail) notFound();

  return (
    <AppShell summary={summary}>
      <MatchDetailClient
        match={detail.match}
        prediction={detail.prediction}
        playerPredictions={detail.playerPredictions}
        initialBets={betData.bets}
      />
    </AppShell>
  );
}
