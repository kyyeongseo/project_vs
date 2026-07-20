import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

const kkuburim = localFont({
  src: "../../public/fonts/BMKkubulimTTF.ttf",
  variable: "--font-kkuburim",
  display: "swap",
});

const hanna = localFont({
  src: "../../public/fonts/BMHANNAPro.ttf",
  variable: "--font-hanna",
  display: "swap",
});

export const metadata: Metadata = {
  title: "취향 월드컵",
  description: "친구들과 함께하는 취향 토너먼트",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko" className={`h-full ${kkuburim.variable} ${hanna.variable}`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
