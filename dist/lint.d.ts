import type { Rule, LintResult } from "./types.js";
export interface LintOptions {
    /** 自定义规则（追加在内置规则之后，同 id 覆盖） */
    extraRules?: Rule[];
    /** 只报这些类别 */
    categories?: Array<Rule["category"]>;
    /** 关掉反规避检测（性能敏感或纯精确匹配场景） */
    evasion?: boolean;
}
export declare function lint(text: string, opts?: LintOptions): LintResult;
/** 快速检查：是否有 error 级命中（CI 用） */
export declare function hasErrors(result: LintResult): boolean;
