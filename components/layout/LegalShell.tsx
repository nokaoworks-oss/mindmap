import Link from "next/link";

// Shared chrome for /legal/* pages and other static informational pages.
export default function LegalShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl p-8">
      <Link href="/" className="text-sm text-blue-600 hover:underline">← トップに戻る</Link>
      <h1 className="mt-4 mb-6 text-2xl font-bold">{title}</h1>
      <article className="prose prose-sm max-w-none space-y-3 text-gray-700 leading-relaxed">
        {children}
      </article>
      <footer className="mt-12 border-t border-gray-200 pt-4 text-xs text-gray-400">
        <nav className="flex flex-wrap gap-4">
          <Link href="/legal/terms" className="hover:underline">利用規約</Link>
          <Link href="/legal/privacy" className="hover:underline">プライバシーポリシー</Link>
          <Link href="/legal/security" className="hover:underline">セキュリティ</Link>
          <Link href="/legal/tokushou" className="hover:underline">特定商取引法に基づく表記</Link>
        </nav>
      </footer>
    </div>
  );
}
