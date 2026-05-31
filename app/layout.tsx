import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mindmap — アイデアを整理するマインドマップツール",
  description: "ブラウザだけで使える、シンプルで美しいマインドマップ作成ツール。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-screen overflow-hidden antialiased`}
    >
      {/* Lock html + body to exactly the viewport (h-screen = 100vh) with overflow-hidden
          on both so nothing can push the body taller and create a white strip at the
          bottom or sides. `h-full` could resolve unreliably depending on browser when
          the html element doesn't have a fully cascaded height. */}
      <body className="h-screen overflow-hidden">{children}</body>
    </html>
  );
}
