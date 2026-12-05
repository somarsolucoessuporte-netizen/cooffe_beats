import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "Cardápio · Coffee & Beats",
  description: "Veja o cardápio da Coffee & Beats.",
  manifest: undefined,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#3B2415",
};

export default function MenuLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
