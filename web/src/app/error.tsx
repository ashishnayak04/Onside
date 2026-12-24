"use client";
export default function ErrorPage({ retry }: { retry: () => void }) {
  return <main className="max-w-xl mx-auto p-8 space-y-4" role="alert">
    <h1 className="text-2xl font-bold">Matchday data is temporarily unavailable</h1>
    <p className="text-stale">We cannot verify the latest fixtures right now. Please try again.</p>
    <button className="filter-chip active" onClick={() => retry()}>Try again</button>
  </main>;
}
