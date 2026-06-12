-- Security fix（必須）: プラン制限（マップ数上限・共有Pro限定・履歴Pro限定）が
-- PostgREST 直叩きで回避できる穴を塞ぐ。
--
-- 背景:
--   API ルートは 402/403 で制限を返すが、認証ユーザーが anon キー + 自分の JWT で
--   PostgREST を直接叩くと RLS（所有者一致）だけが適用され、
--     - mindmaps への直接 INSERT     → マップ数上限の回避
--     - public_token の直接 UPDATE   → 共有機能（Pro限定）の回避
--     - mindmap_versions への直接 INSERT → 履歴機能（Pro限定）の回避
--   が可能だった（他人のデータには触れない＝課金回避のみ）。
--
-- 対策（0005 と同じ列レベル権限のパターン）:
--   - mindmaps の INSERT を禁止し、作成は API（service_role）経由のみに一本化
--   - mindmaps の UPDATE を編集系の列（title/doc/thumbnail_url/tags/updated_at）に限定。
--     public_token / public_can_edit の書き込みは共有 API（service_role）のみ
--   - mindmap_versions の INSERT を禁止し、スナップショット作成は API（service_role）のみ
--   service_role は revoke の対象外。SELECT / DELETE は引き続き RLS（所有者限定）で許可。

revoke insert, update on public.mindmaps from anon, authenticated;
grant update (title, doc, thumbnail_url, tags, updated_at) on public.mindmaps to authenticated;

revoke insert on public.mindmap_versions from anon, authenticated;
