import type { Rule } from "./types.js";
/**
 * 规则表 —— 依据公开法条与主流平台规则整理，覆盖四类高风险话术：
 *  1. 广告法绝对化用语（第九条）
 *  2. 医疗/健康断言（第十六、十七、十八条）
 *  3. 金融收益承诺（第二十五条 + 金融营销规范）
 *  4. 私域导流（平台社区规则）
 *
 * 每条都带 law（依据）+ why（为什么违规）+ suggest（怎么改），
 * 这是本工具与“裸敏感词表”的核心区别。
 */
export declare const RULES: Rule[];
/** 通用形近/谐音组：keyword 的每个字可被组内字符替换后仍判命中 */
export declare const HOMOPHONE_GROUPS: Record<string, string[]>;
/** 规则内 variants + 通用组生成的变体在匹配时统一使用（引擎侧展开） */
