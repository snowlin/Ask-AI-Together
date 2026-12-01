const STORAGE_KEYS = {
  selectedSites: "oa_selected_sites",
  history: "oa_history",
  customSites: "oa_custom_sites",
  siteOrder: "oa_site_order",
  themeMode: "oa_theme_mode",
  siteUrlState: "oa_site_url_state",
  localeMode: "oa_locale_mode",
  historySummaryEnabled: "oa_history_summary_enabled",
  historySummaryUrl: "oa_history_summary_url",
  historySummaryModel: "oa_history_summary_model",
  panesPerRow: "oa_panes_per_row",
  launchMode: "oa_mode",
  combineFollowupEnabled: "oa_combine_followup_enabled",
  combineFollowupText: "oa_combine_followup_text",
  standaloneSites: "oa_standalone_sites"
};

const providerCatalog = window.AskAiTogetherProviderCatalog;
const textFormat = window.AskAiTogetherTextFormat;
const historyService = window.AskAiTogetherHistoryService;
const BUILTIN_SITES = providerCatalog?.getBuiltInSiteEntries?.() || [];
const BUILTIN_SITE_HOSTS = providerCatalog?.getHostMap?.() || {};
const defaultSiteIds = providerCatalog?.defaultBuiltInSiteIds || ["chatgpt", "claude", "gemini"];

window.__ASK_AI_TOGETHER_RUNTIME__?.markBootstrapped?.({
  mode: "legacy",
  frameRole: "extension-page",
  state: "legacy-runtime-ready"
});
window.__ASK_AI_TOGETHER_RUNTIME__?.registerProviderDefinitions?.(
  providerCatalog?.getBuiltInProviders?.({ mode: "legacy" }) || [],
  { mode: "legacy" }
);

let selectedSiteIds = [];
let siteUrlState = {};
let customSites = [];
let siteOrder = [];
let paneRatios = [];
let rowRatios = [];
let themeMode = "system";
let pendingHistoryBySite = {};
let isComposing = false;
let mentionState = null;
let mentionSiteIds = [];
let localeMode = "auto";
let pendingAttachments = [];
let focusedSiteId = null;
let paneFocusButtonPosBySite = {};
let historySummaryEnabled = false;
let historySummaryUrl = "http://127.0.0.1:11434";
let historySummaryModel = "qwen2.5:7b-instruct";
let panesPerRow = 0;
let launchMode = "legacy";
let combineFollowupEnabled = false;
let combineFollowupText = "";
let standaloneSiteIds = [];
let combineFollowupStatusTimer = 0;
let inputBubbleCollapsed = false;
const pendingLatestResponseRequests = new Map();
const learnedIframeOriginBySiteId = new Map();
let activeSendRequest = null;
const HISTORY_URL_PATCH_WINDOW_MS = 25000;
const paneCacheBySite = new Map();
const latestSendBySite = new Map();
let lastManualBroadcast = null;
const SEND_PROGRESS_TIMEOUT_MS = 15000;

const panesEl = document.getElementById("panes");
const promptEl = document.getElementById("prompt");
const inputBubbleEl = document.getElementById("input-bubble");
const inputBubbleToggleEl = document.getElementById("input-bubble-toggle");
const historyListEl = document.getElementById("history-list");
const siteCheckboxesEl = document.getElementById("site-checkboxes");
const panelBackdropEl = document.getElementById("panel-backdrop");
const paneFocusBackdropEl = document.getElementById("pane-focus-backdrop");
const rightPanelEl = document.getElementById("right-panel");
const historyPanelEl = document.getElementById("history-panel");
const panelTitleEl = document.getElementById("panel-title");
const settingsSidebarEl = document.querySelector(".settings-sidebar");
const mentionDropdownEl = document.getElementById("mention-dropdown");
const mentionChipsEl = document.getElementById("mention-chips");
const attachmentChipsEl = document.getElementById("attachment-chips");
const historySummaryEnabledEl = document.getElementById("history-summary-enabled");
const historySummaryUrlEl = document.getElementById("history-summary-url");
const historySummaryModelEl = document.getElementById("history-summary-model");
const historySummaryConfigEl = document.getElementById("history-summary-config");
const testHistorySummaryBtnEl = document.getElementById("test-history-summary");
const historySummaryTestResultEl = document.getElementById("history-summary-test-result");
const combineFollowupEnabledEl = document.getElementById("combine-followup-enabled");
const combineFollowupTextEl = document.getElementById("combine-followup-text");
const combineFollowupStatusEl = document.getElementById("combine-followup-status");
const usageShortcutExitKeyEl = document.getElementById("usage-shortcut-exit-key");
const combineLatestBtnEl = document.getElementById("combine-latest");
const roundtableBtnEl = document.getElementById("roundtable");
const roundtableResultEl = document.getElementById("roundtable-result");
const roundtableResultTitleEl = document.getElementById("roundtable-result-title");
const roundtableResultBodyEl = document.getElementById("roundtable-result-body");
const roundtableResultCopyEl = document.getElementById("roundtable-result-copy");
const roundtableResultInsertEl = document.getElementById("roundtable-result-insert");
const roundtableResultCloseEl = document.getElementById("roundtable-result-close");
const sendBtnEl = document.getElementById("send");
const sendStatusEl = document.getElementById("send-status");

const mediaDark = window.matchMedia("(prefers-color-scheme: dark)");
const I18N = {
  zh: {
    input_bubble_aria: "输入与操作",
    toolbar_aria: "工具栏",
    settings_title: "设置",
    history_title: "历史",
    combine_latest: "汇总最新回复",
    combine_latest_loading: "汇总中…",
    combine_latest_prompt_hint: "请在这里写你的要求",
    combine_latest_unavailable: "[未获取到回复]",
    roundtable: "圆桌讨论",
    roundtable_title: "圆桌讨论（两轮）",
    roundtable_running: "圆桌进行中，点击停止",
    roundtable_status_round1: "圆桌第 1 轮：等待 {sites} 生成完成（{done}/{total}）",
    roundtable_status_round2: "圆桌第 2 轮：等待彼此回应（{done}/{total}）",
    roundtable_status_collect2: "第 1 轮完成，正在把彼此的回答发给各家…",
    roundtable_no_responses: "第 1 轮没有取到任何回复，圆桌已停止。",
    roundtable_too_few: "第 1 轮只有 {sites} 给出了回复，第 2 轮已跳过（没有第二方可以对照）。",
    roundtable_cancelled: "圆桌已停止。",
    roundtable_done: "圆桌第 2 轮收到 {done}/{total} 家互评，结果已放到面板。",
    roundtable_need_prompt: "请先输入问题，再开始圆桌。",
    roundtable_need_sites: "圆桌至少需要两个分屏站点参与。",
    roundtable_round2_lead: "我同时把同一个问题发给了多个 AI，原问题是：",
    roundtable_round2_answers: "以下是其他 AI 的回答，供你对照：",
    roundtable_round2_ask: "请只针对分歧作答：\n1. 列出你不认同对方观点的关键点，并说明理由；\n2. 如果对方的论证说服了你，明确写出你修正后的结论；\n3. 最后给出你的最终结论（不要复述双方已经一致的部分）。",
    roundtable_result_header: "【圆桌第 2 轮对照】原问题：{prompt}",
    roundtable_result_title: "圆桌第 2 轮对照",
    roundtable_result_copy: "复制",
    roundtable_result_insert: "放入输入框",
    roundtable_result_close: "关闭结果面板",
    roundtable_result_copied: "已复制到剪贴板。",
    roundtable_result_inserted: "已放入输入框，可以修改后再发送。",
    roundtable_result_empty: "第 2 轮没有取到任何回复。",
    minimize_input: "收起输入框",
    restore_input: "恢复输入框",
    new_chat: "新聊天",
    selected_sites: "已选择站点",
    prompt_label: "输入问题",
    prompt_placeholder_default: "输入问题，@ 单独 AI，# 放大 AI；回车发送（Shift+Enter 换行）",
    prompt_placeholder_focus: "输入问题，{shortcut} 退出放大（Shift+Enter 换行）",
    send: "发送",
    sending_message: "正在发送到 {sites}（{done}/{total}）。",
    sending_waiting_page: "{sites} 已提交，等待页面出现变化（{done}/{total}）。",
    sending_timeout: "{sites} 仍未回传页面变化，已恢复操作。",
    sending_failed_reason: "{sites} 发送失败（{reason}）。",
    close: "关闭",
    settings_categories: "设置类别",
    sites_tab: "站点",
    template_tab: "模板",
    layout_tab: "布局",
    appearance_tab: "外观",
    about_tab: "关于",
    usage_tab: "使用说明",
    sites_subtitle: "站点选择与排序",
    usage_subtitle: "快捷键与输入规则",
    usage_login_first: "先去各 AI 站点登录账号，再使用本 extension。",
    usage_shortcut_at: "@ 选择单独 AI 作为发送目标",
    usage_shortcut_hash: "# 选择并放大单个 AI",
    usage_icon_summary: "汇总图标会抓取当前各 AI 最新回复，并整理到输入框里，供你继续写要求。",
    usage_icon_roundtable: "圆桌图标会自动跑两轮：先广播原问题，等各家答完后把彼此的回答发给对方，让它们只针对分歧重答，最后把第 2 轮回答汇总到输入框。",
    usage_icon_settings: "设置图标用于选择站点、布局、语言和历史摘要配置。",
    usage_icon_history: "历史图标用于查看并恢复之前保存的会话入口。",
    usage_icon_new_chat: "新聊天图标会通知当前已打开的站点新建会话。",
    usage_long_text_warning: "长文本在部分站点注入时会比较慢，浏览器偶尔出现“未响应”提示属于正常情况，请耐心等待。",
    usage_shortcut_exit: "退出放大",
    usage_shortcut_send: "Enter 发送消息",
    usage_shortcut_newline: "Shift + Enter 换行",
    usage_shortcut_mention_nav: "↑ / ↓ 切换 @/# 候选项，Enter 选中",
    usage_shortcut_mention_pick: "数字 1-9 快速选中 @/# 候选项",
    usage_issues: "问题反馈",
    about_subtitle: "支持项目",
    about_support_text: "如果这个扩展对你有帮助，欢迎请我喝咖啡。",
    buy_me_a_coffee: "Buy Me a Coffee",
    save: "保存",
    add_site: "添加站点",
    site_name: "站点名称",
    site_url: "站点地址",
    site_name_placeholder: "站点名称，例如 Perplexity…",
    site_url_placeholder: "站点地址，例如 https://www.perplexity.ai/…",
    cancel: "取消",
    add: "添加",
    theme_mode: "主题模式",
    language_mode: "语言",
    history_settings_tab: "历史显示",
    history_settings_subtitle: "历史标题显示策略",
    history_summary_enable: "使用本地 Ollama 生成历史摘要",
    ollama_url: "Ollama URL",
    ollama_model: "Ollama 模型",
    test_connection: "测试连接",
    testing: "测试中…",
    test_connection_ok: "连接成功：{reply}",
    test_connection_failed: "连接失败：{reason}",
    test_connection_need_input: "请先填写 Ollama URL 和模型",
    test_connection_http: "HTTP {status}",
    test_connection_empty: "接口已连通，但没有返回内容",
    ollama_url_placeholder: "例如 http://127.0.0.1:11434…",
    ollama_model_placeholder: "例如 qwen2.5:7b-instruct…",
    ai_tag: "AI",
    language_auto: "跟随浏览器",
    language_zh: "中文",
    language_en: "English",
    theme_system: "跟随系统",
    theme_light: "白色",
    theme_dark: "黑色",
    clear: "清空",
    history_subtitle: "点击历史中的站点链接可回到对应页面",
    delete: "删除",
    drag_sort: "拖拽排序",
    open_site: "打开站点",
    remove: "移除",
    image_paste_only: "支持文件粘贴/拖入",
    image_attachment: "附件",
    image_placeholder_history: "[附件]",
    new_chat_history: "[新会话]",
    open_chat_tab: "新标签打开",
    reload_pane: "重新加载面板",
    focus_pane: "放大此站点",
    unfocus_pane: "退出放大",
    standalone_enter: "改为独立窗口打开",
    standalone_focus: "聚焦独立窗口",
    standalone_back: "放回分屏",
    standalone_launch: "打开窗口",
    standalone_aws_quick_login: "AWS Quick 需要在独立浏览器窗口中登录和使用。",
    standalone_body_title: "此站点在独立窗口中运行",
    standalone_body_desc: "点击下方「放回分屏」或工具栏图标即可恢复。独立窗口的站点不参与广播、合并最新和圆桌采集，也不会出现在 @ 定向的目标里。",
    standalone_skipped: "{sites} 已设为独立窗口，本次广播已跳过，请在窗口内手动发送。",
    no_live_pane: "当前没有已打开的分屏面板，请先打开至少一个站点。",
    no_live_pane_skipped: "{sites} 当前没有打开的面板，本次已跳过。",
    combine_done_summary: "已合并 {merged}/{total} 个面板的回复。",
    combine_result_title: "合并最新回复",
    panes_per_row: "每排站点数",
    panes_per_row_all: "全部并排",
    panes_per_row_1: "1 个",
    panes_per_row_2: "2 个",
    panes_per_row_3: "3 个",
    panes_per_row_4: "4 个",
    skip_to_input: "跳到输入框",
    custom_site_permission_required: "需要授权该站点后，才能自动输入和发送。请在弹窗中允许站点权限。",
    custom_site_permission_denied: "以下站点未授权，已取消启用：{sites}",
    mode_tab: "模式",
    mode_subtitle: "选择点击扩展图标时的启动模式。",
    mode_legacy: "默认模式（分屏页）",
    mode_windows: "兼容模式（多窗口平铺）",
    mode_hint: "先使用默认模式。Perplexity 默认模式用不了，需要兼容模式。其他 AI 网站如果打不开、空白或不能正常使用，也切换到兼容模式。",
    combine_template_subtitle: "保存自定义 follow-up 模板；输入框为空时，Combine Latest 会自动追加它。",
    combine_template_enable: "输入框为空时使用默认 follow-up 模板",
    combine_template_label: "自定义 follow-up 模板",
    combine_template_placeholder: "请在这里写你的要求",
    combine_template_saved: "已保存。"
  },
  en: {
    input_bubble_aria: "Input and actions",
    toolbar_aria: "Toolbar",
    settings_title: "Settings",
    history_title: "History",
    combine_latest: "Combine Latest",
    combine_latest_loading: "Combining…",
    combine_latest_prompt_hint: "Write your request here",
    combine_latest_unavailable: "[Unavailable]",
    roundtable: "Roundtable",
    roundtable_title: "Roundtable (2 rounds)",
    roundtable_running: "Roundtable running — click to stop",
    roundtable_status_round1: "Round 1: waiting for {sites} to finish ({done}/{total})",
    roundtable_status_round2: "Round 2: waiting for cross-replies ({done}/{total})",
    roundtable_status_collect2: "Round 1 done — sending each answer to the others…",
    roundtable_no_responses: "Round 1 returned no usable answers. Roundtable stopped.",
    roundtable_too_few: "Only {sites} answered round 1 — round 2 skipped (nothing to compare against).",
    roundtable_cancelled: "Roundtable stopped.",
    roundtable_done: "Round 2 received {done}/{total} peer reviews. See the result panel.",
    roundtable_need_prompt: "Type a question before starting the roundtable.",
    roundtable_need_sites: "A roundtable needs at least two pane sites.",
    roundtable_round2_lead: "I sent the same question to several AIs at once. The question was:",
    roundtable_round2_answers: "Here are the other AIs' answers for comparison:",
    roundtable_round2_ask: "Answer only where you disagree:\n1. List the points you do not accept and why;\n2. If their reasoning changed your mind, state your corrected conclusion explicitly;\n3. End with your final conclusion (do not repeat what both sides already agree on).",
    roundtable_result_header: "[Roundtable · round 2 comparison] Original question: {prompt}",
    roundtable_result_title: "Round 2 comparison",
    roundtable_result_copy: "Copy",
    roundtable_result_insert: "Put in input",
    roundtable_result_close: "Close result panel",
    roundtable_result_copied: "Copied to clipboard.",
    roundtable_result_inserted: "Moved to the input box — edit it, then send.",
    roundtable_result_empty: "Round 2 returned no usable answers.",
    minimize_input: "Collapse input",
    restore_input: "Restore input",
    new_chat: "New Chat",
    selected_sites: "Selected Sites",
    prompt_label: "Prompt",
    prompt_placeholder_default: "Message… @ targets one AI, # expands one AI. Enter sends (Shift+Enter newline).",
    prompt_placeholder_focus: "Message… Press {shortcut} to exit expanded view (Shift+Enter newline).",
    send: "Send",
    sending_message: "Sending to {sites} ({done}/{total}).",
    sending_waiting_page: "{sites} submitted. Waiting for page updates ({done}/{total}).",
    sending_timeout: "{sites} did not report page updates yet. Controls are available again.",
    sending_failed_reason: "{sites} failed to send ({reason}).",
    close: "Close",
    settings_categories: "Settings categories",
    sites_tab: "Sites",
    template_tab: "Template",
    layout_tab: "Layout",
    appearance_tab: "Appearance",
    about_tab: "About",
    usage_tab: "Guide",
    sites_subtitle: "Site selection and sorting",
    usage_subtitle: "Shortcuts and input rules",
    usage_login_first: "Sign in on each AI site first, then use this extension.",
    usage_shortcut_at: "@ targets one AI for sending",
    usage_shortcut_hash: "# picks and expands one AI pane",
    usage_icon_summary: "The summary icon pulls the latest reply from each current AI and formats them into the prompt for follow-up instructions.",
    usage_icon_roundtable: "The roundtable icon runs two rounds: broadcast the question, wait for every AI to finish, send each answer to the others so they re-answer only where they disagree, then put round 2's answers in the prompt box.",
    usage_icon_settings: "The settings icon opens site, layout, language, and history summary configuration.",
    usage_icon_history: "The history icon opens saved session entries so you can jump back into them.",
    usage_icon_new_chat: "The new chat icon asks the currently open sites to start a fresh conversation.",
    usage_long_text_warning: "Large prompts can take longer to inject on some sites. If the browser briefly shows an unresponsive warning, that is expected. Please wait.",
    usage_shortcut_exit: "Exit expanded view",
    usage_shortcut_send: "Enter sends message",
    usage_shortcut_newline: "Shift + Enter inserts new line",
    usage_shortcut_mention_nav: "Up/Down switch @/# candidates, Enter confirms",
    usage_shortcut_mention_pick: "Number 1-9 quickly picks @/# candidates",
    usage_issues: "Issues",
    about_subtitle: "Support the project",
    about_support_text: "If this extension helps you, consider buying me a coffee.",
    buy_me_a_coffee: "Buy Me a Coffee",
    save: "Save",
    add_site: "Add Site",
    site_name: "Site Name",
    site_url: "Site URL",
    site_name_placeholder: "Site name, e.g. Perplexity…",
    site_url_placeholder: "Site URL, e.g. https://www.perplexity.ai/…",
    cancel: "Cancel",
    add: "Add",
    theme_mode: "Theme Mode",
    language_mode: "Language",
    history_settings_tab: "History Display",
    history_settings_subtitle: "History title strategy",
    history_summary_enable: "Use local Ollama to summarize history title",
    ollama_url: "Ollama URL",
    ollama_model: "Ollama model",
    test_connection: "Test connection",
    testing: "Testing…",
    test_connection_ok: "Connection OK: {reply}",
    test_connection_failed: "Connection failed: {reason}",
    test_connection_need_input: "Please enter Ollama URL and model first",
    test_connection_http: "HTTP {status}",
    test_connection_empty: "Connected but response is empty",
    ollama_url_placeholder: "e.g. http://127.0.0.1:11434…",
    ollama_model_placeholder: "e.g. qwen2.5:7b-instruct…",
    ai_tag: "AI",
    language_auto: "Follow Browser",
    language_zh: "Chinese",
    language_en: "English",
    theme_system: "System",
    theme_light: "Light",
    theme_dark: "Dark",
    clear: "Clear",
    history_subtitle: "Click site links in history to return to the corresponding page",
    delete: "Delete",
    drag_sort: "Drag to sort",
    open_site: "Open site",
    remove: "Remove",
    image_paste_only: "Files can be pasted/dropped",
    image_attachment: "Attachment",
    image_placeholder_history: "[Attachment]",
    new_chat_history: "[New chat]",
    open_chat_tab: "Open in new tab",
    reload_pane: "Reload pane",
    focus_pane: "Expand this site",
    unfocus_pane: "Exit expanded view",
    standalone_enter: "Open in its own window",
    standalone_focus: "Focus the window",
    standalone_back: "Return to split view",
    standalone_launch: "Open window",
    standalone_aws_quick_login: "Sign in and use AWS Quick in a separate browser window.",
    standalone_body_title: "This site runs in its own window",
    standalone_body_desc: "Use the button below or the toolbar icon to bring it back into the split view. Sites in their own window are skipped by broadcast, combine-latest and roundtable, and by @ targeting.",
    standalone_skipped: "{sites} open in their own window and were skipped by this broadcast. Send them from the window.",
    no_live_pane: "No split-view pane is open right now. Open at least one site first.",
    no_live_pane_skipped: "{sites} have no open pane right now and were skipped.",
    combine_done_summary: "Merged {merged}/{total} pane replies.",
    combine_result_title: "Combined latest replies",
    panes_per_row: "Panes per row",
    panes_per_row_all: "All in one row",
    panes_per_row_1: "1",
    panes_per_row_2: "2",
    panes_per_row_3: "3",
    panes_per_row_4: "4",
    skip_to_input: "Skip to input",
    custom_site_permission_required: "Please allow this site permission to enable auto input/send on custom sites.",
    custom_site_permission_denied: "Permission was not granted for: {sites}. They were not enabled.",
    mode_tab: "Mode",
    mode_subtitle: "Choose the launch mode when clicking the extension icon.",
    mode_legacy: "Default mode (split page)",
    mode_windows: "Compatibility mode (multi-window)",
    mode_hint: "Use Default mode first. Perplexity does not work in Default mode, so use Compatibility mode for it. If another AI site does not open, stays blank, or does not work correctly, switch to Compatibility mode too.",
    combine_template_subtitle: "Save a custom follow-up template; Combine Latest appends it when the prompt is empty.",
    combine_template_enable: "Use the default follow-up template when the prompt is empty",
    combine_template_label: "Custom follow-up template",
    combine_template_placeholder: "Write your request here",
    combine_template_saved: "Saved."
  }
};
let locale = "en";

function t(key) {
  return I18N[locale]?.[key] || I18N.en[key] || key;
}

function formatText(template, vars = {}) {
  return String(template).replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all));
}

function isApplePlatform() {
  const platform = String(navigator.userAgentData?.platform || navigator.platform || "");
  if (/mac|iphone|ipad|ipod/i.test(platform)) return true;
  const ua = String(navigator.userAgent || "");
  return /macintosh|iphone|ipad|ipod/i.test(ua);
}

function getFocusExitShortcutLabel() {
  return isApplePlatform() ? "Shift + Cmd + F" : "Shift + Ctrl + F";
}

function getFocusExitShortcutHtml() {
  if (isApplePlatform()) return "<kbd>Shift</kbd> + <kbd>Cmd</kbd> + <kbd>F</kbd>";
  return "<kbd>Shift</kbd> + <kbd>Ctrl</kbd> + <kbd>F</kbd>";
}

function updatePromptPlaceholder() {
  const key = focusedSiteId ? "prompt_placeholder_focus" : "prompt_placeholder_default";
  promptEl.setAttribute("placeholder", formatText(t(key), { shortcut: getFocusExitShortcutLabel() }));
}

function renderUsageGuide() {
  if (usageShortcutExitKeyEl) {
    usageShortcutExitKeyEl.innerHTML = getFocusExitShortcutHtml();
  }
}

function setHistorySummaryTestResult(message = "", state = "") {
  if (!historySummaryTestResultEl) return;
  historySummaryTestResultEl.textContent = message;
  historySummaryTestResultEl.classList.toggle("hidden", !message);
  historySummaryTestResultEl.classList.remove("is-success", "is-error", "is-loading");
  if (state) historySummaryTestResultEl.classList.add(`is-${state}`);
}

function setSendStatus(message = "", active = false) {
  if (!sendStatusEl) return;
  sendStatusEl.textContent = message;
  sendStatusEl.classList.toggle("hidden", !message);
  sendStatusEl.classList.toggle("is-active", active && !!message);
}

function setCombineFollowupStatus(message = "") {
  if (!combineFollowupStatusEl) return;
  if (combineFollowupStatusTimer) {
    window.clearTimeout(combineFollowupStatusTimer);
    combineFollowupStatusTimer = 0;
  }
  combineFollowupStatusEl.textContent = message;
  combineFollowupStatusEl.classList.toggle("hidden", !message);
  combineFollowupStatusEl.classList.remove("is-success", "is-error", "is-loading");
  if (message) {
    combineFollowupStatusEl.classList.add("is-success");
    combineFollowupStatusTimer = window.setTimeout(() => {
      combineFollowupStatusEl.textContent = "";
      combineFollowupStatusEl.classList.add("hidden");
      combineFollowupStatusEl.classList.remove("is-success");
      combineFollowupStatusTimer = 0;
    }, 3000);
  }
}

function syncInputBubbleToggleLabel() {
  if (!inputBubbleToggleEl) return;
  const key = inputBubbleCollapsed ? "restore_input" : "minimize_input";
  inputBubbleToggleEl.setAttribute("data-i18n-aria-label", key);
  inputBubbleToggleEl.setAttribute("data-i18n-title", key);
  inputBubbleToggleEl.setAttribute("aria-label", t(key));
  inputBubbleToggleEl.setAttribute("title", t(key));
  inputBubbleToggleEl.setAttribute("aria-expanded", String(!inputBubbleCollapsed));
  inputBubbleToggleEl.setAttribute("aria-pressed", String(inputBubbleCollapsed));
  inputBubbleToggleEl.querySelector(".input-bubble-toggle-minimize")?.classList.toggle("hidden", inputBubbleCollapsed);
  inputBubbleToggleEl.querySelector(".input-bubble-toggle-restore")?.classList.toggle("hidden", !inputBubbleCollapsed);
}

function preserveInputBubbleTogglePosition(previousToggleRect) {
  if (!inputBubbleEl || !inputBubbleToggleEl || !previousToggleRect) return;

  const nextToggleRect = inputBubbleToggleEl.getBoundingClientRect();
  const bubbleRect = inputBubbleEl.getBoundingClientRect();
  const nextLeft = bubbleRect.left + (previousToggleRect.left - nextToggleRect.left);
  const nextTop = bubbleRect.top + (previousToggleRect.top - nextToggleRect.top);
  const maxLeft = Math.max(0, window.innerWidth - bubbleRect.width);
  const maxTop = Math.max(0, window.innerHeight - bubbleRect.height);
  const clampedLeft = Math.max(0, Math.min(maxLeft, nextLeft));
  const clampedTop = Math.max(0, Math.min(maxTop, nextTop));

  inputBubbleEl.style.left = `${clampedLeft}px`;
  inputBubbleEl.style.top = "auto";
  inputBubbleEl.style.bottom = `${window.innerHeight - (clampedTop + bubbleRect.height)}px`;
  inputBubbleEl.style.transform = "none";
}

function setInputBubbleCollapsed(collapsed) {
  const previousToggleRect = inputBubbleToggleEl?.getBoundingClientRect();
  inputBubbleCollapsed = !!collapsed;
  inputBubbleEl?.classList.toggle("is-collapsed", inputBubbleCollapsed);
  syncInputBubbleToggleLabel();
  preserveInputBubbleTogglePosition(previousToggleRect);
  if (inputBubbleCollapsed) {
    hideMentionDropdown();
    if (!rightPanelEl.classList.contains("hidden") || !historyPanelEl.classList.contains("hidden")) {
      closePanels();
    }
    return;
  }
  promptEl.focus();
  autoResizePrompt();
}

function sendingSiteLabel(siteIds) {
  const names = siteIds
    .map((siteId) => getSiteById(siteId)?.name || siteId)
    .filter(Boolean);
  if (!names.length) return "AI";
  return names.join(", ");
}

function setPaneSendState(siteId, state = "") {
  const pane = document.querySelector(`.pane[data-site-id="${CSS.escape(siteId)}"]`);
  if (!pane) return;
  pane.classList.remove("is-sending", "is-awaiting-response");
  if (state === "sending") pane.classList.add("is-sending");
  if (state === "awaiting") pane.classList.add("is-awaiting-response");
}

async function flushUiFrame() {
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}

function pendingSendSubmittedCount(sendRequest) {
  return sendRequest
    ? Array.from(sendRequest.siteStates.values()).filter((state) =>
        ["submitted", "submitted-unacknowledged", "acknowledged", "timeout", "failed"].includes(state)
      ).length
    : 0;
}

function pendingSendAcknowledgedCount(sendRequest) {
  return sendRequest
    ? Array.from(sendRequest.siteStates.values()).filter((state) => ["acknowledged"].includes(state)).length
    : 0;
}

function renderActiveSendFeedback() {
  if (!activeSendRequest) {
    sendBtnEl?.classList.remove("is-sending");
    if (sendBtnEl) sendBtnEl.disabled = false;
    setSendStatus("", false);
    return;
  }

  const total = activeSendRequest.siteIds.length;
  const submitted = pendingSendSubmittedCount(activeSendRequest);
  const acknowledged = pendingSendAcknowledgedCount(activeSendRequest);
  const sites = sendingSiteLabel(activeSendRequest.siteIds);
  const controlsLocked = submitted < total;

  sendBtnEl?.classList.toggle("is-sending", controlsLocked);
  if (sendBtnEl) sendBtnEl.disabled = controlsLocked;

  if (submitted < total) {
    setSendStatus(formatText(t("sending_message"), { sites, done: submitted, total }), true);
    return;
  }

  if (acknowledged < total) {
    setSendStatus(formatText(t("sending_waiting_page"), { sites, done: acknowledged, total }), false);
    return;
  }

  setSendStatus("", false);
}

function finishSendingFeedback(requestId, timedOut = false) {
  if (!activeSendRequest || activeSendRequest.requestId !== requestId) return;
  window.clearTimeout(activeSendRequest.timeoutId);
  const { siteIds } = activeSendRequest;
  const failures = Array.from(activeSendRequest.failureReasons || []).map(([siteId, reason]) => ({
    siteId,
    reason
  }));
  siteIds.forEach((siteId) => setPaneSendState(siteId, ""));
  activeSendRequest = null;
  sendBtnEl?.classList.remove("is-sending");
  if (sendBtnEl) sendBtnEl.disabled = false;
  if (timedOut) {
    // 失败要说清原因：是找不到输入框、还是输入框被隐藏、还是按钮点不动。
    if (failures.length) {
      const sites = sendingSiteLabel(failures.map((item) => item.siteId));
      const reason = failures.map((item) => item.reason).filter(Boolean).join(", ");
      setSendStatus(formatText(t("sending_failed_reason"), { sites, reason }), false);
    } else {
      setSendStatus(formatText(t("sending_timeout"), { sites: sendingSiteLabel(siteIds) }), false);
    }
    window.setTimeout(() => {
      if (!activeSendRequest) setSendStatus("", false);
    }, 3200);
    return;
  }
  setSendStatus("", false);
}

function startSendingFeedback(siteIds, requestId) {
  if (activeSendRequest) {
    finishSendingFeedback(activeSendRequest.requestId, false);
  }
  siteIds.forEach((siteId) => setPaneSendState(siteId, "sending"));
  activeSendRequest = {
    requestId,
    siteIds: [...siteIds],
    siteStates: new Map(siteIds.map((siteId) => [siteId, "sending"])),
    failureReasons: new Map(),
    timeoutId: window.setTimeout(() => {
      finishSendingFeedback(requestId, true);
    }, SEND_PROGRESS_TIMEOUT_MS)
  };
  renderActiveSendFeedback();
}

function updateSendingFeedbackProgress(payload = {}) {
  if (!activeSendRequest) return;
  const requestId = String(payload.requestId || "");
  const siteId = String(payload.siteId || "");
  const phase = String(payload.phase || "");
  if (!requestId || requestId !== activeSendRequest.requestId || !activeSendRequest.siteStates.has(siteId)) return;

  activeSendRequest.siteStates.set(siteId, phase);
  if (phase === "failed") {
    activeSendRequest.failureReasons?.set(siteId, String(payload.reason || ""));
  }
  if (phase === "injecting" || phase === "sending") {
    setPaneSendState(siteId, "sending");
  } else if (phase === "submitted") {
    setPaneSendState(siteId, "awaiting");
  } else {
    setPaneSendState(siteId, "");
  }

  renderActiveSendFeedback();
  const terminal = Array.from(activeSendRequest.siteStates.values()).every((state) =>
    ["acknowledged", "timeout", "failed", "submitted-unacknowledged"].includes(state)
  );
  const hasNonAckTerminal = Array.from(activeSendRequest.siteStates.values()).some((state) =>
    ["timeout", "failed", "submitted-unacknowledged"].includes(state)
  );

  if (terminal) {
    finishSendingFeedback(requestId, hasNonAckTerminal);
  }
}

function detectLocale() {
  if (localeMode === "zh" || localeMode === "en") return localeMode;
  const lang = String(navigator.language || "").toLowerCase();
  return lang.startsWith("zh") ? "zh" : "en";
}

function applyI18n() {
  locale = detectLocale();
  document.documentElement.lang = locale === "zh" ? "zh-CN" : "en";

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (!key) return;
    el.textContent = t(key);
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (!key) return;
    el.setAttribute("placeholder", t(key));
  });
  document.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria-label");
    if (!key) return;
    el.setAttribute("aria-label", t(key));
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (!key) return;
    el.setAttribute("title", t(key));
  });
  updatePromptPlaceholder();
  renderUsageGuide();
  syncInputBubbleToggleLabel();

  const localeRadio = document.querySelector(`input[name="locale-mode"][value="${localeMode}"]`);
  if (localeRadio) localeRadio.checked = true;
}

async function loadLocaleMode() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.localeMode]);
  const saved = data[STORAGE_KEYS.localeMode];
  localeMode = ["auto", "zh", "en"].includes(saved) ? saved : "auto";
}

async function setLocaleMode(mode) {
  localeMode = mode;
  await chrome.storage.local.set({ [STORAGE_KEYS.localeMode]: mode });
  applyI18n();
  renderSiteSettings();
  renderMentionChips();
  renderAttachmentChips();
  renderHistorySummarySettings();
  applyFocusedPaneState();
  await renderHistory();
  panelTitleEl.textContent = !rightPanelEl.classList.contains("hidden") ? t("settings_title") : t("history_title");
}

async function loadLaunchMode() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.launchMode]);
  const saved = data[STORAGE_KEYS.launchMode];
  launchMode = ["legacy", "windows"].includes(saved) ? saved : "legacy";
}

async function setLaunchMode(mode) {
  launchMode = mode;
  await chrome.storage.local.set({ [STORAGE_KEYS.launchMode]: mode });
}

async function loadCombineFollowupConfig() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.combineFollowupEnabled,
    STORAGE_KEYS.combineFollowupText
  ]);
  combineFollowupEnabled = !!data[STORAGE_KEYS.combineFollowupEnabled];
  combineFollowupText = String(data[STORAGE_KEYS.combineFollowupText] || "").trim();
}

function renderCombineFollowupSettings() {
  if (combineFollowupEnabledEl) combineFollowupEnabledEl.checked = combineFollowupEnabled;
  if (combineFollowupTextEl) combineFollowupTextEl.value = combineFollowupText;
  setCombineFollowupStatus("");
}

async function saveCombineFollowupConfig() {
  combineFollowupEnabled = !!combineFollowupEnabledEl?.checked;
  combineFollowupText = String(combineFollowupTextEl?.value || "").trim();
  await chrome.storage.local.set({
    [STORAGE_KEYS.combineFollowupEnabled]: combineFollowupEnabled,
    [STORAGE_KEYS.combineFollowupText]: combineFollowupText
  });
  renderCombineFollowupSettings();
  setCombineFollowupStatus(t("combine_template_saved"));
}

function combineFollowupFooterText(existingPrompt = "") {
  if (String(existingPrompt || "").trim()) return "";
  return String(combineFollowupText || "").trim();
}

async function loadHistorySummaryConfig() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.historySummaryEnabled,
    STORAGE_KEYS.historySummaryUrl,
    STORAGE_KEYS.historySummaryModel
  ]);
  historySummaryEnabled = !!data[STORAGE_KEYS.historySummaryEnabled];
  const rawUrl = String(data[STORAGE_KEYS.historySummaryUrl] || "").trim();
  const rawModel = String(data[STORAGE_KEYS.historySummaryModel] || "").trim();
  if (rawUrl) historySummaryUrl = rawUrl;
  if (rawModel) historySummaryModel = rawModel;
}

async function loadPanesPerRow() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.panesPerRow]);
  const v = Number(data[STORAGE_KEYS.panesPerRow]);
  panesPerRow = [0, 1, 2, 3, 4].includes(v) ? v : 0;
}

async function setPanesPerRow(n) {
  panesPerRow = n;
  await chrome.storage.local.set({ [STORAGE_KEYS.panesPerRow]: n });
  renderPanes();
}

function renderHistorySummarySettings() {
  if (historySummaryEnabledEl) historySummaryEnabledEl.checked = historySummaryEnabled;
  if (historySummaryUrlEl) historySummaryUrlEl.value = historySummaryUrl;
  if (historySummaryModelEl) historySummaryModelEl.value = historySummaryModel;
  if (historySummaryConfigEl) historySummaryConfigEl.classList.toggle("hidden", !historySummaryEnabled);
  if (!historySummaryEnabled) setHistorySummaryTestResult("");
}

async function saveHistorySummaryConfig() {
  historySummaryEnabled = !!historySummaryEnabledEl?.checked;
  historySummaryUrl = String(historySummaryUrlEl?.value || "").trim() || "http://127.0.0.1:11434";
  historySummaryModel = String(historySummaryModelEl?.value || "").trim() || "qwen2.5:7b-instruct";
  await chrome.storage.local.set({
    [STORAGE_KEYS.historySummaryEnabled]: historySummaryEnabled,
    [STORAGE_KEYS.historySummaryUrl]: historySummaryUrl,
    [STORAGE_KEYS.historySummaryModel]: historySummaryModel
  });
  renderHistorySummarySettings();
}

async function testHistorySummaryConfig() {
  const rawUrl = String(historySummaryUrlEl?.value || "").trim();
  const rawModel = String(historySummaryModelEl?.value || "").trim();
  if (!rawUrl || !rawModel) {
    setHistorySummaryTestResult(t("test_connection_need_input"), "error");
    return;
  }

  const endpoint = `${rawUrl.replace(/\/+$/, "")}/api/generate`;
  const testPrompt = "Reply with one short word only.";

  setHistorySummaryTestResult(t("testing"), "loading");
  if (testHistorySummaryBtnEl) testHistorySummaryBtnEl.disabled = true;

  try {
    const timeout = new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error("timeout")), 10000);
    });
    const request = fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: rawModel,
        prompt: testPrompt,
        stream: false,
        options: { temperature: 0, num_predict: 24 }
      })
    });
    const response = await Promise.race([request, timeout]);
    if (!response.ok) {
      setHistorySummaryTestResult(formatText(t("test_connection_failed"), { reason: formatText(t("test_connection_http"), { status: response.status }) }), "error");
      return;
    }
    const data = await response.json();
    const reply = String(data?.response || "").trim();
    if (!reply) {
      setHistorySummaryTestResult(t("test_connection_empty"), "error");
      return;
    }
    const preview = reply.replaceAll(/\s+/g, " ").slice(0, 80);
    setHistorySummaryTestResult(formatText(t("test_connection_ok"), { reply: preview }), "success");
  } catch (error) {
    const reason = error instanceof Error ? error.message : "unknown error";
    setHistorySummaryTestResult(formatText(t("test_connection_failed"), { reason }), "error");
  } finally {
    if (testHistorySummaryBtnEl) testHistorySummaryBtnEl.disabled = false;
  }
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function getSiteById(id) {
  return allSites().find((site) => site.id === id);
}

function allSites() {
  return [...BUILTIN_SITES, ...customSites];
}

function orderedSites() {
  const map = new Map(allSites().map((site) => [site.id, site]));
  const ordered = [];
  siteOrder.forEach((id) => {
    const site = map.get(id);
    if (site) ordered.push(site);
    map.delete(id);
  });
  map.forEach((site) => ordered.push(site));
  return ordered;
}

function getFavicon(url) {
  try {
    const host = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?domain=${host}&sz=64`;
  } catch (_error) {
    return "";
  }
}

function renderPanes() {
  // 内置站点的独立窗口标记没有任何意义，遇到就丢掉并回写，避免下次启动又冒出来。
  const purgedStandalone = standaloneSiteIds.filter((siteId) => siteId.startsWith("custom-"));
  if (purgedStandalone.length !== standaloneSiteIds.length) {
    standaloneSiteIds = purgedStandalone;
    saveStandaloneSites();
  }
  const selectedSet = new Set(selectedSiteIds);
  const sites = orderedSites().filter((site) => selectedSet.has(site.id));

  panesEl.classList.remove("panes-per-row-0", "panes-per-row-1", "panes-per-row-2", "panes-per-row-3", "panes-per-row-4");
  panesEl.classList.add(`panes-per-row-${panesPerRow}`);

  if (!sites.length) {
    exitPaneFocus();
    panesEl.innerHTML = "";
    return;
  }

  const N = panesPerRow <= 0 ? 0 : Math.min(panesPerRow, 4);
  if (N === 0 && paneRatios.length !== sites.length) {
    paneRatios = Array.from({ length: sites.length }, () => 1 / sites.length);
  }
  if (N > 0) {
    const rows = Math.ceil(sites.length / N);
    if (rowRatios.length !== rows) {
      rowRatios = Array.from({ length: rows }, () => 1 / rows);
    }
  } else {
    rowRatios = [];
  }

  const existingPanes = Array.from(panesEl.querySelectorAll(".pane"));
  existingPanes.forEach((pane) => {
    const siteId = pane.dataset.siteId;
    if (!siteId) return;
    // 缓存里必须只留下"形态正确"的面板：占位卡片 ↔ iframe 的切换是靠重渲染完成的，
    // 如果这里无脑把旧卡片塞回缓存，点"放回分屏"就永远复用到那张卡片，看起来毫无反应。
    const paneIsStandalone = pane.classList.contains("is-standalone");
    if (paneIsStandalone !== isStandaloneSite(siteId)) {
      pane.remove();
      paneCacheBySite.delete(siteId);
      return;
    }
    paneCacheBySite.set(siteId, pane);
  });

  // Keep panes attached to the live DOM tree to avoid iframe refreshes.
  Array.from(panesEl.querySelectorAll(".pane-resizer, .pane-row-resizer")).forEach((el) => el.remove());
  const rootRows = Array.from(panesEl.children).filter((el) => el.classList?.contains("pane-row"));
  rootRows.forEach((row) => {
    const rowPanes = Array.from(row.children).filter((el) => el.classList?.contains("pane"));
    rowPanes.forEach((pane) => panesEl.appendChild(pane));
    row.remove();
  });
  const targetSiteIds = new Set(sites.map((site) => site.id));
  Array.from(panesEl.querySelectorAll(":scope > .pane")).forEach((pane) => {
    if (!targetSiteIds.has(pane.dataset.siteId || "")) pane.remove();
  });

  if (N === 0) {
    sites.forEach((site, index) => {
      let pane = paneCacheBySite.get(site.id);
      if (!pane) {
        pane = createPane(site);
        paneCacheBySite.set(site.id, pane);
      }
      pane.dataset.index = String(index);
      pane.style.flex = "0 0 auto";
      pane.style.width = `${paneRatios[index] * 100}%`;
      panesEl.appendChild(pane);
      if (index < sites.length - 1) {
        const resizer = document.createElement("div");
        resizer.className = "pane-resizer";
        resizer.dataset.index = String(index);
        panesEl.appendChild(resizer);
      }
    });
  } else {
    const rows = Math.ceil(sites.length / N);
    for (let r = 0; r < sites.length; r += N) {
      const rowSites = sites.slice(r, r + N);
      const rowEl = document.createElement("div");
      rowEl.className = "pane-row";
      const rowIndex = Math.floor(r / N);
      const rowRatio = Number(rowRatios[rowIndex]) || 0;
      rowEl.style.flex = "0 0 auto";
      rowEl.style.height = `${((rowRatio > 0 ? rowRatio : 1 / rows) * 100).toFixed(6)}%`;
      panesEl.appendChild(rowEl);
      rowSites.forEach((site, i) => {
        const index = r + i;
        let pane = paneCacheBySite.get(site.id);
        if (!pane) {
          pane = createPane(site);
          paneCacheBySite.set(site.id, pane);
        }
        pane.dataset.index = String(index);
        pane.style.flex = "0 0 auto";
        pane.style.width = `${(100 / rowSites.length).toFixed(6)}%`;
        rowEl.appendChild(pane);
        if (i < rowSites.length - 1) {
          const resizer = document.createElement("div");
          resizer.className = "pane-resizer";
          resizer.dataset.index = String(index);
          rowEl.appendChild(resizer);
        }
      });
      if (r + N < sites.length) {
        const rowResizer = document.createElement("div");
        rowResizer.className = "pane-row-resizer";
        rowResizer.dataset.rowIndex = String(rowIndex);
        panesEl.appendChild(rowResizer);
      }
    }
  }

  if (focusedSiteId && !sites.some((site) => site.id === focusedSiteId)) {
    focusedSiteId = null;
  }
  applyFocusedPaneState();
  initPaneResizers();
}

function createPane(site) {
  if (isStandaloneSite(site.id)) return createStandalonePane(site);
  const initialUrl = isHttpUrl(siteUrlState[site.id]) ? siteUrlState[site.id] : site.url;
  const pane = document.createElement("div");
  pane.className = "pane is-loading";
  pane.dataset.siteId = site.id;
  const canGoStandalone = site.id.startsWith("custom-");
  pane.innerHTML = `
    <div class="pane-toolbar">
      ${canGoStandalone ? `<button type="button" class="pane-standalone-btn" data-site-id="${escapeHtml(site.id)}" aria-label="${escapeHtml(t("standalone_enter"))}" title="${escapeHtml(t("standalone_enter"))}">
        <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="5" width="12" height="14" rx="2"/><path d="M15 9h4a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-4"/>
        </svg>
      </button>` : ""}
      <button type="button" class="pane-open-btn" data-site-id="${escapeHtml(site.id)}" aria-label="${escapeHtml(t("open_chat_tab"))}" title="${escapeHtml(t("open_chat_tab"))}">
        <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M20 13v7H4V4h7"/>
        </svg>
      </button>
      <button type="button" class="pane-reload-btn" data-site-id="${escapeHtml(site.id)}" aria-label="${escapeHtml(t("reload_pane"))}" title="${escapeHtml(t("reload_pane"))}">
        <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>
        </svg>
      </button>
      <button type="button" class="pane-focus-btn" data-site-id="${escapeHtml(site.id)}" aria-label="${escapeHtml(t("focus_pane"))}" title="${escapeHtml(t("focus_pane"))}">
        <svg class="icon pane-focus-expand" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M8 3H3v5M16 3h5v5M3 16v5h5M21 16v5h-5"/>
        </svg>
        <svg class="icon pane-focus-collapse hidden" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M9 9H4V4M15 9h5V4M9 15H4v5M15 15h5v5"/>
        </svg>
      </button>
    </div>
    <iframe name="${site.name}" data-site-id="${site.id}" src="${escapeHtml(initialUrl)}" allow="clipboard-read; clipboard-write"></iframe>
  `;
  const frame = pane.querySelector("iframe");
  if (frame) {
    frame.addEventListener("load", () => {
      pane.classList.remove("is-loading");
    });
    // Avoid a stuck loading mask when a site blocks or delays load events.
    window.setTimeout(() => {
      pane.classList.remove("is-loading");
    }, 12000);
  }
  const toolbar = pane.querySelector(".pane-toolbar");
  const savedPos = paneFocusButtonPosBySite[site.id];
  if (toolbar && savedPos && Number.isFinite(savedPos.left) && Number.isFinite(savedPos.top)) {
    toolbar.style.right = "auto";
    toolbar.style.left = `${savedPos.left}px`;
    toolbar.style.top = `${savedPos.top}px`;
  }
  return pane;
}

function createStandalonePane(site) {
  const requiresWindow = requiresStandaloneWindow(site);
  const pane = document.createElement("div");
  pane.className = "pane is-standalone";
  pane.dataset.siteId = site.id;
  pane.innerHTML = `
    <div class="pane-toolbar">
      <button type="button" class="pane-standalone-focus-btn" data-site-id="${escapeHtml(site.id)}" aria-label="${escapeHtml(t("standalone_focus"))}" title="${escapeHtml(t("standalone_focus"))}">
        <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M20 13v7H4V4h7"/>
        </svg>
      </button>
      ${requiresWindow ? "" : `<button type="button" class="pane-standalone-back-btn" data-site-id="${escapeHtml(site.id)}" aria-label="${escapeHtml(t("standalone_back"))}" title="${escapeHtml(t("standalone_back"))}">
        <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>
        </svg>
      </button>`}
    </div>
    <div class="pane-standalone-body">
      <div class="pane-standalone-title">${escapeHtml(site.name)}</div>
      <div class="pane-standalone-desc">${requiresWindow
        ? escapeHtml(t("standalone_aws_quick_login"))
        : `${escapeHtml(t("standalone_body_title"))}<br />${escapeHtml(t("standalone_body_desc"))}`}</div>
      <button type="button" class="pane-standalone-launch" data-site-id="${escapeHtml(site.id)}">${escapeHtml(t("standalone_launch"))}</button>
      ${requiresWindow ? "" : `<button type="button" class="pane-standalone-back-body" data-site-id="${escapeHtml(site.id)}">${escapeHtml(t("standalone_back"))}</button>`}
    </div>
  `;
  return pane;
}

function applyFocusedPaneState() {
  const panes = Array.from(panesEl.querySelectorAll(".pane"));
  const hasFocus = !!focusedSiteId;

  panesEl.classList.toggle("focus-mode", hasFocus);
  document.body.classList.toggle("pane-focus-mode", hasFocus);
  paneFocusBackdropEl.classList.toggle("hidden", !hasFocus);

  panes.forEach((pane) => {
    const isFocused = hasFocus && pane.dataset.siteId === focusedSiteId;
    pane.classList.toggle("focused", isFocused);
    const btn = pane.querySelector(".pane-focus-btn");
    if (!btn) return;
    const expandIcon = btn.querySelector(".pane-focus-expand");
    const collapseIcon = btn.querySelector(".pane-focus-collapse");
    if (expandIcon) expandIcon.classList.toggle("hidden", isFocused);
    if (collapseIcon) collapseIcon.classList.toggle("hidden", !isFocused);
    btn.setAttribute("title", isFocused ? t("unfocus_pane") : t("focus_pane"));
    btn.setAttribute("aria-label", isFocused ? t("unfocus_pane") : t("focus_pane"));
    const openBtn = pane.querySelector(".pane-open-btn");
    if (openBtn) {
      openBtn.setAttribute("title", t("open_chat_tab"));
      openBtn.setAttribute("aria-label", t("open_chat_tab"));
    }
  });
  updatePromptPlaceholder();
}

function enterPaneFocus(siteId) {
  if (!siteId || !selectedSiteIds.includes(siteId)) return;
  focusedSiteId = siteId;
  mentionSiteIds = [siteId];
  renderMentionChips();
  applyFocusedPaneState();
}

function exitPaneFocus() {
  if (!focusedSiteId) return;
  focusedSiteId = null;
  mentionSiteIds = [];
  renderMentionChips();
  applyFocusedPaneState();
}

function renderSiteSettings() {
  siteCheckboxesEl.innerHTML = "";
  orderedSites().forEach((site) => {
    const row = document.createElement("li");
    row.className = "site-card";
    row.dataset.siteId = site.id;
    const canDelete = site.id.startsWith("custom-");
    const safeName = escapeHtml(site.name);
    const safeUrl = escapeHtml(site.url);
    const safeId = escapeHtml(site.id);
    row.innerHTML = `
      <div class="site-checkbox-content">
        <div class="left-section">
          <label class="toggle-switch">
            <input type="checkbox" value="${safeId}" ${selectedSiteIds.includes(site.id) ? "checked" : ""} />
            <span class="slider"></span>
          </label>
          <img src="${getFavicon(site.url)}" alt="${safeName}" class="site-icon" />
          <div class="site-name-block">
            <div class="site-main-name">${safeName}</div>
            <div class="site-sub-name">${safeUrl}</div>
          </div>
        </div>
        <div class="right-section">
          ${canDelete ? `<button type="button" class="site-action site-delete" data-site-id="${safeId}" aria-label="${escapeHtml(t("delete"))}" title="${escapeHtml(t("delete"))}"><svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button>` : ""}
          <span class="site-action site-drag-handle" data-site-id="${safeId}" title="${escapeHtml(t("drag_sort"))}" aria-label="${escapeHtml(t("drag_sort"))}"><svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 7h3M8 12h3M8 17h3M13 7h3M13 12h3M13 17h3"/></svg></span>
          <a class="site-action open-link" href="${safeUrl}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(t("open_site"))}" title="${escapeHtml(t("open_site"))}"><svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2.1" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M10 14 20 4"/><path d="M20 13v7H4V4h7"/></svg></a>
        </div>
      </div>
    `;
    siteCheckboxesEl.appendChild(row);
  });

  siteCheckboxesEl.querySelectorAll(".site-delete").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      const siteId = e.currentTarget.getAttribute("data-site-id");
      customSites = customSites.filter((site) => site.id !== siteId);
      selectedSiteIds = selectedSiteIds.filter((id) => id !== siteId);
      siteOrder = siteOrder.filter((id) => id !== siteId);
      await saveCustomSites();
      await saveSiteOrder();
      saveSelectedSites();
      renderSiteSettings();
      renderPanes();
    });
  });

  initSiteDragSort();
}

function saveSelectedSites() {
  chrome.storage.local.set({ [STORAGE_KEYS.selectedSites]: selectedSiteIds });
}

async function loadSelectedSites() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.selectedSites]);
  const raw = data[STORAGE_KEYS.selectedSites];
  if (Array.isArray(raw) && raw.length > 0) {
    selectedSiteIds = raw.filter((id) => getSiteById(id));
  } else {
    selectedSiteIds = [...defaultSiteIds];
  }
}

async function loadCustomSites() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.customSites]);
  customSites = Array.isArray(data[STORAGE_KEYS.customSites]) ? data[STORAGE_KEYS.customSites] : [];
}

async function saveCustomSites() {
  await chrome.storage.local.set({ [STORAGE_KEYS.customSites]: customSites });
}

/** 独立窗口站点：这些站点不进 iframe 分屏，改为在浏览器窗口里原生运行。 */
async function loadStandaloneSites() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.standaloneSites]);
  const raw = data[STORAGE_KEYS.standaloneSites];
  const stored = Array.isArray(raw) ? raw.map(String) : [];
  // 内置站点的选择器本来就是照着 iframe 写的，把它们设成独立窗口只会让分屏里
  // 出现一张没用占位卡片，页面上再也看不到内容。这里清掉这类遗留设置。
  standaloneSiteIds = stored.filter((siteId) => siteId.startsWith("custom-"));
  if (standaloneSiteIds.length !== stored.length) saveStandaloneSites();
}

function saveStandaloneSites() {
  chrome.storage.local.set({ [STORAGE_KEYS.standaloneSites]: standaloneSiteIds });
}

function requiresStandaloneWindow(site) {
  if (!site?.id.startsWith("custom-")) return false;
  try {
    const host = new URL(site.url).hostname.replace(/\.$/, "");
    return host === "quick.aws.com" || host.endsWith(".quick.aws.com");
  } catch (_error) {
    return false;
  }
}

function isStandaloneSite(siteId) {
  const id = String(siteId || "");
  if (!id.startsWith("custom-")) return false;
  return standaloneSiteIds.includes(id) || requiresStandaloneWindow(getSiteById(id));
}

/** 切换后要丢掉缓存的 pane，否则会复用旧的 iframe / 占位卡片。 */
function setSiteStandalone(siteId, enabled) {
  const id = String(siteId || "");
  if (!id || requiresStandaloneWindow(getSiteById(id))) return;
  // 内置站点不支持独立窗口（选择器只在 iframe 里成立）。但"放回分屏"这条路
  // 必须永远可走：历史遗留的标记即使不被承认，也要能把它清掉并重新渲染。
  if (enabled && !id.startsWith("custom-")) return;
  const has = standaloneSiteIds.includes(id);
  if (enabled === has) {
    if (enabled) return;
    // 标记已经不在列表里，但界面上可能还停留在独立窗口的卡片上（旧版本遗留），
    // 这时也要重渲染一次，否则用户点"放回分屏"毫无反应。
    paneCacheBySite.delete(id);
    renderPanes();
    return;
  }
  standaloneSiteIds = enabled ? [...standaloneSiteIds, id] : standaloneSiteIds.filter((item) => item !== id);
  saveStandaloneSites();
  paneCacheBySite.delete(id);
  renderPanes();
}

function sameSiteHost(a, b) {
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    const norm = (h) => String(h || "").replace(/^www\./, "");
    return norm(ua.hostname) === norm(ub.hostname);
  } catch (_error) {
    return false;
  }
}

/** 找到该站点已打开的窗口就聚焦，否则新建一个。 */
async function openSiteWindow(site) {
  const savedUrl = siteUrlState[site.id];
  const url = !requiresStandaloneWindow(site) && isHttpUrl(savedUrl) ? savedUrl : site.url;
  if (!isHttpUrl(url)) return;
  try {
    const tabs = await chrome.tabs.query({});
    const hit = tabs.find((tab) => tab.url && sameSiteHost(tab.url, url) && tab.windowId != null);
    if (hit) {
      await chrome.windows.update(hit.windowId, { focused: true });
      if (hit.id != null) await chrome.tabs.update(hit.id, { active: true });
      return;
    }
    await chrome.windows.create({ url, focused: true, type: "normal", width: 1000, height: 920 });
  } catch (error) {
    console.warn("openSiteWindow failed", error);
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

async function loadSiteOrder() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.siteOrder]);
  siteOrder = Array.isArray(data[STORAGE_KEYS.siteOrder]) ? data[STORAGE_KEYS.siteOrder] : [];
}

async function saveSiteOrder() {
  await chrome.storage.local.set({ [STORAGE_KEYS.siteOrder]: siteOrder });
}

function normalizeOrderAndSelection() {
  const ids = allSites().map((site) => site.id);
  const idSet = new Set(ids);

  siteOrder = siteOrder.filter((id) => idSet.has(id));
  ids.forEach((id) => {
    if (!siteOrder.includes(id)) siteOrder.push(id);
  });

  selectedSiteIds = selectedSiteIds.filter((id) => idSet.has(id));
}

async function loadHistory() {
  if (historyService?.loadHistory) {
    return historyService.loadHistory();
  }
  const data = await chrome.storage.local.get([STORAGE_KEYS.history]);
  return Array.isArray(data[STORAGE_KEYS.history]) ? data[STORAGE_KEYS.history] : [];
}

async function loadSiteUrlState() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.siteUrlState]);
  const raw = data[STORAGE_KEYS.siteUrlState];
  siteUrlState = raw && typeof raw === "object" ? raw : {};
}

async function saveSiteUrlState() {
  await chrome.storage.local.set({ [STORAGE_KEYS.siteUrlState]: siteUrlState });
}

function formatTime(ts) {
  const date = new Date(ts);
  return new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : "en-US", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(date);
}

function buildHistoryPreview(text) {
  const oneLine = String(text || "").replaceAll(/\s+/g, " ").trim();
  if (!oneLine) return "";
  if (oneLine.length <= 50) return oneLine;
  return `${oneLine.slice(0, 50)}...`;
}

async function summarizeHistoryPrompt(text) {
  const fallback = buildHistoryPreview(text);
  if (!historySummaryEnabled || !historySummaryUrl || !historySummaryModel) return { text: fallback, ai: false };
  const endpoint = `${historySummaryUrl.replace(/\/+$/, "")}/api/generate`;
  const prompt = `Summarize this user prompt into ONE short title within 50 chars. Return title only.\n\n${String(text || "").slice(0, 1600)}`;
  try {
    const timeout = new Promise((_, reject) => {
      window.setTimeout(() => reject(new Error("timeout")), 12000);
    });
    const request = fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: historySummaryModel,
        prompt,
        stream: false,
        options: { temperature: 0.1, num_predict: 40 }
      })
    });
    const response = await Promise.race([request, timeout]);
    if (!response.ok) return { text: fallback, ai: false };
    const data = await response.json();
    const raw = String(data?.response || "").trim();
    return { text: buildHistoryPreview(raw) || fallback, ai: true };
  } catch (_error) {
    return { text: fallback, ai: false };
  }
}

function buildHistoryLinks(item) {
  const urls = item.urls && typeof item.urls === "object" ? item.urls : {};
  const links = Object.entries(urls)
    .filter(([, url]) => typeof url === "string" && /^https?:\/\//i.test(url))
    .map(([siteId, url]) => {
      const site = getSiteById(siteId);
      const label = escapeHtml(site ? site.name : siteId);
      return `<a class="history-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
    })
    .join("");
  return links ? `<div class="history-links">${links}</div>` : "";
}

function isHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}

function originPatternFromUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!/^https?:$/i.test(parsed.protocol)) return "";
    return `${parsed.origin}/*`;
  } catch (_error) {
    return "";
  }
}

function originFromUrl(url) {
  try {
    const parsed = new URL(String(url || ""));
    if (!/^https?:$/i.test(parsed.protocol)) return "";
    return parsed.origin;
  } catch (_error) {
    return "";
  }
}

async function ensureSitePermission(url) {
  const originPattern = originPatternFromUrl(url);
  if (!originPattern) return false;
  try {
    const has = await chrome.permissions.contains({ origins: [originPattern] });
    if (has) return true;
    const granted = await chrome.permissions.request({ origins: [originPattern] });
    return Boolean(granted);
  } catch (_error) {
    return false;
  }
}

function normalizeUrlForCompare(url) {
  try {
    const parsed = new URL(String(url || ""));
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch (_error) {
    return String(url || "").trim().replace(/\/+$/, "");
  }
}

function isDefaultSiteUrl(siteId, url) {
  const defaultUrl = getSiteById(siteId)?.url || "";
  if (!isHttpUrl(defaultUrl) || !isHttpUrl(url)) return false;
  return normalizeUrlForCompare(defaultUrl) === normalizeUrlForCompare(url);
}

function hasNonDefaultTargetUrl(siteIds, urls) {
  return siteIds.some((siteId) => {
    const url = String(urls?.[siteId] || "");
    return isHttpUrl(url) && !isDefaultSiteUrl(siteId, url);
  });
}

function urlsForSelectedSites(siteIds = selectedSiteIds) {
  const result = {};
  siteIds.forEach((siteId) => {
    const fallback = getSiteById(siteId)?.url || "";
    const raw = siteUrlState[siteId] || fallback;
    if (isHttpUrl(raw)) {
      result[siteId] = raw;
    }
  });
  return result;
}

function sameUrlSnapshot(a, b, siteIds) {
  return siteIds.every((siteId) => {
    const av = normalizeUrlForCompare(a?.[siteId] || "");
    const bv = normalizeUrlForCompare(b?.[siteId] || "");
    return av === bv;
  });
}

async function findLatestMatchingHistory(siteIds, urls) {
  const history = await loadHistory();
  for (const item of history) {
    if (!item || !item.urls || typeof item.urls !== "object") continue;
    if (sameUrlSnapshot(item.urls, urls, siteIds)) return item;
  }
  return null;
}

async function applyHistoryItem(item) {
  const urls = item && item.urls && typeof item.urls === "object" ? item.urls : {};
  const candidateIds = Object.keys(urls).filter((siteId) => getSiteById(siteId) && isHttpUrl(urls[siteId]));
  if (candidateIds.length) {
    candidateIds.forEach((siteId) => {
      delete pendingHistoryBySite[siteId];
    });
    const targetSet = new Set(candidateIds);
    selectedSiteIds = siteOrder.filter((id) => targetSet.has(id));
    if (!selectedSiteIds.length) {
      selectedSiteIds = [...defaultSiteIds];
    }
    saveSelectedSites();
    renderPanes();

    await new Promise((resolve) => window.setTimeout(resolve, 0));
    const frames = Array.from(document.querySelectorAll("iframe"));
    frames.forEach((frame) => {
      const siteId = frame.dataset.siteId;
      const url = urls[siteId];
      if (!isHttpUrl(url)) return;
      if (frame.src !== url) {
        latestSendBySite.delete(siteId);
        frame.closest(".pane")?.classList.add("is-loading");
        frame.src = url;
      }
      siteUrlState[siteId] = url;
    });
    await saveSiteUrlState();
  }
}

async function renderHistory() {
  const history = await loadHistory();
  historyListEl.innerHTML = "";

  history.forEach((item) => {
    const box = document.createElement("li");
    box.className = "history-item";
    const prompt = escapeHtml(item.prompt || "");
    const aiTag = item.aiSummary ? `<span class="history-ai-tag">(${escapeHtml(t("ai_tag"))})</span>` : "";
    const meta = `${formatTime(item.ts)} | ${escapeHtml((item.sites || []).join(", "))}`;
    box.innerHTML = `
      <div class="history-item-head">
        <div class="prompt">${prompt}${aiTag}</div>
        <button type="button" class="site-action site-delete history-delete" data-history-id="${escapeHtml(String(item.id || ""))}" aria-label="${escapeHtml(t("delete"))}" title="${escapeHtml(t("delete"))}">
          <svg class="icon" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
        </button>
      </div>
      <div class="meta">${meta}</div>
      ${buildHistoryLinks(item)}
    `;
    box.querySelector(".history-delete")?.addEventListener("click", (event) => {
      event.stopPropagation();
      void deleteHistoryById(item.id);
    });
    box.addEventListener("click", (event) => {
      if (event.target.closest("a, button")) return;
      void applyHistoryItem(item);
      promptEl.value = "";
      promptEl.focus();
      autoResizePrompt();
      closePanels();
    });
    historyListEl.appendChild(box);
  });
}

async function deleteHistoryById(entryId) {
  const id = String(entryId || "");
  if (!id) return;
  const deleted = await historyService?.deleteEntryById?.(id);
  if (!deleted) return;
  await renderHistory();
}

async function appendHistory(prompt, siteIds = selectedSiteIds) {
  const validSiteIds = Array.isArray(siteIds) ? siteIds.filter((id) => getSiteById(id)) : [];
  const summary = await summarizeHistoryPrompt(prompt);
  const displayPrompt = summary.text;
  const entry = {
    id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    prompt: displayPrompt,
    aiSummary: !!summary.ai,
    ts: Date.now(),
    sites: validSiteIds
      .map(getSiteById)
      .filter(Boolean)
      .map((site) => site.name),
    urls: urlsForSelectedSites(validSiteIds)
  };
  await historyService?.prependEntry?.(entry);
  await renderHistory();
  return entry;
}

function isNewChatHistoryPrompt(prompt) {
  const value = String(prompt || "").trim();
  return value === I18N.zh.new_chat_history || value === I18N.en.new_chat_history;
}

async function upgradeNewChatHistoryEntry(entryId, prompt, siteIds = selectedSiteIds) {
  const id = String(entryId || "");
  const rawPrompt = String(prompt || "").trim();
  if (!id || !rawPrompt) return;
  const summary = await summarizeHistoryPrompt(rawPrompt);
  const validSiteIds = Array.isArray(siteIds) ? siteIds.filter((siteId) => getSiteById(siteId)) : [];
  const set = {
    prompt: summary.text || buildHistoryPreview(rawPrompt),
    aiSummary: !!summary.ai
  };
  if (validSiteIds.length) {
    set.sites = validSiteIds
      .map(getSiteById)
      .filter(Boolean)
      .map((site) => site.name);
  }
  const updated = await historyService?.updateEntryById?.(id, {
    ifPromptIn: [I18N.zh.new_chat_history, I18N.en.new_chat_history],
    set
  });
  if (!updated) return;
  if (!historyPanelEl.classList.contains("hidden")) {
    await renderHistory();
  }
}

async function patchHistoryUrl(entryId, siteId, url) {
  if (!entryId || !siteId || !/^https?:\/\//i.test(url)) return;
  const changed = await historyService?.patchHistoryUrl?.(entryId, siteId, url);
  if (!changed) return;
  if (!historyPanelEl.classList.contains("hidden")) {
    await renderHistory();
  }
}

function normalizeMessageOrigin(origin) {
  return String(origin || "").replace(/\/$/, "");
}

function hostFromUrl(url) {
  try {
    return new URL(String(url || "")).hostname.toLowerCase();
  } catch (_error) {
    return "";
  }
}

function hostFromOrigin(origin) {
  try {
    return new URL(String(origin || "")).hostname.toLowerCase();
  } catch (_error) {
    return "";
  }
}

function hostMatchesKnownPattern(host, pattern) {
  const cleanHost = String(host || "").toLowerCase();
  const cleanPattern = String(pattern || "").toLowerCase();
  return cleanHost === cleanPattern || cleanHost.endsWith(`.${cleanPattern}`);
}

function providerHostsForHost(host) {
  const matches = [];
  for (const hosts of Object.values(BUILTIN_SITE_HOSTS)) {
    if (hosts.some((pattern) => hostMatchesKnownPattern(host, pattern))) {
      matches.push(...hosts);
    }
  }
  return matches;
}

function allowedHostsForFrameSite(siteId, frame) {
  const hosts = new Set();
  const site = getSiteById(siteId);
  [site?.url, siteUrlState[siteId], frame?.src].forEach((url) => {
    const host = hostFromUrl(url);
    if (!host) return;
    hosts.add(host);
    providerHostsForHost(host).forEach((alias) => hosts.add(alias));
  });
  (BUILTIN_SITE_HOSTS[siteId] || []).forEach((host) => hosts.add(host));
  return hosts;
}

function originForSiteId(siteId) {
  const site = getSiteById(siteId);
  return originFromUrl(siteUrlState[siteId]) || originFromUrl(site?.url || "");
}

function targetOriginForFrame(frame) {
  const siteId = String(frame?.dataset?.siteId || "");
  const learnedOrigin = learnedIframeOriginBySiteId.get(siteId);
  if (learnedOrigin) return learnedOrigin;
  return originFromUrl(frame?.src || "") || originForSiteId(siteId);
}

function postRuntimeMessageToFrame(frame, type, message, payload = {}) {
  const targetOrigin = targetOriginForFrame(frame);
  if (!targetOrigin || !frame?.contentWindow) return false;
  const siteId = String(frame.dataset.siteId || "");
  if (type === "NEW_CHAT") latestSendBySite.delete(siteId);
  if (type === "CHAT_MESSAGE") {
    latestSendBySite.set(siteId, { frame, requestId: payload.requestId });
    // 主输入框此刻有焦点，iframe 内部没有焦点时部分编辑器会忽略注入，
    // 发送前把焦点交给目标 pane；发送完成后主输入框会自行回焦。
    try {
      frame.contentWindow.focus();
    } catch (_error) {
      // ignore
    }
  }
  frame.contentWindow.postMessage(
    {
      type,
      message,
      payload,
      config: {
        siteId,
        siteUrl: getSiteById(siteId)?.url || ""
      }
    },
    targetOrigin
  );
  return true;
}

function trustedIframeMessageContext(event) {
  const frames = Array.from(document.querySelectorAll("iframe"));
  const frame = frames.find((candidate) => candidate.contentWindow === event.source);
  if (!frame) return null;
  const eventOrigin = normalizeMessageOrigin(event.origin);
  if (!eventOrigin || eventOrigin === "null") return null;
  const siteId = String(frame.dataset.siteId || "");
  const learnedOrigin = learnedIframeOriginBySiteId.get(siteId);
  if (learnedOrigin && normalizeMessageOrigin(learnedOrigin) === eventOrigin) {
    return { frame, siteId, origin: eventOrigin };
  }
  const allowedOrigins = new Set(
    [originFromUrl(frame.src || ""), originForSiteId(siteId)].filter(Boolean).map(normalizeMessageOrigin)
  );
  const eventHost = hostFromOrigin(eventOrigin);
  const allowedHosts = allowedHostsForFrameSite(siteId, frame);
  const allowedByHost = eventHost && Array.from(allowedHosts).some((host) => hostMatchesKnownPattern(eventHost, host));
  if (!allowedOrigins.has(eventOrigin) && !allowedByHost) return null;
  learnedIframeOriginBySiteId.set(siteId, eventOrigin);
  return { frame, siteId, origin: eventOrigin };
}

function trustedInboundFrameSiteId(payloadSiteId, frameContext, allowedSiteIds = null) {
  const cleanPayloadSiteId = String(payloadSiteId || "").trim();
  const frameSiteId = String(frameContext?.siteId || "").trim();
  if (
    cleanPayloadSiteId &&
    cleanPayloadSiteId !== "generic" &&
    (!frameSiteId || cleanPayloadSiteId === frameSiteId) &&
    (!allowedSiteIds || allowedSiteIds.has(cleanPayloadSiteId))
  ) {
    return cleanPayloadSiteId;
  }
  return frameSiteId;
}

function sendToFrames(type, message, payload = {}) {
  const frames = Array.from(document.querySelectorAll("iframe"));
  frames.forEach((frame) => {
    postRuntimeMessageToFrame(frame, type, message, payload);
  });
}

/** 真正渲染在分屏里的面板。独立窗口站点没有 iframe，天然被排除。 */
function livePaneSiteIds() {
  const ids = [];
  Array.from(document.querySelectorAll("iframe")).forEach((frame) => {
    const siteId = String(frame.dataset?.siteId || "");
    if (siteId && !ids.includes(siteId) && getSiteById(siteId)) ids.push(siteId);
  });
  return ids;
}

/**
 * 采集/发送的目标必须是「真的存在面板」的站点。
 * 勾选集是持久化的，用户关掉面板后它还留着，照勾选集去采集只会拿到超时，
 * 结果里就多出一条"某站点未获取到回复"的假故障。
 */
function filterToLivePanes(siteIds) {
  const live = new Set(livePaneSiteIds());
  return (Array.isArray(siteIds) ? siteIds : []).filter((siteId) => live.has(siteId));
}

function splitOfflinePanes(siteIds) {
  const requested = Array.isArray(siteIds) ? siteIds : [];
  const targets = filterToLivePanes(requested);
  const skipped = requested.filter((siteId) => !targets.includes(siteId));
  return { targets, skipped };
}

function sendToTargetFrames(type, message, targetSiteIds, payload = {}, matchLatestSend = false) {
  const targetSet = new Set(targetSiteIds);
  const frames = Array.from(document.querySelectorAll("iframe"));
  frames.forEach((frame) => {
    if (!targetSet.has(frame.dataset.siteId)) return;
    const send = matchLatestSend && latestSendBySite.get(frame.dataset.siteId);
    const sendRequestId = send?.frame === frame ? send.requestId : "";
    postRuntimeMessageToFrame(frame, type, message, sendRequestId ? { ...payload, sendRequestId } : payload);
  });
}

function normalizeCollectedResponseText(text) {
  return textFormat?.normalizeCollectedResponseText?.(text) || String(text || "")
    .replaceAll(/\r\n?/g, "\n")
    .replaceAll(/\n{3,}/g, "\n\n")
    .trim();
}

function buildCombinedLatestPrompt(sections, existingPrompt = "") {
  const footerText = combineFollowupFooterText(existingPrompt);
  if (textFormat?.buildCombinedLatestPrompt) {
    return textFormat.buildCombinedLatestPrompt(sections, existingPrompt, {
      unavailableText: t("combine_latest_unavailable"),
      footerText
    });
  }
  const body = sections
    .map(({ siteName, text }) => `[${siteName}]\n${normalizeCollectedResponseText(text) || t("combine_latest_unavailable")}`)
    .join("\n\n---------\n\n");
  const footer = String(existingPrompt || "").trim() || footerText;
  if (!body) return footer;
  return `${body}\n\n---------\n\n${footer}`;
}

async function collectLatestResponses(siteIds, options = {}) {
  const targetSiteIds = Array.isArray(siteIds) ? siteIds.filter((siteId) => getSiteById(siteId)) : [];
  if (!targetSiteIds.length) return [];

  const timeoutMs = Number(options?.timeoutMs) > 0 ? Number(options.timeoutMs) : 2500;
  const requestId = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const responses = new Map();
  return new Promise((resolve) => {
    const timeoutId = window.setTimeout(() => {
      pendingLatestResponseRequests.delete(requestId);
      resolve(
        targetSiteIds.map((siteId) => {
          const site = getSiteById(siteId);
          return {
            siteId,
            siteName: site?.name || siteId,
            text: responses.get(siteId)?.text || "",
            status: responses.get(siteId)?.status || "extraction-timeout",
            reason: responses.get(siteId)?.reason || "timeout"
          };
        })
      );
    }, timeoutMs);

    pendingLatestResponseRequests.set(requestId, {
      siteIds: new Set(targetSiteIds),
      responses,
      timeoutId,
      resolve
    });

    const payload = options.sendRequestId ? { requestId, sendRequestId: options.sendRequestId } : { requestId };
    sendToTargetFrames("COLLECT_LAST_RESPONSE", "", targetSiteIds, payload, options.matchLatestSend);
  });
}

let legacyRuntimeSendContext = null;

function makeLegacyRuntimeOutcome(status, fields = {}) {
  const runtime = window.__ASK_AI_TOGETHER_RUNTIME__;
  if (runtime?.makeOutcome) return runtime.makeOutcome(status, fields);
  return {
    ok: status === "response-found" || status === "response-empty",
    status,
    timestamp: Date.now(),
    ...fields
  };
}

function createLegacyRuntimeTransport() {
  return {
    sendPrompt(siteIds, message) {
      const targetSiteIds = Array.isArray(siteIds) ? siteIds.filter((siteId) => getSiteById(siteId)) : [];
      if (!targetSiteIds.length) return makeLegacyRuntimeOutcome("provider-not-found", { action: "sendPrompt" });
      const context = legacyRuntimeSendContext || {};
      const requestId = String(context.requestId || `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`);
      const payload = { requestId };
      if (context.peerPrompts) {
        targetSiteIds.forEach((siteId) => {
          sendToTargetFrames("CHAT_MESSAGE", context.peerPrompts.get(siteId), [siteId], payload);
        });
      } else if (context.broadcastAll) {
        sendToFrames("CHAT_MESSAGE", String(message || ""), payload);
      } else {
        sendToTargetFrames("CHAT_MESSAGE", String(message || ""), targetSiteIds, payload);
      }
      return makeLegacyRuntimeOutcome("response-found", {
        action: "sendPrompt",
        requestId,
        siteIds: targetSiteIds
      });
    },
    collectLatest(siteIds, options) {
      return collectLatestResponses(siteIds, options);
    },
    newChat(siteIds) {
      const targetSiteIds = Array.isArray(siteIds) ? siteIds.filter((siteId) => getSiteById(siteId)) : [];
      if (!targetSiteIds.length) return makeLegacyRuntimeOutcome("provider-not-found", { action: "newChat" });
      sendToTargetFrames("NEW_CHAT", "NEW_CHAT", targetSiteIds);
      return makeLegacyRuntimeOutcome("response-found", {
        action: "newChat",
        siteIds: targetSiteIds
      });
    },
    getCapabilities(siteIds) {
      const ids = Array.isArray(siteIds) ? siteIds.filter((siteId) => getSiteById(siteId)) : [];
      return makeLegacyRuntimeOutcome("response-found", {
        capabilities: ids.map((siteId) => ({
          siteId,
          supportsAttachments: true,
          attachmentMode: "legacy-only"
        }))
      });
    }
  };
}

const legacyRuntimeTransport = createLegacyRuntimeTransport();
window.__ASK_AI_TOGETHER_RUNTIME__?.registerTransport?.("legacy", legacyRuntimeTransport);

async function combineLatestResponsesIntoPrompt() {
  const requestedSiteIds = [...new Set(mentionSiteIds.length ? mentionSiteIds : selectedSiteIds)];
  if (!requestedSiteIds.length) return;
  const { targets: targetSiteIds, skipped } = splitOfflinePanes(requestedSiteIds);
  if (!targetSiteIds.length) {
    setSendStatus(t("no_live_pane"), false);
    return;
  }
  if (skipped.length) {
    // 独立窗口和"面板没开"是两种不同的跳过原因，提示要对得上，否则用户会以为站点坏了。
    const skippedStandalone = skipped.filter((siteId) => isStandaloneSite(siteId));
    const skippedClosed = skipped.filter((siteId) => !isStandaloneSite(siteId));
    if (skippedStandalone.length) {
      setSendStatus(formatText(t("standalone_skipped"), { sites: sendingSiteLabel(skippedStandalone) }), false);
    } else if (skippedClosed.length) {
      setSendStatus(formatText(t("no_live_pane_skipped"), { sites: sendingSiteLabel(skippedClosed) }), false);
    }
  }

  if (combineLatestBtnEl) {
    combineLatestBtnEl.disabled = true;
    combineLatestBtnEl.setAttribute("title", t("combine_latest_loading"));
    combineLatestBtnEl.setAttribute("aria-label", t("combine_latest_loading"));
  }

  try {
    // 用户手动触发，不是轮询，可以给 iframe 更宽的回包时间。
    const sections = await legacyRuntimeTransport.collectLatest(targetSiteIds, { timeoutMs: COMBINE_LATEST_TIMEOUT_MS, matchLatestSend: true });
    const merged = sections.filter((section) => normalizeCollectedResponseText(section.text)).length;
    showRoundtableResult(buildCombinedLatestPrompt(sections, ""), {
      titleKey: "combine_result_title",
      insertMode: "prefix"
    });
    setSendStatus(formatText(t("combine_done_summary"), { merged, total: targetSiteIds.length }), false);
  } finally {
    if (combineLatestBtnEl) {
      combineLatestBtnEl.disabled = false;
      combineLatestBtnEl.setAttribute("title", t("combine_latest"));
      combineLatestBtnEl.setAttribute("aria-label", t("combine_latest"));
    }
  }
}

/* ── 圆桌讨论（两轮）──────────────────────────────────────────────
 * 第 1 轮：广播原问题，等各家写完；
 * 第 2 轮：把彼此的回答拼进 prompt 再发一轮，只让它针对分歧重答；
 * 收尾：把第 2 轮回答整理成并列对照放进输入框（不自动发送）。
 * 按每轮发送请求采集；连续两次轮询不变后进入下一轮，未回复的站点按超时处理。
 */
const ROUNDTABLE_POLL_MS = 1200;
const ROUNDTABLE_FIRST_POLL_MS = 3500;
const ROUNDTABLE_STABLE_POLLS = 2;
const ROUNDTABLE_ROUND_TIMEOUT_MS = 300000;
const ROUNDTABLE_COLLECT_TIMEOUT_MS = 1000;
// 用户手动点"合并最新"不是轮询：iframe 回包慢一点也必须等，否则会把已有回复判成空。
const COMBINE_LATEST_TIMEOUT_MS = 6000;

let roundtableRun = null;

function roundtableWait(ms, run = null) {
  // 每 120ms 检查一次取消位：用户点停止后不必等满整段超时。
  return new Promise((resolve) => {
    if (run?.cancelled) {
      resolve();
      return;
    }
    const startedAt = Date.now();
    const tick = () => {
      if (run?.cancelled || Date.now() - startedAt >= ms) {
        resolve();
        return;
      }
      window.setTimeout(tick, Math.min(120, ms));
    };
    window.setTimeout(tick, Math.min(120, ms));
  });
}

function setRoundtableButtonState(running) {
  if (!roundtableBtnEl) return;
  roundtableBtnEl.classList.toggle("is-running", running);
  const key = running ? "roundtable_running" : "roundtable_title";
  roundtableBtnEl.setAttribute("title", t(key));
  roundtableBtnEl.setAttribute("aria-label", t(key));
}

async function waitActiveSendSettled(run) {
  const deadline = Date.now() + SEND_PROGRESS_TIMEOUT_MS + 5000;
  while (!run?.cancelled && activeSendRequest && Date.now() < deadline) {
    await roundtableWait(120, run);
  }
}

async function waitRoundtableRound(run, siteIds, statusKey, sendRequestId) {
  const startedAt = Date.now();
  const states = new Map();
  const sites = sendingSiteLabel(siteIds);
  let ready = 0;

  const syncStatus = () => {
    if (run.cancelled) return;
    // 圆桌期间锁住发送按钮：插入一条游离消息会打乱轮次判定。
    if (sendBtnEl) sendBtnEl.disabled = true;
    setSendStatus(formatText(t(statusKey), { sites, done: ready, total: siteIds.length }), true);
  };
  syncStatus();

  while (!run.cancelled) {
    const elapsed = Date.now() - startedAt;
    if (elapsed >= ROUNDTABLE_ROUND_TIMEOUT_MS) break;
    await roundtableWait(elapsed < ROUNDTABLE_FIRST_POLL_MS ? ROUNDTABLE_FIRST_POLL_MS - elapsed : ROUNDTABLE_POLL_MS, run);
    if (run.cancelled) break;

    const sections = await collectLatestResponses(siteIds, { timeoutMs: ROUNDTABLE_COLLECT_TIMEOUT_MS, sendRequestId });
    if (run.cancelled) break;
    const textBySite = new Map(sections.map((section) => [section.siteId, roundtableReplyText(section)]));

    ready = 0;
    siteIds.forEach((siteId) => {
      const text = textBySite.get(siteId) || "";
      const prev = states.get(siteId);
      const stable = text && prev?.text === text ? prev.stable + 1 : 0;
      states.set(siteId, { text, stable });
      if (stable >= ROUNDTABLE_STABLE_POLLS) ready += 1;
    });

    syncStatus();
    if (ready >= siteIds.length) break;
  }

  const sections = await collectLatestResponses(siteIds, { timeoutMs: 2500, sendRequestId });
  return sections.map((section) => ({ ...section, text: roundtableReplyText(section) }));
}

function roundtableReplyText(section) {
  return String(section.reason || "").startsWith("still-generating")
    ? ""
    : normalizeCollectedResponseText(section.text);
}

function buildRoundtablePrompt(original, sections) {
  const answers = sections
    .map(({ siteName, text }) => ({ siteName, text: normalizeCollectedResponseText(text) }))
    // 空回答不能只留一个 [站点] 标题，否则第 2 轮会把空壳发给所有人。
    .filter((section) => section.text)
    .map(({ siteName, text }) => `[${siteName}]\n${text}`)
    .join("\n\n---------\n\n");
  if (!answers) return "";
  return [
    t("roundtable_round2_lead"),
    String(original || "").trim(),
    t("roundtable_round2_answers"),
    answers,
    "---------",
    t("roundtable_round2_ask")
  ].join("\n\n");
}

function buildRoundtableComparison(original, sections) {
  const flatOriginal = String(original || "").trim().replaceAll(/\s+/g, " ");
  const header = formatText(t("roundtable_result_header"), {
    prompt: flatOriginal.length > 120 ? `${flatOriginal.slice(0, 120)}…` : flatOriginal
  });
  const body = sections
    .map(({ siteName, text, status, reason }) => {
      const clean = normalizeCollectedResponseText(text);
      if (clean) return `[${siteName}]\n${clean}`;
      // 只说"未获取到回复"分不清是没答、还在生成、还是采集超时，把状态带出来。
      const diagnostic = [status, reason].filter(Boolean).join(": ");
      const unavailable = t("combine_latest_unavailable");
      return `[${siteName}]\n${diagnostic ? `${unavailable} (${diagnostic})` : unavailable}`;
    })
    .join("\n\n---------\n\n");
  return `${header}\n\n${body}`.trim();
}

/**
 * 轮次判定结束到面板渲染之间补采一次：iframe 里刚吐出来的答案经常晚于判定窗口，
 * 不补采就会把屏幕上已经显示出来的回复渲染成「未获取到回复」。
 */
async function recollectEmptySections(sections, run, sendRequestId) {
  const empties = sections.filter((section) => !normalizeCollectedResponseText(section.text));
  if (!empties.length || run?.cancelled) return sections;
  await roundtableWait(1500, run);
  if (run?.cancelled) return sections;
  const late = await collectLatestResponses(empties.map((section) => section.siteId), { timeoutMs: 6000, sendRequestId });
  const lateBySite = new Map(late.map((section) => [section.siteId, section]));
  return sections.map((section) => {
    if (normalizeCollectedResponseText(section.text)) return section;
    const next = lateBySite.get(section.siteId);
    return next && roundtableReplyText(next) ? next : section;
  });
}

function clearSentAttachments() {
  pendingAttachments = [];
  renderAttachmentChips();
}

/* ── 圆桌结果面板 ──────────────────────────────────────────────
 * 结果不再塞进输入框：输入框是拿来打字的，塞一段几千字进去既盖住分屏，
 * 又没有关闭入口（回车还会把整段对照广播出去）。改成独立面板，可关闭/复制/按需放入输入框。
 */
let roundtableResultText = "";
// 面板内容不含输入框原文，所以两种面板的区别只在"放回去"的位置：
// 圆桌追加在后面，合并最新放在原提问之前。
let resultInsertMode = "append";

function showRoundtableResult(text, options = {}) {
  const body = String(text || "").trim();
  roundtableResultText = body;
  resultInsertMode = options.insertMode === "prefix" ? "prefix" : "append";
  if (!roundtableResultEl || !roundtableResultBodyEl) return;
  if (roundtableResultTitleEl) {
    roundtableResultTitleEl.textContent = t(options.titleKey || "roundtable_result_title");
  }
  // 收起状态下整个面板是不显示的，先展开，否则用户点了按钮看不到任何结果。
  if (inputBubbleCollapsed) setInputBubbleCollapsed(false);
  roundtableResultBodyEl.textContent = body || t("roundtable_result_empty");
  roundtableResultEl.classList.remove("hidden");
  roundtableResultEl.classList.toggle("is-empty", !body);
  roundtableResultBodyEl.scrollTop = 0;
}

function hideRoundtableResult() {
  roundtableResultEl?.classList.add("hidden");
}

async function copyRoundtableResult() {
  if (!roundtableResultText) return;
  let copied = false;
  try {
    await navigator.clipboard.writeText(roundtableResultText);
    copied = true;
  } catch (_error) {
    copied = false;
  }
  if (!copied) {
    // 剪贴板 API 在部分环境下被拒，退化为临时 textarea + execCommand。
    const helper = document.createElement("textarea");
    helper.value = roundtableResultText;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    try {
      copied = document.execCommand("copy");
    } catch (_error) {
      copied = false;
    }
    helper.remove();
  }
  if (copied) setSendStatus(t("roundtable_result_copied"), false);
}

function insertRoundtableResultIntoPrompt() {
  if (!roundtableResultText) return;
  const current = String(promptEl.value || "").trim();
  // 圆桌是把各家回答追加到已有提问之后；合并最新是"素材在前、原提问在后"。
  promptEl.value = !current
    ? roundtableResultText
    : resultInsertMode === "prefix"
      ? `${roundtableResultText}\n\n${current}`
      : `${current}\n\n${roundtableResultText}`;
  autoResizePrompt();
  hideRoundtableResult();
  keepPromptFocus();
  setSendStatus(t("roundtable_result_inserted"), false);
}

async function runRoundtable() {
  if (roundtableRun) {
    // 立刻收尾：只把 cancelled 置位的话，正在等待发送/采集的那段要等到下一轮轮询
    // 才会退出，用户在这十几秒里点按钮像没反应。
    const run = roundtableRun;
    roundtableRun = null;
    run.cancelled = true;
    setRoundtableButtonState(false);
    if (sendBtnEl && !activeSendRequest) sendBtnEl.disabled = false;
    setSendStatus(t("roundtable_cancelled"), false);
    window.setTimeout(() => {
      if (!roundtableRun) setSendStatus("", false);
    }, 2500);
    return;
  }

  const draft = promptEl.value.trim();
  const previous = draft ? null : lastManualBroadcast;
  const message = draft || previous?.message;
  if (!message) {
    setSendStatus(t("roundtable_need_prompt"), false);
    return;
  }
  const requestedSiteIds = previous
    ? previous.siteIds.filter((id) => {
      const sent = latestSendBySite.get(id);
      return sent?.requestId === previous.requestId && sent.frame.isConnected;
    })
    : [...new Set(currentTargetSiteIds())];
  // 目标只能是当前真正打开的面板：独立窗口和已关闭的面板都没有 iframe，
  // 消息发过去不会有任何回包，只会把这一轮拖到空答超时。
  const { targets: runSiteIds, skipped: skippedNoPane } = splitOfflinePanes(
    requestedSiteIds.filter((siteId) => !isStandaloneSite(siteId))
  );
  if (runSiteIds.length < 2) {
    setSendStatus(t("roundtable_need_sites"), false);
    return;
  }
  const skippedStandalone = requestedSiteIds.filter((siteId) => isStandaloneSite(siteId));
  if (skippedStandalone.length) {
    setSendStatus(formatText(t("standalone_skipped"), { sites: sendingSiteLabel(skippedStandalone) }), false);
  } else if (skippedNoPane.length) {
    setSendStatus(formatText(t("no_live_pane_skipped"), { sites: sendingSiteLabel(skippedNoPane) }), false);
  }

  const run = { cancelled: false, original: message, siteIds: [...runSiteIds] };
  roundtableRun = run;
  setRoundtableButtonState(true);
  try {
    const firstRound = previous || await dispatchPromptToSites(message, run.siteIds, [], { broadcastAll: false });
    if (!firstRound.ok || run.cancelled) return;
    if (!previous) {
      lastManualBroadcast = null;
      clearSentAttachments();
    }

    await waitActiveSendSettled(run);
    if (run.cancelled) return;

    const roundOne = await recollectEmptySections(
      await waitRoundtableRound(run, run.siteIds, "roundtable_status_round1", firstRound.requestId),
      run,
      firstRound.requestId
    );
    if (run.cancelled) return;

    const usable = roundOne.filter((section) => normalizeCollectedResponseText(section.text));
    if (!usable.length) {
      setSendStatus(t("roundtable_no_responses"), false);
      return;
    }

    // 第 2 轮只发给第 1 轮真正答过的站点：没答的（比如 iframe 里卡在 QUEUED 的
    // aws）再塞一条只会继续排队，还会把它拖进第 2 轮的等待里。
    const roundTwoSiteIds = usable.map((section) => section.siteId);
    if (roundTwoSiteIds.length < 2) {
      setSendStatus(formatText(t("roundtable_too_few"), { sites: sendingSiteLabel(roundTwoSiteIds) }), false);
      return;
    }
    const roundTwoPrompt = buildRoundtablePrompt(run.original, usable);

    const peerPrompts = new Map(roundTwoSiteIds.map((siteId) => [
      siteId, buildRoundtablePrompt(run.original, usable.filter((section) => section.siteId !== siteId))
    ]));

    setSendStatus(t("roundtable_status_collect2"), true);
    const secondRound = await dispatchPromptToSites(roundTwoPrompt, roundTwoSiteIds, [], { broadcastAll: false, peerPrompts });
    if (!secondRound.ok) return;
    lastManualBroadcast = null;

    await waitActiveSendSettled(run);
    if (run.cancelled) return;

    const roundTwo = await recollectEmptySections(
      await waitRoundtableRound(run, roundTwoSiteIds, "roundtable_status_round2", secondRound.requestId),
      run,
      secondRound.requestId
    );
    if (run.cancelled) return;

    const comparison = buildRoundtableComparison(run.original, roundTwo);
    // 结果进独立面板，不动输入框里用户已经写的东西。
    showRoundtableResult(comparison);
    setSendStatus(formatText(t("roundtable_done"), {
      done: roundTwo.filter((section) => roundtableReplyText(section)).length,
      total: roundTwoSiteIds.length
    }), false);
    window.setTimeout(() => {
      if (!roundtableRun) setSendStatus("", false);
    }, 3000);
  } finally {
    // 用户中途停掉时 roundtableRun 已经被置空，这里不能再覆盖新一轮的状态。
    if (roundtableRun === run) {
      roundtableRun = null;
      setRoundtableButtonState(false);
      if (sendBtnEl && !activeSendRequest) sendBtnEl.disabled = false;
    }
  }
}

function normalizeQuotedText(text) {
  const clean = String(text || "").replaceAll(/\s+\n/g, "\n").replaceAll(/\n{3,}/g, "\n\n").trim();
  if (!clean) return "";
  return clean
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
}

function insertTextAtCursor(text) {
  const value = promptEl.value || "";
  const start = promptEl.selectionStart ?? value.length;
  const end = promptEl.selectionEnd ?? start;
  promptEl.value = `${value.slice(0, start)}${text}${value.slice(end)}`;
  const cursor = start + text.length;
  promptEl.setSelectionRange(cursor, cursor);
}

function applyQuoteTextToPrompt(rawText) {
  const quoted = normalizeQuotedText(rawText);
  if (!quoted) return;
  const needsBreak = promptEl.value.trim() ? "\n\n" : "";
  insertTextAtCursor(`${needsBreak}${quoted}\n`);
  autoResizePrompt();
  promptEl.focus();
  refreshMentionDropdown();
}

function keepPromptFocus() {
  promptEl.focus();
  window.setTimeout(() => promptEl.focus(), 80);
  window.setTimeout(() => promptEl.focus(), 220);
  window.setTimeout(() => promptEl.focus(), 420);
}

function bytesLabel(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function renderAttachmentChips() {
  attachmentChipsEl.innerHTML = "";
  attachmentChipsEl.classList.add("hidden");
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("File read failed"));
    reader.readAsDataURL(file);
  });
}

async function appendAttachmentsFromFiles(files) {
  const allFiles = Array.from(files || []).filter((file) => file instanceof File);
  if (!allFiles.length) return false;

  const newAttachments = [];
  for (const file of allFiles.slice(0, 6)) {
    const dataUrl = await readFileAsDataUrl(file);
    newAttachments.push({
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      name: file.name || t("image_attachment"),
      type: file.type || "application/octet-stream",
      size: Number(file.size) || 0,
      dataUrl
    });
  }

  pendingAttachments = newAttachments;
  renderAttachmentChips();
  broadcastPendingAttachmentsToTargets();
  keepPromptFocus();
  return true;
}

function currentTargetSiteIds() {
  return mentionSiteIds.length ? [...mentionSiteIds] : [...selectedSiteIds];
}

function broadcastPendingAttachmentsToTargets() {
  if (!pendingAttachments.length) return;
  const targetSiteIds = currentTargetSiteIds();
  if (!targetSiteIds.length) return;
  const files = pendingAttachments.map((item) => ({
    name: item.name,
    type: item.type,
    size: item.size,
    dataUrl: item.dataUrl
  }));
  sendToTargetFrames("ATTACH_FILES", "", targetSiteIds, { files });
}

function normalizeMentionKey(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replaceAll(/^[\s.,;:!?()[\]{}"'`~]+|[\s.,;:!?()[\]{}"'`~]+$/g, "");
}

function hideMentionDropdown() {
  mentionDropdownEl.classList.add("hidden");
  mentionDropdownEl.innerHTML = "";
  mentionState = null;
}

function getMentionCandidates(query) {
  const q = normalizeMentionKey(query);
  const selectedSet = new Set(selectedSiteIds);
  const sites = orderedSites().filter((site) => selectedSet.has(site.id));
  if (!q) return sites.slice(0, 9);
  return sites
    .filter((site) => {
      const name = normalizeMentionKey(site.name);
      const id = normalizeMentionKey(site.id);
      return name.includes(q) || id.includes(q);
    })
    .slice(0, 9);
}

function getPickerContext() {
  const value = promptEl.value;
  const caret = promptEl.selectionStart ?? value.length;
  const scanTo = Math.max(0, caret - 1);
  const atPos = value.lastIndexOf("@", scanTo);
  const hashPos = value.lastIndexOf("#", scanTo);
  const pos = Math.max(atPos, hashPos);
  if (pos < 0) return null;
  const trigger = value[pos];
  const before = pos > 0 ? value[pos - 1] : "";
  if (before && !/\s/.test(before)) return null;
  const token = value.slice(pos + 1, caret);
  if (/\s/.test(token)) return null;
  return { trigger, atPos: pos, caret, token };
}

function applyMentionActive() {
  if (!mentionState) return;
  mentionDropdownEl.querySelectorAll(".mention-item").forEach((item, index) => {
    item.classList.toggle("active", index === mentionState.activeIndex);
  });
}

function insertMentionCandidate(index) {
  if (!mentionState) return false;
  const site = mentionState.candidates[index];
  if (!site) return false;
  const value = promptEl.value;
  const head = value.slice(0, mentionState.atPos);
  const tail = value.slice(mentionState.caret);
  promptEl.value = `${head}${tail}`;
  const nextCaret = head.length;
  promptEl.selectionStart = nextCaret;
  promptEl.selectionEnd = nextCaret;
  if (mentionState.mode === "focus") {
    if (focusedSiteId === site.id) {
      exitPaneFocus();
    } else {
      enterPaneFocus(site.id);
    }
  } else {
    if (mentionSiteIds.includes(site.id)) {
      mentionSiteIds = mentionSiteIds.filter((id) => id !== site.id);
    } else {
      mentionSiteIds.push(site.id);
    }
    renderMentionChips();
  }
  autoResizePrompt();
  promptEl.focus();
  hideMentionDropdown();
  return true;
}

function removeMentionSite(siteId) {
  mentionSiteIds = mentionSiteIds.filter((id) => id !== siteId);
  renderMentionChips();
}

function renderMentionChips() {
  const valid = mentionSiteIds.filter((siteId) => getSiteById(siteId));
  mentionSiteIds = valid;
  mentionChipsEl.innerHTML = "";
  if (!valid.length) {
    mentionChipsEl.classList.add("hidden");
    return;
  }

  valid.forEach((siteId) => {
    const site = getSiteById(siteId);
    if (!site) return;
    const chip = document.createElement("span");
    chip.className = "mention-chip";
    chip.innerHTML = `
      <img src="${getFavicon(site.url)}" alt="" class="site-icon" />
      <span class="label">@${escapeHtml(site.id)}</span>
      <button type="button" class="remove" aria-label="${escapeHtml(t("remove"))} ${escapeHtml(site.id)}" title="${escapeHtml(t("remove"))}">×</button>
    `;
    chip.querySelector(".remove").addEventListener("click", () => {
      removeMentionSite(siteId);
      promptEl.focus();
    });
    mentionChipsEl.appendChild(chip);
  });

  mentionChipsEl.classList.remove("hidden");
}

function refreshMentionDropdown() {
  const ctx = getPickerContext();
  if (!ctx) {
    hideMentionDropdown();
    return;
  }

  const candidates = getMentionCandidates(ctx.token);
  if (!candidates.length) {
    hideMentionDropdown();
    return;
  }

  const mode = ctx.trigger === "#" ? "focus" : "mention";
  mentionState = {
    atPos: ctx.atPos,
    caret: ctx.caret,
    token: ctx.token,
    candidates,
    mode,
    activeIndex: 0
  };

  mentionDropdownEl.innerHTML = "";
  candidates.forEach((site, index) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "mention-item";
    item.innerHTML = `
      <span class="index">${index + 1}</span>
      <img src="${getFavicon(site.url)}" alt="" class="site-icon" />
      <span class="name">${escapeHtml(site.name)}</span>
      <span class="id">${mode === "focus" ? "#" : "@"}${escapeHtml(site.id)}</span>
    `;
    item.addEventListener("mousedown", (event) => {
      event.preventDefault();
      void insertMentionCandidate(index);
    });
    mentionDropdownEl.appendChild(item);
  });

  applyMentionActive();
  mentionDropdownEl.classList.remove("hidden");
}

/**
 * 把一条消息广播到指定站点，并把这次发送写进历史。
 * 普通发送与圆桌都走这里，区别只在于调用方是否清空输入框。
 */
async function dispatchPromptToSites(message, targetSiteIds, files = [], options = {}) {
  const requestedIds = Array.isArray(targetSiteIds) ? targetSiteIds.filter((siteId) => getSiteById(siteId)) : [];
  // 没有面板的站点发不出消息，等它的 ack 只会白等到超时。
  const ids = filterToLivePanes(requestedIds);
  if (!ids.length) return { ok: false, targetSiteIds: [] };
  if (activeSendRequest && pendingSendSubmittedCount(activeSendRequest) < activeSendRequest.siteIds.length) {
    return { ok: false, targetSiteIds: [] };
  }

  const broadcastAll = options.broadcastAll === undefined ? !mentionSiteIds.length : Boolean(options.broadcastAll);
  const requestId = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  startSendingFeedback(ids, requestId);
  await flushUiFrame();

  legacyRuntimeSendContext = { requestId, broadcastAll, peerPrompts: options.peerPrompts };
  try {
    legacyRuntimeTransport.sendPrompt(ids, message);
  } finally {
    legacyRuntimeSendContext = null;
  }

  const currentUrls = urlsForSelectedSites(ids);
  const shouldStoreHistory = Boolean(message);
  if (shouldStoreHistory) {
    const existing = hasNonDefaultTargetUrl(ids, currentUrls)
      ? await findLatestMatchingHistory(ids, currentUrls)
      : null;
    if (!existing || files.length) {
      const historyPrompt = message || t("image_placeholder_history");
      const entry = await appendHistory(historyPrompt, ids);
      pendingHistoryBySite = {};
      const now = Date.now();
      ids.forEach((siteId) => {
        pendingHistoryBySite[siteId] = {
          entryId: entry.id,
          baselineUrl: String(currentUrls[siteId] || ""),
          expireAt: now + HISTORY_URL_PATCH_WINDOW_MS
        };
      });
    } else if (isNewChatHistoryPrompt(existing.prompt)) {
      await upgradeNewChatHistoryEntry(existing.id, message, ids);
      pendingHistoryBySite = {};
    }
  } else {
    pendingHistoryBySite = {};
  }

  return { ok: true, targetSiteIds: ids, requestId };
}

async function onSend() {
  // 圆桌进行中不接受手动发送，否则会插入一条游离消息，打乱轮次判定。
  if (roundtableRun) return;
  if (activeSendRequest && pendingSendSubmittedCount(activeSendRequest) < activeSendRequest.siteIds.length) return;
  const message = promptEl.value.trim();
  const files = pendingAttachments.map((item) => ({
    name: item.name,
    type: item.type,
    size: item.size,
    dataUrl: item.dataUrl
  }));
  if (!message && !files.length) return;

  const requestedSiteIds = mentionSiteIds.length ? [...mentionSiteIds] : [...selectedSiteIds];
  if (!requestedSiteIds.length) return;

  // 独立窗口的站点没有 iframe，既收不到 postMessage 也不会上报进度：
  // 必须在建立发送反馈之前就剔除，否则整次广播会等到 15s 超时。
  const standaloneTargets = requestedSiteIds.filter((siteId) => isStandaloneSite(siteId));
  const targetSiteIds = requestedSiteIds.filter((siteId) => !isStandaloneSite(siteId));
  if (standaloneTargets.length) {
    setSendStatus(formatText(t("standalone_skipped"), { sites: sendingSiteLabel(standaloneTargets) }), false);
  }
  if (!targetSiteIds.length) return;

  const dispatched = await dispatchPromptToSites(message, targetSiteIds, files);
  if (!dispatched.ok) return;
  lastManualBroadcast = message
    ? { ok: true, message, requestId: dispatched.requestId, siteIds: dispatched.targetSiteIds }
    : null;

  promptEl.value = "";
  pendingAttachments = [];
  renderAttachmentChips();
  mentionSiteIds = [];
  renderMentionChips();
  autoResizePrompt();
  keepPromptFocus();
}

/**
 * 输入框高度上限按视口收敛：只看 200px 的话，小窗口里输入框会盖掉半个分屏。
 * 内容超出上限时改为内部滚动，不再继续长高。
 */
function promptMaxHeight() {
  const raw = parseFloat(window.getComputedStyle(promptEl).maxHeight);
  return Number.isFinite(raw) && raw > 0 ? raw : 200;
}

function autoResizePrompt() {
  promptEl.style.height = "auto";
  const max = promptMaxHeight();
  const next = Math.min(promptEl.scrollHeight, max);
  promptEl.style.height = `${next}px`;
  promptEl.style.overflowY = promptEl.scrollHeight > max + 1 ? "auto" : "hidden";
}

function runPanelOpenAnimation(panelEl) {
  panelEl.classList.add("panel-open-initial");
  panelBackdropEl.classList.add("panel-open-initial");
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      panelEl.classList.remove("panel-open-initial");
      panelBackdropEl.classList.remove("panel-open-initial");
    });
  });
}

function openSettingsPanel(tab = "sites") {
  exitPaneFocus();
  historyPanelEl.classList.add("hidden");
  rightPanelEl.classList.remove("hidden");
  panelTitleEl.textContent = t("settings_title");
  switchSettingsTab(tab);
  panelBackdropEl.classList.remove("hidden");
  runPanelOpenAnimation(rightPanelEl);
}

function openHistoryPanel() {
  exitPaneFocus();
  rightPanelEl.classList.add("hidden");
  historyPanelEl.classList.remove("hidden");
  panelTitleEl.textContent = t("history_title");
  panelBackdropEl.classList.remove("hidden");
  runPanelOpenAnimation(historyPanelEl);
}

function closePanels() {
  rightPanelEl.classList.add("panel-closing");
  historyPanelEl.classList.add("panel-closing");
  panelBackdropEl.classList.add("panel-closing");
  const onClosed = () => {
    panelBackdropEl.removeEventListener("transitionend", onClosed);
    rightPanelEl.classList.add("hidden");
    historyPanelEl.classList.add("hidden");
    panelBackdropEl.classList.add("hidden");
    rightPanelEl.classList.remove("panel-closing");
    historyPanelEl.classList.remove("panel-closing");
    panelBackdropEl.classList.remove("panel-closing");
  };
  panelBackdropEl.addEventListener("transitionend", onClosed);
}

function syncBackdropVisibility() {
  const hasOpenPanel = !rightPanelEl.classList.contains("hidden") || !historyPanelEl.classList.contains("hidden");
  panelBackdropEl.classList.toggle("hidden", !hasOpenPanel);
}

function switchSettingsTab(tab) {
  settingsSidebarEl.querySelectorAll(".sidebar-item").forEach((item) => {
    const active = item.dataset.settingsTab === tab;
    item.classList.toggle("active", active);
  });

  document.querySelectorAll(".settings-tab").forEach((panel) => {
    panel.classList.toggle("active", panel.dataset.tab === tab);
  });
}

async function loadThemeMode() {
  const data = await chrome.storage.local.get([STORAGE_KEYS.themeMode]);
  const saved = data[STORAGE_KEYS.themeMode];
  if (["system", "light", "dark"].includes(saved)) {
    themeMode = saved;
  } else {
    themeMode = "system";
  }
}

function getEffectiveTheme() {
  if (themeMode === "system") {
    return mediaDark.matches ? "dark" : "light";
  }
  return themeMode;
}

function applyTheme() {
  const effective = getEffectiveTheme();
  document.documentElement.setAttribute("data-theme", effective);

  const radio = document.querySelector(`input[name="theme-mode"][value="${themeMode}"]`);
  if (radio) radio.checked = true;
}

async function setThemeMode(mode) {
  themeMode = mode;
  await chrome.storage.local.set({ [STORAGE_KEYS.themeMode]: mode });
  applyTheme();
}

function bindEvents() {
  let paneBtnDrag = null;

  window.addEventListener("mousemove", (event) => {
    if (!paneBtnDrag) return;
    const { toolbar, pane, startX, startY, baseLeft, baseTop } = paneBtnDrag;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!paneBtnDrag.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
      paneBtnDrag.moved = true;
      toolbar.classList.add("dragging");
      const focusBtn = toolbar.querySelector(".pane-focus-btn");
      if (focusBtn) focusBtn.classList.add("dragging");
    }
    if (!paneBtnDrag.moved) return;

    const maxLeft = Math.max(0, pane.clientWidth - toolbar.offsetWidth);
    const maxTop = Math.max(0, pane.clientHeight - toolbar.offsetHeight);
    const nextLeft = Math.max(0, Math.min(maxLeft, baseLeft + dx));
    const nextTop = Math.max(0, Math.min(maxTop, baseTop + dy));
    toolbar.style.right = "auto";
    toolbar.style.left = `${nextLeft}px`;
    toolbar.style.top = `${nextTop}px`;
  });

  window.addEventListener("mouseup", () => {
    if (!paneBtnDrag) return;
    const { toolbar, pane, moved } = paneBtnDrag;
    if (moved) {
      const focusBtn = toolbar.querySelector(".pane-focus-btn");
      if (focusBtn) focusBtn.dataset.dragMovedAt = String(Date.now());
      paneFocusButtonPosBySite[pane.dataset.siteId] = {
        left: Number.parseFloat(toolbar.style.left) || 10,
        top: Number.parseFloat(toolbar.style.top) || 10
      };
    }
    toolbar.classList.remove("dragging");
    const focusBtn = toolbar.querySelector(".pane-focus-btn");
    if (focusBtn) focusBtn.classList.remove("dragging");
    paneBtnDrag = null;
    document.body.style.userSelect = "";
  });

  panesEl.addEventListener("mousedown", (event) => {
    const btn = event.target.closest(".pane-focus-btn");
    if (!btn || event.button !== 0) return;
    const toolbar = btn.closest(".pane-toolbar");
    const pane = btn.closest(".pane");
    if (!toolbar || !pane) return;

    const paneRect = pane.getBoundingClientRect();
    const toolbarRect = toolbar.getBoundingClientRect();
    const baseLeft = toolbar.style.left ? Number.parseFloat(toolbar.style.left) : toolbarRect.left - paneRect.left;
    const baseTop = toolbar.style.top ? Number.parseFloat(toolbar.style.top) : toolbarRect.top - paneRect.top;
    toolbar.style.right = "auto";
    toolbar.style.left = `${baseLeft}px`;
    toolbar.style.top = `${baseTop}px`;

    paneBtnDrag = {
      toolbar,
      pane,
      startX: event.clientX,
      startY: event.clientY,
      baseLeft,
      baseTop,
      moved: false
    };
    document.body.style.userSelect = "none";
  });

  document.addEventListener("keydown", (event) => {
    const isFocusShortcut = (event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "f";
    if (!isFocusShortcut) return;
    if (!focusedSiteId) return;
    event.preventDefault();
    exitPaneFocus();
  });

  panesEl.addEventListener("click", (event) => {
    const standaloneEnter = event.target.closest(".pane-standalone-btn");
    if (standaloneEnter) {
      const siteId = standaloneEnter.getAttribute("data-site-id");
      const site = siteId ? getSiteById(siteId) : null;
      if (site) {
        setSiteStandalone(siteId, true);
        void openSiteWindow(site);
      }
      promptEl.focus();
      return;
    }
    const standaloneFocus = event.target.closest(".pane-standalone-focus-btn, .pane-standalone-launch");
    if (standaloneFocus) {
      const siteId = standaloneFocus.getAttribute("data-site-id");
      const site = siteId ? getSiteById(siteId) : null;
      if (site) void openSiteWindow(site);
      return;
    }
    const standaloneBack = event.target.closest(".pane-standalone-back-btn, .pane-standalone-back-body");
    if (standaloneBack) {
      const siteId = standaloneBack.getAttribute("data-site-id");
      if (siteId) setSiteStandalone(siteId, false);
      return;
    }
    const openBtn = event.target.closest(".pane-open-btn");
    if (openBtn) {
      const siteId = openBtn.getAttribute("data-site-id");
      const site = siteId ? getSiteById(siteId) : null;
      const url = siteId ? String(siteUrlState[siteId] || "") : "";
      const targetUrl = isHttpUrl(url) ? url : (site?.url || "");
      if (isHttpUrl(targetUrl)) {
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      }
      promptEl.focus();
      return;
    }
    const reloadBtn = event.target.closest(".pane-reload-btn");
    if (reloadBtn) {
      const siteId = reloadBtn.getAttribute("data-site-id");
      const frame = siteId ? panesEl.querySelector(`iframe[data-site-id="${siteId}"]`) : null;
      if (frame) {
        // 扩展更新后，已经存在的 iframe 仍跑着旧的内容脚本（选择器/诊断都是旧的），
        // 只有重设 src 才会把新代码注入进去。
        const src = frame.getAttribute("src");
        if (src) {
          latestSendBySite.delete(siteId);
          frame.setAttribute("src", src);
        }
        const pane = frame.closest(".pane");
        if (pane) pane.classList.add("is-loading");
      }
      return;
    }
    const btn = event.target.closest(".pane-focus-btn");
    if (!btn) return;
    const dragMovedAt = Number(btn.dataset.dragMovedAt || "0");
    if (Date.now() - dragMovedAt < 240) return;
    const siteId = btn.getAttribute("data-site-id");
    if (!siteId) return;
    if (focusedSiteId === siteId) {
      exitPaneFocus();
    } else {
      enterPaneFocus(siteId);
    }
  });
  paneFocusBackdropEl.addEventListener("click", exitPaneFocus);

  document.getElementById("send").addEventListener("click", onSend);
  document.getElementById("new-chat").addEventListener("click", () => {
    const activeSiteIds = Array.from(document.querySelectorAll("iframe"))
      .map((frame) => frame.dataset.siteId)
      .filter((id) => !!id);
    if (!activeSiteIds.length) return;
    activeSiteIds.forEach((siteId) => {
      delete pendingHistoryBySite[siteId];
    });
    legacyRuntimeTransport.newChat(activeSiteIds);
  });

  promptEl.addEventListener("keydown", (e) => {
    if (e.isComposing || isComposing || e.keyCode === 229) return;

    if (mentionState) {
      const max = mentionState.candidates.length;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        mentionState.activeIndex = (mentionState.activeIndex + 1) % max;
        applyMentionActive();
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        mentionState.activeIndex = (mentionState.activeIndex - 1 + max) % max;
        applyMentionActive();
        return;
      }
      if (e.key >= "1" && e.key <= "9") {
        const n = Number(e.key) - 1;
        if (n < max) {
          e.preventDefault();
          void insertMentionCandidate(n);
          return;
        }
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        void insertMentionCandidate(mentionState.activeIndex);
        return;
      }
      if (e.key === "Escape") {
        hideMentionDropdown();
        return;
      }
    }

    if (e.key === "Escape" && roundtableResultEl && !roundtableResultEl.classList.contains("hidden")) {
      e.preventDefault();
      hideRoundtableResult();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void onSend();
      return;
    }
    if (e.key === "Backspace" && !promptEl.value && mentionSiteIds.length) {
      e.preventDefault();
      mentionSiteIds.pop();
      renderMentionChips();
      return;
    }
  });
  promptEl.addEventListener("compositionstart", () => {
    isComposing = true;
  });
  promptEl.addEventListener("compositionend", () => {
    isComposing = false;
  });
  promptEl.addEventListener("input", () => {
    autoResizePrompt();
    refreshMentionDropdown();
  });
  promptEl.addEventListener("paste", (event) => {
    const files = event.clipboardData?.files;
    if (!files || !files.length) return;
    event.preventDefault();
    keepPromptFocus();
    void appendAttachmentsFromFiles(files);
  });
  promptEl.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  promptEl.addEventListener("drop", (event) => {
    event.preventDefault();
    const transfer = event.dataTransfer;
    if (!transfer) return;

    const files = transfer.files;
    const hasFiles = files && files.length;
    if (hasFiles) {
      keepPromptFocus();
      void appendAttachmentsFromFiles(files);
    }

    const droppedText = transfer.getData("text/plain") || transfer.getData("text/uri-list") || "";
    if (droppedText) {
      insertTextAtCursor(droppedText);
      autoResizePrompt();
      refreshMentionDropdown();
    }

    if (hasFiles || droppedText) {
      keepPromptFocus();
    }
  });
  promptEl.addEventListener("click", refreshMentionDropdown);
  promptEl.addEventListener("keyup", (e) => {
    if (["ArrowUp", "ArrowDown", "Enter", "Escape"].includes(e.key)) return;
    if (e.isComposing || isComposing || e.keyCode === 229) return;
    refreshMentionDropdown();
  });
  document.addEventListener("click", (event) => {
    if (event.target === promptEl || mentionDropdownEl.contains(event.target)) return;
    hideMentionDropdown();
  });

  document.getElementById("site-settings-btn").addEventListener("click", () => {
    openSettingsPanel("sites");
  });
  inputBubbleToggleEl?.addEventListener("click", () => {
    setInputBubbleCollapsed(!inputBubbleCollapsed);
  });
  document.getElementById("panel-close").addEventListener("click", closePanels);
  panelBackdropEl.addEventListener("click", closePanels);

  settingsSidebarEl.querySelectorAll(".sidebar-item").forEach((item) => {
    item.addEventListener("click", () => {
      switchSettingsTab(item.dataset.settingsTab);
    });
  });

  document.getElementById("save-sites").addEventListener("click", async () => {
    const checked = Array.from(siteCheckboxesEl.querySelectorAll("input:checked")).map((x) => x.value);
    const checkedSet = new Set(checked.length > 0 ? checked : defaultSiteIds);
    const deniedNames = [];
    const allowedIds = [];
    for (const id of siteOrder.filter((siteId) => checkedSet.has(siteId))) {
      const site = getSiteById(id);
      if (!site) continue;
      if (!site.id.startsWith("custom-")) {
        allowedIds.push(id);
        continue;
      }
      const granted = await ensureSitePermission(site.url);
      if (granted) {
        allowedIds.push(id);
      } else {
        deniedNames.push(site.name || id);
      }
    }
    selectedSiteIds = allowedIds;
    const allowedSet = new Set(allowedIds);
    mentionSiteIds = mentionSiteIds.filter((id) => allowedSet.has(id));
    if (deniedNames.length) {
      alert(formatText(t("custom_site_permission_denied"), { sites: deniedNames.join(", ") }));
      renderSiteSettings();
    }
    renderMentionChips();
    saveSelectedSites();
    renderPanes();
  });

  const customForm = document.getElementById("custom-site-form");
  document.getElementById("toggle-custom-site").addEventListener("click", () => {
    customForm.classList.toggle("hidden");
  });
  document.getElementById("cancel-custom-site").addEventListener("click", () => {
    customForm.classList.add("hidden");
  });

  document.getElementById("add-custom-site").addEventListener("click", async () => {
    const nameInput = document.getElementById("custom-site-name");
    const urlInput = document.getElementById("custom-site-url");
    const name = nameInput.value.trim();
    const url = urlInput.value.trim();

    if (!name || !url) return;

    let normalizedUrl = url;
    if (!/^https?:\/\//i.test(normalizedUrl)) {
      normalizedUrl = `https://${normalizedUrl}`;
    }

    try {
      const parsed = new URL(normalizedUrl);
      const granted = await ensureSitePermission(parsed.toString());
      if (!granted) {
        alert(t("custom_site_permission_required"));
        return;
      }
      const id = `custom-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
      customSites.push({ id, name, url: parsed.toString() });
      siteOrder.push(id);
      await saveCustomSites();
      await saveSiteOrder();
      renderSiteSettings();
      nameInput.value = "";
      urlInput.value = "";
      customForm.classList.add("hidden");
    } catch (_error) {
      // Invalid URL ignored.
    }
  });

  document.getElementById("history-btn").addEventListener("click", async () => {
    await renderHistory();
    openHistoryPanel();
  });

  document.getElementById("history-close").addEventListener("click", closePanels);
  document.getElementById("history-clear").addEventListener("click", async () => {
    await historyService?.saveHistory?.([]);
    await renderHistory();
  });

  document.querySelectorAll('input[name="theme-mode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      void setThemeMode(radio.value);
    });
  });

  document.querySelectorAll('input[name="locale-mode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      void setLocaleMode(radio.value);
    });
  });

  document.querySelectorAll('input[name="panes-per-row"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      void setPanesPerRow(Number(radio.value));
    });
  });

  document.querySelectorAll('input[name="launch-mode"]').forEach((radio) => {
    radio.addEventListener("change", () => {
      void setLaunchMode(radio.value);
    });
  });

  combineFollowupEnabledEl?.addEventListener("change", () => {
    void saveCombineFollowupConfig();
  });
  combineFollowupTextEl?.addEventListener("input", () => setCombineFollowupStatus(""));
  document.getElementById("save-combine-followup")?.addEventListener("click", () => {
    void saveCombineFollowupConfig();
  });

  historySummaryEnabledEl?.addEventListener("change", () => {
    void saveHistorySummaryConfig();
  });
  historySummaryUrlEl?.addEventListener("change", () => {
    void saveHistorySummaryConfig();
  });
  historySummaryModelEl?.addEventListener("change", () => {
    void saveHistorySummaryConfig();
  });
  historySummaryUrlEl?.addEventListener("input", () => setHistorySummaryTestResult(""));
  historySummaryModelEl?.addEventListener("input", () => setHistorySummaryTestResult(""));
  document.getElementById("save-history-summary")?.addEventListener("click", () => {
    void saveHistorySummaryConfig();
  });
  testHistorySummaryBtnEl?.addEventListener("click", () => {
    void testHistorySummaryConfig();
  });
  combineLatestBtnEl?.addEventListener("click", () => {
    void combineLatestResponsesIntoPrompt();
  });
  roundtableBtnEl?.addEventListener("click", () => {
    void runRoundtable();
  });
  roundtableResultCloseEl?.addEventListener("click", () => {
    hideRoundtableResult();
    keepPromptFocus();
  });
  roundtableResultCopyEl?.addEventListener("click", () => {
    void copyRoundtableResult();
  });
  roundtableResultInsertEl?.addEventListener("click", () => {
    insertRoundtableResultIntoPrompt();
  });

  mediaDark.addEventListener("change", () => {
    if (themeMode === "system") applyTheme();
  });

  window.addEventListener("message", (event) => {
    if (!event.data || !event.data.type) return;
    const frameContext = trustedIframeMessageContext(event);
    if (!frameContext) return;
    if (event.data.type === "PANE_EXIT_FOCUS") {
      if (focusedSiteId) exitPaneFocus();
      return;
    }
    if (event.data.type === "QUOTE_TEXT") {
      const raw = typeof event.data.payload === "string" ? event.data.payload : event.data.payload?.text;
      applyQuoteTextToPrompt(raw || "");
      return;
    }
    if (event.data.type === "LAST_RESPONSE") {
      const payload = event.data.payload || {};
      const requestId = String(payload.requestId || "");
      const payloadSiteId = String(payload.siteId || "");
      const pending = pendingLatestResponseRequests.get(requestId);
      const siteId = trustedInboundFrameSiteId(payloadSiteId, frameContext, pending?.siteIds || null);
      if (!requestId || !siteId) return;
      if (!pending || !pending.siteIds.has(siteId)) return;
      pending.responses.set(siteId, {
        text: normalizeCollectedResponseText(payload.text || ""),
        status: String(payload.status || (payload.text ? "response-found" : "response-empty")),
        reason: String(payload.reason || payload.error || "")
      });
      if (pending.responses.size < pending.siteIds.size) return;
      window.clearTimeout(pending.timeoutId);
      pendingLatestResponseRequests.delete(requestId);
      pending.resolve(
        Array.from(pending.siteIds).map((id) => {
          const response = pending.responses.get(id) || {};
          const site = getSiteById(id);
          return {
            siteId: id,
            siteName: site?.name || id,
            text: response.text || "",
            status: response.status || "response-empty",
            reason: response.reason || ""
          };
        })
      );
      return;
    }
    if (event.data.type === "SEND_PROGRESS") {
      updateSendingFeedbackProgress(event.data.payload || {});
      return;
    }
    if (event.data.type !== "UPDATE_HISTORY") return;
    const payload = event.data.payload || {};
    const siteId = trustedInboundFrameSiteId(payload.siteId, frameContext);
    if (siteId && payload.url) {
      siteUrlState[siteId] = payload.url;
      void saveSiteUrlState();
      const pendingPatch = pendingHistoryBySite[siteId];
      if (pendingPatch && typeof pendingPatch === "object") {
        const expired = Number(pendingPatch.expireAt || 0) < Date.now();
        const baseline = String(pendingPatch.baselineUrl || "");
        if (expired) {
          delete pendingHistoryBySite[siteId];
        } else if (isHttpUrl(payload.url) && payload.url !== baseline) {
          delete pendingHistoryBySite[siteId];
          void patchHistoryUrl(String(pendingPatch.entryId || ""), siteId, payload.url);
        }
      }
    }
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== "OA_SEND_PROGRESS" || !msg.payload) return;
    updateSendingFeedbackProgress(msg.payload || {});
  });

  initDraggableBubble("input-bubble");
}

function initDraggableBubble(targetId) {
  const target = document.getElementById(targetId);
  if (!target) return;

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let baseLeft = 0;
  let baseBottom = 0;

  target.addEventListener("mousedown", (e) => {
    const blocked = e.target.closest("textarea, button, input, a, label, .roundtable-result");
    if (blocked) return;

    const rect = target.getBoundingClientRect();
    const nearLeft = Math.abs(e.clientX - rect.left) <= 34;
    const nearRight = Math.abs(e.clientX - rect.right) <= 34;
    const nearTop = Math.abs(e.clientY - rect.top) <= 34;
    const nearBottom = Math.abs(e.clientY - rect.bottom) <= 34;
    if (!(nearLeft || nearRight || nearTop || nearBottom)) return;

    dragging = true;
    target.style.left = `${rect.left}px`;
    target.style.top = "auto";
    target.style.bottom = `${window.innerHeight - rect.bottom}px`;
    target.style.transform = "none";
    startX = e.clientX;
    startY = e.clientY;
    baseLeft = rect.left;
    baseBottom = window.innerHeight - rect.bottom;
    document.body.style.userSelect = "none";
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const nextLeft = baseLeft + (e.clientX - startX);
    const nextBottom = baseBottom - (e.clientY - startY);
    const maxLeft = window.innerWidth - target.offsetWidth;
    const maxBottom = window.innerHeight - target.offsetHeight;
    const clampedLeft = Math.max(0, Math.min(maxLeft, nextLeft));
    const clampedBottom = Math.max(0, Math.min(maxBottom, nextBottom));
    target.style.left = `${clampedLeft}px`;
    target.style.bottom = `${clampedBottom}px`;
  });

  window.addEventListener("mouseup", () => {
    dragging = false;
    document.body.style.userSelect = "";
  });
}

/**
 * 标题带上版本号：改完代码刷新扩展后，一眼就能确认当前页面跑的是不是新版本
 * （扩展重载不会刷新已经打开的页面，这是最容易误判"改了没生效"的地方）。
 */
function applyAppVersion() {
  let name = "Side-by-Side AI";
  let version = "";
  try {
    const manifest = chrome.runtime.getManifest();
    name = String(manifest?.name || name);
    version = String(manifest?.version || "");
  } catch (_error) {
    /* 取不到就保持默认标题 */
  }
  const label = version ? `${name} v${version}` : name;
  document.title = label;
  const versionEl = document.getElementById("app-version");
  if (versionEl) versionEl.textContent = version ? `v${version}` : "";
}

async function init() {
  applyAppVersion();
  await loadCustomSites();
  await loadSiteOrder();
  await loadSelectedSites();
  await loadSiteUrlState();
  await loadThemeMode();
  await loadLocaleMode();
  await loadHistorySummaryConfig();
  await loadPanesPerRow();
  await loadLaunchMode();
  await loadCombineFollowupConfig();
  await loadStandaloneSites();
  applyI18n();
  normalizeOrderAndSelection();
  await saveSiteOrder();
  saveSelectedSites();
  renderPanes();
  renderSiteSettings();
  renderHistorySummarySettings();
  renderCombineFollowupSettings();
  await renderHistory();
  applyTheme();
  autoResizePrompt();
  renderAttachmentChips();
  syncPanesPerRowRadio();
  syncLaunchModeRadio();
  bindEvents();
}

function syncPanesPerRowRadio() {
  const radio = document.querySelector(`input[name="panes-per-row"][value="${panesPerRow}"]`);
  if (radio) radio.checked = true;
}

function syncLaunchModeRadio() {
  const radio = document.querySelector(`input[name="launch-mode"][value="${launchMode}"]`);
  if (radio) radio.checked = true;
}

function initSiteDragSort() {
  const cards = Array.from(siteCheckboxesEl.querySelectorAll(".site-card"));
  if (!cards.length) return;

  async function persistSiteOrderFromDom() {
    const orderedIds = Array.from(siteCheckboxesEl.querySelectorAll(".site-card"))
      .map((el) => el.dataset.siteId)
      .filter(Boolean);
    if (!orderedIds.length) return;
    siteOrder = orderedIds;
    await saveSiteOrder();
    const selectedSet = new Set(selectedSiteIds);
    selectedSiteIds = siteOrder.filter((id) => selectedSet.has(id));
    saveSelectedSites();
  }

  function moveCardToPosition(draggingEl, clientY) {
    const candidates = Array.from(siteCheckboxesEl.querySelectorAll(".site-card")).filter((card) => card !== draggingEl);
    let next = null;
    for (const card of candidates) {
      const rect = card.getBoundingClientRect();
      const midpoint = rect.top + rect.height / 2;
      if (clientY < midpoint) {
        next = card;
        break;
      }
    }
    siteCheckboxesEl.insertBefore(draggingEl, next);
  }

  siteCheckboxesEl.querySelectorAll(".site-drag-handle").forEach((handle) => {
    const card = handle.closest(".site-card");
    if (!card) return;

    handle.addEventListener("mousedown", (e) => {
      e.preventDefault();
      card.classList.add("dragging");

      const onMove = (moveEvent) => {
        moveEvent.preventDefault();
        moveCardToPosition(card, moveEvent.clientY);
      };
      const onUp = () => {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
        card.classList.remove("dragging");
        void persistSiteOrderFromDom();
      };

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  });
}

function initPaneResizers() {
  const resizers = Array.from(panesEl.querySelectorAll(".pane-resizer"));
  const panes = Array.from(panesEl.querySelectorAll(".pane"));
  if (resizers.length && panes.length >= 2) {
    resizers.forEach((resizer) => {
      const container = resizer.parentElement;
      const leftPane = resizer.previousElementSibling;
      const rightPane = resizer.nextElementSibling;
      const useSiblings = leftPane?.classList?.contains("pane") && rightPane?.classList?.contains("pane");
      const rowPanes = container ? Array.from(container.querySelectorAll(":scope > .pane")) : [];
      const updateRatios = true;
      if (useSiblings) {
        resizer.onmousedown = makeResizerHandler(leftPane, rightPane, container, rowPanes.length ? rowPanes : panes, updateRatios);
      } else {
        const leftIndex = Number(resizer.dataset.index);
        const left = panes[leftIndex];
        const right = panes[leftIndex + 1];
        if (!left || !right) return;
        resizer.onmousedown = makeResizerHandler(left, right, panesEl, panes, true);
      }
    });
  }

  const rowResizers = Array.from(panesEl.querySelectorAll(".pane-row-resizer"));
  if (!rowResizers.length) return;
  rowResizers.forEach((resizer) => {
    resizer.onmousedown = makeRowResizerHandler(resizer);
  });
}

function makeResizerHandler(leftPane, rightPane, container, allPanes, updateRatios) {
  return (event) => {
    event.preventDefault();
    const containerRect = container.getBoundingClientRect();
    const leftStart = leftPane.getBoundingClientRect().width;
    const rightStart = rightPane.getBoundingClientRect().width;
    const startX = event.clientX;
    const minWidth = 220;

    const onMove = (moveEvent) => {
      const delta = moveEvent.clientX - startX;
      let nextLeft = leftStart + delta;
      let nextRight = rightStart - delta;
      if (nextLeft < minWidth) {
        nextLeft = minWidth;
        nextRight = leftStart + rightStart - nextLeft;
      }
      if (nextRight < minWidth) {
        nextRight = minWidth;
        nextLeft = leftStart + rightStart - nextRight;
      }
      leftPane.style.width = `${nextLeft}px`;
      rightPane.style.width = `${nextRight}px`;
    };

    const onUp = () => {
      if (updateRatios && allPanes.length) {
        const widths = allPanes.map((p) => p.getBoundingClientRect().width);
        const total = widths.reduce((s, w) => s + w, 0) || containerRect.width;
        const localRatios = widths.map((w) => w / total);
        if (container === panesEl) {
          paneRatios = localRatios;
        }
        allPanes.forEach((pane, idx) => {
          pane.style.width = `${localRatios[idx] * 100}%`;
        });
      }
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.body.style.cursor = "ew-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
}

function makeRowResizerHandler(resizer) {
  return (event) => {
    event.preventDefault();
    const topRow = resizer.previousElementSibling;
    const bottomRow = resizer.nextElementSibling;
    if (!topRow || !bottomRow || !topRow.classList.contains("pane-row") || !bottomRow.classList.contains("pane-row")) return;

    const startY = event.clientY;
    const topStart = topRow.getBoundingClientRect().height;
    const bottomStart = bottomRow.getBoundingClientRect().height;
    const minHeight = 160;

    const onMove = (moveEvent) => {
      const delta = moveEvent.clientY - startY;
      let nextTop = topStart + delta;
      let nextBottom = bottomStart - delta;
      if (nextTop < minHeight) {
        nextTop = minHeight;
        nextBottom = topStart + bottomStart - nextTop;
      }
      if (nextBottom < minHeight) {
        nextBottom = minHeight;
        nextTop = topStart + bottomStart - nextBottom;
      }
      topRow.style.flex = "0 0 auto";
      bottomRow.style.flex = "0 0 auto";
      topRow.style.height = `${nextTop}px`;
      bottomRow.style.height = `${nextBottom}px`;
    };

    const onUp = () => {
      const rows = Array.from(panesEl.querySelectorAll(".pane-row"));
      if (rows.length) {
        const heights = rows.map((row) => row.getBoundingClientRect().height);
        const total = heights.reduce((sum, h) => sum + h, 0) || 1;
        rowRatios = heights.map((h) => h / total);
        rows.forEach((row, idx) => {
          row.style.flex = "0 0 auto";
          row.style.height = `${(rowRatios[idx] * 100).toFixed(6)}%`;
        });
      }
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };

    document.body.style.cursor = "ns-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
}

void init();
