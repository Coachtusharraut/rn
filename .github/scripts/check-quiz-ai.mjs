import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const community = readFileSync("community.js", "utf8");
const index = readFileSync("index.html", "utf8");
const rules = readFileSync("firestore.rules", "utf8");

const inlineScripts = [];
let scriptCursor = 0;
let scriptIndex = 0;
const lowerIndexHtml = index.toLowerCase();
while (true) {
  const openAt = lowerIndexHtml.indexOf("<script", scriptCursor);
  if (openAt < 0) break;
  const tagEnd = index.indexOf(">", openAt);
  const closeAt = lowerIndexHtml.indexOf("</script>", tagEnd + 1);
  if (tagEnd < 0 || closeAt < 0) break;
  const attributes = index.slice(openAt + 7, tagEnd);
  const source = index.slice(tagEnd + 1, closeAt);
  if (!attributes.toLowerCase().includes("src=") && source.trim()) {
    inlineScripts.push({ index: scriptIndex, source });
  }
  scriptIndex += 1;
  scriptCursor = closeAt + 9;
}
for (const item of inlineScripts) {
  const checked = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: item.source,
    encoding: "utf8"
  });
  must(
    checked.status === 0,
    "Inline app script " + item.index + " must parse: " + String(checked.stderr || checked.stdout || "").slice(0, 1200)
  );
}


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
  community.includes('fileData: { mimeType: "video/mp4", fileUri: videoUrl }'),
  "Both summary and direct question generation must send the normalized video URL as a video input."
);
must(
  community.includes("window.createAdminQuizSummary") &&
  community.includes("window.generateAdminQuizQuestion") &&
  community.includes("Create exactly ONE distinct multiple-choice question.") &&
  community.includes("No video summary was created. Analyse the video directly"),
  "Summary creation must be optional and questions must be generated directly from the video when requested."
);
must(
  community.includes("function generateQuizContentWithRetry") &&
  community.includes("const overloaded = /429|RESOURCE_EXHAUSTED|overloaded|rate.?limit|503|UNAVAILABLE/i") &&
  community.includes("temporarily overloaded"),
  "Gemini overloads must be retried and reported with a friendly retry message."
);
must(
  !community.includes("window.runAdminQuizSetupCheck") &&
  !index.includes('id="hub-quiz-check-button"') &&
  !index.includes("hub-quiz-diagnostics"),
  "The retired AI setup test and diagnostics UI must stay removed."
);
must(
  index.includes('id="admin-range-today"') &&
  index.includes('id="admin-range-challenge"') &&
  index.includes('id="admin-range-all"') &&
  index.includes('id="admin-member-detail"') &&
  index.includes("openAdminMemberDetail(this.dataset.uid)") &&
  index.includes("window.clearYesterdayTeamProgress"),
  "Admin dashboard must provide Today, 15-Day, All-time, individual member drill-down, and yesterday cleanup."
);
must(
  index.includes("Nunito") &&
  index.includes("#modal-admin > .glass-card") &&
  index.includes("admin-progress-card"),
  "The admin workspace must use the friendly font and light progress-dashboard theme."
);
must(
  (index.match(/function renderAdminOverview\(\)/g) || []).length === 1 &&
  !index.includes("adminProgressDays") &&
  index.includes("function renderAdminMemberDetail()"),
  "Only the new dashboard renderer may remain, and it must support the full member detail view."
);
must(
  index.includes("community.js?v=20261217."),
  "The deployed page must bust the cached community module after a quiz change."
);
must(
  community.includes("quiz.questions.length > 0") &&
  !community.includes("questions.length === 5") &&
  !community.includes("questions.length !== 5"),
  "Published member quizzes must accept any non-empty question count."
);
must(
  community.includes("const total = activeQuiz.questions.length;") &&
  community.includes("activeQuiz.index < total - 1") &&
  community.includes("total: total") &&
  community.includes("QUESTION ' + current + ' OF ' + total"),
  "Member quiz navigation and scoring must use the actual question count."
);
const publishBlock = community.slice(
  community.indexOf("window.publishApprovedVideoQuiz"),
  community.indexOf("window.saveCommunityGameSettings")
);
must(
  publishBlock.includes('(d.status === "approved" || d.status === "published")') &&
  publishBlock.includes("if (!approved.length)") &&
  !publishBlock.includes(".slice(0,5)"),
  "Publishing must include every approved and already-published question without a five-question cap."
);
must(
  community.includes("window.saveAdminQuizSummaryToNotes") &&
  community.includes("resource_notes") &&
  community.includes("QUIZ_SUMMARY_START_MARKER") &&
  community.includes("Your previous notes were preserved."),
  "The optional summary-to-private-notes action must append/replace only its own marked summary block."
);
must(
  community.includes('id="hub-quiz-save-summary-button"') &&
  index.includes('id="hub-quiz-publish-button"') &&
  index.includes("Generate Questions Directly") &&
  community.includes('"Publish / update quiz · "'),
  "The admin UI must offer optional summary saving, direct question generation, and publishing."
);

must(
  community.includes("videoTimestamp") &&
  community.includes("openCommunityQuizVideo") &&
  community.includes("formatQuizTimestamp"),
  "Quiz questions must support linked study playback at a video timestamp when available."
);
must(
  community.includes("if (activeQuiz.selected === optionIndex)") &&
  community.includes("window.nextCommunityQuizQuestion") &&
  community.includes("renderCommunityQuizResult") &&
  !community.includes("Correct answer: ' + safe(q.options[Number(q.correctIndex)])"),
  "Quiz feedback and the score must be revealed after the final question, not after each answer."
);
must(
  community.includes("window.reattemptCommunityQuiz") &&
  community.includes("attemptNumber: attempts.length + 1") &&
  community.includes("renderQuizAttemptHistory") &&
  community.includes("quiz_attempts"),
  "Members must be able to reattempt quizzes and see a saved attempt history."
);
must(
  community.includes('baseCol("quiz_notes")') &&
  community.includes("window.openCommunityQuizNotes") &&
  community.includes("window.saveCommunityQuizQuestionNote") &&
  community.includes("window.saveCommunityQuizResultNote") &&
  community.includes("My quiz notes"),
  "Quiz notes must be savable per question and overall, with a notes library in the quiz section."
);
must(
  index.includes("watchSessionId") &&
  index.includes("secondsDelta") &&
  index.includes("xpDelta") &&
  index.includes("quizReturnToQuiz") &&
  index.includes("startAtSeconds"),
  "Video playback must reward each new viewing session by minute and return to the active quiz."
);
must(
  !rules.includes("request.resource.data.total == 5") &&
  rules.includes("request.resource.data.answers.size() == request.resource.data.total") &&
  rules.includes("quiz_notes/{noteId}"),
  "Firestore must accept variable-length quiz attempts and private per-user quiz notes."
);
must(
  index.includes("clearTeamProgressForDate('2026-12-16')") &&
  index.includes("clearedProgressDates") &&
  index.includes("getCurrentStreak(missionDays, getTodayKey())") &&
  index.includes("weeklyXPByDate") &&
  index.includes("cleanSnapshotRows") &&
  index.includes("tvWatchProgress") &&
  index.includes("getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'eagle_users', uid))"),
  "16 December cleanup must remove dated records, streak pointers, weekly XP and date-specific watch sessions, with safe retry markers."
);
const dailyProgressRules = rules.slice(
  rules.indexOf("match /artifacts/{appId}/public/data/daily_progress/{recordId}"),
  rules.indexOf("// Shared mission configuration")
);
must(
  dailyProgressRules.includes("allow update: if isAdmin();") &&
  dailyProgressRules.includes("allow delete: if isAdmin();"),
  "Only admins may update historical team snapshots or delete daily progress records."
);
must(
  !index.includes("Challenge history now starts from 17 Dec") &&
  index.includes("Cleanup is automatic and idempotent. Keep it silent on every later login."),
  "Automatic challenge cleanup must not show a recurring success notification."
);
must(
  index.includes("RN_PRE_CHALLENGE_DATE_TO_REMOVE = '2026-12-16'") &&
  index.includes("RN_CHALLENGE_START_DATE = '2026-12-17'") &&
  index.includes("async function maybeRunAdminLaunchCleanup()") &&
  index.includes("adminLaunchCleanupState.progressLoaded") &&
  index.includes("adminLaunchCleanupState.teamLoaded"),
  "The admin dashboard must run the 16 December cleanup after team and daily snapshots have loaded, and the challenge charts must start on 17 December."
);
must(
  rules.includes("'clearedProgressDates'") &&
  rules.includes("request.resource.data.clearedProgressDates.size() <= 60"),
  "Member profile sync must remain allowed after an admin cleanup marker is stored."
);
console.log("PASS: Gemini 3.x model configuration");
console.log("PASS: App Check / reCAPTCHA token validation");
console.log("PASS: Firebase AI Logic backend selection");
console.log("PASS: YouTube video URL validation and video input path");
console.log("PASS: Optional summary and direct video question generation");
console.log("PASS: Gemini overload retry and retired diagnostic removal");
console.log("PASS: Team progress dashboard and member drill-down");
console.log("PASS: Friendly admin theme and font");
console.log("PASS: Targeted 16 December cleanup, XP adjustment and streak recalculation");
console.log("PASS: Admin-only historical progress cleanup rules");
console.log("PASS: 16 December cleanup and rule checks included in this suite");
console.log("PASS: Variable-count publishing and member quiz scoring");
console.log("PASS: Optional summary-to-private-notes saving");
must(
  community.includes("window.backCommunityQuizQuestion") &&
  community.includes("← Back") &&
  community.includes("Next →") &&
  community.includes("Finish quiz →"),
  "Quiz questions must have Back, Next and Finish navigation with Back disabled only on the first question."
);
must(
  community.includes("aria-pressed=\"' + (selected ? 'true' : 'false') + '\"") &&
  community.includes("border-amber-400 bg-amber-50") &&
  community.includes("delete activeQuiz.answers[activeQuiz.index]") &&
  community.includes("activeQuiz.answers[activeQuiz.index] = optionIndex") &&
  community.includes("activeQuiz.selected === optionIndex"),
  "Members must be able to change an answer or tap the selected answer to clear it."
);
must(
  community.includes("Number.isInteger(activeQuiz.answers[activeQuiz.index])"),
  "Navigating backward and forward must restore each previously selected answer."
);
console.log("PASS: Quiz Back/Next navigation and editable answer selections");
console.log("PASS: All inline app scripts parse");
console.log("PASS: Automatic Dec 16 removal and Dec 17 challenge start");
console.log("PASS: Quiz video timestamps and in-quiz review playback");
console.log("PASS: End-only quiz results and unlimited attempt history");
console.log("PASS: Private overall and question-wise quiz notes");
console.log("PASS: Compact quiz note icons and collapsed note editors");
must(
  community.includes('title="My quiz notes"') &&
  community.includes('title="Question note"') &&
  community.includes('title="Overall quiz notes"') &&
  community.includes("toggleCommunityQuizQuestionNote") &&
  community.includes("toggleCommunityQuizGeneralNote") &&
  community.includes("toggleCommunityQuizResultNote") &&
  community.includes("if (activeQuiz.questionNoteOpen)") &&
  community.includes("if (activeQuiz.generalNoteOpen)") &&
  community.includes("activeQuiz.questionNoteOpen: false") === false,
  "Quiz notes must be opened with compact icon controls and stay collapsed until requested."
);
must(
  !community.includes("📝 My quiz notes</button>") &&
  !community.includes("📝 Note for this question</div>"),
  "Quiz notes entry points must not use large text buttons or permanently visible note panels."
);

console.log("PASS: Repeat-view playback XP and quiz return navigation");
console.log("PASS: Variable-length attempts and private quiz-notes Firestore rules");
console.log("PASS: Community module cache version");
console.log("All static AI quiz checks passed.");
