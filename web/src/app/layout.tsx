import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Onside — Matchday Predictions | La Liga & UCL",
  description:
    "Data-backed pre-match football predictions for La Liga and UEFA Champions League with transparent xG, form, H2H explainability, player props, and live track record.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-ink text-chalk">{children}</body>
    </html>
  );
}
