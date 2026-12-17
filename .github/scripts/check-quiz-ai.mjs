import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const community = readFileSync("community.js", "utf8");
const index = readFileSync("index.html", "utf8");

function must(condition, message) {
  assert.ok(condition, message);
}

const modelBlock = community.match(
  /return aiSdk\.getGenerativeModel\(ai,\s*\{([\s\S]*?)\}\);/
);
must(modelBlock, "Firebase AI model configuration must exist.");
must(
  /model:\s*"gemini-3\.5-flash-lite"/.test(modelBlock[0]),
  "Quiz builder must use the configured Gemini Flash-Lite model."
);

const generationConfig = modelBlock[1].match(/generationConfig:\s*\{([^}]*)\}/);
must(generationConfig, "Quiz model generationConfig must exist.");
must(
  /responseMimeType:\s*"application\/json"/.test(generationConfig[1]),
  "Quiz model must request JSON output."
);
must(
  /maxOutputTokens:\s*\d+/.test(generationConfig[1]),
  "Quiz model must define a bounded output size."
);
must(
  !/(temperature|topK|topP)\s*:/.test(generationConfig[1]),
  "Gemini 3.x config must not include unsupported sampling parameters."
);

must(
  community.includes("new appCheckSdk.ReCaptchaEnterpriseProvider(siteKey)") &&
  community.includes("getToken(quizAIAppCheck, false)"),
  "Quiz builder must initialize reCAPTCHA Enterprise App Check and validate a token."
);
must(
  community.includes('new aiSdk.GoogleAIBackend()'),
  "Quiz builder must use the configured Firebase AI Logic backend."
);
must(
  community.includes("function normalizeQuizYouTubeUrl(raw)") &&
  community.includes("! /^[A-Za-z0-9_-]{11}$/.test(videoId)") === false &&
  community.includes("^[A-Za-z0-9_-]{11}$"),
  "Quiz builder must validate YouTube video IDs."
);
must(
  community.includes('const videoPart = { fileData: { mimeType: "video/mp4", fileUri: videoUrl } };'),
  "Video summary must send the normalized video URL as a video input."
);
must(
  community.includes("Create exactly ONE distinct multiple-choice question.") &&
  community.includes("quiz_video_summaries"),
  "Question generation must remain one-at-a-time and summary-first."
);
must(
  community.includes("window.runAdminQuizSetupCheck") &&
  community.includes("hub-quiz-diagnostics") &&
  community.includes("rn_quiz_preflight"),
  "The admin console must include a live Gemini/App Check diagnostic."
);
must(
  index.includes('id="hub-quiz-check-button"') &&
  index.includes('onclick="runAdminQuizSetupCheck()"') &&
  index.includes('id="hub-quiz-diagnostics"'),
  "The admin console must render the diagnostic button and results panel."
);
must(
  /community\\.js\\?v=20261217\\.1[0-9]+/.test(index),
  "The deployed page must bust the cached community module after a quiz change."
);

console.log("PASS: Gemini 3.x model configuration");
console.log("PASS: App Check / reCAPTCHA token validation");
console.log("PASS: Firebase AI Logic backend selection");
console.log("PASS: YouTube video URL validation and video input path");
console.log("PASS: Summary-first, one-question-at-a-time flow");
console.log("PASS: Admin live setup diagnostic UI");
console.log("PASS: Community module cache version");
console.log("All static AI quiz checks passed.");
