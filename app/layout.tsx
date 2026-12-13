import type React from "react";
import type { Metadata, Viewport } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { LenisProvider } from "@/shared/lib/lenis-provider";
import { cn } from "@/shared/lib/utils";
import { BACKGROUND_HEX } from "@/features/site/lib/theme";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from "@/features/site/lib/site";
import "./globals.css";

// Body text and labels.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
// Headings.
const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  keywords: [
    "Ellexandrei Esponilla",
    "Esponilla",
    "Portfolio",
    "Fullstack Developer",
    "Software Quality Assurance",
    "La Salle Computer Society",
    "DLSU",
    "De La Salle University",
    "React Developer",
    "Next.js Developer",
    "Software Engineer",
    "Cosmic Portfolio",
  ],
  authors: [
    { name: "Ellexandrei Esponilla", url: "https://github.com/xandreiAThome" },
  ],
  creator: "Ellexandrei Esponilla",
  publisher: "Ellexandrei Esponilla",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: "Ellexandrei Esponilla Portfolio",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: SITE_TITLE,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/opengraph-image"],
  },
  alternates: {
    canonical: "/",
  },
};

// Mobile browsers color the address bar with it, and Discord colors the link preview.
export const viewport: Viewport = {
  themeColor: BACKGROUND_HEX,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={cn(inter.variable, instrumentSerif.variable)}
    >
      <body className="font-sans antialiased overflow-x-hidden w-full">
        <LenisProvider>{children}</LenisProvider>
        <Analytics />
      </body>
    </html>
  );
}
