// Cloudflare Workers AI の無料枠を絶対に超えないための予算計算。
//
// Workers AI の無料枠は 10,000 Neurons/日（Free/Paid 両プラン共通、00:00 UTC リセット）。
// Workers Free プランでは超過が拒否されるが、Paid プランでは $0.011/1,000 Neurons で
// 従量課金される。Cloudflare 側に Workers AI 用のハード上限機能は無い
// （AI Gateway の Spend Limits は "best-effort estimation" で保証にならない）ため、
// 課金を確実に防げるのはアプリ側のこのガードだけ。
//
// 方式:
//   生成 1 回の Neuron 消費には上限がある（入力・出力ともトークン数を固定上限で縛るため）。
//   よって「1日の許可リクエスト数 × 1回の最悪消費 < 予算」を算数で保証できる。
//   実測 Neuron ではなくリクエスト数でゲートするので、計測誤差や遅延で枠を超えることがない。

// 生成に使うモデルと、その Neuron 単価（100万トークンあたり）。
// 単価は https://developers.cloudflare.com/workers-ai/platform/pricing/ の値。
// モデルを変えるときはここだけ直せば、下の予算計算が自動で追随する。
//
// 選定理由（候補4モデルを実機比較した結果）:
//   gemma-4-26b / glm-4.7-flash は推論モデルで、reasoning に 2,800 文字以上を費やし
//   40〜51 Neurons・20〜31 秒かかった（gemma は max_tokens 1200 では JSON が途中で切れた）。
//   gpt-oss-20b は reasoning_effort:"low" で推論を 50〜64 文字に抑えられ、
//   14〜19 Neurons・3〜7 秒で安定して有効な JSON を返す（5/5 成功）。
//   日本語も簡潔な名詞句になり、ノード幅が広がりすぎない点でマップ用途に最も適する。
export const AI_MODEL = "@cf/openai/gpt-oss-20b";
const NEURONS_PER_M_INPUT = 18182;
const NEURONS_PER_M_OUTPUT = 27273;

// 推論の強度。"medium" は "low" より内容を深掘りし、数値や具体策を含む詳細（孫項目）を
// 生成できる。"high" にすると 20 秒超・ノード数が膨れて切り捨てが起きるため medium が上限。
// なお "low" 相当に戻すと孫項目はほぼ生成されなくなる。
export const AI_REASONING_EFFORT = "medium";

// 1 リクエストのトークン上限。これが Neuron 消費の上限を作る＝ガードの前提。
// プロンプトを組み立てる側は、この値を超える入力を作ってはいけない。
//
// 出力上限の根拠:
//   説明を全サブトピック（15〜20個）に必ず1個つけ、内容があるものは 80〜150 文字にする。
//   短い詳細・一部のみだった頃の実測は出力 1001〜1927 トークン（うち推論が約 700〜900）。
//   説明 18 個 × 平均 90 文字 ≒ 1,600 トークンに、見出しと JSON 構造・推論分を加えて概算 3,000。
//   切り捨て防止に余裕を取って 4000 とする。
//   （finish_reason:"length" になると JSON が壊れて必ず失敗するので、ここはケチらない）
// 入力上限の根拠（日本語は 1 文字 ≒ 1 トークン強。安全側に 1.3 倍で見積る）:
//   システムプロンプト 約1,000 文字 ≒ 1,300 トークン
//   ＋ テーマ 最大 400 文字 ≒ 520 トークン
//   ＋ 参考資料 最大 3,000 文字 ≒ 3,900 トークン
//   = 約 5,720。余裕を見て 5,900 とする。
//   プロンプトを増やすときは scratchpad/promptsize.mjs 相当の見積りで、ここを必ず更新すること
//   （実入力がこの値を超えると「回数 × 最悪消費」の前提が崩れてガードが甘くなる）。
export const MAX_OUTPUT_TOKENS = 4000;
export const MAX_INPUT_TOKENS = 5900;

// ユーザー入力（テーマ文）の文字数上限。
export const MAX_USER_INPUT_CHARS = 400;

// 参考資料（法令・ガイドライン・顧客資料の本文）の文字数上限。
// 事実の正確性は「モデルの記憶」ではなくここに貼られた本文で担保する。
// 大きくするほど正確に書ける範囲が広がるが、入力トークンが増えて 1 日の生成回数が減る
// （3,000 文字で約 19 回/日、4,000 文字で約 17 回/日）。
export const MAX_REFERENCE_CHARS = 3000;

// Workers AI の 1 日あたり無料枠。
const FREE_NEURONS_PER_DAY = 10_000;

// 実際に使う上限。枠の 80% で止め、20% を安全マージンとして残す
// （他機能が Workers AI を使い始めた場合や、単価改定に対する保険）。
const USABLE_NEURONS = FREE_NEURONS_PER_DAY * 0.8;

// 形式不正時のリトライを含めた、1 リクエストあたりの推論呼び出し回数の上限。
// リトライも Neuron を消費するので、予算計算に必ず含める（ここを 1 にすると
// 「リクエスト数 × 最悪消費」が実際の消費を下回り、ガードが破れる）。
export const MAX_ATTEMPTS_PER_REQUEST = 2;

// 1 回の推論呼び出しの最悪 Neuron 消費。
const WORST_CASE_NEURONS_PER_CALL =
  (MAX_INPUT_TOKENS / 1_000_000) * NEURONS_PER_M_INPUT +
  (MAX_OUTPUT_TOKENS / 1_000_000) * NEURONS_PER_M_OUTPUT;

// 1 リクエスト（＝ユーザーの生成 1 回）の最悪 Neuron 消費。
const WORST_CASE_NEURONS_PER_REQUEST =
  WORST_CASE_NEURONS_PER_CALL * MAX_ATTEMPTS_PER_REQUEST;

// 全体の 1 日あたり許可リクエスト数（課金ガード本体）。
// 現行設定(medium, max_tokens 4000, 入力上限 5900)では 8,000 / (216.4 × 2) ≒ 18。
// 参考資料を貼らない生成は実際にはこの半分以下しか消費しないが、ガードは
// 「毎回上限まで使い、毎回リトライする」最悪ケースで見積もっている。
// これは「毎回 max_tokens を使い切り、かつ毎回リトライする」という最悪ケースの計算。
// 実測は 1 回 32〜58 Neurons（詳細を厚くしても 100 前後の見込み）なので、
// 実際に 34 回使っても 2,000〜3,400 Neurons 程度に収まる。
// 実測 Neuron は ai_daily_budget.neurons に記録しているので、
// 運用実績を見て USABLE_NEURONS の比率を上げれば安全に増やせる。
export const AI_DAILY_REQUEST_BUDGET = Math.floor(
  USABLE_NEURONS / WORST_CASE_NEURONS_PER_REQUEST
);

// 実測トークン数から Neuron 消費を求める（観測記録用）。
export function neuronsFor(inputTokens: number, outputTokens: number): number {
  return Math.ceil(
    (inputTokens / 1_000_000) * NEURONS_PER_M_INPUT +
      (outputTokens / 1_000_000) * NEURONS_PER_M_OUTPUT
  );
}
