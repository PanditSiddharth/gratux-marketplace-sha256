import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Gratux Marketplace", template: "%s | Gratux Marketplace" },
  description: "Extensions for the Gratux mobile IDE.",
  metadataBase: new URL(process.env.SITE_URL || "https://gratux.studic.in"),
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="container">
            <Link href="/" className="brand">
              Gratux<span> Marketplace</span>
            </Link>
            <div className="spacer" />
            <Link href="/api/v1/registry" className="hide-sm">Registry API</Link>
            <Link href="/admin">Admin</Link>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
