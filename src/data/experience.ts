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
      "Built dashboards and custom reporting tools for the merchant analytics platform, serving 20,000+ merchants. As the team evolved, I became the platform's sole frontend developer.",
      "Sole frontend owner of Custom Analytics Reporting, launched to all Recharge merchants in July 2026. Took it through two architectural generations, from canned reports with pre-selected metrics and dimensions to fully customizable reports, and owned the Recharts visualization UI and the API contract alongside a backend engineer.",
      "Expanded the LLM-powered SMS concierge, where subscribers manage their subscriptions over text, into the UK. Built the React/TypeScript signup form and the Python/Flask flow that submits merchant details to Twilio for regulatory approval, and extended the status webhook to handle pending, approved and rejected states with email notification.",
      "Part of the team that moved the analytics platform from daily flat-file exports to a Snowflake pipeline with 4x daily data freshness. Worked into the Python/Flask API on response shapes, serialization, and tracing issues into the query layer.",
      "Built the analytics UI on Recharge's internal design system, reviewed design-system merge requests, and contributed new components to it.",
      "Built an agentic development workflow with Claude Code and MCP integrations across Jira, Figma and Slack, assembling ticket context and codebase structure into reviewed implementation plans before writing code.",
    ],
  },
  {
    title: "Senior Full-Stack Software Engineer",
    company: "Stay.AI",
    location: "Remote",
    period: "Nov 2022 - May 2023",
    points: [
      "Led the architectural design and development of the customer portal rebuild, using React, Zustand, Material UI, Node, Express, Redis, PostgreSQL and Twilio.",
    ],
  },
  {
    title: "Frontend Software Engineer",
    company: "Recharge",
    location: "Remote",
    period: "Feb 2021 - Oct 2022",
    points: [
      "Developed and maintained e-commerce subscription management software using Vue, TypeScript, Nuxt, Vuetify, Cypress, Jinja, Flask and SQL.",
    ],
  },
  {
    title: "Software Developer",
    company: "Covetrus",
    location: "Portland, ME / Remote",
    period: "Apr 2019 - Feb 2021",
    points: [
      "Iterated on a digital prescription management platform serving 100,000+ veterinary customers using the Scaled Agile Framework, with React, TypeScript, Apollo, GraphQL, Express, Node.js, MongoDB, MySQL, Java, Spring Boot and Kafka.",
      "Joined as a software developer intern in April 2019 and was offered a full-time role after six weeks.",
    ],
  },
];
