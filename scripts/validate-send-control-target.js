"use strict";

/**
 * 发送按钮必须"就近"取：ChatGPT 打开 Canvas 后页面里同时存在两个 composer，
 * 全页取第一个可见按钮会点到另一个 composer 的按钮——文本留在原输入框里，
 * 页面看起来毫无反应。这条行为是真机才暴露的，用假 DOM 钉住选择顺序。
 */

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");

const repoRoot = path.resolve(__dirname, "..");
const inputPath = path.join(repoRoot, "Side-by-Side AI", "content", "content-input.js");
const source = `${fs.readFileSync(inputPath, "utf8")}
globalThis.__sendTargetTestApi = { findSendControlNear };`;

function makeNode(name, options = {}) {
  const node = {
    name,
    parentElement: null,
    visible: options.visible !== false,
    enabled: options.enabled !== false,
    hits: options.hits || {},
    querySelectorAll(selector) {
      return this.hits[selector] || [];
    },
    contains() {
      return false;
    }
  };
  return node;
}

const nearButton = makeNode("near-send");
const farButton = makeNode("far-send");
const hiddenNear = makeNode("hidden-near", { visible: false });

const composer = makeNode("composer", { hits: { "#send-button": [hiddenNear, nearButton] } });
const main = makeNode("main", { hits: { "#send-button": [farButton] } });
nearButton.parentElement = composer;
composer.parentElement = main;
main.parentElement = null;

const input = makeNode("input");
input.parentElement = composer;

const context = vm.createContext({
  console,
  isVisible: (el) => Boolean(el?.visible),
  isEnabled: (el) => Boolean(el?.enabled),
  queryDeepAll: () => [],
  queryDeepFirstVisibleEnabled: () => farButton,
  waitFor: (predicate) => Promise.resolve(predicate()),
  isExternalFilePayload: () => false
});
context.globalThis = context;
vm.runInContext(source, context, { filename: inputPath });

const api = context.__sendTargetTestApi;

// 近处有可用的发送按钮：必须选它，而不是全页第一个可见的。
assert.equal(api.findSendControlNear(input, ["#send-button"]), nearButton, "应优先使用输入框附近的发送按钮");

// 附近只有隐藏按钮时会继续往上找，但全程都只有隐藏按钮就不能返回它。
const hiddenScope = makeNode("hidden-scope", { hits: { "#send-button": [hiddenNear] } });
const hiddenOuter = makeNode("hidden-outer", { hits: { "#send-button": [makeNode("hidden-far", { visible: false })] } });
hiddenScope.parentElement = hiddenOuter;
hiddenOuter.parentElement = null;
const input2 = makeNode("input2");
input2.parentElement = hiddenScope;
assert.equal(api.findSendControlNear(input2, ["#send-button"]), null, "隐藏按钮不能被当成可用发送控件");

// 没有输入框或没有选择器时直接返回 null，不抛错。
assert.equal(api.findSendControlNear(null, ["#send-button"]), null);
assert.equal(api.findSendControlNear(input, []), null);

console.log("send control targeting validation passed");
