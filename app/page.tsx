import Link from "next/link";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <main className="flex flex-1 flex-col items-center justify-center gap-6 p-8 text-center">
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          アイデアを、マインドマップに。
        </h1>
        <p className="max-w-xl text-lg text-gray-500">
          思考を素早く整理し、美しく仕上げる。ブラウザだけで使えるマインドマップツール。
        </p>
        <Link
          href="/editor"
          className="rounded-full bg-blue-600 px-6 py-3 font-medium text-white transition hover:bg-blue-700"
        >
          無料で作りはじめる
        </Link>
      </main>
      <footer className="border-t border-gray-200 p-4 text-center text-xs text-gray-400">
        <nav className="flex flex-wrap justify-center gap-4">
          <Link href="/pricing" className="hover:underline">料金</Link>
          <Link href="/legal/terms" className="hover:underline">利用規約</Link>
          <Link href="/legal/privacy" className="hover:underline">プライバシー</Link>
          <Link href="/legal/tokushou" className="hover:underline">特定商取引法に基づく表記</Link>
        </nav>
      </footer>
    </div>
  );
}
