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
/**
 * 把可能的“拆字”形态合并判断：规范化时跳过夹在关键词字符之间的
 * 分隔符与零宽字符。做法：不删除分隔符（会破坏位置映射），
 * 而是给每个规范化字符打上“前一个原文字符是分隔符”的标记，
 * 匹配层用 loose 模式允许词间插入分隔。
 *
 * 为简化：规范化时把分隔符替换为 ``（保留映射，词匹配走下面 buildRegex）。
 */
export declare function normalize(input: string): Normalized;
/**
 * 为一个关键词生成“允许夹零宽/分隔符”的宽松正则：
 * 最佳 → 最[sep]*佳，其中 [sep] 匹配装饰哨兵或任意符号空白。
 */
export declare function loosePattern(keyword: string): string;
export declare function escapeRe(s: string): string;
/**
 * 生成关键词的变体正则（谐音/形近/拼音缩写）。
 * 输入：keyword、显式 variants、通用形近组。
 * 返回可直接进 RegExp 的模式数组。
 */
export declare function variantPatterns(keyword: string, explicit: string[] | undefined, homophone: Record<string, string[]>): string[];
/** 缩写型规避：加微信 → 加VX / jwx / v信（只在显式 variants 里声明，避免误报） */
