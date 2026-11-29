import { AppShell } from "@/components/AppShell";
import { MatchdayBoard } from "@/components/MatchdayBoard";
import { getHubSummary, getMatchdayFixtures, getRecentResults } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [summary, fixtures, recentResults] = await Promise.all([
    getHubSummary(),
    getMatchdayFixtures(60),
    getRecentResults(24),
  ]);

  return (
    <AppShell summary={summary}>
      <MatchdayBoard
        initialFixtures={fixtures}
        recentResults={recentResults}
        summary={summary}
      />
    </AppShell>
  );
}
