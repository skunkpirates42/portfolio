export interface Project {
  name: string;
  blurb: string;
  stack: string[];
  href?: string;
  liveHref?: string;
  note?: string;
}

export const projects: Project[] = [
  {
    name: "stock-signal",
    blurb:
      "A rule-based trading signal engine with a Next.js dashboard for exploring signals, positions and backtests. An LLM explains a signal on request, but it never decides a trade.",
    stack: ["Next.js", "React", "TypeScript", "Python", "Flask", "SQLite"],
    href: "https://github.com/skunkpirates42/stock-signal",
  },
  {
    name: "airbnb-research",
    blurb:
      "A Chrome extension and Next.js app that check Airbnb listings against your own criteria. An LLM judges the reviews against each criterion, and code computes the final score.",
    stack: ["Next.js", "TypeScript", "Prisma", "MV3 extension", "Vite", "Claude / Groq"],
    note: "Personal project, source kept private",
  },
  {
    name: "wc-predictions",
    blurb:
      "A World Cup prediction tracker that ran as the official scoreboard for a Recharge office pool. It has a live leaderboard, player comparisons and hand-built charts, and cached results keep it up when ESPN's feed goes down.",
    stack: ["React", "Vite", "Vercel", "Vercel KV", "ESPN API"],
    href: "https://github.com/skunkpirates42/wc-predictions",
    liveHref: "https://wc-predictions-rho.vercel.app/",
  },
];
