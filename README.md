# copylint 📋

[![CI](https://github.com/leizhihai/copylint/actions/workflows/ci.yml/badge.svg)](https://github.com/leizhihai/copylint/actions/workflows/ci.yml) [![Node](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org) [![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

中文文案合规检查器 —— 广告法 / 医疗 / 金融 / 导流四类风险话术，**外加反规避检测**，输出法条依据与改写建议。零运行时依赖，退出码可直接当 CI 闸门。

> 为什么不是又一个敏感词表？敏感词表只能抓「字面写了的」。真实文案里规避手段比正词还多：拆字（最·佳）、谐音（醉佳）、繁简混排（頂級）、零宽字符注入（最​佳）、缩写（加VX）。copylint 把这些一起抓，并在报告里标注**每条命中的规避手段**。

## 特性

- **四类规则 + 法条依据**：每条命中都带 `依据`（《广告法》第几条 / 平台规则）+ `为什么违规` + `怎么改`
- **反规避检测**（原创核心）：
  | 手段 | 例子 | 结果 |
  |---|---|---|
  | 零宽字符注入 | `最​佳` | ✅ 命中 + 计数报告 |
  | 拆字夹符号 | `最·佳` `根-治` `根 治` | ✅ 命中，标注「拆字夹符号」 |
  | 谐音/形近 | `醉佳` `蕞佳` `加薇信` `加VX` | ✅ 命中，标注「谐音替换」 |
  | 繁简/全角变体 | `頂級` `１００%` | ✅ 命中，标注「繁简变体」 |
- **上下文白名单**：`第一步` 不报「第一」、`绝对值` 不报「绝对」、`根治问题` 不报「根治」——工程语境零误报
- **CI 闸门**：exit 0 = 通过，exit 1 = 有 error 级问题，`--strict` 让警告也失败
- **HTML 报告**：单页离线可开，发给文案/法务同事直接看

## 安装

```bash
npm install
npm run build
npm test          # 15 项测试
```

## 用法

```bash
# 检查文件
node dist/cli.js examples/违规文案.txt

# 一次查多个 + 生成 HTML 报告
node dist/cli.js 文案1.txt 文案2.txt --report out/report.html

# 直接检查字符串
node dist/cli.js --text "全网最佳，加VX领券"

# 机器可读
node dist/cli.js --text "包治百病" --json

# 从管道读
echo "治愈率99%" | node dist/cli.js -
```

### 退出码（CI 用法）

| 码 | 含义 |
|---|---|
| 0 | 通过（可有 warning，或未加 `--strict`） |
| 1 | 存在 error 级问题 → 阻断发布 |
| 2 | 用法/读取错误 |

GitHub Actions 示例：

```yaml
- name: 文案合规检查
  run: |
    npm ci && npm run build
    node dist/cli.js copy/*.txt --strict --report report.html
- uses: actions/upload-artifact@v4
  if: always()
  with: { name: copylint-report, path: report.html }
```

### 作为库使用

```js
import { lint, hasErrors } from "copylint/dist/lint.js";

const r = lint("这款醉佳面霜，根·治痘痘");
// r.findings[].evasion → ["homophone", "separated"]
// r.zeroWidthCount → 0
if (hasErrors(r)) throw new Error("文案不合规");
```

## 规则一览

| 类别 | 级别 | 示例关键词 |
|---|---|---|
| 广告法 绝对化用语 | error | 最佳 / 顶级 / 国家级 / 史上最 / 全网最低 |
| 广告法 引人误解 | warning | 第一 / 绝对 / 100% / 完美 |
| 医疗健康 | error/warning | 包治 / 治愈率 / 无副作用 / 根治 / 降血压 / 排毒 / 预防 |
| 金融承诺 | error/warning | 保本 / 稳赚 / 零风险 / 无风险 / 翻倍 / 内部渠道 |
| 私域导流 | warning | 加微信 / 私我 / 点击链接（含加VX/加薇信/加微 变体） |

自定义规则：`lint(text, { extraRules: [...] })`，同 `id` 覆盖内置；`allow` 正则加白名单上下文。

## 原理（一句话版）

把原文**规范化**（去零宽 → 繁简/全角折叠 → 装饰符号留哨兵位），每个规范化字符保留「原文区间 + 手段标记」；关键词匹配在规范化文本上跑，命中后按映射回溯原文位置并汇总手段 → 所以 `醉佳`/`最·佳`/`最​佳` 都会指向同一处原文，且各带各的规避标注。

## 免责声明

规则依据公开法条与平台规则整理，供创作期自查；**不构成法律意见**，最终以法务与平台审核为准。

## Changelog

### 0.1.0（首发）
- 四类规则（广告法 / 医疗 / 金融 / 导流）+ 法条依据与改写建议
- 反规避检测：零宽字符注入、拆字夹符号、谐音/形近替换、繁简全角变体
- 上下文白名单：技术语境（第一步 / 绝对值 / 根治问题）零误报
- CLI 退出码闸门 + `--strict` + JSON 输出 + 单页 HTML 报告
- CI：Node 20/22/24 矩阵 + 违规文案金丝雀自检（拦截退化即红）
- 细化：修复含标点关键词（100%）命中、导流白名单语义、死代码清理、Node 24 测试兼容

## License


MIT
