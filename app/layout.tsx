import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DepsMind — 業務を構造化するツール",
  description:
    "事実をいくら集めても、つながりが見えなければ理解にはなりません。思考を構造化することで、自分と相手との理解の違いに気づき、全体像が掴めます。業務ヒアリングの整理から要件定義、引き継ぎ資料まで。ブラウザだけで、インストール不要。",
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
