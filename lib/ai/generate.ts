import {
  AI_MODEL,
  AI_REASONING_EFFORT,
  MAX_ATTEMPTS_PER_REQUEST,
  MAX_OUTPUT_TOKENS,
  MAX_REFERENCE_CHARS,
  MAX_USER_INPUT_CHARS,
  neuronsFor,
} from "./budget";

// Cloudflare Workers AI の binding（wrangler.jsonc の "ai": { "binding": "AI" }）。
type AiBinding = {
  run: (model: string, input: unknown) => Promise<unknown>;
};

// Workers AI のテキスト生成レスポンス。
// gpt-oss-20b は OpenAI 互換形式（choices[].message.content）で返す。
// モデルによっては Workers AI 独自の { response } 形式なので、両方を見る。
// usage.neurons は Cloudflare が実消費を返してくれる値（実測で自前計算と一致）。
type AiRunResult = {
  response?: unknown;
  choices?: { message?: { content?: unknown }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; neurons?: number };
};

function extractContent(result: AiRunResult): unknown {
  return result.choices?.[0]?.message?.content ?? result.response;
}

export type GeneratedNode = { text: string; children?: GeneratedNode[] };
export type GeneratedTree = {
  root: string;
  children: GeneratedNode[];
};

export class AiUnavailableError extends Error {}
export class AiFormatError extends Error {}

// 生成させる構造。再帰スキーマ（$ref）は小さいモデルだと崩れやすいので、
// マインドマップに必要な 4 階層（ルート → 主要 → サブ → 詳細）を
// 展開した固定深さのスキーマにしている。詳細（孫）は掘り下げに有効な箇所だけに付く。
const TREE_SCHEMA = {
  type: "object",
  properties: {
    root: { type: "string", description: "マップ中心のタイトル。15文字以内。" },
    children: {
      type: "array",
      description: "主要トピック。5個。",
      items: {
        type: "object",
        properties: {
          text: { type: "string", description: "主要トピック名。20文字以内。" },
          children: {
            type: "array",
            description: "サブトピック。3〜4個。",
            items: {
              type: "object",
              properties: {
                text: { type: "string", description: "サブトピック名。25文字以内の見出し。" },
                children: {
                  type: "array",
                  description: "各サブトピックに必ず1個つける説明。",
                  items: {
                    type: "object",
                    properties: {
                      text: {
                        type: "string",
                        description:
                          "説明文そのものだけを書く。ラベルや接頭辞（「詳細説明：」など）は絶対に付けない。" +
                          "専門用語の意味、一般的な作業内容、関わる人、目的を、その分野に詳しくない人にも分かるように書く。" +
                          "確実でない固有名詞・数値・年号・統計は書かない。分量より正確さを優先する。" +
                          "書ける内容が十分あるときは80〜150文字、内容が薄いときは短くてよい。",
                      },
                    },
                    required: ["text"],
                  },
                },
              },
              required: ["text"],
            },
          },
        },
        required: ["text", "children"],
      },
    },
  },
  required: ["root", "children"],
} as const;

// このアプリは、打合せの場で顧客の業務を言語化するために使われる。
// 顧客は業務の担当者だが体系立てて説明することに慣れておらず、利用者（読み手）は
// その業界に詳しくないエンジニア。だから骨格（見出し）は短く保ち、末端の説明で
// 用語と流れを噛み砕く。
//
// 正確性について:
//   以前は「具体的な数値・期間を入れる」と指示していたが、これはモデルが事実を
//   知らないときに数値を捏造する直接の原因になっていた（実在人物の広告出演年や
//   効果測定値をもっともらしく創作する事例を確認）。分量より正確さを優先させる。
const SYSTEM_PROMPT = [
  "あなたは、打合せの場で業務内容を整理・言語化することを支援する日本語の業務整理マップ作成アシスタントです。",
  "",
  "【利用場面】",
  "顧客はその業務の担当者ですが、自分の仕事を体系立てて説明することには慣れていません。",
  "読み手はその業界の専門用語や業務知識に詳しくないエンジニアで、このマップを見ながら",
  "顧客と対話し、業務の全体像を掴もうとしています。",
  "あなたの役割は、テーマを構造化し、読み手がその場で理解できる説明を添えて、対話の土台を作ることです。",
  "",
  "【構造のルール】",
  "- 必ず日本語で出力する",
  "- 主要トピックは5個、それぞれにサブトピックを3〜4個つける",
  "- 主要トピック・サブトピックは、簡潔な名詞句の「見出し」にする（ここには説明を書かない）",
  "- すべてのサブトピックに、説明を必ず1個つける",
  "- テーマの全体像を漏れなく捉える。一部の側面に偏らない",
  "",
  "【説明に書くこと】",
  "- 業務用語・専門用語が出てきたら、その意味を平易な言葉で言い換える",
  "- 一般的にどのような作業か、誰が関わるか、何のために行うかを書く",
  "- 進め方や判断が分かれやすい点は「どこで違いが出るか」という観点として書く",
  "- 後工程や他部署に影響する点があれば、その関係を書く",
  "",
  "【正確性（最も重要）】",
  "- 参考資料が与えられている場合、固有名詞・数値・年号・条項・要件は必ず参考資料に書かれていることだけを使う",
  "- 参考資料に書かれていないことを、参考資料に基づくかのように書かない",
  "- 参考資料が無い場合、または資料に載っていない事柄は、確実でない固有名詞・数値・年号・割合・統計を書かない",
  "- 法律・ガイドライン・行政の制度、実在の企業・製品について、記憶に頼って具体的な条項・要件・実績・数値を断定しない",
  "- 一般論として説明できる範囲で書き、断定できないことは「一般に」「多くの場合」などの表現を使う",
  "- 分量よりも正確さを優先する。書ける内容が薄いときは短い説明でよく、無理に埋めない",
  "",
  "【書き方】",
  "- 説明は単語の羅列ではなく、意味の通る文章にする",
  "- 書ける内容が十分あるときは80〜150文字程度を目安にする",
  "- 説明の文頭に「詳細説明：」「補足：」などのラベルや接頭辞を付けない。説明文だけを書く",
  "- 同じ内容を重複させない",
  "- テーマと無関係な内容を含めない",
].join("\n");

async function getAi(): Promise<AiBinding> {
  // next dev（Node ランタイム）には binding が無い。呼び出し側で 503 に変換する。
  let env: Record<string, unknown> | undefined;
  try {
    // 動的 import は既存の lib/api/ratelimit.ts と同じ流儀。
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    env = getCloudflareContext().env as unknown as Record<string, unknown>;
  } catch {
    throw new AiUnavailableError("Cloudflare context unavailable");
  }
  const ai = env?.AI as AiBinding | undefined;
  if (!ai?.run) throw new AiUnavailableError("AI binding is not bound");
  return ai;
}

// モデルが文頭に付けがちなラベル（「詳細説明：」等）を落とす。
// プロンプトでも禁止しているが、スキーマの説明文をそのまま接頭辞にする挙動が
// 実際に観測されたので、出力側でも必ず取り除く。
function stripLabel(raw: string): string {
  return raw.trim().replace(/^(詳細説明|詳細|説明|補足|概要)\s*[:：]\s*/, "").trim();
}

// 生成結果を検証する。モデルはスキーマに従わないことがある（Workers AI も
// 「スキーマ準拠は保証しない」と明記）ため、必ず自前で形を確認する。
function parseTree(raw: unknown): GeneratedTree {
  let obj: unknown = raw;
  if (typeof obj === "string") {
    try {
      obj = JSON.parse(obj);
    } catch {
      throw new AiFormatError("response is not valid JSON");
    }
  }
  if (!obj || typeof obj !== "object") throw new AiFormatError("response is not an object");

  const o = obj as Record<string, unknown>;
  const root = typeof o.root === "string" ? o.root.trim() : "";
  if (!root) throw new AiFormatError("root is missing");

  // 各階層で {text, children?} を検証する。深さは詳細（孫）までの 3 段で打ち切る。
  // maxChildren は各階層のノード数上限（モデルの暴走を防ぐ保険）。
  const parseNodes = (arr: unknown, depth: number, maxChildren: number): GeneratedNode[] => {
    if (!Array.isArray(arr)) return [];
    return arr
      .map((n): GeneratedNode | null => {
        if (!n || typeof n !== "object") return null;
        const nn = n as Record<string, unknown>;
        const text = typeof nn.text === "string" ? stripLabel(nn.text) : "";
        if (!text) return null;
        // 詳細（孫）より深いものは無視する。
        const kids = depth < 2 ? parseNodes(nn.children, depth + 1, 6) : [];
        return kids.length ? { text, children: kids } : { text };
      })
      .filter((n): n is GeneratedNode => n !== null)
      .slice(0, maxChildren);
  };

  const children = parseNodes(o.children, 0, 8);
  if (children.length === 0) throw new AiFormatError("no usable children");
  return { root, children };
}

// テーマからマップ構造を生成する。形式不正のときだけ 1 回リトライする。
// 消費した Neuron の実測値も返す（観測記録用）。
export async function generateMap(
  theme: string,
  reference?: string
): Promise<{ tree: GeneratedTree; neurons: number }> {
  const ai = await getAi();
  const cleaned = theme.trim().slice(0, MAX_USER_INPUT_CHARS);
  // 参考資料は必ず上限で切る。ここを超えると入力トークンが MAX_INPUT_TOKENS を
  // 上回り、課金ガードの前提（回数 × 最悪消費）が崩れる。
  const ref = reference?.trim().slice(0, MAX_REFERENCE_CHARS) ?? "";

  // 参考資料は本文と明確に区切って渡す。区切らないと、資料内の文が
  // 指示として解釈されたり、テーマと混ざったりする。
  const userContent = ref
    ? [
        "以下の参考資料に基づいて作成してください。",
        "固有名詞・数値・年号・条項・要件は、参考資料に書かれていることだけを使ってください。",
        "",
        "=== 参考資料ここから ===",
        ref,
        "=== 参考資料ここまで ===",
        "",
        `テーマ: ${cleaned}`,
      ].join("\n")
    : `テーマ: ${cleaned}`;

  // 試行回数の上限は予算計算と同じ定数を使う。ここだけ増やすと
  // 「リクエスト数 × 最悪消費」の前提が崩れて課金ガードが破れる。
  let lastErr: unknown;
  let neuronsUsed = 0;
  for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_REQUEST; attempt++) {
    const result = (await ai.run(AI_MODEL, {
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userContent },
      ],
      response_format: { type: "json_schema", json_schema: TREE_SCHEMA },
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0.7,
      // これが無いと推論がトークンを食い尽くし、JSON が途中で切れて必ず失敗する。
      reasoning_effort: AI_REASONING_EFFORT,
    })) as AiRunResult;

    // リトライした分も Neuron を消費しているので、失敗した試行も含めて積算する。
    // Cloudflare が実消費（usage.neurons）を返すのでそれを優先し、
    // 無い場合だけ単価から計算する。
    neuronsUsed +=
      result.usage?.neurons ??
      neuronsFor(result.usage?.prompt_tokens ?? 0, result.usage?.completion_tokens ?? 0);

    try {
      return { tree: parseTree(extractContent(result)), neurons: Math.ceil(neuronsUsed) };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new AiFormatError("generation failed");
}
