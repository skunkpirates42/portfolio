export interface Role {
  title: string;
  company: string;
  location: string;
  period: string;
  points: string[];
}

export const roles: Role[] = [
  {
    title: "Senior Frontend Software Engineer",
    company: "Recharge",
    location: "Remote",
    period: "May 2023 - Aug 2026",
    points: [
      "Owned the frontend for Custom Analytics Reporting, launched to all Recharge merchants in July 2026, and built new dashboards for the analytics platform.",
      "Worked in the Python/Flask API on response shapes, serialization and query bugs, on the team that moved analytics from daily flat files to a Snowflake pipeline refreshed 4x a day.",
      "Contributed components to Recharge's design system and reviewed its merge requests.",
      "Built an agentic workflow with Claude Code and MCP that turned Jira, Figma and Slack context into implementation plans I reviewed before writing code.",
    ],
  },
  {
    title: "Senior Full-Stack Software Engineer",
    company: "Stay.AI",
    location: "Remote",
    period: "Nov 2022 - May 2023",
    points: [
      "Led the rebuild of the subscriber-facing customer portal in React and Node.",
    ],
  },
  {
    title: "Frontend Software Engineer",
    company: "Recharge",
    location: "Remote",
    period: "Feb 2021 - Oct 2022",
    points: [
      "Built subscription management features for merchants and their customers in Vue, Nuxt and TypeScript, with Cypress tests.",
    ],
  },
  {
    title: "Software Developer",
    company: "Covetrus",
    location: "Portland, ME / Remote",
    period: "Apr 2019 - Feb 2021",
    points: [
      "Built frontend features in React, TypeScript and GraphQL for a digital prescription platform serving 100,000+ veterinary customers, with light backend work in Java and Spring Boot.",
      "Joined as an intern and was offered a full-time role after six weeks.",
    ],
  },
];
