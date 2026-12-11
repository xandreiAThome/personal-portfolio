import type React from "react";
import type { Metadata } from "next";
import { Inter, Instrument_Serif } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { LenisProvider } from "@/components/atoms/lenis-provider";
import { cn } from "@/lib/utils";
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
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://xandreiat.homes",
  ),
  title: {
    default: "Ellexandrei Esponilla | Cosmic Portfolio",
    template: "%s | Ellexandrei Esponilla",
  },
  description:
    "Projects and astrophotos by Ellexandrei Esponilla, a computer science student at De La Salle University and a software quality assurance intern at Diwa Learning Systems.",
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
    url: process.env.NEXT_PUBLIC_APP_URL || "https://xandreiat.homes",
    title: "Ellexandrei Esponilla | Cosmic Portfolio",
    description:
      "Projects and astrophotos by Ellexandrei Esponilla, a computer science student at De La Salle University and a software quality assurance intern at Diwa Learning Systems.",
    siteName: "Ellexandrei Esponilla Portfolio",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "Ellexandrei Esponilla | Cosmic Portfolio",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Ellexandrei Esponilla | Cosmic Portfolio",
    description:
      "Projects and astrophotos by Ellexandrei Esponilla, a computer science student at De La Salle University and a software quality assurance intern at Diwa Learning Systems.",
    creator: "@xandreiAThome",
    images: ["/opengraph-image"],
  },
  alternates: {
    canonical: "/",
  },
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
