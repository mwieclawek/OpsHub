import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { getWorkspaceConfig } from "@/lib/workspace";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";

const inter = Inter({ subsets: ["latin", "latin-ext"] });

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const config = await getWorkspaceConfig();
  return {
    title: {
      default: `${config.venueName} — Ops Hub`,
      template: `%s | ${config.venueName}`,
    },
    description: `System operacyjny i lekki CRM dla ${config.venueName}`,
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: config.venueName,
    },
    icons: {
      icon: "/icons/icon-192.png",
      apple: "/icons/apple-touch-icon.png",
    },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const config = await getWorkspaceConfig();
  return {
    themeColor: config.accentColorHex || "#0f172a",
    width: "device-width",
    initialScale: 1,
    maximumScale: 1,
    viewportFit: "cover",
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const config = await getWorkspaceConfig();

  return (
    <html
      lang="pl"
      style={{ "--accent-brand": config.accentColorHex || "#0f172a" } as React.CSSProperties}
    >
      <body className={inter.className}>
        <ServiceWorkerRegister />
        {children}
      </body>
    </html>
  );
}
