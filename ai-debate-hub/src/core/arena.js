import { judgeAnswers } from "./judge.js";
import { normalizeProviderIds } from "./providers.js";

export async function runArena({ prompt, providerIds, mode, askProvider }) {
  const trimmedPrompt = String(prompt || "").trim();
  const selectedProviderIds = normalizeProviderIds(providerIds);

  if (!trimmedPrompt) {
    throw new Error("Please enter a prompt.");
  }

  if (!selectedProviderIds.length) {
    throw new Error("Please select at least one provider.");
  }

  if (mode === "debate_mode") {
    return {
      mode,
      status: "not_implemented",
      results: Object.fromEntries(
        selectedProviderIds.map((providerId) => [
          providerId,
          {
            providerId,
            status: "idle",
            content: "",
            error: "debate_mode coming soon",
            latencyMs: 0
          }
        ])
      ),
      judge: null,
      elapsedMs: 0
    };
  }

  const startedAt = Date.now();
  const resultList = await Promise.all(
    selectedProviderIds.map((providerId) =>
      askProvider(providerId, trimmedPrompt).catch((error) => ({
        providerId,
        status: "error",
        content: "",
        error: error.message || String(error),
        latencyMs: 0
      }))
    )
  );

  const response = {
    mode,
    status: "done",
    results: Object.fromEntries(resultList.map((result) => [result.providerId, result])),
    judge: null,
    elapsedMs: Date.now() - startedAt
  };

  if (mode === "judge_mode") {
    response.judge = judgeAnswers(trimmedPrompt, resultList);
  }

  return response;
}
