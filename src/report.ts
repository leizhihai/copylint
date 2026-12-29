import type { LintResult } from "./types.js";

const CAT: Record<string, string> = {
  "ad-law": "广告法",
  medical: "医疗健康",
  finance: "金融",
  traffic: "导流",
  other: "其他",
};
const EV: Record<string, string> = {
  "zero-width": "零宽注入",
  separated: "拆字夹符号",
  variant: "繁简变体",
  homophone: "谐音替换",
};

function esc(s: string): string {
  return s
    .replace(/&/g, String.fromCharCode(38)+String.fromCharCode(102,109,112,59))
    .replace(/</g, String.fromCharCode(60)+String.fromCharCode(108,116,59))
    .replace(/>/g, String.fromCharCode(62)+String.fromCharCode(103,116,59))
    .replace(/"/g, String.fromCharCode(34,113,117,111,116,59));
}

/** 单页 HTML 报告：双击即可查看/分享给同事 */
export function renderHtml(results: Array<{ name: string; result: LintResult }>): string {
  const totalErr = results.reduce((n, r) => n + r.result.findings.filter((f) => f.severity === "error").length, 0);
  const totalWarn = results.reduce((n, r) => n + r.result.findings.filter((f) => f.severity === "warning").length, 0);
  const generated = new Date().toLocaleString("zh-CN");

  const rows = results
    .flatMap(({ name, result }) =>
      result.findings.map((f) => {
        const badges = f.evasion.map((e) => `<span class="ev">${EV[e] ?? e}</span>`).join("");
        return `<tr class="${f.severity}">
  <td><span class="sev ${f.severity}">${f.severity === "error" ? "错误" : "警告"}</span></td>
  <td class="mono">${esc(name)}<div class="pos">${f.start}:${f.end}</div></td>
  <td><div class="excerpt">${esc(f.excerpt)}</div>${badges}</td>
  <td><div class="law">${esc(f.law)}</div><div class="why">${esc(f.why)}</div><div class="sug">💡 ${esc(f.suggest)}</div></td>
</tr>`;
      }),
    )
    .join("\n");

  const zeroWidthTotal = results.reduce((n, r) => n + r.result.zeroWidthCount, 0);

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>copylint 合规报告</title>
<style>
  :root { --err:#dc2626; --warn:#d97706; --ink:#1f2937; --line:#e5e7eb; }
  * { box-sizing:border-box; }
  body { margin:0; font:15px/1.7 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif; color:var(--ink); background:#f8fafc; }
  .wrap { max-width:1080px; margin:0 auto; padding:32px 20px 64px; }
  h1 { font-size:22px; margin:0 0 4px; }
  .meta { color:#6b7280; font-size:13px; margin-bottom:20px; }
  .cards { display:flex; gap:12px; flex-wrap:wrap; margin-bottom:24px; }
  .card { background:#fff; border:1px solid var(--line); border-radius:10px; padding:14px 20px; min-width:120px; }
  .card b { display:block; font-size:26px; }
  .card.err b { color:var(--err); } .card.warn b { color:var(--warn); }
  table { width:100%; border-collapse:collapse; background:#fff; border:1px solid var(--line); border-radius:10px; overflow:hidden; }
  th, td { text-align:left; padding:10px 12px; border-bottom:1px solid var(--line); vertical-align:top; font-size:13.5px; }
  th { background:#f1f5f9; font-size:12.5px; }
  tr:last-child td { border-bottom:none; }
  tr.error { background:#fef2f2; }
  .sev { font-size:12px; padding:2px 8px; border-radius:999px; white-space:nowrap; }
  .sev.error { background:var(--err); color:#fff; } .sev.warn { background:var(--warn); color:#fff; }
  .mono { font-family:ui-monospace,Consolas,monospace; font-size:12.5px; color:#6b7280; }
  .pos { color:#9ca3af; }
  .excerpt { font-size:14px; }
  .excerpt b { color:var(--err); }
  .ev { display:inline-block; background:#fff7ed; border:1px solid #fdba74; color:#c2410c; font-size:11px; padding:1px 6px; border-radius:999px; margin-top:4px; }
  .law { color:#374151; font-size:12.5px; }
  .why { color:#6b7280; font-size:12.5px; }
  .sug { color:#0369a1; font-size:12.5px; margin-top:3px; }
  .empty { text-align:center; color:#059669; padding:40px !important; font-size:16px; }
  footer { color:#9ca3af; font-size:12px; margin-top:24px; }
</style>
</head>
<body>
<div class="wrap">
  <h1>📋 copylint 文案合规报告</h1>
  <div class="meta">生成于 ${generated} · 规则含广告法 / 医疗健康 / 金融收益 / 私域导流 + 反规避检测</div>
  <div class="cards">
    <div class="card err"><b>${totalErr}</b>错误</div>
    <div class="card warn"><b>${totalWarn}</b>警告</div>
    <div class="card"><b>${zeroWidthTotal}</b>零宽字符</div>
    <div class="card"><b>${results.length}</b>受检文本</div>
  </div>
  ${
    rows
      ? `<table><thead><tr><th>级别</th><th>文件/位置</th><th>命中与规避手段</th><th>依据 · 解释 · 改写建议</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<table><tbody><tr><td class="empty">✅ 所有文本通过检查，未发现风险表述</td></tr></tbody></table>`
  }
  <footer>copylint · 仅供合规辅助，最终以法务与平台审核为准 · 报告可离线打开与分享</footer>
</div>
</body>
</html>`;
}
