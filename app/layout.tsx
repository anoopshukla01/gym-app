import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: { default: "Gym desk", template: "%s | Gym desk" }, robots: { index: false } };
export const viewport: Viewport = { themeColor: "#16243a", width: "device-width", initialScale: 1 };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en-IN"><body>{children}</body></html>;
}
