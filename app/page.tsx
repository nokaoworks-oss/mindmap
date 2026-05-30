import Link from "next/link";

export default function Home() {
  return (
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
  );
}
