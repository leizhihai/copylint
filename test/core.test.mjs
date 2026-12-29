// copylint 核心测试：精确命中 / 白名单 / 各类规避手段 / 退出码语义
import { test } from "node:test";
import assert from "node:assert/strict";
import { lint, hasErrors } from "../dist/lint.js";

test("精确命中：绝对化用语", () => {
  const r = lint("全网最佳的防晒霜，国家级平台认证");
  const ids = r.findings.map((f) => f.ruleId);
  assert.ok(ids.includes("ad-best"), `should catch 最佳, got ${ids}`);
  assert.ok(ids.includes("ad-national"), `should catch 国家级, got ${ids}`);
  assert.equal(r.findings[0].severity, "error");
  assert.ok(r.findings[0].law.includes("广告法"));
  assert.ok(r.findings[0].suggest.length > 0);
});

test("白名单：技术语境的『第一』『最新』不误报", () => {
  const r = lint("第一步：打开第一步；本月第一次月考；停一停再走");
  assert.equal(r.findings.filter((f) => f.ruleId === "ad-top1").length, 0, JSON.stringify(r.findings));
});

test("医疗断言命中且带法条", () => {
  const r = lint("这款药膏包治百病，无副作用，治愈率达99%");
  const ids = r.findings.map((f) => f.ruleId);
  assert.ok(ids.includes("med-cure"));
  assert.ok(ids.includes("med-no-side-effect"));
  assert.ok(ids.includes("med-cure-rate"));
  for (const f of r.findings) assert.match(f.law, /广告法/);
});

test("金融承诺命中", () => {
  const r = lint("保本理财，稳赚不赔，零风险翻倍收益");
  const ids = r.findings.map((f) => f.ruleId);
  assert.ok(ids.includes("fin-guaranteed"));
  assert.ok(ids.includes("fin-fixed-income"));
  assert.ok(ids.includes("fin-zero-risk"));
});

test("导流词命中", () => {
  const r = lint("详情加微信：abc123");
  assert.ok(r.findings.some((f) => f.ruleId === "traffic-wechat"));
});

// ---------- 反规避：这是本项目的原创核心 ----------

test("反规避 1：零宽字符注入 最佳", () => {
  const zwsp = String.fromCharCode(0x200b);
  const r = lint(`这是最${zwsp}佳产品`); // 最 ZWSP 佳
  const hit = r.findings.find((f) => f.keyword.includes("佳"));
  assert.ok(hit, "zero-width split keyword must be caught");
  assert.ok(hit.evasion.includes("zero-width") || hit.evasion.includes("separated"), JSON.stringify(hit.evasion));
});

test("反规避 2：拆字夹符号 最·佳 / 最佳", () => {
  for (const sep of ["·", "-", " ", "★", "。"]) {
    const r = lint(`这是最${sep}佳的产品`);
    assert.ok(
      r.findings.some((f) => f.ruleId === "ad-best"),
      `separator [${sep}] evasion must be caught, got ${JSON.stringify(r.findings.map(f=>f.keyword))}`,
    );
  }
});

test("反规避 3：谐音/形近 醉佳、蕞佳", () => {
  for (const word of ["醉佳", "蕞佳", "酔佳"]) {
    const r = lint(`这款${word}的面霜`);
    assert.ok(r.findings.some((f) => f.ruleId === "ad-best"), `${word} must be caught`);
  }
});

test("反规避 4：繁简变体 頂級 → 顶级", () => {
  const r = lint("頂級配置的电脑");
  assert.ok(r.findings.some((f) => f.ruleId === "ad-top-tier"), JSON.stringify(r.findings.map(f=>f.ruleId)));
});

test("反规避 5：加微信 缩写变体 加VX/vx/加薇信", () => {
  for (const w of ["加VX", "加vx", "加薇信", "加威信", "加微"]) {
    const r = lint(`客服${w}：xx`);
    assert.ok(r.findings.some((f) => f.ruleId === "traffic-wechat"), `${w} must be caught: ${JSON.stringify(r.findings.map(f=>f.keyword))}`);
  }
});

test("反规避 6：零宽字符独立计数", () => {
  const r = lint("ab" + String.fromCharCode(0x200b) + "cd" + String.fromCharCode(0x200d) + "ef");
  assert.equal(r.zeroWidthCount, 2);
});

// ---------- 回归：细化轮修复的三个点 ----------

test("回归 1：含标点的关键词能命中（规范化后 % 变哨兵）", () => {
  for (const s of ["100% 有效", "有效率100％好评", "１００％好评"]) {
    assert.ok(lint(s).findings.some((f) => f.ruleId === "ad-100pct"), s);
  }
});

test("回归 2：成分/渠道声明不误报 100% 规则", () => {
  for (const s of ["百分百纯棉 T恤", "百分百正品保证", "100% 兼容 iPhone"]) {
    assert.equal(lint(s).findings.some((f) => f.ruleId === "ad-100pct"), false, s);
  }
});

test("回归 3：导流词报、伪命中放", () => {
  // 站内出现加微信即导流（含"加微信客服"）——平台语义
  assert.ok(lint("详情加微信：abc123").findings.some((f) => f.ruleId === "traffic-wechat"));
  assert.ok(lint("加微信客服咨询").findings.some((f) => f.ruleId === "traffic-wechat"));
  // 真正的伪命中：加微波炉
  assert.equal(lint("加微波炉也太小了").findings.some((f) => f.ruleId === "traffic-wechat"), false);
  // 半角第1步不误报
  assert.equal(lint("第1步：安装依赖").findings.some((f) => f.ruleId === "ad-top1"), false);
});

test("反规避：命中位置回溯到原文正确", () => {
  const text = "前缀前缀这款最·佳的产品";
  const r = lint(text);
  const f = r.findings.find((x) => x.ruleId === "ad-best");
  assert.ok(f);
  assert.equal(text.slice(f.start, f.end), "最·佳");
});

test("无问题文本通过且 hasErrors=false", () => {
  const r = lint("这是一款温和的洁面乳，适合日常使用，容量 200ml。");
  assert.equal(r.findings.length, 0, JSON.stringify(r.findings));
  assert.equal(hasErrors(r), false);
});

test("warning 级别不触发 hasErrors", () => {
  const r = lint("本产品绝对好用"); // 绝对=warning
  assert.ok(r.findings.some((f) => f.severity === "warning"));
  assert.equal(hasErrors(r), false);
});

test("自定义规则可扩展", () => {
  const r = lint("竞品黑话xyzzy出现了", {
    extraRules: [
      {
        id: "custom-test",
        keyword: "xyzzy",
        category: "other",
        severity: "error",
        law: "内部规则",
        why: "测试用",
        suggest: "删掉",
      },
    ],
  });
  assert.ok(r.findings.some((f) => f.ruleId === "custom-test"));
});
