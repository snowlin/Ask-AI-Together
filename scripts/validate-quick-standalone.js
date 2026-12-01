"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../Side-by-Side AI/legacy/app.js"), "utf8");
const sites = [
  { id: "custom-quick", name: "AWS Quick", url: "https://quick.aws.com/" },
  { id: "custom-tenant", name: "Quick tenant", url: "https://team.quick.aws.com/sn" },
  { id: "custom-other", name: "Other", url: "https://quick.aws.com.example.org/" }
];
const createdWindows = [];
const context = vm.createContext({
  URL,
  standaloneSiteIds: [],
  getSiteById: (id) => sites.find((site) => site.id === id),
  siteUrlState: { "custom-quick": "https://us-east-1.signin.aws/" },
  isHttpUrl: (url) => /^https?:\/\//.test(url),
  document: { createElement: () => ({ dataset: {} }) },
  t: (key) => key,
  chrome: {
    tabs: { query: async () => [] },
    windows: { create: async ({ url }) => { createdWindows.push(url); } }
  }
});
const functions = source.match(/^(?:async )?function \w+\([\s\S]*?^}/gm);
for (const name of ["escapeHtml", "createPane", "createStandalonePane", "requiresStandaloneWindow",
  "isStandaloneSite", "setSiteStandalone", "openSiteWindow"]) {
  const declaration = functions.find((code) => code.startsWith(`function ${name}(`)
    || code.startsWith(`async function ${name}(`));
  if (declaration) vm.runInContext(declaration, context);
}

async function main() {
  assert.equal(context.isStandaloneSite("custom-quick"), true);
  assert.equal(context.isStandaloneSite("custom-tenant"), true);
  assert.equal(context.isStandaloneSite("custom-other"), false);
  const pane = context.createPane(sites[0]);
  assert.equal(pane.className, "pane is-standalone");
  assert.match(pane.innerHTML, /standalone_aws_quick_login/);
  assert.match(pane.innerHTML, /pane-standalone-launch/);
  assert.doesNotMatch(pane.innerHTML, /<iframe|pane-standalone-back/);
  context.setSiteStandalone("custom-quick", false);
  assert.equal(context.isStandaloneSite("custom-quick"), true);
  await context.openSiteWindow(sites[0]);
  assert.deepEqual(createdWindows, ["https://quick.aws.com/"]);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
