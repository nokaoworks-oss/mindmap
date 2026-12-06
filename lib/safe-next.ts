// ログイン後の遷移先(next)を内部パスのみに制限する（オープンリダイレクト防止）。
//
// 文字列の先頭を見るだけでは足りない。URL の仕様では解釈時にタブと改行が
// 取り除かれるので、`/<TAB>/evil.example` は `//evil.example` になり、
// Next の router が外部 URL と判定して外のサイトへ遷移する
// （ログイン直後に偽の再ログイン画面へ送られる）。
// そのため **解釈した結果の origin が自分と同じか** で判定する。
const BASE = "https://internal.invalid";

export function safeNextPath(next: string | null | undefined): string {
  if (!next) return "/dashboard";
  if (!next.startsWith("/")) return "/dashboard";
  try {
    const u = new URL(next, BASE);
    if (u.origin !== BASE) return "/dashboard";
    return u.pathname + u.search + u.hash;
  } catch {
    return "/dashboard";
  }
}
