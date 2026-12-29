import type { EvasionKind } from "./types.js";

/**
 * 反规避引擎：广告文案里绕过敏感词检测的常见手段 + 检测方法。
 *
 * 手段 1  zero-width    夹零宽字符：最​佳 / 最﻿佳
 * 手段 2  separated     拆字夹符号：最·佳 / 最-佳 / 最 佳 / 最★佳
 * 手段 3  variant       字形变体：最佳 → 醉佳/蕞佳；简→繁 最→最
 * 手段 4  homophone     谐音缩写：加微信 → 加VX/jwx/v信
 *
 * 实现：把原文“规范化”成可匹配形态，同时记录 每个规范化字符 → 原文区间 的映射。
 * 匹配在规范化文本上进行，命中后按映射回溯到原文位置，并标出命中的规避手段。
 */

export interface Normalized {
  /** 规范化后的文本（用于关键词匹配） */
  text: string;
  /** map[i] = 原文中对应规范化字符 i 的 [start, end) 区间 */
  map: Array<[number, number]>;
  /** 零宽字符统计（净化掉的隐形注入） */
  zeroWidthCount: number;
  /** 每个规范化字符携带的规避标记（来源字符用了哪些手段） */
  charFlags: EvasionKind[][];
}

/** 零宽/隐形字符：ZWSP/ZWNJ/ZWJ/LRM/RLM/word-joiner/BOM/软连字符/蒙古元音分隔符/RTL 标记 */
const ZERO_WIDTH = /[​-‏⁠-⁤﻿­᠎؜]/;

/** 拆字分隔符：点、横线、下划线、星、空白、竖线…… 纯装饰字符 */
const SEPARATORS = /[\p{P}\p{S}]/u;
/** 单个 ASCII 字母/数字不算分隔（如「加V信」里的 V 是内容） */
const ASCII_WORD = /[A-Za-z0-9]/;

/** 繁体/异体 → 简体 对照（只收广告法与导流高频字） */
const TRAD2SIMP: Record<string, string> = {
  國: "国",
  級: "级",
  頂: "顶",
  絕: "绝",
  對: "对",
  愛: "爱",
  醉: "最",
  蕞: "最",
  歷: "历",
  癒: "愈",
  險: "险",
  穩: "稳",
  賺: "赚",
  風: "风",
  鏈: "链",
  點: "点",
  擊: "击",
  繫: "系",
  錄: "录",
  優: "优",
  樂: "乐",
  際: "际",
  蓋: "盖",
  內: "内",
  遊: "游",
  戲: "戏",
  體: "体",
  驗: "验",
  錢: "钱",
  財: "财",
  資: "资",
  產: "产",
  業: "业",
  務: "务",
  買: "买",
  賣: "卖",
  貨: "货",
  價: "价",
  億: "亿",
  萬: "万",
  貴: "贵",
  麵: "面",
  錯: "错",
  項: "项",
  種: "种",
  樣: "样",
  實: "实",
  現: "现",
  開: "开",
  關: "关",
  應: "应",
  該: "该",
  於: "于",
  長: "长",
  廣: "广",
  東: "东",
  車: "车",
  電: "电",
  腦: "脑",
  機: "机",
  藥: "药",
  醫: "医",
  護: "护",
  養: "养",
  壽: "寿",
  舊: "旧",
  變: "变",
  換: "换",
  過: "过",
  遠: "远",
  邊: "边",
  麼: "么",
  這: "这",
  裡: "里",
  裏: "里",
  為: "为",
  與: "与",
  說: "说",
  請: "请",
  詢: "询",
  訊: "讯",
  聯: "联",
  網: "网",
  頁: "页",
  圖: "图",
  標: "标",
  簽: "签",
  訂: "订",
  購: "购",
  選: "选",
  擇: "择",
  極: "极",
};

/** 全角字母/数字/标点 → 半角 */
function foldFullWidth(ch: string): string {
  const code = ch.codePointAt(0)!;
  if (code >= 0xff01 && code <= 0xff5e) return String.fromCharCode(code - 0xfee0);
  if (code === 0x3000) return " ";
  return ch;
}

/**
 * 把可能的“拆字”形态合并判断：规范化时跳过夹在关键词字符之间的
 * 分隔符与零宽字符。做法：不删除分隔符（会破坏位置映射），
 * 而是给每个规范化字符打上“前一个原文字符是分隔符”的标记，
 * 匹配层用 loose 模式允许词间插入分隔。
 *
 * 为简化：规范化时把分隔符替换为 ``（保留映射，词匹配走下面 buildRegex）。
 */
export function normalize(input: string): Normalized {
  const out: string[] = [];
  const map: Array<[number, number]> = [];
  const charFlags: EvasionKind[][] = [];
  let zeroWidthCount = 0;

  // 先切掉零宽：逐字符处理，记录每个留下字符的原文区间与手段
  const chars = Array.from(input); // 按码点迭代
  let offset = 0;
  for (const ch of chars) {
    const len = ch.length; // UTF-16 单元数
    const start = offset;
    const end = offset + len;
    offset = end;

    if (ZERO_WIDTH.test(ch) || ZERO_WIDTH.test(ch)) {
      zeroWidthCount++;
      continue; // 丢弃隐形字符（丢弃不产生映射，天然“合并”拆字）
    }

    const flags: EvasionKind[] = [];

    // 字形变体折叠
    let folded = ch;
    if (TRAD2SIMP[ch]) {
      folded = TRAD2SIMP[ch];
      flags.push("variant");
    }
    // 全角折叠
    const half = foldFullWidth(folded);
    if (half !== folded) {
      folded = half;
      if (!flags.includes("variant")) flags.push("variant");
    }

    // 分隔符：保留占位（防止前后字粘连成新词），但标记手段，匹配层可跳过
    if (SEPARATORS.test(ch) && !ASCII_WORD.test(ch)) {
      // 用特殊哨兵表示“此处是装饰”，匹配时若词恰好被它隔开则视为拆字
      out.push("\u0000");
      map.push([start, end]);
      charFlags.push(["separated"]);
      continue;
    }

    out.push(folded);
    map.push([start, end]);
    charFlags.push(flags);
  }

  return { text: out.join(""), map, zeroWidthCount, charFlags };
}

/**
 * 为一个关键词生成“允许夹零宽/分隔符”的宽松正则：
 * 最佳 → 最[sep]*佳，其中 [sep] 匹配装饰哨兵或任意符号空白。
 */
export function loosePattern(keyword: string): string {
  const chars = Array.from(keyword);
  const sep = "[\\u0000\\s\\p{P}\\p{S}]*";
  return chars.map((c) => escapeRe(c)).join(sep);
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 生成关键词的变体正则（谐音/形近/拼音缩写）。
 * 输入：keyword、显式 variants、通用形近组。
 * 返回可直接进 RegExp 的模式数组。
 */
export function variantPatterns(
  keyword: string,
  explicit: string[] | undefined,
  homophone: Record<string, string[]>,
): string[] {
  const pats = new Set<string>();
  if (explicit) for (const v of explicit) pats.add(loosePattern(v));

  // 通用形近组：每个位置独立展开（组合爆炸控制在 4 字以内全展开，超过只逐位替换不叠加）
  const chars = Array.from(keyword);
  if (chars.length <= 4) {
    const optionsPerChar = chars.map((c) => [c, ...(homophone[c] ?? [])]);
    // 递归笛卡尔积（上限 256）
    let combos: string[] = [""];
    for (const opts of optionsPerChar) {
      const next: string[] = [];
      for (const base of combos)
        for (const o of opts) {
          if (next.length > 512) break;
          next.push(base + o);
        }
      combos = next;
    }
    for (const c of combos) if (c !== keyword) pats.add(loosePattern(c));
  } else {
    // 长词只做逐位替换
    for (let i = 0; i < chars.length; i++) {
      const alts = homophone[chars[i]];
      if (!alts) continue;
      for (const a of alts) {
        const c2 = [...chars];
        c2[i] = a;
        pats.add(loosePattern(c2.join("")));
      }
    }
  }
  return [...pats];
}

/** 缩写型规避：加微信 → 加VX / jwx / v信（只在显式 variants 里声明，避免误报） */

export interface Match {
  /** 规范化文本中的起止 */
  start: number;
  end: number;
  /** 命中原文区间（综合所有参与字符） */
  sourceStart: number;
  sourceEnd: number;
  /** 命中的实际文本（原文切片） */
  sourceText: string;
  evasion: EvasionKind[];
}

/** 在规范化文本上找第一个匹配；回溯原文位置并汇总规避手段 */
export function firstMatch(
  norm: Normalized,
  pattern: RegExp,
): Match | null {
  pattern.lastIndex = 0;
  const m = pattern.exec(norm.text);
  if (!m || m.index < 0) return null;
  const start = m.index;
  const end = start + m[0].length;

  let sourceStart = -1;
  let sourceEnd = -1;
  const evasion = new Set<EvasionKind>();
  for (let i = start; i < end; i++) {
    const [s, e] = norm.map[i];
    if (sourceStart < 0 || s < sourceStart) sourceStart = s;
    if (e > sourceEnd) sourceEnd = e;
    for (const f of norm.charFlags[i] ?? []) evasion.add(f);
    // 分隔哨兵夹在词中间 → 拆字规避
    if (norm.text[i] === "\u0000" && i > start && i < end - 1) evasion.add("separated");
  }
  if (sourceStart < 0) return null;
  return {
    start,
    end,
    sourceStart,
    sourceEnd,
    sourceText: "", // 由调用方用原文填充
    evasion: [...evasion],
  };
}

/** 找全部匹配（非重叠） */
export function allMatches(norm: Normalized, pattern: RegExp): Match[] {
  const out: Match[] = [];
  let from = 0;
  const original = pattern.lastIndex;
  while (from <= norm.text.length) {
    pattern.lastIndex = from;
    const m = pattern.exec(norm.text);
    if (!m || m.index < 0) break;
    const hit = firstMatch({ ...norm, text: norm.text.slice(m.index) , map: norm.map.slice(m.index), charFlags: norm.charFlags.slice(m.index) }, new RegExp(`^${pattern.source}`, pattern.flags.replace("g", "")));
    if (hit) {
      hit.start += m.index;
      hit.end += m.index;
      out.push(hit);
      from = Math.max(hit.end, m.index + 1);
    } else break;
  }
  pattern.lastIndex = original;
  return out;
}
