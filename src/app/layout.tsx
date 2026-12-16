import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { ViewModeProvider } from "@/components/ViewModeContext";
import { PageHeaderProvider } from "@/components/PageHeaderContext";
import { AppShell } from "@/components/AppShell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

export const metadata: Metadata = {
  title: "RosterOps — Smart Roster Management System",
  description:
    "Plan monthly D2C operations rosters, track brand coverage, preview leave impact and manage backups.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakarta.variable} h-full antialiased`}
    >
      <body className="min-h-full text-[var(--text-primary)]">
        <ViewModeProvider>
          <PageHeaderProvider>
            <AppShell>{children}</AppShell>
          </PageHeaderProvider>
        </ViewModeProvider>
      </body>
    </html>
  );
}
