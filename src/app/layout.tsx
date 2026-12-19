import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ServiceWorkerRegistrar } from "@/components/sw-registrar";

export const metadata: Metadata = {
  title: "ReadyRoute — Golden-Hour Ambulance Routing",
  description:
    "Decision support for ambulance crews, dispatchers, and hospitals in Mumbai. Choose the hospital that can treat the patient now.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1D4E89",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F7FA] text-[#1F2933] font-normal">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:border focus:border-[#1D4E89] focus:bg-white focus:px-4 focus:py-2 focus:text-[16px] focus:font-semibold focus:text-[#1D4E89]"
        >
          Skip to main content
        </a>
        <ServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
