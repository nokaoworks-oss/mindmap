// ログイン後の遷移先(next)を内部パスのみに制限する（オープンリダイレクト防止）。
// "//" や "/\\" で始まる protocol-relative URL、外部URLは拒否して既定へ。
export function safeNextPath(next: string | null | undefined): string {
  if (!next) return "/dashboard";
  if (!next.startsWith("/")) return "/dashboard";
  if (next.startsWith("//") || next.startsWith("/\\")) return "/dashboard";
  return next;
}
