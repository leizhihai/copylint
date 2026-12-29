import type { LintResult } from "./types.js";
/** 单页 HTML 报告：双击即可查看/分享给同事 */
export declare function renderHtml(results: Array<{
    name: string;
    result: LintResult;
}>): string;
