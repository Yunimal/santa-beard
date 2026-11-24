import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const gaegu = localFont({
  src: "../public/fonts/Gaegu-Regular.woff2",
  variable: "--font-letter",
  display: "block",
  preload: true,
  adjustFontFallback: false,
  declarations: [
    { prop: "ascent-override",   value: "95%" },
    { prop: "descent-override",  value: "25%" },
    { prop: "line-gap-override", value: "0%"  },
  ],
});

export const metadata: Metadata = {
  title: "산타 수염 뽑기",
  description: "올해 산타는 수염이 뽑히면 소원을 들어줍니다",
  openGraph: {
    title: "산타 수염 뽑기",
    description: "올해 산타는 수염이 뽑히면 소원을 들어줍니다",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${gaegu.variable} h-full antialiased`}
    >
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.css"
        />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
