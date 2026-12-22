import "@fontsource-variable/inter";
import "./styles.css";
export const metadata = {
  icons: { icon: "/orbit.svg" },
  title: "Orbit · Job search workspace",
  description:
    "Discover roles, prepare applications and track your job search.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
