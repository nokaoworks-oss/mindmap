// Cloudflare Workers 向け OpenNext 設定（最小構成）。
// キャッシュ永続化(R2/KV)が必要になったら incrementalCache 等をここに追加する。
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
