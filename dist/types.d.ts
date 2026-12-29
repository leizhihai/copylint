/** 规则命中的一次发现 */
export interface Finding {
    ruleId: string;
    keyword: string;
    category: Category;
    severity: "error" | "warning";
    law: string;
    why: string;
    suggest: string;
    /** 命中在原文中的位置（0-based，UTF-16 偏移） */
    start: number;
    end: number;
    /** 命中处上下文（前后各 ~20 字） */
    excerpt: string;
    /**
     * 该次命中是否为“规避写法”触发：
     * - zero-width: 夹了零宽字符
     * - separated:  拆字夹符号（最·佳 / 最-佳）
     * - variant:     繁体/全角/异体字
     * - homophone:   谐音/形近字替换
     * 多个手段可同时出现。
     */
    evasion: EvasionKind[];
}
export type EvasionKind = "zero-width" | "separated" | "variant" | "homophone";
export type Category = "ad-law" | "medical" | "finance" | "traffic" | "other";
export interface Rule {
    id: string;
    /** 关键词本体，匹配在规范化文本上进行 */
    keyword: string;
    category: Category;
    severity: "error" | "warning";
    /** 依据：法条或平台规则 */
    law: string;
    /** 为什么会命中 */
    why: string;
    /** 改写建议（具体到怎么措辞） */
    suggest: string;
    /**
     * 已知规避变体（谐音、形近字、拼音写法），如 最佳 → 醉佳 / 蕞佳。
     * 引擎还会对 keyword 每个字套用通用形近组生成更多组合。
     */
    variants?: string[];
    /**
     * 白名单上下文：命中词前后符合此正则时不报。
     * 例如“最新”在“最新版本/更新”里是客观描述，不算极限词。
     */
    allow?: RegExp;
}
export interface LintResult {
    findings: Finding[];
    /** 文本中检测到的零宽字符数量（独立于规则） */
    zeroWidthCount: number;
    evasionKinds: Set<EvasionKind>;
    stats: {
        chars: number;
        rulesApplied: number;
    };
}
