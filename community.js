import {
  collection, doc, addDoc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, limit, where, arrayUnion, arrayRemove
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";

let ctx = null;
let uid = "";
let posts = [];
let communityNotifications = [];
let quizzes = {};
let currentView = "feed";
let selectedPhoto = null;
let activeQuiz = null;
let activeGame = null;
let gameConfig = { title: "Eagle Memory Match", description: "Match the pairs. Fewer moves and less time means a better score." };
let unsubs = [];
let commentsPostId = "";

const DEFAULT_INFO = {
  videoUrl: "",
  introText: "Welcome to RN Champions. This is your space to learn, stay consistent, share progress and grow together.",
  documentation: "RN CHAMPIONS — MEMBER GUIDE\n\n1. CONSISTENCY LEVELS\n🌱 Consistency Starter — 5 new contacts, 25 messages and 2 active days.\n🔥 Consistency Builder — 10 new contacts, 75 messages and 5 active days.\n💪 Consistency Pro — 15 new contacts, 150 messages and 9 active days.\n⭐ Consistency Rockstar — 20 new contacts, 300 messages and 12 active days.\n👑 Consistency Legend — 30 new contacts, 500 messages and 15 active days.\n\n2. DAILY MISSIONS & XP\nComplete the missions shown on Home. Follow the XP value displayed on each mission. Some activities are tracked by quantity; video and audio progress follows the playback rules shown in RN TV.\n\n3. LEADERBOARD\nThe team leaderboard can be viewed by Today, Weekly and All Time. Ranking prioritises consistency level first, then XP within the same level.\n\n4. LEARNING\nUse RN TV for videos and audio. Take private notes beside a learning resource. Use Take Quiz when a reviewed quiz is available for that video. Use Library for books and reading progress.\n\n5. COMMUNITY GUIDELINES\nShare genuine progress, learning, workouts, wins and helpful experiences. Be respectful. No promotions, selling, referral links, spam or unsolicited recruitment. Do not share another member's private information. Admins may remove posts that break these rules.\n\n6. QUIZZES & GAMES\nQuizzes are based on individual learning resources and contain five multiple-choice questions when published. Game scores are separate from mission XP unless the administrator announces otherwise."
};

function safe(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
    return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
  });
}
function user() { return ctx && ctx.getUser ? ctx.getUser() : ctx && ctx.state ? ctx.state.user : null; }
function isAdmin() { return !!(ctx && ctx.isAdmin && ctx.isAdmin()); }
function db() { return ctx && ctx.db; }
function appId() { return ctx && ctx.appId || "rn-team-app"; }
function baseCol(name) { return collection(db(), "artifacts", appId(), "public", "data", name); }
function baseDoc(name, id) { return doc(db(), "artifacts", appId(), "public", "data", name, id); }
function commentsCol(postId) { return collection(db(), "artifacts", appId(), "public", "data", "community_posts", postId, "comments"); }
function notificationsCol(toUid) { return collection(db(), "artifacts", appId(), "public", "data", "community_notifications", toUid, "items"); }

function notifyMain() {
  if (ctx && ctx.state) ctx.state.communityNotifications = communityNotifications;
  if (window.refreshNotificationUI) window.refreshNotificationUI();
}
function stopListeners() {
  unsubs.forEach(function (fn) { try { fn(); } catch (_) {} });
  unsubs = [];
}
export function mount(context) {
  if (!context || !context.db) return;
  ctx = context;
  const currentUid = user() && user().uid || "";
  if (currentUid && currentUid === uid && unsubs.length) {
    renderCurrent();
    return;
  }
  stopListeners();
  uid = currentUid;
  posts = [];
  communityNotifications = [];
  if (!uid) return;
  try {
    unsubs.push(onSnapshot(query(baseCol("community_posts"), orderBy("createdAt", "desc"), limit(50)), function (snap) {
      posts = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      if (currentView === "feed") renderCurrent();
      if (isAdmin() && document.getElementById("community-admin-moderation")) renderModeration();
    }, function (err) { console.error("Community feed listener:", err); }));
    unsubs.push(onSnapshot(query(notificationsCol(uid), orderBy("createdAt", "desc"), limit(40)), function (snap) {
      communityNotifications = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data(), { id: d.id }); });
      notifyMain();
    }, function (err) { console.error("Community notifications listener:", err); }));
    unsubs.push(onSnapshot(baseCol("video_quizzes"), function (snap) {
      quizzes = {};
      snap.forEach(function (d) { quizzes[d.id] = d.data(); });
      if (currentView === "quizzes") renderCurrent();
      refreshCurrentQuizButton();
    }, function (err) { console.error("Quiz library listener:", err); }));
    unsubs.push(onSnapshot(baseDoc("eagle_config", "info_centre"), function (snap) {
      const data = snap.exists() ? snap.data() : {};
      window.__rnInfoCentreData = Object.assign({}, DEFAULT_INFO, data);
      if (!document.getElementById("modal-info-centre")?.classList.contains("hidden")) renderInfoCentre();
    }, function (err) { console.error("Info Centre listener:", err); }));
    unsubs.push(onSnapshot(baseDoc("eagle_config", "community_games"), function (snap) {
      if (snap.exists()) gameConfig = Object.assign({}, gameConfig, snap.data());
      if (currentView === "games") renderCurrent();
    }, function (err) { console.error("Game config listener:", err); }));
  } catch (err) { console.error("Could not start Community:", err); }
  renderCurrent();
}
export function unmount() { stopListeners(); uid = ""; }
export function renderCurrent() {
  const root = document.getElementById("community-content");
  if (!root) return;
  const tabs = [
    ["feed", "Feed"], ["quizzes", "Quizzes"], ["games", "Games"]
  ];
  let html = '<div class="grid grid-cols-3 gap-1 rounded-xl bg-emerald-50 border border-emerald-100 p-1 mb-3">';
  tabs.forEach(function (tab) {
    html += '<button type="button" onclick="showCommunityView(\'' + tab[0] + '\')" class="rounded-lg py-2 text-[10px] font-extrabold ' + (currentView === tab[0] ? 'bg-white text-emerald-950 shadow-sm' : 'text-emerald-700') + '">' + tab[1] + '</button>';
  });
  html += '</div>';
  if (currentView === "feed") html += renderFeed();
  if (currentView === "quizzes") html += renderQuizzes();
  if (currentView === "games") html += renderGames();
  root.innerHTML = html;
  if (currentView === "games") loadGameScores();
}
window.showCommunityView = function (view) {
  currentView = ["feed", "quizzes", "games"].includes(view) ? view : "feed";
  renderCurrent();
};
function renderFeed() {
  let html = '<section class="rounded-2xl border border-emerald-100 bg-white p-3 shadow-sm mb-3">';
  html += '<div class="flex items-center gap-2 mb-2"><div class="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-lg">🦅</div><div><div class="text-xs font-black text-emerald-950">Share your progress</div><div class="text-[9px] text-emerald-700">A workout, a learning, a small win…</div></div></div>';
  html += '<textarea id="community-post-text" rows="3" maxlength="1000" placeholder="What did you learn or achieve today?" class="w-full rounded-xl border border-emerald-100 bg-[#FCFDF9] p-3 text-xs text-slate-800 outline-none focus:border-emerald-400"></textarea>';
  html += '<div class="mt-2 flex items-center gap-2"><select id="community-post-category" class="min-w-0 flex-1 rounded-lg border border-emerald-100 bg-white p-2 text-[10px] text-emerald-900"><option>Progress</option><option>Workout</option><option>Learning</option><option>Client Work</option><option>Personal Growth</option><option>Achievement</option></select><label class="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] font-bold text-emerald-800">📷 Photo<input id="community-post-photo" type="file" accept="image/*" class="hidden" onchange="communityPhotoSelected(this.files[0])"></label><button onclick="publishCommunityPost()" class="rounded-lg bg-emerald-700 px-4 py-2 text-[10px] font-black text-white">Post</button></div>';
  html += '<div id="community-photo-status" class="mt-1 text-[9px] text-emerald-700"></div><div id="community-post-status" class="mt-1 text-[9px] text-rose-600"></div></section>';
  if (!posts.length) html += '<div class="rounded-2xl border border-dashed border-emerald-200 bg-white p-6 text-center"><div class="text-3xl mb-2">🌱</div><div class="text-sm font-extrabold text-emerald-950">Your team feed starts here</div><div class="mt-1 text-[10px] text-slate-500">Share a useful learning or a small win with the team.</div></div>';
  posts.forEach(function (post) {
    const liked = (post.likes || []).includes(uid);
    html += '<article class="rounded-2xl border border-emerald-100 bg-white p-3 shadow-sm mb-3">';
    html += '<div class="flex items-center gap-2"><img src="' + safe(post.avatar || "") + '" class="w-9 h-9 rounded-full object-cover border border-emerald-100" alt=""><div class="min-w-0 flex-1"><div class="text-xs font-black text-emerald-950 truncate">' + safe(post.name || "Member") + '</div><div class="text-[9px] text-slate-500">' + safe(post.category || "Progress") + ' · ' + safe(formatDate(post.createdAt)) + '</div></div>';
    if (isAdmin() || post.uid === uid) html += '<button onclick="deleteCommunityPost(\'' + post.id + '\')" class="text-[10px] font-bold text-rose-600">Delete</button>';
    else html += '<button onclick="reportCommunityPost(\'' + post.id + '\')" class="text-[10px] text-slate-400">Report</button>';
    html += '</div>';
    if (post.text) html += '<p class="mt-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">' + safe(post.text) + '</p>';
    if (post.imageUrl) html += '<img src="' + safe(post.imageUrl) + '" alt="Community post image" loading="lazy" class="mt-3 max-h-[340px] w-full rounded-xl object-cover border border-emerald-50">';
    html += '<div class="mt-3 pt-2 border-t border-emerald-50 flex items-center gap-4"><button onclick="toggleCommunityLike(\'' + post.id + '\')" class="text-[11px] font-bold ' + (liked ? 'text-rose-600' : 'text-slate-600') + '">' + (liked ? '♥ Liked' : '♡ Like') + ' · ' + Number(post.likeCount || (post.likes || []).length) + '</button><button onclick="openCommunityComments(\'' + post.id + '\')" class="text-[11px] font-bold text-emerald-800">💬 Comment</button></div></article>';
  });
  return html;
}
function formatDate(value) {
  const n = Number(value || 0);
  return n ? new Date(n).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Just now";
}
function hasPromotion(text) {
  return /https?:\/\/|www\.|bit\.ly|t\.me\/|wa\.me\/|buy now|limited offer|discount code|affiliate link|promo code|promotion|advertis|join my (team|business|program)|dm me for (details|price|joining)|message me to (join|buy)|referral link|commission/i.test(String(text || ""));
}
window.communityPhotoSelected = function (file) {
  selectedPhoto = file || null;
  const el = document.getElementById("community-photo-status");
  if (el) el.textContent = file ? file.name + " selected" : "";
};
window.publishCommunityPost = async function () {
  const status = document.getElementById("community-post-status");
  const text = String(document.getElementById("community-post-text")?.value || "").trim();
  const category = String(document.getElementById("community-post-category")?.value || "Progress");
  const me = user();
  if (!me || !db()) { if (status) status.textContent = "Please sign in again to post."; return; }
  if (!text && !selectedPhoto) { if (status) status.textContent = "Add a short update or a photo."; return; }
  if (text.length > 1000) { if (status) status.textContent = "Keep your update under 1,000 characters."; return; }
  if (hasPromotion(text)) { if (status) status.textContent = "Promotional links are not allowed in the team feed."; return; }
  if (selectedPhoto && (!selectedPhoto.type.startsWith("image/") || selectedPhoto.size > 5 * 1024 * 1024)) {
    if (status) status.textContent = "Choose an image smaller than 5 MB.";
    return;
  }
  try {
    if (status) status.textContent = "Publishing…";
    let imageUrl = "", imagePath = "";
    const postRef = doc(baseCol("community_posts"));
    if (selectedPhoto) {
      imagePath = "rnchamps/community/" + me.uid + "/" + postRef.id + "/" + Date.now() + "_" + safe(selectedPhoto.name).replace(/[^a-zA-Z0-9._-]/g, "_");
      const target = storageRef(ctx.storage, imagePath);
      await uploadBytes(target, selectedPhoto, { contentType: selectedPhoto.type });
      imageUrl = await getDownloadURL(target);
    }
    await setDoc(postRef, {
      uid: me.uid, name: String(ctx.state.profile.name || me.displayName || "Member").slice(0, 80),
      avatar: String(ctx.state.profile.avatar || me.photoURL || "").slice(0, 1200),
      text: text, category: category, imageUrl: imageUrl, imagePath: imagePath,
      likes: [], likeCount: 0, createdAt: Date.now()
    });
    selectedPhoto = null;
    renderCurrent();
  } catch (err) {
    console.error("Community post failed:", err);
    if (status) status.textContent = err.code === "permission-denied" ? "Posting is not permitted. Please refresh and try again." : (err.message || "Could not publish your post.");
  }
};
window.toggleCommunityLike = async function (postId) {
  const post = posts.find(function (p) { return p.id === postId; });
  if (!post || !uid) return;
  const liked = (post.likes || []).includes(uid);
  try {
    await updateDoc(baseDoc("community_posts", postId), {
      likes: liked ? arrayRemove(uid) : arrayUnion(uid),
      likeCount: Math.max(0, Number(post.likeCount || 0) + (liked ? -1 : 1)),
      updatedAt: Date.now()
    });
    if (!liked && post.uid && post.uid !== uid) await sendCommunityNotification(post.uid, "like", postId, "liked your post");
  } catch (err) { console.error("Like failed:", err); }
};
async function sendCommunityNotification(recipient, type, postId, actionText) {
  const me = user();
  if (!recipient || recipient === uid || !me) return;
  try {
    const id = type + "_" + postId + "_" + uid;
    await setDoc(doc(notificationsCol(recipient), id), {
      actorUid: uid, actorName: String(ctx.state.profile.name || me.displayName || "A member").slice(0, 80),
      type: type, postId: postId, title: (ctx.state.profile.name || "A member") + " " + actionText,
      body: "Open Community to see the update.", createdAt: Date.now(), read: false
    });
  } catch (err) { console.warn("Could not send community notification:", err); }
}
window.deleteCommunityPost = async function (postId) {
  const post = posts.find(function (p) { return p.id === postId; });
  if (!post || (!isAdmin() && post.uid !== uid)) return;
  try {
    await deleteDoc(baseDoc("community_posts", postId));
    if (post.imagePath && ctx.storage) {
      try { const { deleteObject } = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js"); await deleteObject(storageRef(ctx.storage, post.imagePath)); } catch (_) {}
    }
  } catch (err) { console.error("Delete post failed:", err); }
};
window.reportCommunityPost = async function (postId) {
  try {
    await addDoc(baseCol("community_reports"), { postId: postId, reporterUid: uid, createdAt: Date.now(), status: "open" });
    alert("Thanks. Your report has been sent to the admin.");
  } catch (err) { console.error("Report failed:", err); }
};
window.openCommunityComments = async function (postId) {
  commentsPostId = postId;
  const modal = document.getElementById("modal-community-comments");
  const list = document.getElementById("community-comments-list");
  if (!modal || !list) return;
  modal.classList.remove("hidden");
  list.innerHTML = '<div class="p-4 text-center text-xs text-slate-500">Loading comments…</div>';
  try {
    const snap = await getDocs(query(commentsCol(postId), orderBy("createdAt", "asc")));
    if (!snap.size) list.innerHTML = '<div class="p-4 text-center text-xs text-slate-500">No comments yet. Start the conversation.</div>';
    else list.innerHTML = snap.docs.map(function (d) {
      const c = d.data();
      return '<div class="py-2 border-b border-emerald-50 flex gap-2"><img src="' + safe(c.avatar || "") + '" class="w-7 h-7 rounded-full object-cover" alt=""><div class="min-w-0"><div class="text-[10px] font-black text-emerald-950">' + safe(c.name || "Member") + '</div><div class="text-[11px] whitespace-pre-wrap break-words text-slate-700">' + safe(c.text || "") + '</div><div class="text-[8px] text-slate-400 mt-1">' + safe(formatDate(c.createdAt)) + '</div></div></div>';
    }).join("");
  } catch (err) { list.innerHTML = '<div class="p-3 text-xs text-rose-600">Could not load comments.</div>'; }
};
window.closeCommunityComments = function () { document.getElementById("modal-community-comments")?.classList.add("hidden"); };
window.publishCommunityComment = async function () {
  const input = document.getElementById("community-comment-input");
  const text = String(input?.value || "").trim();
  if (!text || !commentsPostId || !user()) return;
  if (text.length > 500 || hasPromotion(text)) { alert("Keep comments helpful and do not add promotional links."); return; }
  try {
    const me = user();
    await addDoc(commentsCol(commentsPostId), {
      uid: uid, name: String(ctx.state.profile.name || me.displayName || "Member").slice(0, 80),
      avatar: String(ctx.state.profile.avatar || me.photoURL || "").slice(0, 1200),
      text: text, createdAt: Date.now()
    });
    const post = posts.find(function (p) { return p.id === commentsPostId; });
    if (post) await sendCommunityNotification(post.uid, "comment", commentsPostId, "commented on your post");
    input.value = "";
    window.openCommunityComments(commentsPostId);
  } catch (err) { console.error("Comment failed:", err); }
};

function renderQuizzes() {
  const items = (ctx.getTVItems ? ctx.getTVItems() : []).filter(function (x) { return x && x.url && x.type === "video"; });
  const available = items.filter(function (x) { return quizzes[x.id] && quizzes[x.id].published === true && Array.isArray(quizzes[x.id].questions) && quizzes[x.id].questions.length === 5; });
  let html = '<div class="rounded-2xl border border-emerald-100 bg-gradient-to-r from-emerald-50 to-amber-50 p-3 mb-3"><div class="font-black text-sm text-emerald-950">🧠 Video Quizzes</div><div class="mt-1 text-[10px] leading-relaxed text-emerald-800">Five questions for each published video. Questions are shown one at a time. Results are tracked separately from mission XP.</div><div class="mt-2 text-[9px] font-bold text-emerald-700">' + available.length + ' quizzes published · ' + items.length + ' videos in RN TV</div></div>';
  if (!available.length) html += '<div class="rounded-xl border border-dashed border-emerald-200 bg-white p-5 text-center text-xs text-slate-500">No video quizzes have been approved and published yet. The admin can add five reviewed questions to a video from Admin → Hub.</div>';
  available.forEach(function (item) {
    html += '<div class="rounded-xl border border-emerald-100 bg-white p-3 mb-2 flex items-center gap-3"><div class="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-xl">▶</div><div class="flex-1 min-w-0"><div class="text-xs font-extrabold text-emerald-950 truncate">' + safe(item.title) + '</div><div class="text-[9px] text-emerald-700">' + safe(item.subcategory || item.category || "Video") + ' · 5 questions</div></div><button onclick="openCommunityQuiz(\'' + safe(item.id) + '\')" class="rounded-lg gold-gradient px-3 py-2 text-[10px] font-black text-amber-950">Start</button></div>';
  });
  return html;
}
window.openCommunityQuiz = async function (resourceId) {
  const data = quizzes[resourceId];
  if (!data || data.published !== true || !Array.isArray(data.questions) || data.questions.length !== 5) {
    alert("This video quiz is not published yet.");
    return;
  }
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x.id === resourceId; });
  activeQuiz = { resourceId: resourceId, title: data.resourceTitle || item?.title || "Video quiz", questions: data.questions, index: 0, answers: [], selected: null, finished: false };
  document.getElementById("modal-community-quiz")?.classList.remove("hidden");
  renderActiveQuiz();
};
window.closeCommunityQuiz = function () {
  document.getElementById("modal-community-quiz")?.classList.add("hidden");
  activeQuiz = null;
};
function renderActiveQuiz() {
  const root = document.getElementById("community-quiz-modal-content");
  if (!root || !activeQuiz) return;
  const q = activeQuiz.questions[activeQuiz.index];
  if (!q) return;
  const chosen = activeQuiz.selected;
  let html = '<div class="text-[9px] font-black tracking-wider text-emerald-700">QUESTION ' + (activeQuiz.index + 1) + ' OF 5</div><div class="mt-2 h-1.5 rounded-full bg-emerald-100"><div class="h-full rounded-full bg-emerald-500" style="width:' + ((activeQuiz.index + 1) * 20) + '%"></div></div>';
  html += '<h3 class="mt-4 text-sm font-black leading-relaxed text-emerald-950">' + safe(q.question) + '</h3><div class="mt-3 space-y-2">';
  (q.options || []).forEach(function (opt, i) {
    const selected = chosen === i;
    const correct = chosen !== null && i === Number(q.correctIndex);
    const wrong = selected && !correct;
    html += '<button type="button" ' + (chosen !== null ? 'disabled' : 'onclick="selectCommunityAnswer(' + i + ')"') + ' class="w-full rounded-xl border p-3 text-left text-xs font-semibold ' + (correct ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : wrong ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-slate-200 bg-white text-slate-800') + '">' + String.fromCharCode(65+i) + '. ' + safe(opt) + (correct ? ' ✓' : '') + '</button>';
  });
  html += '</div>';
  if (chosen !== null) html += '<div class="mt-3 rounded-xl bg-emerald-50 p-3 text-[10px] leading-relaxed text-emerald-900"><b>' + (chosen === Number(q.correctIndex) ? 'Correct!' : 'Correct answer: ' + safe(q.options[Number(q.correctIndex)])) + '</b>' + (q.explanation ? '<div class="mt-1">' + safe(q.explanation) + '</div>' : '') + '</div>';
  html += '<div class="mt-4 flex items-center justify-between"><span class="text-[10px] text-slate-500">No mission XP is added.</span><button ' + (chosen === null ? 'disabled' : 'onclick="nextCommunityQuizQuestion()"') + ' class="rounded-xl gold-gradient px-5 py-2.5 text-xs font-black text-amber-950 disabled:opacity-40">' + (activeQuiz.index === 4 ? 'See result' : 'Next question') + '</button></div>';
  root.innerHTML = html;
}
window.selectCommunityAnswer = function (index) {
  if (!activeQuiz || activeQuiz.selected !== null) return;
  activeQuiz.selected = Number(index);
  activeQuiz.answers[activeQuiz.index] = Number(index);
  renderActiveQuiz();
};
window.nextCommunityQuizQuestion = async function () {
  if (!activeQuiz || activeQuiz.selected === null) return;
  if (activeQuiz.index < 4) {
    activeQuiz.index++;
    activeQuiz.selected = null;
    renderActiveQuiz();
    return;
  }
  const score = activeQuiz.questions.reduce(function (n, q, i) { return n + (Number(activeQuiz.answers[i]) === Number(q.correctIndex) ? 1 : 0); }, 0);
  const result = { uid: uid, resourceId: activeQuiz.resourceId, resourceTitle: activeQuiz.title, score: score, total: 5, answers: activeQuiz.answers, createdAt: Date.now() };
  try { await addDoc(baseCol("quiz_attempts"), result); } catch (err) { console.warn("Quiz result could not be saved:", err); }
  const root = document.getElementById("community-quiz-modal-content");
  root.innerHTML = '<div class="py-6 text-center"><div class="text-4xl mb-3">' + (score >= 4 ? '🏆' : score >= 3 ? '👏' : '🌱') + '</div><div class="text-lg font-black text-emerald-950">' + score + ' / 5 correct</div><div class="mt-1 text-xs text-emerald-700">' + safe(activeQuiz.title) + '</div><div class="mt-3 text-[10px] text-slate-500">Keep learning and try again later. Your result is recorded separately from mission XP.</div><button onclick="closeCommunityQuiz()" class="mt-5 rounded-xl gold-gradient px-5 py-2.5 text-xs font-black text-amber-950">Done</button></div>';
  activeQuiz.finished = true;
};
function refreshCurrentQuizButton() {
  const btn = document.getElementById("media-take-quiz");
  if (!btn) return;
  const option = ctx && ctx.getCurrentActivity ? ctx.getCurrentActivity()?.option : null;
  const isVideo = option && option.type === "video";
  btn.classList.toggle("hidden", !isVideo);
  if (isVideo) {
    const available = quizzes[option.id] && quizzes[option.id].published === true && quizzes[option.id].questions?.length === 5;
    btn.textContent = available ? "🧠 Take Quiz · 5 Questions" : "🧠 Quiz coming soon";
    btn.disabled = !available;
    btn.classList.toggle("opacity-50", !available);
  }
}
export function refreshQuizButton() { refreshCurrentQuizButton(); }

export async function markNotificationsRead() {
  const unread = communityNotifications.filter(function (n) { return !n.read; });
  await Promise.all(unread.map(async function (n) {
    try { await updateDoc(doc(notificationsCol(uid), n.id), { read: true }); } catch (_) {}
  }));
}

function renderGames() {
  return '<section class="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-amber-50 p-3"><div class="flex items-center justify-between"><div><div class="text-sm font-black text-emerald-950">🎮 ' + safe(gameConfig.title || "Eagle Memory Match") + '</div><div class="mt-1 text-[10px] text-emerald-800">' + safe(gameConfig.description || "Match all the pairs.") + '</div></div><span class="rounded-full bg-white px-2 py-1 text-[9px] font-black text-emerald-800">DEMO</span></div><button onclick="startMemoryGame()" class="mt-3 w-full rounded-xl bg-emerald-800 py-2.5 text-xs font-black text-white">Play now</button></section><div id="community-game-stage" class="mt-3"></div><div class="mt-4"><div class="text-xs font-black text-emerald-950 mb-2">Recent scores</div><div id="community-game-scores" class="space-y-2"><div class="text-[10px] text-slate-500">Loading scores…</div></div></div>';
}
window.startMemoryGame = function () {
  const symbols = ["🌱","🔥","📚","🏆","💪","🦅"];
  const deck = symbols.concat(symbols).map(function (v, i) { return { id: i, value: v, open: false, matched: false }; });
  for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
  activeGame = { deck: deck, moves: 0, matched: 0, first: null, locked: false, startedAt: Date.now() };
  renderMemoryGame();
};
function renderMemoryGame() {
  const root = document.getElementById("community-game-stage");
  if (!root || !activeGame) return;
  root.innerHTML = '<div class="flex items-center justify-between mb-2 text-[10px] font-bold text-emerald-900"><span>Moves: ' + activeGame.moves + '</span><span>Pairs: ' + activeGame.matched + ' / 6</span><button onclick="startMemoryGame()" class="text-emerald-700">Restart</button></div><div class="grid grid-cols-4 gap-2">' + activeGame.deck.map(function (card) {
    return '<button onclick="flipMemoryCard(' + card.id + ')" class="aspect-square rounded-xl border border-emerald-100 bg-white shadow-sm text-2xl">' + (card.matched || card.open ? card.value : '❔') + '</button>';
  }).join("") + '</div>';
  if (activeGame.matched === 6) finishMemoryGame();
}
window.flipMemoryCard = function (id) {
  if (!activeGame || activeGame.locked) return;
  const card = activeGame.deck.find(function (x) { return x.id === id; });
  if (!card || card.open || card.matched) return;
  card.open = true;
  if (activeGame.first === null) activeGame.first = id;
  else {
    activeGame.moves++;
    const first = activeGame.deck.find(function (x) { return x.id === activeGame.first; });
    if (first.value === card.value) {
      first.matched = true; card.matched = true; activeGame.matched++; activeGame.first = null;
    } else {
      activeGame.locked = true;
      const firstId = activeGame.first;
      setTimeout(function () {
        const a = activeGame.deck.find(function (x) { return x.id === firstId; });
        const b = activeGame.deck.find(function (x) { return x.id === id; });
        if (a) a.open = false; if (b) b.open = false;
        activeGame.first = null; activeGame.locked = false; renderMemoryGame();
      }, 750);
    }
  }
  renderMemoryGame();
};
async function finishMemoryGame() {
  if (!activeGame || activeGame.saved) return;
  activeGame.saved = true;
  const seconds = Math.max(1, Math.round((Date.now() - activeGame.startedAt) / 1000));
  const score = Math.max(0, 1000 - activeGame.moves * 25 - seconds * 2);
  const root = document.getElementById("community-game-stage");
  if (root) root.insertAdjacentHTML("beforeend", '<div class="mt-3 rounded-xl bg-emerald-50 p-3 text-center"><div class="text-sm font-black text-emerald-950">🎉 All pairs matched!</div><div class="mt-1 text-xs text-emerald-800">' + activeGame.moves + ' moves · ' + seconds + ' sec · Score ' + score + '</div><button onclick="startMemoryGame()" class="mt-2 rounded-lg gold-gradient px-4 py-2 text-[10px] font-black">Play again</button></div>');
  try {
    await addDoc(baseCol("game_attempts"), { uid: uid, name: String(ctx.state.profile.name || "Member").slice(0,80), game: "memory_match", moves: activeGame.moves, seconds: seconds, score: score, createdAt: Date.now() });
    loadGameScores();
  } catch (err) { console.warn("Game score not saved:", err); }
}
async function loadGameScores() {
  const el = document.getElementById("community-game-scores");
  if (!el) return;
  try {
    const snap = await getDocs(query(baseCol("game_attempts"), where("game", "==", "memory_match"), limit(100)));
    const ranked = snap.docs.map(function (d) { return d.data(); }).sort(function (a, b) { return Number(b.score || 0) - Number(a.score || 0); }).slice(0, 5);
    el.innerHTML = ranked.map(function (x, i) {
      return '<div class="rounded-lg border border-emerald-100 bg-white p-2 flex items-center justify-between"><span class="text-[10px] font-bold text-emerald-950">' + (i+1) + '. ' + safe(x.name || "Member") + '</span><span class="text-[10px] font-black text-amber-800">' + Number(x.score || 0) + ' pts</span></div>';
    }).join("") || '<div class="text-[10px] text-slate-500">No scores yet. Be the first!</div>';
  } catch (err) {
    el.textContent = "Scores will appear after the first game.";
  }
}
window.openInformationCentre = async function () {
  document.getElementById("modal-info-centre")?.classList.remove("hidden");
  renderInfoCentre();
};
window.closeInformationCentre = function () { document.getElementById("modal-info-centre")?.classList.add("hidden"); };
function youtubeEmbed(url) {
  const value = String(url || "");
  const match = value.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})/);
  return match ? "https://www.youtube.com/embed/" + match[1] : "";
}
function renderInfoCentre() {
  const data = window.__rnInfoCentreData || DEFAULT_INFO;
  const root = document.getElementById("info-centre-content");
  if (!root) return;
  const embed = youtubeEmbed(data.videoUrl);
  root.innerHTML = (embed ? '<div class="mb-3 overflow-hidden rounded-xl bg-black aspect-video"><iframe class="w-full h-full" src="' + safe(embed) + '" title="RN Champions introduction" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>' : '<div class="mb-3 rounded-xl bg-emerald-50 p-4 text-center text-xs text-emerald-800">The introduction video will be added soon.</div>') +
    '<div class="rounded-xl bg-emerald-50 p-3 mb-3"><div class="text-sm font-black text-emerald-950">Welcome to RN Champions</div><div class="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-emerald-800">' + safe(data.introText || "") + '</div></div><div class="rounded-xl border border-emerald-100 bg-white p-3"><div class="text-sm font-black text-emerald-950 mb-2">Complete Member Guide</div><div class="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-700">' + safe(data.documentation || "") + '</div></div>';
}
export async function openAdminHub() {
  if (!isAdmin()) return;
  try {
    const [infoSnap] = await Promise.all([getDoc(baseDoc("eagle_config", "info_centre"))]);
    const data = infoSnap.exists() ? Object.assign({}, DEFAULT_INFO, infoSnap.data()) : DEFAULT_INFO;
    const title = document.getElementById("hub-info-intro");
    const video = document.getElementById("hub-info-video");
    const docs = document.getElementById("hub-info-docs");
    if (title) title.value = data.introText || "";
    if (video) video.value = data.videoUrl || "";
    if (docs) docs.value = data.documentation || "";
    const gameTitle = document.getElementById("hub-game-title");
    const gameDesc = document.getElementById("hub-game-description");
    if (gameTitle) gameTitle.value = gameConfig.title || "";
    if (gameDesc) gameDesc.value = gameConfig.description || "";
    populateQuizResourceSelect();
    renderModeration();
  } catch (err) { console.error("Admin Hub load failed:", err); }
}
window.saveInfoCentre = async function () {
  if (!isAdmin() || !db()) return;
  const videoUrl = String(document.getElementById("hub-info-video")?.value || "").trim();
  const introText = String(document.getElementById("hub-info-intro")?.value || "").trim();
  const documentation = String(document.getElementById("hub-info-docs")?.value || "").trim();
  const status = document.getElementById("hub-info-status");
  if (videoUrl && !youtubeEmbed(videoUrl)) { if (status) status.textContent = "Enter a valid YouTube video URL."; return; }
  try {
    if (status) status.textContent = "Saving…";
    await setDoc(baseDoc("eagle_config", "info_centre"), { videoUrl: videoUrl, introText: introText.slice(0,1200), documentation: documentation.slice(0,14000), updatedAt: Date.now(), updatedBy: uid });
    window.__rnInfoCentreData = { videoUrl: videoUrl, introText: introText, documentation: documentation };
    if (status) status.textContent = "Information Centre updated.";
    renderInfoCentre();
  } catch (err) { if (status) status.textContent = "Could not save. Check administrator access."; }
};
function populateQuizResourceSelect() {
  const select = document.getElementById("hub-quiz-resource");
  if (!select) return;
  const items = (ctx.getTVItems ? ctx.getTVItems() : []).filter(function (x) { return x && x.url && x.type === "video"; });
  select.innerHTML = '<option value="">Choose a video…</option>' + items.map(function (x) { return '<option value="' + safe(x.id) + '">' + safe(x.title || x.id) + '</option>'; }).join("");
}
window.loadAdminVideoQuiz = async function (resourceId) {
  const selected = String(resourceId || "");
  const items = ctx.getTVItems ? ctx.getTVItems() : [];
  const item = items.find(function (x) { return x.id === selected; });
  const snap = selected ? await getDoc(baseDoc("video_quizzes", selected)) : null;
  const data = snap && snap.exists() ? snap.data() : {};
  const status = document.getElementById("hub-quiz-status");
  if (status) status.textContent = selected ? (data.published ? "Published · 5 questions" : "Not published yet") : "Choose a video to create its five questions.";
  const root = document.getElementById("hub-quiz-editor");
  if (!root) return;
  let html = "";
  for (let i = 0; i < 5; i++) {
    const q = data.questions && data.questions[i] || {};
    html += '<div class="rounded-xl border border-emerald-100 bg-white p-2.5 space-y-1.5"><div class="text-[10px] font-black text-emerald-900">Question ' + (i+1) + '</div><input id="hub-q-' + i + '" maxlength="300" value="' + safe(q.question || "") + '" placeholder="Question text" class="w-full rounded-lg border border-emerald-100 p-2 text-[10px] text-slate-800"><div class="grid grid-cols-2 gap-1.5">';
    for (let j = 0; j < 4; j++) html += '<input id="hub-q-' + i + '-o-' + j + '" maxlength="180" value="' + safe(q.options && q.options[j] || "") + '" placeholder="Option ' + String.fromCharCode(65+j) + '" class="w-full rounded-lg border border-slate-200 p-2 text-[9px] text-slate-800">';
    html += '</div><div class="grid grid-cols-2 gap-2"><label class="text-[9px] font-bold text-emerald-900">Correct option<select id="hub-q-' + i + '-correct" class="mt-1 w-full rounded-lg border border-emerald-100 bg-white p-2 text-[10px]">';
    for (let j = 0; j < 4; j++) html += '<option value="' + j + '" ' + (Number(q.correctIndex || 0) === j ? "selected" : "") + '>' + String.fromCharCode(65+j) + '</option>';
    html += '</select></label><input id="hub-q-' + i + '-explain" maxlength="400" value="' + safe(q.explanation || "") + '" placeholder="Explanation (optional)" class="mt-4 w-full rounded-lg border border-slate-200 p-2 text-[9px] text-slate-800"></div></div>';
  }
  root.innerHTML = html;
  root.dataset.resourceId = selected;
  root.dataset.resourceTitle = item?.title || "";
};
window.saveAdminVideoQuiz = async function () {
  if (!isAdmin() || !db()) return;
  const root = document.getElementById("hub-quiz-editor");
  const resourceId = root?.dataset.resourceId || "";
  const status = document.getElementById("hub-quiz-status");
  if (!resourceId) { if (status) status.textContent = "Choose a video first."; return; }
  const questions = [];
  for (let i = 0; i < 5; i++) {
    const question = String(document.getElementById("hub-q-" + i)?.value || "").trim();
    const options = [0,1,2,3].map(function (j) { return String(document.getElementById("hub-q-" + i + "-o-" + j)?.value || "").trim(); });
    const correctIndex = Number(document.getElementById("hub-q-" + i + "-correct")?.value || 0);
    const explanation = String(document.getElementById("hub-q-" + i + "-explain")?.value || "").trim();
    if (!question || options.some(function (x) { return !x; })) { if (status) status.textContent = "Complete all five questions and all four options."; return; }
    questions.push({ question: question.slice(0,300), options: options.map(function (x) { return x.slice(0,180); }), correctIndex: correctIndex, explanation: explanation.slice(0,400) });
  }
  try {
    await setDoc(baseDoc("video_quizzes", resourceId), {
      resourceId: resourceId, resourceTitle: root.dataset.resourceTitle || resourceId,
      questions: questions, published: true, updatedAt: Date.now(), updatedBy: uid
    });
    if (status) status.textContent = "Five questions saved and published.";
  } catch (err) { if (status) status.textContent = "Could not save quiz. Check admin access."; }
};
window.saveCommunityGameSettings = async function () {
  if (!isAdmin() || !db()) return;
  const title = String(document.getElementById("hub-game-title")?.value || "").trim();
  const description = String(document.getElementById("hub-game-description")?.value || "").trim();
  if (!title) return;
  try {
    await setDoc(baseDoc("eagle_config", "community_games"), { title: title.slice(0,60), description: description.slice(0,200), updatedAt: Date.now(), updatedBy: uid }, { merge: true });
    gameConfig = { title: title, description: description };
    const status = document.getElementById("hub-game-status");
    if (status) status.textContent = "Game details saved.";
    if (currentView === "games") renderCurrent();
  } catch (err) { const status = document.getElementById("hub-game-status"); if (status) status.textContent = "Could not save game settings."; }
};
async function renderModeration() {
  const root = document.getElementById("community-admin-moderation");
  if (!root || !isAdmin()) return;
  const postRows = posts.slice(0,20).map(function (p) {
    return '<div class="flex items-center justify-between gap-2 rounded-lg bg-white p-2 border border-emerald-100"><div class="min-w-0"><div class="text-[10px] font-bold text-emerald-950 truncate">' + safe(p.name || "Member") + '</div><div class="text-[9px] text-slate-500 truncate">' + safe(p.text || "Photo post") + '</div></div><button onclick="deleteCommunityPost(\'' + p.id + '\')" class="text-[9px] font-black text-rose-600">Remove post</button></div>';
  }).join("") || '<div class="text-[10px] text-slate-500">No recent posts.</div>';
  root.innerHTML = '<div class="text-[10px] font-black text-white">Recent posts</div>' + postRows + '<div class="mt-3 text-[10px] font-black text-white">Member reports</div><div id="community-report-queue" class="space-y-2"><div class="text-[9px] text-slate-300">Loading reports…</div></div>';
  try {
    const snap = await getDocs(query(baseCol("community_reports"), limit(60)));
    const reports = snap.docs.map(function (d) { return Object.assign({ id:d.id }, d.data()); }).filter(function (r) { return r.status === "open"; }).sort(function (a,b) { return Number(b.createdAt||0)-Number(a.createdAt||0); });
    const queue = document.getElementById("community-report-queue");
    if (queue) queue.innerHTML = reports.map(function (r) {
      const post = posts.find(function (p) { return p.id === r.postId; });
      return '<div class="rounded-lg border border-rose-200 bg-white p-2"><div class="text-[9px] font-bold text-slate-800">Reported post · ' + safe(post?.name || r.postId) + '</div><div class="mt-1 flex gap-3"><button onclick="deleteCommunityPost(\'' + safe(r.postId) + '\')" class="text-[9px] font-black text-rose-600">Remove post</button><button onclick="dismissCommunityReport(\'' + r.id + '\')" class="text-[9px] font-bold text-emerald-700">Dismiss report</button></div></div>';
    }).join("") || '<div class="text-[9px] text-slate-300">No open reports.</div>';
  } catch (err) {
    const queue = document.getElementById("community-report-queue");
    if (queue) queue.textContent = "Could not load reports.";
  }
}
window.dismissCommunityReport = async function (reportId) {
  if (!isAdmin()) return;
  try { await deleteDoc(baseDoc("community_reports", reportId)); renderModeration(); }
  catch (err) { console.error("Could not dismiss report:", err); }
};
