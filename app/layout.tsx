import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const geistSans = Geist({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Recoup",
  description: "Paying rent is automated. Checking it should be too.",
};

// DEMO DATA banner shows unless DATA_SOURCE is live/upload.
const demo = process.env.DATA_SOURCE !== "live" && process.env.DATA_SOURCE !== "upload";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <TooltipProvider>
          <Suspense fallback={null}>
            <AppShell demo={demo}>{children}</AppShell>
          </Suspense>
          <Toaster />
        </TooltipProvider>
      </body>
    </html>
  );
}
