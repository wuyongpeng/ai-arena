export const PROVIDERS = {
  chatgpt: {
    id: "chatgpt",
    name: "ChatGPT",
    url: "https://chatgpt.com/",
    urlMatches: ["https://chatgpt.com/*", "https://chat.openai.com/*"],
    loginHint: "请先登录 ChatGPT",
    contentMessageType: "ASK_PROVIDER",
    contentScripts: ["src/content/dom-utils.js", "src/content/chatgpt-content.js"]
  },
  gemini: {
    id: "gemini",
    name: "Gemini",
    url: "https://gemini.google.com/app",
    urlMatches: ["https://gemini.google.com/*"],
    loginHint: "请先登录 Gemini",
    contentMessageType: "ASK_PROVIDER",
    contentScripts: ["src/content/dom-utils.js", "src/content/gemini-content.js"]
  },
  claude: {
    id: "claude",
    name: "Claude",
    url: "https://claude.ai/new",
    urlMatches: ["https://claude.ai/*"],
    loginHint: "请先登录 Claude",
    contentMessageType: "ASK_PROVIDER",
    contentScripts: ["src/content/dom-utils.js", "src/content/claude-content.js"]
  }
};

export const PROVIDER_LIST = Object.values(PROVIDERS);

export function getProvider(providerId) {
  return PROVIDERS[providerId] || null;
}

export function normalizeProviderIds(providerIds) {
  const ids = Array.isArray(providerIds) ? providerIds : [];
  const seen = new Set();
  return ids.filter((providerId) => {
    if (!PROVIDERS[providerId] || seen.has(providerId)) {
      return false;
    }
    seen.add(providerId);
    return true;
  });
}

export function matchesProviderUrl(url, provider) {
  if (!url || !provider) {
    return false;
  }

  return provider.urlMatches.some((pattern) => {
    const regex = patternToRegex(pattern);
    return regex.test(url);
  });
}

function patternToRegex(pattern) {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`);
}
