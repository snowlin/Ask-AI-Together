"use strict";

/**
 * 圆桌两轮：校验 UI 接线、i18n 双语言，以及“生成完成”状态机本身。
 * 状态机靠「文本相对发送前基线发生变化」+「连续多次轮询稳定」来判定，
 * 最容易出错的两种情形都在这里覆盖：
 *   1) 站点原有的旧答案被误当成新一轮回复；
 *   2) 某个站点一直不回复时，整轮被拖死。
 */

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const repoRoot = path.resolve(__dirname, "..");
const extensionRoot = path.join(repoRoot, "Side-by-Side AI");

function read(relPath) {
  return fs.readFileSync(path.join(extensionRoot, relPath), "utf8");
}

const legacyApp = read("legacy/app.js");
const legacyHtml = read("legacy/index.html");
const legacyCss = read("legacy/styles.css");

function extractFunction(source, name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.ok(start >= 0, `找不到函数 ${name}`);
  const head = source.lastIndexOf("async ", start) === start - 6 ? start - 6 : start;
  const bodyStart = source.indexOf("{", source.indexOf(")", start));
  let depth = 0;
  for (let i = bodyStart; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(head, i + 1);
    }
  }
  throw new Error(`函数 ${name} 未闭合`);
}

/* ── 1. UI 接线 ───────────────────────────────────────────── */
assert.match(legacyHtml, /id="roundtable"/);
assert.match(legacyHtml, /data-i18n="usage_icon_roundtable"/);
assert.match(legacyApp, /getElementById\("roundtable"\)/);
assert.match(legacyApp, /roundtableBtnEl\?\.addEventListener\("click"/);
assert.match(legacyCss, /\.btn-roundtable\.is-running/);

// 普通发送与圆桌必须复用同一个广播入口，避免两条链路行为分叉
assert.match(legacyApp, /async function dispatchPromptToSites\(/);
assert.match(legacyApp, /const dispatched = await dispatchPromptToSites\(message, targetSiteIds, files\);/);
// 广播层只负责发与记历史，不碰输入框（清空是调用方的事）
assert.doesNotMatch(extractFunction(legacyApp, "dispatchPromptToSites"), /promptEl\.value = ""/);
// 圆桌期间不接受手动发送，否则游离消息会打乱轮次判定
assert.match(legacyApp, /if \(roundtableRun\) return;/);


// 结果必须落在可关闭的面板里，不能再塞进输入框：输入框塞满后既盖住分屏，
// 又没有关闭入口，回车还会把整段对照广播给所有站点。
assert.match(legacyHtml, /id="roundtable-result"/);
assert.match(legacyHtml, /id="roundtable-result-close"/);
assert.match(legacyHtml, /id="roundtable-result-copy"/);
assert.match(legacyHtml, /id="roundtable-result-insert"/);
assert.match(legacyCss, /\.roundtable-result\.hidden/);
const runRoundtableSource = extractFunction(legacyApp, "runRoundtable");
assert.match(runRoundtableSource, /showRoundtableResult\(comparison\)/);
assert.doesNotMatch(runRoundtableSource, /promptEl\.value = /, "圆桌结果不应再写进输入框");
// 停止按钮必须立刻收尾：只置 cancelled 位的话，等待循环要等下一轮才退出，看起来像「关不掉」
assert.match(runRoundtableSource, /roundtableRun = null;\n\s*run\.cancelled = true;/);
assert.match(legacyApp, /roundtableResultCloseEl\?\.addEventListener\("click"/);
assert.match(legacyApp, /e\.key === "Escape" && roundtableResultEl/);
// 第 2 轮只发给第 1 轮答过的站点：给没答的站点再塞一条只会继续排队
assert.match(runRoundtableSource, /const roundTwoSiteIds = usable\.map\(\(section\) => section\.siteId\)/);
assert.match(runRoundtableSource, /dispatchPromptToSites\(roundTwoPrompt, roundTwoSiteIds/);
assert.match(runRoundtableSource, /waitRoundtableRound\(run, roundTwoSiteIds/);
// 只有一家回复时没有对照对象，直接跳过第 2 轮
assert.match(runRoundtableSource, /roundTwoSiteIds\.length < 2/);

/* ── 1.5 样式表必须整体可解析 ─────────────────────────────── */
// 少一个 } 会让其后所有规则（含新加面板）静默失效，且没有任何运行时报错，
// 只能靠解析结果守住。小括号/花括号都要配平。
let braceDepth = 0;
let parenDepth = 0;
for (const ch of legacyCss) {
  if (ch === "{") braceDepth += 1;
  else if (ch === "}") braceDepth -= 1;
  else if (ch === "(") parenDepth += 1;
  else if (ch === ")") parenDepth -= 1;
  assert.ok(braceDepth >= 0 && parenDepth >= 0, "styles.css 出现多余的闭合符号");
}
assert.equal(braceDepth, 0, "styles.css 大括号未配平，其后规则会全部失效");

// .bubble::before 是铺满输入区的拖拽热区（absolute + pointer-events: auto）。
// 结果面板必须定位并抬到它之上，否则按钮点不动、滚轮也滚不动 —— 纯浏览器行为，
// 单元测试抓不到，只能把这条约束钉在样式文本上。
const resultPanelRule = legacyCss.slice(
  legacyCss.indexOf("\n.roundtable-result {"),
  legacyCss.indexOf("}", legacyCss.indexOf("\n.roundtable-result {"))
);
assert.match(resultPanelRule, /position:\s*relative/, "结果面板缺少 position: relative，会被拖拽热区盖住");
assert.match(resultPanelRule, /z-index:\s*[1-9]/, "结果面板缺少 z-index，会被拖拽热区盖住");

// 缓存里只能留下形态正确的面板：占位卡片和 iframe 的切换靠重渲染完成，
// 若无脑把旧卡片塞回缓存，"放回分屏"就会一直复用它，按钮看起来没反应。
assert.match(legacyApp, /const paneIsStandalone = pane\.classList\.contains\("is-standalone"\)/);
assert.match(legacyApp, /if \(paneIsStandalone !== isStandaloneSite\(siteId\)\)/);
assert.match(legacyApp, /if \(paneIsStandalone !== isStandaloneSite\(siteId\)\) \{\s*\n\s*pane\.remove\(\);/);

/* ── 2. i18n 两种语言都要有 ───────────────────────────────── */
const zhBlock = legacyApp.slice(legacyApp.indexOf("  zh: {"), legacyApp.indexOf("  en: {"));
const enBlock = legacyApp.slice(legacyApp.indexOf("  en: {"));
const roundtableKeys = [
  "roundtable",
  "roundtable_title",
  "roundtable_running",
  "roundtable_status_round1",
  "roundtable_status_round2",
  "roundtable_status_collect2",
  "roundtable_no_responses",
  "roundtable_too_few",
  "roundtable_cancelled",
  "roundtable_done",
  "roundtable_need_prompt",
  "roundtable_need_sites",
  "roundtable_round2_lead",
  "roundtable_round2_answers",
  "roundtable_round2_ask",
  "roundtable_result_header",
  "roundtable_result_title",
  "roundtable_result_copy",
  "roundtable_result_insert",
  "roundtable_result_close",
  "roundtable_result_copied",
  "roundtable_result_inserted",
  "roundtable_result_empty",
  "usage_icon_roundtable"
];
for (const key of roundtableKeys) {
  assert.match(zhBlock, new RegExp(`\\n\\s{4}${key}:`), `zh 缺少 ${key}`);
  assert.match(enBlock, new RegExp(`\\n\\s{4}${key}:`), `en 缺少 ${key}`);
}

/* ── 3. 把状态机函数搬进 vm 里跑 ──────────────────────────── */
const stateMachineSource = [
  extractFunction(legacyApp, "roundtableWait"),
  extractFunction(legacyApp, "waitRoundtableRound"),
  extractFunction(legacyApp, "roundtableReplyText"),
  extractFunction(legacyApp, "buildRoundtablePrompt"),
  extractFunction(legacyApp, "buildRoundtableComparison")
].join("\n\n");

let fakeNow = 0;
let pollCount = 0;
let pollProvider = () => [];
const statusLog = [];

const context = {
  // 把阈值收小，测试才跑得动
  ROUNDTABLE_POLL_MS: 1000,
  ROUNDTABLE_FIRST_POLL_MS: 1000,
  ROUNDTABLE_STABLE_POLLS: 2,
  ROUNDTABLE_ROUND_TIMEOUT_MS: 300000,
  ROUNDTABLE_COLLECT_TIMEOUT_MS: 100,
  sendBtnEl: {},
  // 假时钟：roundtableWait 内部就是 window.setTimeout(resolve, ms)
  window: {
    setTimeout: (fn, ms) => {
      fakeNow += Number(ms) || 0;
      if (typeof fn === "function") fn();
      return 0;
    }
  },
  Date: { now: () => fakeNow },
  t: (key) => {
    const templates = {
      roundtable_status_round1: "等待 {sites}（{done}/{total}）",
      roundtable_result_header: "【圆桌第 2 轮对照】原问题：{prompt}",
      combine_latest_unavailable: "[未获取到回复]"
    };
    return templates[key] || key;
  },
  formatText: (template, vars) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(vars?.[key] ?? "")),
  sendingSiteLabel: (ids) => ids.join("、"),
  setSendStatus: (message) => statusLog.push(message),
  normalizeCollectedResponseText: (text) => String(text || "").trim(),
  collectLatestResponses: async (_ids, { sendRequestId }) => {
    assert.equal(sendRequestId, "round-send");
    pollCount += 1;
    assert.ok(pollCount <= 305, "状态机没有收敛，轮询次数超上限");
    return pollProvider(pollCount).map((section) =>
      section.text === "old answer" ? { ...section, text: "" } : section
    );
  }
};
context.globalThis = context;
vm.createContext(context);
vm.runInContext(stateMachineSource, context, { filename: "roundtable-state-machine.js" });

function snapshot(entries) {
  return Object.entries(entries).map(([siteId, text]) => ({ siteId, siteName: siteId, text }));
}

async function runRound(siteIds) {
  fakeNow = 0;
  pollCount = 0;
  statusLog.length = 0;
  const run = { cancelled: false, original: "Q", siteIds: [...siteIds] };
  const result = await context.waitRoundtableRound(
    run,
    run.siteIds,
    "roundtable_status_round1",
    "round-send"
  );
  return { result, elapsed: fakeNow, polls: pollCount };
}

(async () => {
  /* 3.1 旧答案不能被当成新一轮回复；生成结束后才收敛 */
  {
    const frames = [
      { a: "old answer", b: "old answer" }, // 还没开始生成
      { a: "old answer", b: "new partial" }, // b 开始产出
      { a: "new part one", b: "new partial" },
      { a: "new part one", b: "new partial" },
      { a: "new part one-final", b: "new partial" },
      { a: "new part one-final", b: "new partial" },
      { a: "new part one-final", b: "new partial" }, // 第 7 次：两边都稳定 → 结束
      { a: "new part one-final", b: "new partial" } // 收尾那次全量采集
    ];
    pollProvider = (n) => {
      assert.ok(n - 1 < frames.length, `轮询次数超出预期（第 ${n} 次），状态机没有按稳定规则收敛`);
      return snapshot(frames[n - 1]);
    };
    const { result, elapsed } = await runRound(["a", "b"]);
    assert.equal(result.find((s) => s.siteId === "a").text, "new part one-final");
    assert.equal(result.find((s) => s.siteId === "b").text, "new partial");
    assert.ok(elapsed >= 3000, `不应在第一轮就结束，实际 ${elapsed}ms`);
  }

  // ChatGPT can think for 2m57s before revealing a completed answer.
  {
    pollProvider = () => [
      ...snapshot({ a: "Fast answer", b: "Late answer" }),
      { siteId: "c", siteName: "c", text: "Third answer" }
    ].map((section) => section.siteId === "b" && fakeNow < 177000
      ? { ...section, text: fakeNow < 90000 ? "" : "Partial answer", reason: "still-generating" }
      : section);
    const { result, elapsed } = await runRound(["a", "b", "c"]);
    assert.ok(elapsed >= 177000 && elapsed < 185000);
    assert.equal(result.find((section) => section.siteId === "b").text, "Late answer");
  }

  // A pane that never replies is released at the overall deadline.
  {
    pollProvider = () => snapshot({ a: "old answer", b: "done answer" });
    const { result, elapsed } = await runRound(["a", "b"]);
    assert.ok(elapsed >= 300000 && elapsed < 302000);
    assert.equal(result.find((section) => section.siteId === "a").text, "");
    assert.equal(result.find((section) => section.siteId === "b").text, "done answer");
  }

  /* 3.4 第 2 轮 prompt 要带上原问题、彼此答案与针对性要求 */
  {
    const prompt = context.buildRoundtablePrompt("原问题 Q", [
      { siteId: "a", siteName: "ChatGPT", text: "A 的答案" },
      { siteId: "b", siteName: "Gemini", text: "B 的答案" }
    ]);
    assert.match(prompt, /原问题 Q/);
    assert.match(prompt, /\[ChatGPT\]\nA 的答案/);
    assert.match(prompt, /\[Gemini\]\nB 的答案/);
    // 引导语与“只针对分歧作答”的要求都必须在场（t() 在这里回显键名）
    assert.match(prompt, /^roundtable_round2_lead/);
    assert.match(prompt, /roundtable_round2_answers/);
    assert.match(prompt, /roundtable_round2_ask$/);
    assert.equal(context.buildRoundtablePrompt("Q", []), "");
    assert.equal(context.buildRoundtablePrompt("Q", [{ siteName: "x", text: "   " }]), "");
  }

  /* 3.5 对照文本：并列列出、缺回复要有占位、原问题过长要截断 */
  {
    const text = context.buildRoundtableComparison("很长的原问题".repeat(40), [
      { siteId: "a", siteName: "ChatGPT", text: "A2" },
      { siteId: "b", siteName: "Gemini", text: "" }
    ]);
    assert.match(text, /^【圆桌第 2 轮对照】/);
    assert.match(text, /…/);
    assert.match(text, /\[Gemini\]\n\[未获取到回复\]/);
  }

  // 一个新问题会执行两轮。空输入可以接续本页此前发出的首轮。
  for (const resume of [false, true]) {
    const sends = [];
    const collected = [];
    let result = "";
    const siteIds = ["a", "b", "c"];
    Object.assign(context, {
      promptEl: { value: resume ? "" : "Original question" },
      lastManualBroadcast: resume ? { ok: true, message: "Original question", requestId: "sent-before", siteIds } : null,
      latestSendBySite: new Map(siteIds.map((id) => [id, { requestId: "sent-before", frame: { isConnected: true } }])),
      roundtableRun: null,
      activeSendRequest: null,
      currentTargetSiteIds: () => siteIds,
      splitOfflinePanes: (targets) => ({ targets, skipped: [] }),
      isStandaloneSite: () => false,
      setRoundtableButtonState: () => {},
      clearSentAttachments: () => {},
      waitActiveSendSettled: async () => {},
      recollectEmptySections: async (sections) => sections,
      waitRoundtableRound: async (_run, _ids, stage, requestId) => {
        collected.push(requestId);
        return stage === "roundtable_status_round1"
          ? snapshot({ a: "Alpha answer", b: "Beta answer", c: "Gamma answer" })
          : snapshot({ a: "Alpha review", b: "Beta review", c: "Gamma review" });
      },
      dispatchPromptToSites: async (message, ids, _files, options) => {
        sends.push({ message, ids, options });
        return { ok: true, requestId: options.peerPrompts ? "review" : "first" };
      },
      showRoundtableResult: (text) => { result = text; }
    });
    vm.runInContext(runRoundtableSource, context);
    await context.runRoundtable();
    assert.equal(sends.length, resume ? 1 : 2);
    assert.deepEqual(collected, [resume ? "sent-before" : "first", "review"]);
    const { peerPrompts } = sends.at(-1).options;
    assert.equal(peerPrompts.size, 3);
    assert.match(peerPrompts.get("a"), /Original question[\s\S]*Beta answer[\s\S]*Gamma answer/);
    assert.doesNotMatch(peerPrompts.get("a"), /Alpha answer/);
    assert.match(peerPrompts.get("b"), /Alpha answer[\s\S]*Gamma answer/);
    assert.doesNotMatch(peerPrompts.get("b"), /Beta answer/);
    assert.match(result, /Alpha review[\s\S]*Beta review[\s\S]*Gamma review/);
    assert.equal(context.lastManualBroadcast, null);
  }

  console.log("roundtable validation passed");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
