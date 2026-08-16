// AI 生成の「参考資料」として受け付けるファイル形式の唯一の定義。
// サーバ側の取り出し処理（app/api/ai/extract）とファイル選択ダイアログの accept が
// ここを共有するので、形式を増やすときはこの 3 つの配列だけを直せばよい。
//
// 画面に出す説明文では個々の形式を列挙しない（列挙すると「この 3 種類だけ」と読まれ、
// 形式を足すたびに文言の直し漏れが起きる）。

// Workers AI の toMarkdown に渡して本文を取り出す形式。
// 画像は toMarkdown が物体検出・要約に AI モデルを使い Neuron を消費するため含めない
// （無料枠は生成そのものに使う）。
export const TO_MARKDOWN_EXT = [
  ".pdf",
  ".docx", ".doc",
  ".xlsx", ".xls",
  ".odt", ".ods",
  ".csv", ".html", ".htm", ".xml", ".numbers",
];

// toMarkdown が .pptx に非対応なので、自前で本文を取り出す形式（lib/ai/pptx.ts）。
export const PPTX_EXT = ".pptx";

// そのままテキストとして読める形式。
export const TEXT_EXT = [".txt", ".md", ".json"];

// <input type="file" accept> に渡す文字列。
export const REFERENCE_ACCEPT = [PPTX_EXT, ...TO_MARKDOWN_EXT, ...TEXT_EXT].join(",");
