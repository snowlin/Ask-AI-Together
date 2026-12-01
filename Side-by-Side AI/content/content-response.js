"use strict";

function collectTextFromNode(node) {
  return String(node?.innerText || node?.textContent || "")
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(/\u00a0/g, " ")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
}

let lastSubmittedPromptText = "";

const ASSISTANT_MESSAGE_SELECTOR = [
  '[data-markdown-text-style="assistant-message"]',
  ".agent-chat__bubble--ai .hyc-common-markdown",
  ".agent-chat__conv--ai__speech_show .hyc-common-markdown",
  '[data-message-author-role="assistant"]',
  '[data-role="assistant"]',
  '[data-testid*="assistant"]'
].join(", ");
const USER_MESSAGE_SELECTOR = '[data-message-author-role="user"], [data-role="user"], [data-testid*="user"], [data-markdown-text-style="user-message"]';
const CLAUDE_RESPONSE_HEADING_SELECTOR = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  '[role="heading"]',
  "[aria-level]"
];
const CLAUDE_RESPONSE_HEADING_RE = /^Claude responded\b\s*:?\s*/i;

function rememberSubmittedPromptText(text) {
  lastSubmittedPromptText = String(text || "");
}

function normalizeResponseCandidateText(text) {
  return String(text || "")
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(/\u00a0/g, " ")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
}

function assistantRootForNode(node) {
  return node?.closest?.(ASSISTANT_MESSAGE_SELECTOR) || null;
}

function isLikelyUserNode(node) {
  return Boolean(node?.closest?.(USER_MESSAGE_SELECTOR));
}

function hasDescendantMatching(node, selector) {
  return Boolean(node?.querySelectorAll?.(selector)?.length);
}

function nodeHasClass(node, className) {
  const list = node?.classList;
  return Boolean(list && (typeof list.contains === "function" ? list.contains(className) : list.has?.(className)));
}

function hasClaudeFontMessageSignal(node) {
  return nodeHasClass(node, "font-claude-message")
    || Boolean(node?.closest?.(".font-claude-message"))
    || hasDescendantMatching(node, ".font-claude-message");
}

function hasAssistantMessageSignal(node) {
  return Boolean(assistantRootForNode(node) || hasDescendantMatching(node, ASSISTANT_MESSAGE_SELECTOR));
}

function isClaudeAssistantMessageNode(node) {
  return hasClaudeFontMessageSignal(node) || hasAssistantMessageSignal(node) || hasClaudeResponseHeadingSignal(node);
}

function hasUserMessageSignal(node) {
  return Boolean(isLikelyUserNode(node) || hasDescendantMatching(node, USER_MESSAGE_SELECTOR));
}

function isGrokStatusLine(line) {
  const normalized = String(line || "").trim().replaceAll(/\s+/g, " ");
  if (!normalized || normalized.length > 48) return false;
  return /^(Thought|Thinking|Reasoning|Reasoned)(?:\s+(?:for|about)\s+(?:(?:a|an)\s+)?(?:\d+(?:\.\d+)?\s*)?(?:s|sec|secs|second|seconds|min|mins|minute|minutes))?\.?$/i.test(normalized);
}

function isClaudeResponseHeadingLine(line) {
  return CLAUDE_RESPONSE_HEADING_RE.test(String(line || "").trim());
}

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isGrokPromptUiText(text) {
  let remaining = normalizeResponseCandidateText(text).toLowerCase().replaceAll(/[.,;:|]/g, " ");
  if (!remaining) return true;
  const labels = ["ask grok", "new chat", "regenerate", "copied", "delete", "attach", "share", "retry", "more", "edit", "copy", "send", "user", "you", "grok"];
  for (const label of labels) {
    remaining = remaining.replaceAll(new RegExp(`(?:^|\\s)${escapeRegExp(label)}(?=\\s|$)`, "g"), " ");
  }
  return remaining.replaceAll(/\s+/g, "") === "";
}

function textContainsSubmittedPrompt(text, prompt) {
  const normalizedText = normalizeResponseCandidateText(text).toLowerCase();
  const normalizedPrompt = normalizeResponseCandidateText(prompt).toLowerCase();
  if (!normalizedPrompt) return false;
  if (normalizedText === normalizedPrompt) return true;
  return normalizedPrompt.length >= 8 && normalizedText.includes(normalizedPrompt);
}

function grokCandidateHasTextBeyondPromptUi(text, prompt) {
  const normalizedPrompt = normalizeResponseCandidateText(prompt).toLowerCase();
  return normalizeResponseCandidateText(text)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .some((line) => {
      const normalizedLine = line.toLowerCase();
      if (normalizedPrompt && normalizedLine.includes(normalizedPrompt)) {
        const remainder = normalizedLine.replaceAll(normalizedPrompt, "").trim();
        return Boolean(remainder) && !isGrokPromptUiText(remainder);
      }
      return !isGrokPromptUiText(line) && !isGrokStatusLine(line);
    });
}

function cleanResponseTextForSite(text, siteId = "") {
  const normalized = normalizeResponseCandidateText(text);
  if (siteId === "claude") {
    return normalized
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => !isClaudeResponseHeadingLine(line))
      .join("\n")
      .replaceAll(/\n{3,}/g, "\n\n")
      .trim();
  }
  if (siteId === "grok") {
    return normalized
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => !isGrokStatusLine(line))
      .join("\n")
      .replaceAll(/\n{3,}/g, "\n\n")
      .trim();
  }
  if (siteId !== "gemini") return normalized;

  return normalized
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return true;
      return !/^(Gemini\s*(說了|说了|said)\s*[:：]?|顯示思路|显示思路|Show (thinking|thoughts))$/i.test(line);
    })
    .join("\n")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
}

function candidateTextForNode(node, siteId = "") {
  return cleanResponseTextForSite(collectTextFromNode(node), siteId);
}

function isBlockedClaudeResponseContainer(node, inputEl) {
  if (!node || !isVisible(node)) return true;
  if (inputEl && (node === inputEl || node.contains(inputEl) || inputEl.contains(node))) return true;
  if (node.closest?.("textarea, input, button, nav, header, footer, aside, form, [contenteditable=\"true\"]")) return true;
  if (isLikelyUserNode(node) || hasUserMessageSignal(node)) return true;
  return false;
}

function hasClaudeResponseHeadingSignal(node) {
  if (!node?.querySelectorAll) return false;
  return Array.from(node.querySelectorAll(CLAUDE_RESPONSE_HEADING_SELECTOR.join(","))).some((heading) => {
    return isClaudeResponseHeadingNode(heading, null);
  });
}

function isClaudeResponseHeadingNode(node, inputEl) {
  if (!node || !isVisible(node)) return false;
  if (isBlockedClaudeResponseContainer(node, inputEl)) return false;
  const text = normalizeResponseCandidateText(node.getAttribute?.("aria-label") || collectTextFromNode(node));
  return isClaudeResponseHeadingLine(text);
}

function childElements(node) {
  return Array.from(node?.children || []);
}

function followingElementSiblings(node) {
  const parent = node?.parentElement;
  if (!parent) return [];
  const children = childElements(parent);
  const index = children.indexOf(node);
  return index >= 0 ? children.slice(index + 1) : [];
}

function cleanClaudeResponseCandidateNode(node, inputEl) {
  if (isBlockedClaudeResponseContainer(node, inputEl)) return "";
  const text = candidateTextForNode(node, "claude");
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const uiOnlyLines = new Set(["message actions", "copy", "retry", "edit", "share"]);
  if (lines.length && lines.every((line) => uiOnlyLines.has(line.toLowerCase()))) return "";
  return isClaudeResponseHeadingLine(text) ? "" : text;
}

function textFromClaudeHeadingScope(heading, inputEl) {
  let scope = heading;
  for (let depth = 0; scope && depth < 4; depth += 1, scope = scope.parentElement) {
    const siblingTexts = followingElementSiblings(scope)
      .map((node) => cleanClaudeResponseCandidateNode(node, inputEl))
      .filter(Boolean);
    if (siblingTexts.length) return siblingTexts[0];
  }

  const parentText = cleanClaudeResponseCandidateNode(heading.parentElement, inputEl);
  return parentText;
}

function extractClaudeLatestResponseText(inputEl) {
  const headings = queryDeepAll(CLAUDE_RESPONSE_HEADING_SELECTOR)
    .filter((node) => isClaudeResponseHeadingNode(node, inputEl));
  if (!headings.length) return "";
  sortNodesByScreenPosition(headings);
  for (let index = headings.length - 1; index >= 0; index -= 1) {
    const text = textFromClaudeHeadingScope(headings[index], inputEl);
    if (text) return text;
  }
  return "";
}

const CONVERSATION_SCOPE_SELECTOR = 'main, [role="main"], [data-testid*="conversation"], [class*="conversation"], article';
const UI_CHROME_LABELS = new Set([
  "copy", "edit", "retry", "regenerate", "share", "read aloud", "good response",
  "bad response", "more", "like", "dislike", "stop", "send", "new chat", "chatgpt", "you"
]);

function isInsideConversationScope(node) {
  return Boolean(node?.closest?.(CONVERSATION_SCOPE_SELECTOR));
}

function isUiChromeText(text) {
  const lines = normalizeResponseCandidateText(text).toLowerCase().split("\n").map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return true;
  return lines.every((line) => UI_CHROME_LABELS.has(line));
}

function isLikelyReplyNode(node, inputEl, siteId = "") {
  if (!node || node === inputEl || !isVisible(node)) return false;
  if (inputEl && (node === inputEl || node.contains(inputEl) || inputEl.contains(node))) return false;
  if (node.closest?.("textarea, input, button, nav, header, footer, aside")) return false;

  const assistantRoot = assistantRootForNode(node);
  if (assistantRoot) {
    if (inputEl && assistantRoot.contains(inputEl)) return false;
    const text = candidateTextForNode(assistantRoot, siteId);
    return text.length >= 1;
  }

  if (node.closest?.("form, [contenteditable=\"true\"]")) return false;
  if (isLikelyUserNode(node) || (siteId === "chatgpt" && hasUserMessageSignal(node))) return false;
  const text = candidateTextForNode(node, siteId);
  const lastPrompt = normalizeResponseCandidateText(lastSubmittedPromptText);
  if (lastPrompt && text === lastPrompt) return false;
  if (siteId === "grok" && !assistantRootForNode(node)) {
    if (hasUserMessageSignal(node) && !hasAssistantMessageSignal(node)) return false;
    if (textContainsSubmittedPrompt(text, lastPrompt) && !grokCandidateHasTextBeyondPromptUi(text, lastPrompt)) {
      return false;
    }
  }
  if (siteId === "claude" && isClaudeAssistantMessageNode(node) && text.length >= 1) return true;
  if ((siteId === "gemini" || siteId === "grok") && text.length >= 1) return true;
  // 短答本身就是完整回复（"Yes"、"同意"、"不需要"），不能按长度一律丢掉；
  // 只要落在会话主区域、并且不是页面按钮/菜单上的文案，一个字也算有效回复。
  if (text.length >= 1 && isInsideConversationScope(node) && !isUiChromeText(text)) return true;
  if (text.length < 12) return false;
  return true;
}

function sortNodesByScreenPosition(nodes) {
  nodes.sort((a, b) => {
    const ar = a.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    if (ar.bottom !== br.bottom) return ar.bottom - br.bottom;
    return ar.top - br.top;
  });
  return nodes;
}

function preferAssistantMarkedMatches(matches, siteId = "") {
  if (siteId !== "grok" && siteId !== "claude") return matches;
  if (siteId === "claude") {
    const fontMessageMatches = matches.filter((node) => hasClaudeFontMessageSignal(node));
    if (fontMessageMatches.length) return fontMessageMatches;
    const assistantSignalMatches = matches.filter((node) => hasAssistantMessageSignal(node));
    return assistantSignalMatches.length ? assistantSignalMatches : matches;
  }
  const assistantMatches = matches.filter((node) => {
    return Boolean(assistantRootForNode(node));
  });
  return assistantMatches.length ? assistantMatches : matches;
}

function latestReplyTextFromMatches(matches, siteId = "") {
  if (!matches.length) return "";
  const seen = new Set();
  const roots = [];
  const candidates = preferAssistantMarkedMatches(matches, siteId);
  for (const node of candidates) {
    const root = assistantRootForNode(node) || node;
    if (seen.has(root)) continue;
    seen.add(root);
    roots.push(root);
  }
  sortNodesByScreenPosition(roots);
  return candidateTextForNode(roots[roots.length - 1], siteId);
}

const FALLBACK_REPLY_SELECTORS = [
  '[data-message-author-role="assistant"]',
  '[data-role="assistant"]',
  '[data-testid*="assistant"]',
  "article",
  ".markdown",
  ".markdown-body",
  ".prose",
  '[role="article"]'
];

/**
 * 各家改版后 class 名换一轮，写死的选择器就全落空，界面上明明有答案却抓到空。
 * 最后一层按"语义类名"在会话主区域里捞，只在前面全空时才跑。
 */
const RELAXED_REPLY_SELECTORS = [
  'main [class*="markdown"]',
  'main [class*="message-content"]',
  'main [class*="answer"]',
  'main [class*="response"]',
  'main [class*="bubble"]',
  'main article',
  '[role="main"] article'
];

// 采集失败时把"走到哪一步、几条候选、几条被拒"带到上层，
// 面板上就能直接显示 (response-empty: strict:0/0) 这类可定位的线索。
let lastExtractionDiagnostic = { path: "none", matched: 0, accepted: 0, relaxed: 0 };

function readLastExtractionDiagnostic() {
  return lastExtractionDiagnostic;
}

function recordExtraction(path, matched, accepted, relaxed = 0) {
  lastExtractionDiagnostic = { path, matched, accepted, relaxed };
}

function extractLatestResponseText() {
  const site = currentSite() || GENERIC_SITE;
  const inputEl = findFirst(site.inputSelectors);
  recordExtraction("none", 0, 0);
  if (site.id === "claude") {
    const claudeText = extractClaudeLatestResponseText(inputEl);
    if (claudeText) {
      recordExtraction("claude-heading", 1, 1);
      return claudeText;
    }
  }
  const selectors = RESPONSE_SELECTORS[site.id] || [];
  const explicitCandidates = queryDeepAll(site.id === "gemini" && selectors.length
    ? [selectors.join(",")]
    : selectors);
  const explicitMatches = explicitCandidates.filter((node) => isLikelyReplyNode(node, inputEl, site.id)
    && (site.id !== "gemini" || candidateTextForNode(node, site.id)));
  if (explicitMatches.length) {
    recordExtraction("strict", explicitCandidates.length, explicitMatches.length);
    if (site.id === "gemini") {
      return candidateTextForNode(explicitMatches.at(-1), site.id);
    }
    return latestReplyTextFromMatches(explicitMatches, site.id);
  }

  const fallbackCandidates = queryDeepAll(FALLBACK_REPLY_SELECTORS);
  const fallbackMatches = fallbackCandidates.filter((node) => isLikelyReplyNode(node, inputEl, site.id));
  if (fallbackMatches.length) {
    recordExtraction("fallback", fallbackCandidates.length, fallbackMatches.length);
    return latestReplyTextFromMatches(fallbackMatches, site.id);
  }

  const relaxedCandidates = queryDeepAll(RELAXED_REPLY_SELECTORS);
  const relaxedMatches = relaxedCandidates.filter((node) => isLikelyReplyNode(node, inputEl, site.id));
  if (relaxedMatches.length) {
    recordExtraction("relaxed", explicitCandidates.length, 0, relaxedMatches.length);
    return latestReplyTextFromMatches(relaxedMatches, site.id);
  }

  recordExtraction("none", Math.max(explicitCandidates.length, fallbackCandidates.length), 0, relaxedCandidates.length);
  return "";
}

function collectReplyNodes(site, inputEl) {
  if (site.id === "claude") {
    const claudeHeadingMatches = queryDeepAll(CLAUDE_RESPONSE_HEADING_SELECTOR)
      .filter((node) => isClaudeResponseHeadingNode(node, inputEl))
      .map((heading) => {
        let scope = heading;
        for (let depth = 0; scope && depth < 4; depth += 1, scope = scope.parentElement) {
          const match = followingElementSiblings(scope).find((node) => cleanClaudeResponseCandidateNode(node, inputEl));
          if (match) return match;
        }
        return heading.parentElement;
      })
      .filter(Boolean);
    if (claudeHeadingMatches.length) return claudeHeadingMatches;
  }

  const selectors = RESPONSE_SELECTORS[site.id] || [];
  const explicitMatches = queryDeepAll(selectors).filter((node) => isLikelyReplyNode(node, inputEl, site.id));
  if (explicitMatches.length) return preferAssistantMarkedMatches(explicitMatches, site.id);

  const fallbackMatches = queryDeepAll(FALLBACK_REPLY_SELECTORS).filter((node) => isLikelyReplyNode(node, inputEl, site.id));
  return preferAssistantMarkedMatches(fallbackMatches, site.id);
}
