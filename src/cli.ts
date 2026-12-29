#!/usr/bin/env node
/**
 * copylint CLI —— 文案合规检查
 *
 * 用法:
 *   copylint <file...>            检查文件（stdin 用 -）
 *   copylint --text "文案"        直接检查字符串
 *   copylint --report out.html    额外输出 HTML 报告
 *
 * 退出码: 0=通过(仅 warning)  1=有 error 级命中  2=用法/读取错误
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { lint, hasErrors } from "./lint.js";
import { renderHtml } from "./report.js";
import type { LintResult, Finding } from "./types.js";

const CATEGORY_LABEL: Record<string, string> = {
  "ad-law": "广告法",
  medical: "医疗健康",
  finance: "金融",
  traffic: "导流",
  other: "其他",
};
const SEV_LABEL = { error: "错误", warning: "警告" } as const;
const EV_LABEL: Record<string, string> = {
  "zero-width": "零宽字符注入",
  separated: "拆字夹符号",
  variant: "繁简/全角变体",
  homophone: "谐音/形近替换",
};

interface Args {
  files: string[];
  text?: string;
  report?: string;
  json?: boolean;
  warningsAsErrors?: boolean;
  help?: boolean;
}

function parseArgs(argv: string[]): Args {
  const out: Args = { files: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--text") out.text = argv[++i];
    else if (a === "--report") out.report = argv[++i];
    else if (a === "--json") out.json = true;
    else if (a === "--strict") out.warningsAsErrors = true;
    else if (a === "-h" || a === "--help") out.help = true;
    else if (a.startsWith("-") && a !== "-") {
      console.error(`未知参数: ${a}`);
      process.exit(2);
    } else out.files.push(a);
  }
  return out;
}

const HELP = `copylint — 中文文案合规检查（广告法/医疗/金融/导流 + 反规避检测）

用法:
  copylint <file...>           检查一个或多个文件
  copylint -                   从 stdin 读取
  copylint --text "文案"       直接检查字符串
  copylint --report out.html   输出 HTML 报告
  copylint --json              JSON 输出（机器可读）
  copylint --strict            警告也视为失败（默认只有 error 导致退出码 1）

退出码: 0=通过  1=存在 error 级问题  2=用法错误`;

function color(sev: string, s: string): string {
  if (!process.stdout.isTTY) return s;
  const c = sev === "error" ? "31" : "33";
  return `\x1b[${c}m${s}\x1b[0m`;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  return Buffer.concat(chunks).toString("utf8");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.files.length && args.text === undefined)) {
    console.log(HELP);
    process.exit(args.help ? 0 : 2);
  }

  const inputs: Array<{ name: string; text: string }> = [];
  if (args.text !== undefined) inputs.push({ name: "--text", text: args.text });
  for (const f of args.files) {
    if (f === "-") inputs.push({ name: "<stdin>", text: await readStdin() });
    else {
      try {
        inputs.push({ name: f, text: fs.readFileSync(f, "utf8") });
      } catch (e) {
        console.error(`读取失败 ${f}: ${(e as Error).message}`);
        process.exit(2);
      }
    }
  }

  const results: Array<{ name: string; result: LintResult }> = inputs.map((inp) => ({
    name: inp.name,
    result: lint(inp.text),
  }));

  const totalErrors = results.reduce((n, r) => n + r.result.findings.filter((f) => f.severity === "error").length, 0);
  const totalWarnings = results.reduce((n, r) => n + r.result.findings.filter((f) => f.severity === "warning").length, 0);
  const hasEvasion = results.some((r) => r.result.evasionKinds.size > 0 || r.result.zeroWidthCount > 0);

  if (args.json) {
    console.log(
      JSON.stringify(
        results.map((r) => ({
          file: r.name,
          ...r.result,
          evasionKinds: [...r.result.evasionKinds],
        })),
        null,
        2,
      ),
    );
  } else {
    for (const { name, result } of results) {
      if (result.findings.length === 0) {
        console.log(`✓ ${name} — 未发现问题`);
        continue;
      }
      console.log(`\n${name} — ${result.findings.length} 处问题（error ${result.findings.filter((f) => f.severity === "error").length} / warning ${result.findings.filter((f) => f.severity === "warning").length}）`);
      for (const f of result.findings) {
        const tags = f.evasion.map((e) => `[规避:${EV_LABEL[e]}]`).join("");
        console.log(
          `  ${color(f.severity, SEV_LABEL[f.severity])}  ${f.start}:${f.end}  ${f.excerpt}  ${tags}`,
        );
        console.log(`        ${f.ruleId} · ${CATEGORY_LABEL[f.category]} — ${f.why}`);
        console.log(`        依据: ${f.law}`);
        console.log(`        建议: ${f.suggest}`);
      }
      if (result.zeroWidthCount > 0) {
        console.log(`  ${color("warning", "警告")}  检出 ${result.zeroWidthCount} 个零宽隐形字符（疑似为绕过检测注入）`);
      }
    }
    console.log(
      `\n合计: error ${totalErrors} / warning ${totalWarnings}${hasEvasion ? "（含反规避命中）" : ""}`,
    );
  }

  if (args.report) {
    const html = renderHtml(results);
    fs.mkdirSync(path.dirname(path.resolve(args.report)), { recursive: true });
    fs.writeFileSync(args.report, html, "utf8");
    if (!args.json) console.log(`报告已写入: ${args.report}`);
  }

  const fail = totalErrors > 0 || (args.warningsAsErrors && totalWarnings > 0);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
