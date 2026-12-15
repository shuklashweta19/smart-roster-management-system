import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ViewModeProvider } from "@/components/ViewModeContext";
import { PageHeaderProvider } from "@/components/PageHeaderContext";
import { AppShell } from "@/components/AppShell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RosterOps — Simple Team & Schedule Planner",
  description:
    "Plan shifts, track brand coverage, manage tasks and log daily attendance in plain English.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-[var(--bg-page)] text-[var(--text-primary)]">
        <ViewModeProvider>
          <PageHeaderProvider>
            <AppShell>{children}</AppShell>
          </PageHeaderProvider>
        </ViewModeProvider>
      </body>
    </html>
  );
}
