import { RULES, HOMOPHONE_GROUPS } from "./rules.js";
import type { Rule, Finding, LintResult, EvasionKind } from "./types.js";
import { normalize, loosePattern, variantPatterns } from "./evade.js";

/** 零宽字符（与 evade.ts 保持一致的显式转义） */
const ZERO_WIDTH_IN = /[​-‏⁠-⁤﻿­᠎؜]/;

export interface LintOptions {
  /** 自定义规则（追加在内置规则之后，同 id 覆盖） */
  extraRules?: Rule[];
  /** 只报这些类别 */
  categories?: Array<Rule["category"]>;
  /** 关掉反规避检测（性能敏感或纯精确匹配场景） */
  evasion?: boolean;
}

interface Compiled {
  rule: Rule;
  patterns: Array<{ re: RegExp; evasion: boolean; source: string }>;
}

function compile(rule: Rule, on: boolean): Compiled {
  const pats: Compiled["patterns"] = [];
  // 1) 精确（但零宽/分隔宽松）主词
  pats.push({ re: new RegExp(loosePattern(rule.keyword), "giu"), evasion: false, source: rule.keyword });
  if (on) {
    // 2) 显式 variants + 通用形近组
    for (const p of variantPatterns(rule.keyword, rule.variants, HOMOPHONE_GROUPS)) {
      if (p === loosePattern(rule.keyword)) continue;
      pats.push({ re: new RegExp(p, "giu"), evasion: true, source: p });
    }
  }
  return { rule, patterns: pats };
}

function excerpt(text: string, start: number, end: number): string {
  const before = text.slice(Math.max(0, start - 20), start);
  const hit = text.slice(start, end);
  const after = text.slice(end, Math.min(text.length, end + 20));
  return `${before}【${hit}】${after}`.replace(/\s+/g, " ");
}

/** 在原文片段里嗅探规避痕迹（用于给精确命中也标手段） */
function sniffEvasion(originalSlice: string): EvasionKind[] {
  const flags = new Set<EvasionKind>();
  if (/[​-‏⁠-⁤﻿­]/.test(originalSlice)) flags.add("zero-width");
  if (/[·•．_\-—~\*｜,，、:：;；!！?？'“”()（）\[\]【】{}=\+#&%＠^… ]/.test(originalSlice) && Array.from(originalSlice).length > Array.from(originalSlice.replace(/[\s\p{P}\p{S}]+/gu, "")).length) {
    // 中间有装饰字符且去掉后字数变少 → 疑似拆字
    if (/\p{Script=Han}[\s\p{P}\p{S}]+\p{Script=Han}/u.test(originalSlice)) flags.add("separated");
  }
  if (/[國頂絕對級穩賺鏈點擊癒優廣風險價產買賣貨]/.test(originalSlice)) flags.add("variant");
  return [...flags];
}

export function lint(text: string, opts: LintOptions = {}): LintResult {
  const on = opts.evasion !== false;
  const norm = normalize(text);

  // 合并规则（extra 覆盖同 id）
  const ruleMap = new Map<string, Rule>();
  for (const r of RULES) ruleMap.set(r.id, r);
  for (const r of opts.extraRules ?? []) ruleMap.set(r.id, r);
  let rules = [...ruleMap.values()];
  if (opts.categories?.length) rules = rules.filter((r) => opts.categories!.includes(r.category));

  const compiled = rules.map((r) => compile(r, on));
  const findings: Finding[] = [];
  const seen = new Set<string>();

  for (const { rule, patterns } of compiled) {
    for (const p of patterns) {
      let m: RegExpExecArray | null;
      p.re.lastIndex = 0;
      while ((m = p.re.exec(norm.text)) !== null) {
        const i = m.index;
        const raw = m[0];
        // 跳过落在分隔哨兵内部的空洞匹配（匹配长度为 0 不可能，防御）
        if (raw.length === 0) { p.re.lastIndex++; continue; }

        // 回溯原文区间
        const first = norm.map[i];
        const last = norm.map[i + raw.length - 1];
        if (!first || !last) continue;
        const sourceStart = first[0];
        const sourceEnd = last[1];
        const slice = text.slice(sourceStart, sourceEnd);

        // 上下文白名单（在原文上检查：包含命中前后 12 字）
        if (rule.allow) {
          const around = text.slice(Math.max(0, sourceStart - 12), Math.min(text.length, sourceEnd + 12));
          if (rule.allow.test(around)) continue;
        }

        const key = `${rule.id}:${sourceStart}`;
        if (seen.has(key)) continue;
        seen.add(key);

        // 汇总规避手段：规范化字符的标记 + 原文嗅探 + 隐形字符
        const evasion = new Set<EvasionKind>();
        for (let k = i; k < i + raw.length; k++) {
          for (const f of norm.charFlags[k] ?? []) evasion.add(f);
          if (norm.text[k] === "\u0000") evasion.add("separated");
        }
        for (const f of sniffEvasion(slice)) evasion.add(f);
        if (ZERO_WIDTH_IN.test(slice)) evasion.add("zero-width");
        // 变体模式命中 = 发生了字符替换（谐音/形近/拼音缩写）
        if (p.evasion) evasion.add("homophone");

        findings.push({
          ruleId: rule.id,
          keyword: slice,
          category: rule.category,
          severity: rule.severity,
          law: rule.law,
          why: rule.why,
          suggest: rule.suggest,
          start: sourceStart,
          end: sourceEnd,
          excerpt: excerpt(text, sourceStart, sourceEnd),
          evasion: [...evasion],
        });

        // 变体是宽松模式，避免同一位置死循环
        p.re.lastIndex = Math.max(p.re.lastIndex, i + raw.length);
        if (p.re.lastIndex === i) p.re.lastIndex++;
      }
    }
  }

  findings.sort((a, b) => a.start - b.start);

  const evasionKinds = new Set<EvasionKind>();
  for (const f of findings) for (const e of f.evasion) evasionKinds.add(e);

  return {
    findings,
    zeroWidthCount: norm.zeroWidthCount,
    evasionKinds,
    stats: { chars: Array.from(text).length, rulesApplied: compiled.length },
  };
}

/** 快速检查：是否有 error 级命中（CI 用） */
export function hasErrors(result: LintResult): boolean {
  return result.findings.some((f) => f.severity === "error");
}
