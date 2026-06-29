export function judgeAnswers(prompt, providerResults) {
  const doneResults = providerResults.filter((result) => result.status === "done" && result.content?.trim());

  if (!doneResults.length) {
    return {
      consensus: [],
      disagreements: ["No provider returned a complete answer."],
      winner: null,
      reason: "The local heuristic judge needs at least one completed answer.",
      finalAnswer: "",
      risks: ["Heuristic judge only summarizes returned text; it does not verify factual accuracy."]
    };
  }

  const scored = doneResults
    .map((result) => ({
      ...result,
      score: scoreAnswer(prompt, result.content)
    }))
    .sort((a, b) => b.score.total - a.score.total);

  const winner = scored[0];
  const consensus = buildConsensus(doneResults);
  const disagreements = buildDisagreements(doneResults);
  const risks = buildRisks(doneResults);

  risks.unshift("This is a local heuristic judge, not an AI judge or fact checker.");

  return {
    consensus,
    disagreements,
    winner: winner.providerId,
    reason: winner.score.reason,
    finalAnswer: buildFinalAnswer(winner),
    risks
  };
}

function scoreAnswer(prompt, content) {
  const text = normalizeText(content);
  const lower = text.toLowerCase();
  const lengthScore = Math.min(35, Math.floor(text.length / 35));
  const structureScore = hasStructure(text) ? 20 : 0;
  const riskScore = hasRiskLanguage(lower) ? 15 : 0;
  const directScore = appearsDirect(prompt, text) ? 20 : 8;
  const caveatPenalty = startsWithRefusal(lower) ? 15 : 0;
  const total = Math.max(0, lengthScore + structureScore + riskScore + directScore - caveatPenalty);

  return {
    total,
    reason: `Scored ${total}/90 for length, structure, directness, and risk awareness.`
  };
}

function buildConsensus(results) {
  if (results.length === 1) {
    return ["Only one provider completed, so consensus is limited."];
  }

  const sharedKeywords = getSharedKeywords(results.map((result) => result.content));
  if (!sharedKeywords.length) {
    return ["Completed providers address the prompt, but no strong keyword consensus was detected."];
  }

  return [`Common themes: ${sharedKeywords.slice(0, 8).join(", ")}.`];
}

function buildDisagreements(results) {
  if (results.length < 2) {
    return [];
  }

  const lengths = results.map((result) => normalizeText(result.content).length);
  const max = Math.max(...lengths);
  const min = Math.min(...lengths);
  const disagreements = [];

  if (max > min * 2.5) {
    disagreements.push("The completed answers differ substantially in depth.");
  }

  const refusalCount = results.filter((result) => startsWithRefusal(result.content.toLowerCase())).length;
  if (refusalCount > 0 && refusalCount < results.length) {
    disagreements.push("Some providers were more restrictive or cautious than others.");
  }

  return disagreements.length ? disagreements : ["No obvious disagreement was detected by the local heuristic."];
}

function buildRisks(results) {
  const risks = [];
  if (results.some((result) => !hasRiskLanguage(result.content.toLowerCase()))) {
    risks.push("At least one answer may not call out assumptions, uncertainty, or safety constraints.");
  }
  if (results.some((result) => normalizeText(result.content).length < 300)) {
    risks.push("At least one answer is short, so important nuance may be missing.");
  }
  return risks;
}

function buildFinalAnswer(winner) {
  const text = normalizeText(winner.content);
  if (text.length <= 1200) {
    return text;
  }
  return `${text.slice(0, 1200).trim()}...`;
}

function normalizeText(text) {
  return String(text || "").replace(/\s+/g, " ").trim();
}

function hasStructure(text) {
  return /(^|\n)\s*(#{1,3}\s|\d+[.)]\s|[-*]\s)/.test(text) || text.includes(":");
}

function hasRiskLanguage(lower) {
  return /\b(risk|risks|caution|warning|limitation|assumption|uncertain|depends|verify|safe|safety)\b/.test(lower);
}

function startsWithRefusal(lower) {
  return /^(i can'?t|i cannot|sorry|i'm sorry|unable to|i won'?t)/.test(lower.trim());
}

function appearsDirect(prompt, text) {
  const promptKeywords = getKeywords(prompt);
  if (!promptKeywords.length) {
    return text.length > 120;
  }
  const answerKeywords = new Set(getKeywords(text));
  return promptKeywords.slice(0, 8).some((keyword) => answerKeywords.has(keyword));
}

function getSharedKeywords(texts) {
  const keywordSets = texts.map((text) => new Set(getKeywords(text)));
  const [firstSet, ...restSets] = keywordSets;
  return [...firstSet]
    .filter((keyword) => restSets.every((set) => set.has(keyword)))
    .filter((keyword) => keyword.length > 4);
}

function getKeywords(text) {
  const stopWords = new Set([
    "about",
    "after",
    "again",
    "also",
    "because",
    "before",
    "being",
    "could",
    "first",
    "from",
    "have",
    "into",
    "more",
    "most",
    "only",
    "other",
    "should",
    "their",
    "there",
    "these",
    "they",
    "this",
    "through",
    "what",
    "when",
    "where",
    "which",
    "with",
    "would",
    "your"
  ]);

  return String(text || "")
    .toLowerCase()
    .match(/[a-z][a-z0-9-]{2,}/g)?.filter((word) => !stopWords.has(word)) || [];
}
