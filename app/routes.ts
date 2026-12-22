export const sections = {
  Overview: "/",
  "My resumes": "/profile",
  "Resume library": "/resumes",
  Autofill: "/autofill",
  "Technical jobs": "/technical-jobs",
  "Sales jobs": "/sales-jobs",
  Applications: "/applications",
  "Applied jobs": "/applied-jobs",
  Expired: "/expired",
  Calendar: "/calendar",
  Analytics: "/analytics",
  Activity: "/activity",
  Settings: "/settings",
  "Discovery preferences": "/discovery",
  "Job details": "/job",
} as const;

export type Section = keyof typeof sections;
export function sectionPath(name: string) {
  return sections[name as Section] || "/";
}
export function sectionForSlug(slug: string): Section | undefined {
  return (Object.keys(sections) as Section[]).find(
    (key) => sections[key] === "/" + slug,
  );
}
