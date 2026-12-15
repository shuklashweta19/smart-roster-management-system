import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { ViewModeProvider } from "@/components/ViewModeContext";
import { AppShell } from "@/components/AppShell";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RosterOps — Smart Workforce & Roster Operations",
  description:
    "Workforce operations platform for D2C teams: deterministic monthly roster planning, task tracking, bandwidth allocation, and attendance.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-[#111111] text-[#111827]">
        <ViewModeProvider>
          <AppShell>{children}</AppShell>
        </ViewModeProvider>
      </body>
    </html>
  );
}
