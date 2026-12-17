import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({ variable: "--font-plex-sans", subsets: ["latin"], weight: ["400", "600", "700"], display: "swap" });
const plexMono = IBM_Plex_Mono({ variable: "--font-plex-mono", subsets: ["latin"], weight: ["400", "600"], display: "swap" });

export const metadata: Metadata = {
  title: "Rent Roll Checker (sample with made-up data)",
  description: "Sample tool that checks a rent roll for expired leases, leases ending soon, rent that doesn't match rate × area, missing deposits and units listed twice.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-US" className={`${plexSans.variable} ${plexMono.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col font-sans">
        <p className="bg-ink px-4 py-2 text-center text-sm font-semibold text-white">Sample with made-up data</p>
        <div className="flex-1">{children}</div>
        <footer className="mt-12 border-t border-line px-4 py-8 text-center text-sm text-ink-soft">
          <p className="font-semibold text-ink">Sample by Syed Hussain Saber. The building, tenants and figures are made up.</p>
          <p className="mt-1">CSV files are read in your browser and are never uploaded.</p>
        </footer>
      </body>
    </html>
  );
}
