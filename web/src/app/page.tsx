import { AppShell } from "@/components/AppShell";
import { MatchdayBoard } from "@/components/MatchdayBoard";
import { getHubSummary, getMatchdayFixtures } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [summary, fixtures] = await Promise.all([
    getHubSummary(),
    getMatchdayFixtures(60),
  ]);

  return (
    <AppShell summary={summary}>
      <MatchdayBoard initialFixtures={fixtures} summary={summary} />
    </AppShell>
  );
}
