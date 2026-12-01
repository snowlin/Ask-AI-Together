"use strict";

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const repoRoot = path.resolve(__dirname, "..");
const extensionRoot = path.join(repoRoot, "Side-by-Side AI");

function read(relPath) {
  return fs.readFileSync(path.join(extensionRoot, relPath), "utf8");
}

const legacyAppSource = read("legacy/app.js");
const legacyHtmlSource = read("legacy/index.html");
const optionsJsSource = read("ui/options/options.js");
const optionsHtmlSource = read("ui/options/options.html");
const optionsI18nSource = read("assets/options-i18n.js");
const textFormatSource = read("shared/text-format.js");

for (const source of [legacyAppSource, optionsJsSource]) {
  assert.match(source, /oa_combine_followup_enabled/);
  assert.match(source, /oa_combine_followup_text/);
  assert.match(source, /combineFollowupFooterText/);
  assert.doesNotMatch(source, /if \(!combineFollowupEnabled\) return "";/);
  assert.match(source, /function combineFollowupFooterText\(existingPrompt = ""\) \{\s*if \(String\(existingPrompt \|\| ""\)\.trim\(\)\) return "";\s*return String\(combineFollowupText \|\| ""\)\.trim\(\);\s*\}/);
  assert.doesNotMatch(source, /footerText:\s*t\(["']combine_(?:latest_prompt_hint|footer)["']\)/);
  assert.doesNotMatch(source, /String\(existingPrompt \|\| ""\)\.trim\(\) \|\| t\(["']combine_(?:latest_prompt_hint|footer)["']\)/);
}

for (const source of [legacyHtmlSource, optionsHtmlSource]) {
  assert.match(source, /data-settings-tab="template"/);
  assert.match(source, /id="settings-tab-template"/);
  assert.match(source, /id="combine-followup-text"/);
  assert.match(source, /id="save-combine-followup"/);
}

for (const source of [legacyAppSource, optionsI18nSource]) {
  assert.match(source, /template_tab:\s*"(?:模板|Template)"/);
  assert.match(source, /combine_template_placeholder:\s*"[^"]+"/);
  assert.match(source, /combine_template_saved:\s*"[^"]+"/);
}

assert.match(textFormatSource, /return body \+ separator \+ footer;/);

const context = { globalThis: {} };
context.globalThis = context;
vm.createContext(context);
vm.runInContext(textFormatSource, context, { filename: "text-format.js" });

const buildCombinedLatestPrompt = context.AskAiTogetherTextFormat.buildCombinedLatestPrompt;
const sections = [{ siteName: "ChatGPT", text: "Answer" }];

assert.equal(
  buildCombinedLatestPrompt(sections, "", { unavailableText: "[Unavailable]", footerText: "" }),
  "[ChatGPT]\nAnswer\n\n---------\n\n"
);
assert.equal(
  buildCombinedLatestPrompt(sections, "", { unavailableText: "[Unavailable]", footerText: "Compare these answers" }),
  "[ChatGPT]\nAnswer\n\n---------\n\nCompare these answers"
);
assert.equal(
  buildCombinedLatestPrompt(sections, "Explain the diff", { unavailableText: "[Unavailable]", footerText: "Compare these answers" }),
  "[ChatGPT]\nAnswer\n\n---------\n\nExplain the diff"
);
assert.equal(
  buildCombinedLatestPrompt(sections, "", { unavailableText: "[Unavailable]" }),
  "[ChatGPT]\nAnswer\n\n---------\n\n"
);

async function validateCombinePanelRefresh() {
  let sections = [{ siteName: "ChatGPT", text: "Previous answer" }];
  let panelText = "";
  let status = "";
  Object.assign(context, {
    mentionSiteIds: [],
    selectedSiteIds: ["chatgpt", "chatgpt"],
    splitOfflinePanes: (ids) => ({ targets: ids, skipped: [] }),
    combineLatestBtnEl: null,
    legacyRuntimeTransport: {
      collectLatest(ids) {
        assert.deepEqual(Array.from(ids), ["chatgpt"]);
        return sections;
      }
    },
    COMBINE_LATEST_TIMEOUT_MS: 3000,
    normalizeCollectedResponseText: context.AskAiTogetherTextFormat.normalizeCollectedResponseText,
    buildCombinedLatestPrompt,
    showRoundtableResult: (text) => { panelText = text; },
    t: (key) => key,
    formatText: (_template, { merged, total }) => `${merged}/${total}`,
    setSendStatus: (text) => { status = text; }
  });
  const combineSource = legacyAppSource.match(/^async function combineLatestResponsesIntoPrompt\(\) \{[\s\S]*?^\}/m)[0];
  vm.runInContext(combineSource, context, { filename: "legacy/app.js" });

  await context.combineLatestResponsesIntoPrompt();
  assert.match(panelText, /Previous answer/);
  assert.equal(status, "1/1");

  sections = [{ siteName: "ChatGPT", text: "", status: "response-empty" }];
  await context.combineLatestResponsesIntoPrompt();
  assert.match(panelText, /Unavailable \(response-empty\)/);
  assert.doesNotMatch(panelText, /Previous answer/);
  assert.equal(status, "0/1");
}

validateCombinePanelRefresh().then(() => {
  console.log("combine follow-up template validation passed");
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
