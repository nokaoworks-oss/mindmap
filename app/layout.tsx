import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DepsMind — 顧客の業務を、その場で構造にする",
  description:
    "打合せの最中に、聞いた話をそのまま図にする。認識のズレをその場で潰して、二度目のヒアリングをなくす。顧客の業務を聞き取って形にする人のための整理ツール。ブラウザだけで、インストール不要。",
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
