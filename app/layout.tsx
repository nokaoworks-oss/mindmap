import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DepsMind — アイデアを整理するマインドマップツール",
  description: "ブラウザだけで使える、シンプルで美しいマインドマップ作成ツール。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ja"
      className="h-screen overflow-hidden antialiased"
    >
      {/* Lock html + body to exactly the viewport (h-screen = 100vh) with overflow-hidden
          on both so nothing can push the body taller and create a white strip at the
          bottom or sides. */}
      <body className="h-screen overflow-hidden">{children}</body>
    </html>
  );
}
