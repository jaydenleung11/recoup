import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

export const metadata: Metadata = {
  title: "Recoup — Your rent, double-checked",
  description: "Paying rent is automated. Checking it should be too.",
};

// DEMO DATA banner shows unless DATA_SOURCE is live/upload.
const demo = process.env.DATA_SOURCE !== "live" && process.env.DATA_SOURCE !== "upload";

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html data-scroll-behavior="smooth" lang="en" className="dark h-full antialiased">
      <body className="flex min-h-full flex-col">
        <TooltipProvider>
          <Suspense fallback={null}>
            <AppShell demo={demo}>{children}</AppShell>
          </Suspense>
          <Toaster theme="dark" />
        </TooltipProvider>
      </body>
    </html>
  );
}
