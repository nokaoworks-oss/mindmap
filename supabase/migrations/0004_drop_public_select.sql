-- Fix: 「anyone can read shared maps」RLSポリシーが public_token 付きの全行を
-- 認証済みユーザーから読めてしまい、他人の公開マップがダッシュボードに出る漏洩。
-- 公開閲覧は API 側 (/api/public/[token]) で service_role + token 検証して行うため、
-- このポリシーは不要。drop して owner 限定に戻す。

drop policy if exists "anyone can read shared maps" on public.mindmaps;
