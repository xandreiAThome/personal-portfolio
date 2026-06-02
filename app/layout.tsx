import type React from "react";
import type { Metadata } from "next";
import { Inter, Fira_Code } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { LenisProvider } from "@/components/atoms/lenis-provider";
import "./globals.css";

const _inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const _firaCode = Fira_Code({ subsets: ["latin"], variable: "--font-mono" });

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://xandreiat.homes",
  ),
  title: {
    default: "Ellexandrei Esponilla | Cosmic Portfolio",
    template: "%s | Ellexandrei Esponilla",
  },
  description:
    "Explore my projects and journey through the cosmos of web development. Frontend Domain Lead at La Salle Computer Society and Computer Science student at De La Salle University.",
  keywords: [
    "Ellexandrei Esponilla",
    "Esponilla",
    "Portfolio",
    "Fullstack Developer",
    "Frontend Domain Lead",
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
      "Explore my projects and journey through the cosmos of web development. Frontend Domain Lead at La Salle Computer Society and Computer Science student at De La Salle University.",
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
      "Explore my projects and journey through the cosmos of web development. Frontend Domain Lead at La Salle Computer Society and Computer Science student at De La Salle University.",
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
    <html lang="en">
      <body
        className={`${_inter.variable} ${_firaCode.variable} font-sans antialiased overflow-x-hidden w-full`}
      >
        <LenisProvider>{children}</LenisProvider>
        <Analytics />
      </body>
    </html>
  );
}
