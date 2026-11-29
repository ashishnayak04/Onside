export type CompThemeId = "default" | "laliga" | "ucl" | "epl";

export interface CompThemeMeta {
  id: CompThemeId;
  label: string;
  tagline: string;
  dotColor: string;
  heroClass: string;
  heroTextClass: string;
  heroSubClass: string;
  badgeClass: string;
  accentTextClass: string;
}

export function getCompThemeId(competitionOrFilter: string | null | undefined): CompThemeId {
  const lower = (competitionOrFilter ?? "").toLowerCase();
  if (lower.includes("la liga") || lower.includes("laliga")) return "laliga";
  if (lower.includes("ucl") || lower.includes("champions")) return "ucl";
  if (lower.includes("premier") || lower.includes("epl")) return "epl";
  return "default";
}

export const COMP_THEMES: Record<CompThemeId, CompThemeMeta> = {
  default: {
    id: "default",
    label: "All Competitions",
    tagline: "La Liga · UEFA Champions League · Premier League (Coming Soon)",
    dotColor: "#129456",
    heroClass: "bg-gradient-to-br from-[#0F2419] via-[#132E20] to-[#0B1912]",
    heroTextClass: "text-white",
    heroSubClass: "text-emerald-200/80",
    badgeClass: "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30",
    accentTextClass: "text-emerald-400",
  },
  laliga: {
    id: "laliga",
    label: "La Liga",
    tagline: "EA Sports La Liga · Spanish Primera División",
    dotColor: "#FF4B44",
    heroClass: "bg-gradient-to-br from-[#1F1212] via-[#2C1616] to-[#140B0B]",
    heroTextClass: "text-white",
    heroSubClass: "text-rose-200/80",
    badgeClass: "bg-[#FF4B44]/20 text-[#FF8A84] border border-[#FF4B44]/40",
    accentTextClass: "text-[#FF5A54]",
  },
  ucl: {
    id: "ucl",
    label: "UEFA Champions League",
    tagline: "European Nights · League Phase & Knockouts",
    dotColor: "#3B82F6",
    heroClass: "bg-gradient-to-br from-[#060D24] via-[#0E1E52] to-[#050A1C]",
    heroTextClass: "text-white",
    heroSubClass: "text-blue-200/80",
    badgeClass: "bg-blue-500/20 text-blue-200 border border-blue-400/40",
    accentTextClass: "text-blue-400",
  },
  epl: {
    id: "epl",
    label: "Premier League",
    tagline: "English Premier League · Coming Next",
    dotColor: "#00FF87",
    heroClass: "bg-gradient-to-br from-[#2B0030] via-[#3D0044] to-[#1D0020]",
    heroTextClass: "text-white",
    heroSubClass: "text-purple-200/80",
    badgeClass: "bg-[#00FF87]/15 text-[#00FF87] border border-[#00FF87]/35",
    accentTextClass: "text-[#00FF87]",
  },
};
