(() => {
  if (window.__AI_DEBATE_HUB_CHATGPT_CONTENT__) {
    return;
  }
  window.__AI_DEBATE_HUB_CHATGPT_CONTENT__ = true;

  const providerId = "chatgpt";
  const loginHint = "请先登录 ChatGPT";
  const dom = window.AIDebateHubDom;

  const selectors = {
    input: [
      "textarea[data-testid='prompt-textarea']",
      "textarea#prompt-textarea",
      "div#prompt-textarea[contenteditable='true']",
      "div[data-testid='prompt-textarea'][contenteditable='true']",
      "div.ProseMirror[contenteditable='true']",
      "main form textarea",
      "main form [contenteditable='true']"
    ],
    send: [
      "button[data-testid='send-button']:not([disabled])",
      "button[aria-label='Send prompt']:not([disabled])",
      "button[aria-label='Send message']:not([disabled])",
      "form button[type='submit']:not([disabled])"
    ],
    answers: [
      "[data-message-author-role='assistant']",
      "article [data-message-author-role='assistant']",
      "main .markdown",
      "main article"
    ]
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type !== "ASK_PROVIDER") {
      return false;
    }

    askProvider(message.prompt)
      .then(sendResponse)
      .catch((error) =>
        sendResponse({
          providerId,
          status: "error",
          content: "",
          error: error.message || String(error),
          latencyMs: 0
        })
      );

    return true;
  });

  async function askProvider(prompt) {
    const startedAt = dom.now();
    const input = await dom.waitForElement(selectors.input, 20000);

    if (!input) {
      return waitingLogin(startedAt);
    }

    const beforeCount = getAnswerElements().length;
    const beforeText = getLatestAnswerText();
    const didSetText = dom.setTextToEditableElement(input, prompt);

    if (!didSetText) {
      return errorResult("Could not write to ChatGPT input.", startedAt);
    }

    await dom.sleep(300);
    const sendButton = dom.findFirstVisible(selectors.send);

    if (!sendButton) {
      return errorResult("Could not find ChatGPT send button.", startedAt);
    }

    if (!dom.clickElement(sendButton)) {
      return errorResult("Could not click ChatGPT send button.", startedAt);
    }

    publishStatus("generating");

    const stable = await dom.waitForStableText(() => getNewAnswerText(beforeCount, beforeText), {
      timeoutMs: 120000,
      stableMs: 3000,
      minLength: 20
    });

    if (!stable.text) {
      return errorResult(stable.timedOut ? "Timed out waiting for ChatGPT answer." : "ChatGPT returned no text.", startedAt);
    }

    return {
      providerId,
      status: "done",
      content: stable.text,
      error: "",
      latencyMs: dom.now() - startedAt
    };
  }

  function getNewAnswerText(beforeCount, beforeText) {
    const answers = getAnswerElements();
    const newAnswers = answers.slice(beforeCount);
    const candidate = newAnswers.at(-1) || answers.at(-1);
    const text = dom.normalizeText(candidate?.innerText || candidate?.textContent || "");
    return text && text !== beforeText ? text : "";
  }

  function getLatestAnswerText() {
    return dom.getVisibleTextFromLast(selectors.answers);
  }

  function getAnswerElements() {
    return dom.getVisibleElements(selectors.answers);
  }

  function waitingLogin(startedAt) {
    return {
      providerId,
      status: "waiting_login",
      content: "",
      error: loginHint,
      latencyMs: dom.now() - startedAt
    };
  }

  function errorResult(message, startedAt) {
    return {
      providerId,
      status: "error",
      content: "",
      error: message,
      latencyMs: dom.now() - startedAt
    };
  }

  function publishStatus(status) {
    chrome.runtime.sendMessage({ type: "ARENA_PROVIDER_STATUS", providerId, status }, () => {
      void chrome.runtime.lastError;
    });
  }
})();
