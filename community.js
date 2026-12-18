import {
  collection, doc, addDoc, getDoc, getDocs, getCountFromServer, setDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, limit, where, arrayUnion, arrayRemove, writeBatch
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";
import { ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-storage.js";
import { DEFAULT_ROADMAP } from "./coach-roadmap.js?v=20261217.2";

let ctx = null;
let uid = "";
let posts = [];
let trackedPostViews = new Set();
let memberProfileCache = new Map();
let commentCountCache = new Map();
let viewCountCache = new Map();
let engagementCountLoads = new Set();
let communityNotifications = [];
let quizzes = {};
let currentView = "feed";
let selectedPhoto = null;
let activeQuiz = null;
let quizAttempts = [];
let quizNotes = [];
let quizUserDataLoadedUid = "";
let quizUserDataLoadingUid = "";
let quizNotesListOpen = false;
let quizNotesOpenResourceId = "";
let quizNotesReturnToQuiz = false;
let quizUserDataLoadPromise = null;
let activeGame = null;
let gameConfig = { title: "Eagle Memory Match", description: "Match the pairs. Fewer moves and less time means a better score." };
let unsubs = [];
let commentsPostId = "";
let roadmapDays = DEFAULT_ROADMAP;
let activeRoadmapDay = 1;
let activeInfoTab = "roadmap";
let adminRoadmapDay = 1;
let coachChallengeProgress = { uid: "", days: {} };
let activeCoachChallengeDay = 1;
let coachChallengeWriteBusy = false;
let coachChallengeNotice = "";
let coachChallengeBookLanguage = "english";
let quizDrafts = [];
let selectedQuizResourceId = "";
let selectedQuizNotes = "";
let quizNotesResourceId = "";
let quizNotesLoadToken = 0;
let quizNotesLoadPromise = Promise.resolve();
let quizAIModelPromise = null;
let quizAIApp = null;
let quizAIAppCheck = null;
let selectedQuizSummary = "";
let quizSummaryResourceId = "";
let quizGenerationBusy = false;
let communityPhotoCache = new Map();
let communityPhotoObserver = null;

const DEFAULT_INFO = {
  videoUrl: "",
  introText: "Welcome to RN Champions. This is your space to learn, stay consistent, share progress and grow together.",
  documentation: "RN CHAMPIONS — MEMBER GUIDE\n\n1. CONSISTENCY LEVELS\n🌱 Consistency Starter — 5 new contacts, 25 messages and 2 active days.\n🔥 Consistency Builder — 10 new contacts, 75 messages and 5 active days.\n💪 Consistency Pro — 15 new contacts, 150 messages and 9 active days.\n⭐ Consistency Rockstar — 20 new contacts, 300 messages and 12 active days.\n👑 Consistency Legend — 30 new contacts, 500 messages and 15 active days.\n\n2. DAILY MISSIONS & XP\nComplete the missions shown on Home. Follow the XP value displayed on each mission. Some activities are tracked by quantity; video and audio progress follows the playback rules shown in RN TV.\n\n3. LEADERBOARD\nThe team leaderboard can be viewed by Today, Weekly and All Time. Ranking prioritises consistency level first, then XP within the same level.\n\n4. LEARNING\nUse RN TV for videos and audio. Take private notes beside a learning resource. Use Take Quiz when a reviewed quiz is available for that video. Use Library for books and reading progress.\n\n5. COMMUNITY GUIDELINES\nShare genuine progress, learning, workouts, wins and helpful experiences. Be respectful. No promotions, selling, referral links, spam or unsolicited recruitment. Do not share another member's private information. Admins may remove posts that break these rules.\n\n6. QUIZZES & GAMES\nQuizzes are based on individual learning resources and may contain any number of multiple-choice questions. Results and attempts are saved separately from mission XP."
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
function communityMediaCol(postId) { return collection(db(), "artifacts", appId(), "public", "data", "community_posts", postId, "media"); }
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
    if (!document.getElementById("modal-coach-challenge")?.classList.contains("hidden")) renderCoachChallenge();
    return;
  }
  stopListeners();
  uid = currentUid;
  coachChallengeProgress = { uid: currentUid, days: {} };
  coachChallengeNotice = "";
  activeCoachChallengeDay = 1;
  posts = [];
  communityNotifications = [];
  quizAttempts = [];
  quizNotes = [];
  quizUserDataLoadedUid = "";
  quizUserDataLoadingUid = "";
  quizNotesListOpen = false;
  quizNotesOpenResourceId = "";
  quizNotesReturnToQuiz = false;
  quizUserDataLoadPromise = null;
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
    unsubs.push(onSnapshot(query(baseCol("video_quizzes"), where("published", "==", true)), function (snap) {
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
    unsubs.push(onSnapshot(baseDoc("eagle_config", "coach_roadmap"), function (snap) {
      const data = snap.exists() ? snap.data() : {};
      roadmapDays = normalizeRoadmap(data.days);
      window.__rnRoadmapData = roadmapDays;
      if (!document.getElementById("modal-coach-challenge")?.classList.contains("hidden")) renderCoachChallenge();
      if (document.getElementById("hub-roadmap-day")) renderAdminRoadmapDay();
    }, function (err) { console.error("Roadmap listener:", err); }));
    const coachProgressRef = doc(db(), "artifacts", appId(), "private_user_meta", uid, "coach_challenge_progress", "progress");
    unsubs.push(onSnapshot(coachProgressRef, function (snap) {
      const data = snap.exists() ? snap.data() : {};
      coachChallengeProgress = { uid: uid, days: data.days && typeof data.days === "object" ? data.days : {}, updatedAt: Number(data.updatedAt || 0) };
      if (!document.getElementById("modal-coach-challenge")?.classList.contains("hidden")) renderCoachChallenge();
    }, function (err) { console.error("Coach Challenge progress listener:", err); }));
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
    ["feed", "📰", "Feed"], ["quizzes", "🧠", "Quizzes"], ["games", "🎮", "Games"]
  ];
  let html = '<div class="grid grid-cols-3 gap-0.5 rounded-lg bg-emerald-50 border border-emerald-100 p-0.5 mb-2">';
  tabs.forEach(function (tab) {
    const active = currentView === tab[0];
    html += '<button type="button" title="' + tab[2] + '" aria-label="' + tab[2] + '" aria-current="' + (active ? 'page' : 'false') + '" onclick="showCommunityView(\'' + tab[0] + '\')" class="rounded-md py-1 text-base leading-tight ' + (active ? 'bg-white text-emerald-950 shadow-sm' : 'text-emerald-700') + '">' + tab[1] + '</button>';
  });
  html += '</div>';
  if (currentView === "feed") html += renderFeed();
  if (currentView === "quizzes") html += quizNotesListOpen ? renderQuizNotesView() : renderQuizzes();
  if (currentView === "games") html += renderGames();
  root.innerHTML = html;
  if (currentView === "feed") { loadCommunityPostImages(root); hydrateCommunityAvatars(root); observeCommunityPostViews(root); }
  if (currentView === "games") loadGameScores();
  if (currentView === "quizzes" && quizUserDataLoadedUid !== uid) loadQuizUserData();
}
window.showCommunityView = function (view) {
  currentView = ["feed", "quizzes", "games"].includes(view) ? view : "feed";
  renderCurrent();
};
async function getCommunityMemberProfile(memberUid) {
  if (!memberUid) return null;
  if (memberProfileCache.has(memberUid)) return memberProfileCache.get(memberUid);
  try {
    if (memberUid === uid && ctx?.state?.profile) {
      const local = { name:ctx.state.profile.name || "", avatar:ctx.state.profile.avatar || "" };
      memberProfileCache.set(memberUid, local);
      return local;
    }
    const snap = await getDoc(baseDoc("eagle_users", memberUid));
    const profile = snap.exists() ? { name:snap.data().name || "", avatar:snap.data().avatar || "" } : null;
    memberProfileCache.set(memberUid, profile);
    return profile;
  } catch (err) { console.warn("Could not load member avatar:", memberUid, err); return null; }
}
function communityAvatarPlaceholder(name) {
  const box = document.createElement("div");
  box.className = "h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 bg-emerald-50 flex items-center justify-center text-xl";
  box.textContent = String(name || "").trim().charAt(0).toUpperCase() || "🦅";
  return box;
}
async function hydrateCommunityAvatars(root) {
  if (!root) return;
  const holders = Array.from(root.querySelectorAll("[data-community-avatar-placeholder]"));
  await Promise.all(holders.map(async function(holder) {
    if (!holder.isConnected) return;
    const memberUid = holder.getAttribute("data-community-avatar-placeholder");
    const profile = await getCommunityMemberProfile(memberUid);
    if (!holder.isConnected) return;
    const avatar = String(profile?.avatar || "");
    const remote = avatar.startsWith("http://") || avatar.startsWith("https://");
    if (!avatar || !(avatar.startsWith("data:image/") || remote)) {
      holder.textContent = String(profile?.name || "").trim().charAt(0).toUpperCase() || "🦅";
      return;
    }
    const img = document.createElement("img");
    img.src = avatar; img.alt = profile?.name || "Member";
    img.className = "h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 object-cover";
    img.onerror = function() { img.replaceWith(communityAvatarPlaceholder(profile?.name)); };
    holder.replaceWith(img);
  }));
}
window.recoverCommunityAvatar = async function(img) {
  if (!img) return;
  const memberUid = img.getAttribute("data-member-uid") || "";
  img.onerror = null;
  const profile = await getCommunityMemberProfile(memberUid);
  const avatar = String(profile?.avatar || "");
  const remote = avatar.startsWith("http://") || avatar.startsWith("https://");
  if (avatar && (avatar.startsWith("data:image/") || remote)) {
    img.src = avatar;
    img.onerror = function() { img.replaceWith(communityAvatarPlaceholder(profile?.name)); };
  } else img.replaceWith(communityAvatarPlaceholder(profile?.name));
};
function renderFeed() {
  let html = '<section class="rounded-xl border border-emerald-100 bg-white p-2 shadow-sm mb-2">';
  html += '<div class="flex items-center gap-2 mb-2"><div class="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center text-lg">🦅</div><div class="text-xs font-black text-emerald-950">Share your progress</div></div>';
  html += '<textarea id="community-post-text" rows="3" maxlength="1000" placeholder="What did you learn or achieve today?" class="w-full rounded-xl border border-emerald-100 bg-[#FCFDF9] p-3 text-xs text-slate-800 outline-none focus:border-emerald-400"></textarea>';
  html += '<div class="mt-2 flex items-center gap-2"><select id="community-post-category" class="min-w-0 flex-1 rounded-lg border border-emerald-100 bg-white p-2 text-[10px] text-emerald-900"><option>Progress</option><option>Workout</option><option>Learning</option><option>Client Work</option><option>Personal Growth</option><option>Achievement</option></select><label class="relative overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[10px] font-bold text-emerald-800">📷 Photo<input id="community-post-photo" type="file" accept="image/*" class="absolute inset-0 h-full w-full cursor-pointer opacity-0" onchange="communityPhotoSelected(this.files[0])"></label><button onclick="publishCommunityPost()" class="rounded-lg bg-emerald-700 px-4 py-2 text-[10px] font-black text-white">Post</button></div>';
  html += '<div id="community-photo-status" class="mt-1 text-[9px] text-emerald-700"></div><div id="community-post-status" class="mt-1 text-[9px] text-rose-600"></div></section>';
  if (!posts.length) html += '<div class="rounded-2xl border border-dashed border-emerald-200 bg-white p-6 text-center"><div class="text-3xl mb-2">🌱</div><div class="text-sm font-extrabold text-emerald-950">Your team feed starts here</div></div>';
  posts.forEach(function(post) {
    const liked=(post.likes || []).includes(uid), likeCount=(post.likes || []).length;
    const commentCount=commentCountCache.has(post.id)?commentCountCache.get(post.id):"…";
    const viewerCount=viewCountCache.has(post.id)?viewCountCache.get(post.id):"…";
    html += '<article data-community-post-id="' + safe(post.id) + '" class="rounded-xl border border-emerald-100 bg-white p-2 shadow-sm mb-2">';
    html += '<div class="flex items-center gap-2"><div data-community-avatar-placeholder="' + safe(post.uid) + '" class="h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 bg-emerald-50 flex items-center justify-center text-xl">🦅</div><div class="min-w-0 flex-1"><div class="text-sm font-black leading-tight text-emerald-950 break-words">' + safe(post.name || "RN Champion") + '</div><div class="mt-0.5 text-[9px] text-slate-500">' + safe(formatDate(post.createdAt)) + '</div></div>';
    if (isAdmin()) html += '<button data-post-id="' + safe(post.id) + '" onclick="deleteCommunityPost(this.dataset.postId)" class="text-[10px] font-bold text-rose-600">Delete</button>';
    else if (post.uid === uid) html += '<button data-post-id="' + safe(post.id) + '" onclick="deleteCommunityPost(this.dataset.postId)" class="text-[10px] font-bold text-rose-600">Delete</button>';
    else html += '<button data-post-id="' + safe(post.id) + '" onclick="reportCommunityPost(this.dataset.postId)" class="text-[10px] text-slate-400">Report</button>';
    html += '</div>';
    if (post.text) html += '<p class="mt-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-800">' + safe(post.text) + '</p>';
    if (post.imageUrl) html += '<img src="' + safe(post.imageUrl) + '" alt="Community post image" loading="lazy" class="mt-3 max-h-[420px] w-full rounded-xl object-cover border border-emerald-50">';
    else if (post.hasImage) html += '<div data-community-image="' + safe(post.id) + '" class="mt-3 flex min-h-36 items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-[10px] font-semibold text-emerald-700">Loading photo…</div>';
    html += '<div class="mt-3 flex items-center justify-between gap-2 border-t border-b border-emerald-50 py-2"><div class="flex min-w-0 items-center gap-4">';
    html += '<div class="flex items-center gap-1"><button data-post-id="' + safe(post.id) + '" onclick="toggleCommunityLike(this.dataset.postId)" class="text-lg leading-none ' + (liked ? 'text-rose-600' : 'text-slate-600') + '" aria-label="' + (liked ? 'Unlike post' : 'Like post') + '">' + (liked ? '♥' : '♡') + '</button><button data-post-id="' + safe(post.id) + '" onclick="openCommunityLikes(this.dataset.postId)" class="text-[11px] font-semibold text-slate-600" aria-label="See people who liked this post">' + likeCount + '</button></div>';
    html += '<button data-post-id="' + safe(post.id) + '" onclick="openCommunityComments(this.dataset.postId)" class="flex items-center gap-1 text-[11px] font-semibold text-slate-700" aria-label="See comments"><span class="text-base">💬</span><span data-comment-count="' + safe(post.id) + '">' + commentCount + '</span></button>';
    if (isAdmin()) html += '<button data-post-id="' + safe(post.id) + '" onclick="openCommunityPostViews(this.dataset.postId)" class="flex items-center gap-1 text-[11px] font-semibold text-slate-600" aria-label="Admin only: see viewers"><span class="text-base">👁</span><span data-view-count="' + safe(post.id) + '">' + viewerCount + '</span></button>';
    html += '</div><button data-post-id="' + safe(post.id) + '" onclick="shareCommunityPost(this.dataset.postId)" class="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-slate-700"><span class="text-base">↗</span> Share</button></div>';
    html += '<div class="mt-2"><span class="inline-flex rounded-full bg-slate-100 px-3 py-1 text-[9px] font-semibold text-slate-600">' + safe(post.category || "Progress") + '</span></div></article>';
  });
  return html;
}
function communityViewsCol(postId) { return collection(db(), "artifacts", appId(), "public", "data", "community_posts", postId, "views"); }
async function loadCommunityEngagementCounts(postId) {
  if (!postId || engagementCountLoads.has(postId)) return;
  engagementCountLoads.add(postId);
  try {
    const commentPromise=getCountFromServer(commentsCol(postId));
    const viewerPromise=isAdmin()?getCountFromServer(communityViewsCol(postId)):Promise.resolve(null);
    const [commentSnap,viewerSnap]=await Promise.all([commentPromise,viewerPromise]);
    commentCountCache.set(postId,Number(commentSnap.data().count || 0));
    if (viewerSnap) viewCountCache.set(postId,Number(viewerSnap.data().count || 0));
    document.querySelectorAll("[data-comment-count]").forEach(function(el){if(el.getAttribute("data-comment-count")===postId)el.textContent=String(commentCountCache.get(postId));});
    if (isAdmin()) document.querySelectorAll("[data-view-count]").forEach(function(el){if(el.getAttribute("data-view-count")===postId)el.textContent=String(viewCountCache.get(postId)||0);});
  } catch(err) { console.warn("Could not load community engagement counts:",postId,err); }
  finally { engagementCountLoads.delete(postId); }
}
async function recordCommunityPostView(postId) {
  if (!uid || !postId || trackedPostViews.has(postId)) return;
  trackedPostViews.add(postId);
  const me = user(); if (!me) return;
  const ref = doc(db(), "artifacts", appId(), "public", "data", "community_posts", postId, "views", uid);
  const now = Date.now();
  try {
    const existing = await getDoc(ref), profile = ctx?.state?.profile || {};
    const data = {uid:uid,name:String(profile.name || me.displayName || "RN Champion").slice(0,80),avatar:String(profile.avatar || me.photoURL || "").slice(0,50000),lastViewedAt:now};
    if (existing.exists()) await updateDoc(ref,data);
    else await setDoc(ref,Object.assign({firstViewedAt:now},data));
  } catch(err) { trackedPostViews.delete(postId); console.warn("Could not record community post view:",err); }
}
function observeCommunityPostViews(root) {
  if (!root || !uid || typeof IntersectionObserver === "undefined") return;
  const cards = root.querySelectorAll("[data-community-post-id]");
  if (!cards.length) return;
  const observer = new IntersectionObserver(function(entries) {
    entries.forEach(function(entry) {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.35) return;
      const postId = entry.target.getAttribute("data-community-post-id");
      observer.unobserve(entry.target);
      loadCommunityEngagementCounts(postId);
      recordCommunityPostView(postId).then(function(){if(isAdmin()){viewCountCache.delete(postId);engagementCountLoads.delete(postId);loadCommunityEngagementCounts(postId);}});
    });
  },{threshold:[0.35]});
  cards.forEach(function(card) { if (!trackedPostViews.has(card.getAttribute("data-community-post-id"))) observer.observe(card); });
}
window.openCommunityPostViews = async function(postId) {
  if (!isAdmin()) return;
  const post = posts.find(function(p) { return p.id === postId; });
  const modal = document.getElementById("modal-community-views"), list = document.getElementById("community-views-list"), count = document.getElementById("community-views-count");
  if (!post || !modal || !list) return;
  modal.classList.remove("hidden"); if (count) count.textContent = "Loading viewers…";
  list.innerHTML = '<div class="p-4 text-center text-xs text-slate-500">Loading viewers…</div>';
  try {
    const snap = await getDocs(query(communityViewsCol(postId),orderBy("lastViewedAt","desc")));
    if (!isAdmin()) return;
    if (count) count.textContent = snap.size + (snap.size === 1 ? " unique viewer" : " unique viewers");
    if (!snap.size) { list.innerHTML = '<div class="p-6 text-center text-xs text-slate-500">No views recorded yet. Views are recorded when a member opens this post on screen.</div>'; return; }
    list.innerHTML = snap.docs.map(function(d) {
      const v=d.data();
      const avatar=v.avatar?'<img data-member-uid="' + safe(v.uid) + '" onerror="recoverCommunityAvatar(this)" src="' + safe(v.avatar) + '" class="h-11 w-11 shrink-0 rounded-full border-2 border-sky-100 object-cover" alt="' + safe(v.name || "Member") + '">':'<div class="h-11 w-11 shrink-0 rounded-full border-2 border-sky-100 bg-sky-50 flex items-center justify-center text-lg">👤</div>';
      return '<div class="flex items-center gap-3 rounded-xl border border-sky-50 bg-white p-3">' + avatar + '<div class="min-w-0 flex-1"><div class="break-words text-xs font-black text-emerald-950">' + safe(v.name || "RN Champion") + '</div><div class="text-[9px] text-slate-500">Last viewed: ' + safe(formatDate(v.lastViewedAt || v.firstViewedAt)) + '</div></div><span class="text-[9px] font-bold text-sky-700">Viewed</span></div>';
    }).join("");
  } catch(err) { console.error("Could not load post viewers:",err); list.innerHTML='<div class="p-4 text-xs text-rose-600">Could not load viewers. Check admin access and try again.</div>'; if(count) count.textContent="Unable to load"; }
};
window.closeCommunityPostViews = function() { document.getElementById("modal-community-views")?.classList.add("hidden"); };

function normalizeRoadmap(source) {
  const rows = Array.isArray(source) ? source : DEFAULT_ROADMAP;
  return Array.from({ length: 21 }, function (_, index) {
    const dayNumber = index + 1;
    const saved = rows.find(function (row) { return Number(row.day) === dayNumber; });
    const fallback = DEFAULT_ROADMAP[index];
    return {
      day: dayNumber,
      title: String(saved?.title ?? fallback.title),
      theme: String(saved?.theme ?? fallback.theme),
      content: String(saved?.content ?? fallback.content),
      completionMinutes: Math.min(180, Math.max(1, Number(saved?.completionMinutes ?? fallback.completionMinutes ?? 10) || 10)),
      buttonOverrides: Array.isArray(saved?.buttonOverrides) ? saved.buttonOverrides.map(item => ({ label:String(item?.label || "").slice(0,60), action:String(item?.action || "auto").toLowerCase() })) : (Array.isArray(fallback.buttonOverrides) ? fallback.buttonOverrides : [])
    };
  });
}
async function compressCommunityPhoto(file) {
  if (!file || !String(file.type || "").startsWith("image/")) throw new Error("Choose a valid image file.");
  if (file.size > 10 * 1024 * 1024) throw new Error("Choose a photo smaller than 10 MB.");
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise(function (resolve, reject) {
      const img = new Image(); img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error("This photo could not be opened. Try another image.")); };
      img.src = objectUrl;
    });
    const maxSide = 1280;
    const scale0 = Math.min(1, maxSide / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height));
    const baseWidth = Math.max(1, Math.round((image.naturalWidth || image.width) * scale0));
    const baseHeight = Math.max(1, Math.round((image.naturalHeight || image.height) * scale0));
    const qualities = [0.82,0.76,0.70,0.64,0.58,0.52,0.46,0.40];
    for (let i = 0; i < qualities.length; i++) {
      const scale = i < 4 ? 1 : Math.pow(0.86, i - 3);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(baseWidth * scale));
      canvas.height = Math.max(1, Math.round(baseHeight * scale));
      const context = canvas.getContext("2d", { alpha: false });
      if (!context) throw new Error("Photo compression is not supported by this browser.");
      context.fillStyle = "#ffffff"; context.fillRect(0,0,canvas.width,canvas.height);
      context.drawImage(image,0,0,canvas.width,canvas.height);
      const blob = await new Promise(function (resolve) { canvas.toBlob(resolve,"image/jpeg",qualities[i]); });
      if (blob && blob.size <= 480 * 1024) return blob;
    }
    throw new Error("Photo is still too large after compression. Crop it or choose a smaller photo.");
  } finally { URL.revokeObjectURL(objectUrl); }
}
async function blobToBase64(blob) {
  return new Promise(function (resolve,reject) {
    const reader = new FileReader();
    reader.onload = function () { const value=String(reader.result||""); const comma=value.indexOf(","); if(comma<0) reject(new Error("Could not prepare photo.")); else resolve(value.slice(comma+1)); };
    reader.onerror = function () { reject(new Error("Could not read photo.")); };
    reader.readAsDataURL(blob);
  });
}
function loadCommunityPostImages(root) {
  if (communityPhotoObserver) communityPhotoObserver.disconnect();
  const placeholders = Array.from(root.querySelectorAll("[data-community-image]"));
  if (!placeholders.length) return;
  const loadOne = async function (el) {
    if (!el || !el.isConnected) return;
    const postId = el.getAttribute("data-community-image");
    try {
      let src = communityPhotoCache.get(postId);
      if (!src) {
        const snap = await getDoc(doc(communityMediaCol(postId),"photo"));
        if (!snap.exists()) throw new Error("Photo is unavailable.");
        const media=snap.data();
        if(media.mimeType!=="image/jpeg" || typeof media.imageBase64!=="string" || media.imageBase64.length>700000) throw new Error("Invalid photo data.");
        src="data:image/jpeg;base64,"+media.imageBase64; communityPhotoCache.set(postId,src);
      }
      if (!el.isConnected) return;
      const img=document.createElement("img"); img.src=src; img.alt="Community post photo"; img.loading="lazy";
      img.className="mt-3 max-h-[340px] w-full rounded-xl border border-emerald-50 object-cover"; el.replaceWith(img);
    } catch(err) { console.warn("Community photo load failed:",postId,err); if(el.isConnected) el.textContent="Photo unavailable"; }
  };
  if ("IntersectionObserver" in window) {
    communityPhotoObserver=new IntersectionObserver(function(entries){
      entries.forEach(function(entry){ if(entry.isIntersecting){communityPhotoObserver.unobserve(entry.target);loadOne(entry.target);} });
    },{root:null,rootMargin:"220px 0px",threshold:0.01});
    placeholders.forEach(function(el){communityPhotoObserver.observe(el);});
  } else placeholders.forEach(loadOne);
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
  if (selectedPhoto && (!String(selectedPhoto.type || "").startsWith("image/") || selectedPhoto.size > 10 * 1024 * 1024)) {
    if (status) status.textContent = "Choose an image smaller than 10 MB.";
    return;
  }
  try {
    if (status) status.textContent = selectedPhoto ? "Compressing photo for free Firestore storage…" : "Publishing…";
    let imageBase64 = "";
    if (selectedPhoto) {
      const blob=await compressCommunityPhoto(selectedPhoto);
      imageBase64=await blobToBase64(blob);
      if(imageBase64.length>700000) throw new Error("Photo could not be compressed enough. Choose a smaller photo.");
    }
    const postRef=doc(baseCol("community_posts"));
    const postData={
      uid:me.uid,name:String(ctx.state.profile.name||me.displayName||"Member").slice(0,80),
      avatar:String(ctx.state.profile.avatar||me.photoURL||"").slice(0,50000),
      text:text,category:category,imageUrl:"",imagePath:"",hasImage:!!imageBase64,
      likes:[],likeCount:0,createdAt:Date.now()
    };
    if(imageBase64){
      if(status) status.textContent="Saving compressed photo to the free Firestore database…";
      const batch=writeBatch(db());
      batch.set(postRef,postData);
      batch.set(doc(communityMediaCol(postRef.id),"photo"),{ownerUid:me.uid,mimeType:"image/jpeg",imageBase64:imageBase64,createdAt:Date.now()});
      await batch.commit();
      communityPhotoCache.set(postRef.id,"data:image/jpeg;base64,"+imageBase64);
    } else await setDoc(postRef,postData);
    selectedPhoto=null;
    const fileInput=document.getElementById("community-post-photo"); if(fileInput) fileInput.value="";
    renderCurrent();
  } catch (err) {
    console.error("Community post failed:", err);
    console.error("Community post failed:",err);
    let userMessage=err?.message||"Could not publish your post.";
    if(err?.code==="permission-denied") userMessage="Firebase blocked this post. Please sign in again or ask the admin to check Firestore rules.";
    else if(err?.code==="resource-exhausted") userMessage="The free Firestore quota has been reached. It will reset according to Firebase's free-tier limits.";
    if(status) status.textContent=userMessage;
  }
};
window.openCommunityLikes = async function (postId) {
  const post = posts.find(function (p) { return p.id === postId; });
  const modal = document.getElementById("modal-community-likes");
  const list = document.getElementById("community-likes-list");
  const count = document.getElementById("community-likes-count");
  if (!post || !modal || !list) return;
  const likedUids = Array.from(new Set(Array.isArray(post.likes) ? post.likes : []));
  if (count) count.textContent = likedUids.length + (likedUids.length === 1 ? " person liked this post" : " people liked this post");
  modal.classList.remove("hidden");
  list.innerHTML = '<div class="p-4 text-center text-xs text-slate-500">Loading people…</div>';
  if (!likedUids.length) {
    list.innerHTML = '<div class="p-6 text-center text-xs text-slate-500">No likes yet. Be the first to appreciate this post.</div>';
    return;
  }
  const known = Array.isArray(ctx?.state?.teamUsers) ? ctx.state.teamUsers : [];
  const profiles = await Promise.all(likedUids.map(async function (memberUid) {
    const cached = known.find(function (member) { return member && member.uid === memberUid; });
    if (cached && (cached.name || cached.avatar)) return { uid: memberUid, name: cached.name || "RN Champion", avatar: cached.avatar || "" };
    if (memberUid === uid && ctx?.state?.profile) return { uid: memberUid, name: ctx.state.profile.name || "You", avatar: ctx.state.profile.avatar || "" };
    try {
      const snap = await getDoc(baseDoc("eagle_users", memberUid));
      if (snap.exists()) {
        const data = snap.data();
        return { uid: memberUid, name: data.name || "RN Champion", avatar: data.avatar || "" };
      }
    } catch (err) { console.warn("Could not load liker profile:", memberUid, err); }
    return { uid: memberUid, name: "RN Champion", avatar: "" };
  }));
  list.innerHTML = profiles.map(function (member) {
    const avatar = member.avatar ? '<img data-member-uid="' + safe(member.uid) + '" onerror="recoverCommunityAvatar(this)" src="' + safe(member.avatar) + '" class="h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 object-cover" alt="' + safe(member.name) + '">' : '<div class="h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 bg-emerald-50 flex items-center justify-center text-lg">🦅</div>';
    return '<div class="flex items-center gap-3 rounded-xl border border-emerald-50 bg-white p-3">' + avatar + '<div class="min-w-0 flex-1"><div class="break-words text-xs font-black text-emerald-950">' + safe(member.name) + (member.uid === uid ? ' <span class="text-emerald-600">(You)</span>' : '') + '</div><div class="text-[9px] text-slate-500">Liked this post</div></div><span class="text-lg text-rose-500">♥</span></div>';
  }).join("");
};
window.closeCommunityLikes = function () { document.getElementById("modal-community-likes")?.classList.add("hidden"); };
window.shareCommunityPost=async function(postId){
  const post=posts.find(function(p){return p.id===postId;});if(!post)return;
  const text=(post.name||"An RN Champion")+" shared an update in RN Champions: "+(post.text||post.category||"Progress update");
  const url=window.location.href;
  try{
    if(navigator.share){await navigator.share({title:"RN Champions · Community",text:text,url:url});return;}
    if(navigator.clipboard && navigator.clipboard.writeText){await navigator.clipboard.writeText(text+"\\n"+url);alert("Post details copied. Share them with your team.");return;}
    window.prompt("Copy this post to share:",text+"\\n"+url);
  }catch(err){if(err?.name!=="AbortError"){try{await navigator.clipboard.writeText(text+"\\n"+url);alert("Post details copied. Share them with your team.");}catch(_){console.warn("Share action unavailable:",err);}}}
};
window.toggleCommunityLike = async function (postId) {
  const post = posts.find(function (p) { return p.id === postId; });
  if (!post || !uid) return;
  const liked = (post.likes || []).includes(uid);
  try {
    await updateDoc(baseDoc("community_posts", postId), {
      likes: liked ? arrayRemove(uid) : arrayUnion(uid),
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
    const [commentSnap,mediaSnap]=await Promise.all([getDocs(commentsCol(postId)),getDocs(communityMediaCol(postId))]);
    await Promise.all(commentSnap.docs.map(function(d){return deleteDoc(d.ref);}));
    await Promise.all(mediaSnap.docs.map(function(d){return deleteDoc(d.ref);}));
    await deleteDoc(baseDoc("community_posts",postId));
    communityPhotoCache.delete(postId);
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
  const count = document.getElementById("community-comments-count");
  if (!modal || !list) return;
  modal.classList.remove("hidden");
  if (count) count.textContent = "Loading comments…";
  list.innerHTML = '<div class="p-4 text-center text-xs text-slate-500">Loading comments…</div>';
  try {
    const snap = await getDocs(query(commentsCol(postId), orderBy("createdAt", "asc")));
    commentCountCache.set(postId, snap.size);
    document.querySelectorAll("[data-comment-count]").forEach(function(el) { if (el.getAttribute("data-comment-count") === postId) el.textContent = String(snap.size); });
    if (count) count.textContent = snap.size + (snap.size === 1 ? " comment" : " comments");
    if (!snap.size) {
      list.innerHTML = '<div class="p-6 text-center text-xs text-slate-500">No comments yet. Start the conversation.</div>';
    } else {
      list.innerHTML = snap.docs.map(function (d) {
        const comment = d.data();
        const canDelete = isAdmin() || comment.uid === uid;
        const avatar = comment.avatar ? '<img data-member-uid="' + safe(comment.uid) + '" onerror="recoverCommunityAvatar(this)" src="' + safe(comment.avatar) + '" class="h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 object-cover" alt="' + safe(comment.name || "Member") + '">' : '<div class="h-11 w-11 shrink-0 rounded-full border-2 border-emerald-100 bg-emerald-50 flex items-center justify-center text-lg">🦅</div>';
        return '<div class="mb-2 flex gap-3 rounded-xl border border-emerald-100 bg-white p-3 shadow-sm">' + avatar + '<div class="min-w-0 flex-1"><div class="flex flex-wrap items-center justify-between gap-2"><div class="break-words text-xs font-black text-emerald-950">' + safe(comment.name || "Member") + (comment.uid === uid ? ' <span class="text-emerald-600">(You)</span>' : '') + '</div><div class="text-[8px] text-slate-400">' + safe(formatDate(comment.createdAt)) + '</div></div><div class="mt-1 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-slate-700">' + safe(comment.text || "") + '</div></div>' + (canDelete ? '<button onclick="deleteCommunityComment(\'' + commentsPostId + '\',\'' + d.id + '\')" class="shrink-0 text-[9px] font-bold text-rose-600">Delete</button>' : '') + '</div>';
      }).join("");
    }
  } catch (err) {
    console.error("Could not load community comments:", err);
    list.innerHTML = '<div class="p-3 text-xs text-rose-600">Could not load comments. Please refresh and try again.</div>';
    if (count) count.textContent = "Comments unavailable";
  }
};
window.deleteCommunityComment = async function (postId, commentId) {
  if (!postId || !commentId) return;
  try {
    const snap = await getDoc(doc(commentsCol(postId), commentId));
    if (!snap.exists()) return;
    const comment = snap.data();
    if (!isAdmin() && comment.uid !== uid) return;
    await deleteDoc(doc(commentsCol(postId), commentId));
    commentCountCache.delete(postId);
    engagementCountLoads.delete(postId);
    await loadCommunityEngagementCounts(postId);
    await window.openCommunityComments(postId);
  } catch (err) { console.error("Could not delete community comment:", err); }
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
      avatar: String(ctx.state.profile.avatar || me.photoURL || "").slice(0, 50000),
      text: text, createdAt: Date.now()
    });
    commentCountCache.delete(commentsPostId);
    engagementCountLoads.delete(commentsPostId);
    await loadCommunityEngagementCounts(commentsPostId);
    const post = posts.find(function (p) { return p.id === commentsPostId; });
    if (post) await sendCommunityNotification(post.uid, "comment", commentsPostId, "commented on your post");
    input.value = "";
    window.openCommunityComments(commentsPostId);
  } catch (err) { console.error("Comment failed:", err); }
};

function quizNotesDocId(resourceId) {
  return uid + "_" + String(resourceId || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120);
}
function getQuizNoteRecord(resourceId) {
  return quizNotes.find(function (note) { return note.resourceId === resourceId; }) || {
    uid: uid, resourceId: resourceId, generalNotes: "", questionNotes: {}
  };
}
async function loadQuizUserData() {
  if (!uid || quizUserDataLoadedUid === uid) return;
  if (quizUserDataLoadingUid === uid && quizUserDataLoadPromise) return quizUserDataLoadPromise;
  const loadUid = uid;
  quizUserDataLoadingUid = loadUid;
  quizUserDataLoadPromise = (async function () {
    try {
      const results = await Promise.all([
        getDocs(query(baseCol("quiz_attempts"), where("uid", "==", loadUid))),
        getDocs(query(baseCol("quiz_notes"), where("uid", "==", loadUid)))
      ]);
      if (uid !== loadUid) return;
      quizAttempts = results[0].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      quizNotes = results[1].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      quizUserDataLoadedUid = loadUid;
    } catch (err) {
      console.warn("Quiz history or notes could not be loaded:", err);
      quizUserDataLoadedUid = loadUid;
    } finally {
      quizUserDataLoadingUid = "";
      quizUserDataLoadPromise = null;
      if (uid === loadUid && currentView === "quizzes") renderCurrent();
    }
  })();
  return quizUserDataLoadPromise;
}
async function saveQuizNoteRecord(resourceId, changes) {
  if (!uid || !resourceId) throw new Error("Your quiz notes could not be identified. Please sign in again.");
  const previous = getQuizNoteRecord(resourceId);
  const storedPrevious = Object.assign({}, previous);
  delete storedPrevious.id;
  const next = Object.assign({}, storedPrevious, changes, {
    uid: uid,
    resourceId: resourceId,
    resourceTitle: String(changes.resourceTitle || previous.resourceTitle || (ctx.getTVItems?.() || []).find(function (x) { return x.id === resourceId; })?.title || resourceId).slice(0, 200),
    questionNotes: Object.assign({}, previous.questionNotes || {}, changes.questionNotes || {}),
    updatedAt: Date.now()
  });
  await setDoc(baseDoc("quiz_notes", quizNotesDocId(resourceId)), next, { merge: true });
  quizNotes = quizNotes.filter(function (note) { return note.resourceId !== resourceId; });
  quizNotes.push(next);
  return next;
}
function renderQuizAttemptHistory(resourceId) {
  const rows = quizAttempts.filter(function (attempt) { return attempt.resourceId === resourceId; })
    .sort(function (a,b) { return Number(a.createdAt || 0) - Number(b.createdAt || 0); });
  if (!rows.length) return "";
  return '<details class="mt-1 rounded-lg border border-emerald-100 bg-emerald-50/60 px-2 py-1"><summary title="Attempt history" aria-label="Attempt history" class="cursor-pointer text-[9px] font-extrabold text-emerald-800">📚 ' + rows.length + '</summary>' +
    rows.map(function (attempt,index) {
      const date = Number(attempt.createdAt || 0) ? new Date(Number(attempt.createdAt)).toLocaleString("en-IN", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" }) : "Saved attempt";
      const questions = Array.isArray(attempt.questions) ? attempt.questions : [];
      const answerReview = questions.map(function (question, questionIndex) {
        const selected = Number(attempt.answers?.[questionIndex]);
        const correct = Number(question.correctIndex);
        const isCorrect = selected === correct;
        return '<div class="mt-1 border-t border-emerald-100 pt-1"><div class="text-[9px] font-bold ' + (isCorrect ? 'text-emerald-800' : 'text-rose-700') + '">' + (isCorrect ? '✓' : '↻') + ' Q' + (questionIndex+1) + '. ' + safe(question.question || '') + '</div>' +
          (!isCorrect ? '<div class="text-[9px] text-slate-600">✓ ' + safe(question.options?.[correct] || '') + '</div>' : '') + '</div>';
      }).join("");
      return '<details class="mt-1 rounded-lg border border-emerald-100 bg-white px-2 py-1"><summary class="flex items-center justify-between gap-2 cursor-pointer"><span class="text-[9px] font-bold text-slate-600">' + (Number(attempt.attemptNumber || index + 1)) + '. ' + safe(date) + '</span><b class="text-[10px] text-emerald-900">' + Number(attempt.score || 0) + '/' + Number(attempt.total || 0) + ' · ' + Number(attempt.percentage || 0) + '%</b></summary>' + (answerReview || '') + '</details>';
    }).join("") + '</details>';
}
function renderQuizzes() {
  const items = (ctx.getTVItems ? ctx.getTVItems() : []).filter(function (x) { return x && x.url && x.type === "video"; });
  const available = items.filter(function (x) {
    const quiz = quizzes[x.id];
    return quiz && quiz.published === true && Array.isArray(quiz.questions) && quiz.questions.length > 0;
  });
  let html = '<div class="flex items-center gap-2 mb-2 px-1"><span class="text-sm font-black text-emerald-950">🧠 Quizzes</span><span class="ml-auto text-[9px] font-bold text-emerald-700">' + available.length + 'Q · ' + items.length + 'V</span><button type="button" onclick="openCommunityQuizNotes()" title="My quiz notes" aria-label="My quiz notes" class="h-8 w-8 rounded-lg bg-white border border-emerald-100 text-base text-emerald-800">📝</button></div>';
  if (quizUserDataLoadedUid !== uid) html += '<div class="rounded-lg bg-white p-2 text-center text-[9px] text-emerald-700">Loading…</div>';
  if (!available.length) html += '<div class="rounded-lg border border-dashed border-emerald-200 bg-white p-3 text-center text-[10px] text-slate-500">No quizzes yet.</div>';
  available.forEach(function (item) {
    const questionCount = quizzes[item.id].questions.length;
    const attempts = quizAttempts.filter(function (attempt) { return attempt.resourceId === item.id; });
    const best = attempts.reduce(function (max, attempt) { return Math.max(max, Number(attempt.percentage || 0)); }, 0);
    const meta = (item.subcategory || item.category || "Video") + ' · ' + questionCount + 'Q' +
      (attempts.length ? ' · ' + attempts.length + '↻ · ★' + best + '%' : '');
    html += '<article class="rounded-xl border border-emerald-100 bg-white p-2 mb-1.5">' +
      '<div class="flex items-center gap-2">' +
      '<button type="button" onclick="openCommunityQuizVideo(\'' + safe(item.id) + '\',0,false)" title="Watch video" aria-label="Watch video" class="h-8 w-8 shrink-0 rounded-lg bg-emerald-50 flex items-center justify-center text-base text-emerald-800">▶</button>' +
      '<div class="min-w-0 flex-1"><div title="' + safe(item.title) + '" class="text-[11px] font-extrabold text-emerald-950 truncate">' + safe(item.title) + '</div>' +
      '<div class="text-[8px] text-emerald-700 truncate">' + safe(meta) + '</div></div>' +
      '<button type="button" onclick="openCommunityQuiz(\'' + safe(item.id) + '\')" title="' + (attempts.length ? 'Try again' : 'Start quiz') + '" aria-label="' + (attempts.length ? 'Try again' : 'Start quiz') + '" class="h-8 w-9 shrink-0 rounded-lg gold-gradient text-sm font-black text-amber-950">▶</button>' +
      '<button type="button" title="Quiz notes" aria-label="Quiz notes" onclick="openCommunityQuizNotes(\'' + safe(item.id) + '\')" class="h-8 w-8 shrink-0 rounded-lg border border-amber-200 bg-amber-50 text-sm text-amber-900">📝</button>' +
      '</div>' + renderQuizAttemptHistory(item.id) + '</article>';
  });
  return html;
}
window.openCommunityQuizNotes = function (resourceId) {
  quizNotesReturnToQuiz = !!activeQuiz;
  if (activeQuiz) document.getElementById("modal-community-quiz")?.classList.add("hidden");
  quizNotesListOpen = true;
  quizNotesOpenResourceId = String(resourceId || "");
  renderCurrent();
};
window.closeCommunityQuizNotes = function () {
  quizNotesListOpen = false;
  quizNotesOpenResourceId = "";
  if (quizNotesReturnToQuiz && activeQuiz) {
    quizNotesReturnToQuiz = false;
    document.getElementById("modal-community-quiz")?.classList.remove("hidden");
    renderActiveQuiz();
  } else { quizNotesReturnToQuiz = false; renderCurrent(); }
};
window.saveCommunityQuizNotesView = async function () {
  const resourceId = quizNotesOpenResourceId;
  const input = document.getElementById("community-quiz-general-notes");
  if (!resourceId || !input) return;
  const status = document.getElementById("community-quiz-notes-status");
  if (status) status.textContent = "Saving…";
  try {
    await saveQuizNoteRecord(resourceId, { generalNotes: String(input.value || "").slice(0, 12000) });
    if (status) status.textContent = "Saved privately ✓";
  } catch (err) {
    console.error("Quiz notes save failed:", err);
    if (status) status.textContent = "Could not save. Please try again.";
  }
};
window.saveCommunityQuizNotesQuestion = async function (index) {
  const resourceId = quizNotesOpenResourceId;
  const input = document.getElementById("community-quiz-note-" + Number(index));
  if (!resourceId || !input) return;
  const status = document.getElementById("community-quiz-notes-status-" + Number(index));
  if (status) status.textContent = "Saving…";
  try {
    const previous = getQuizNoteRecord(resourceId);
    const questionNotes = Object.assign({}, previous.questionNotes || {});
    questionNotes[String(index)] = String(input.value || "").slice(0, 3000);
    await saveQuizNoteRecord(resourceId, { questionNotes: questionNotes });
    if (status) status.textContent = "Saved ✓";
  } catch (err) {
    console.error("Quiz question note save failed:", err);
    if (status) status.textContent = "Could not save.";
  }
};
function renderQuizNotesView() {
  if (!quizNotesOpenResourceId) {
    const saved = quizNotes.filter(function (note) {
      return String(note.generalNotes || "").trim() || Object.values(note.questionNotes || {}).some(function (value) { return String(value || "").trim(); });
    }).sort(function (a,b) { return Number(b.updatedAt || 0) - Number(a.updatedAt || 0); });
    return '<div class="flex items-center justify-between mb-3"><div class="text-sm font-black text-emerald-950">📝 My quiz notes</div><button type="button" onclick="closeCommunityQuizNotes()" class="rounded-lg bg-emerald-50 px-3 py-2 text-[10px] font-extrabold text-emerald-800">← Quizzes</button></div>' +
      (saved.length ? saved.map(function (note) {
        return '<button type="button" onclick="openCommunityQuizNotes(\'' + safe(note.resourceId) + '\')" class="mb-2 flex w-full items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-white p-3 text-left"><span class="min-w-0"><b class="block truncate text-xs text-emerald-950">' + safe(note.resourceTitle || note.resourceId) + '</b><span class="text-[9px] text-emerald-700">' + (String(note.generalNotes || "").trim() ? 'General notes' : 'Question notes') + ' · ' + safe(new Date(Number(note.updatedAt || Date.now())).toLocaleDateString("en-IN")) + '</span></span><span class="text-amber-600">›</span></button>';
      }).join("") : '<div class="rounded-xl border border-dashed border-emerald-200 bg-white p-5 text-center text-[10px] text-slate-500">No quiz notes yet.</div>');
  }
  const resourceId = quizNotesOpenResourceId;
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x.id === resourceId; });
  const quiz = quizzes[resourceId];
  const note = getQuizNoteRecord(resourceId);
  let html = '<div class="flex items-center justify-between gap-2 mb-3"><div class="min-w-0"><div class="text-sm font-black text-emerald-950">📝 Quiz notes</div><div class="truncate text-[9px] text-emerald-700">' + safe(item?.title || note.resourceTitle || resourceId) + '</div></div><button type="button" onclick="closeCommunityQuizNotes()" class="rounded-lg bg-emerald-50 px-3 py-2 text-[10px] font-extrabold text-emerald-800">← Back</button></div>' +
    '<label class="block text-[10px] font-bold text-emerald-900">My overall notes<textarea id="community-quiz-general-notes" rows="4" maxlength="12000" class="mt-1 w-full rounded-xl border border-emerald-100 bg-white p-3 text-[11px] text-slate-800" placeholder="Key learnings, ideas and reminders…">' + safe(note.generalNotes || "") + '</textarea></label>' +
    '<button type="button" onclick="saveCommunityQuizNotesView()" class="mt-2 rounded-lg bg-emerald-700 px-4 py-2 text-[10px] font-extrabold text-white">Save notes</button><span id="community-quiz-notes-status" class="ml-2 text-[9px] text-emerald-700"></span>';
  if (quiz?.questions?.length) {
    html += '<div class="mt-4 text-xs font-extrabold text-emerald-950">Question notes</div>';
    quiz.questions.forEach(function (question,index) {
      const value = String(note.questionNotes?.[String(index)] || "");
      html += '<section class="mt-2 rounded-xl border border-emerald-100 bg-white p-3"><div class="text-[10px] font-bold text-emerald-900">Q' + (index+1) + '. ' + safe(question.question) + '</div><textarea id="community-quiz-note-' + index + '" rows="2" maxlength="3000" class="mt-2 w-full rounded-lg border border-emerald-100 bg-emerald-50 p-2 text-[10px] text-slate-800" placeholder="Your note for this question…">' + safe(value) + '</textarea><div class="mt-1 flex items-center justify-between"><button type="button" onclick="saveCommunityQuizNotesQuestion(' + index + ')" class="rounded-lg bg-emerald-50 px-3 py-1.5 text-[9px] font-extrabold text-emerald-800">Save</button><span id="community-quiz-notes-status-' + index + '" class="text-[9px] text-emerald-700"></span></div></section>';
    });
  }
  return html;
}
window.openCommunityQuizVideo = function (resourceId, seconds, returnToQuiz) {
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x && x.id === resourceId; });
  if (!item || !item.url || typeof window.openActivityMedia !== "function") return;
  const shouldReturn = !!returnToQuiz || !!(activeQuiz && !activeQuiz.finished);
  if (shouldReturn && activeQuiz) {
    activeQuiz.returnAfterVideo = true;
    document.getElementById("modal-community-quiz")?.classList.add("hidden");
  }
  const option = Object.assign({}, item, {
    isTV: true,
    quizReturnToQuiz: shouldReturn,
    startAtSeconds: Math.max(0, Math.floor(Number(seconds) || 0))
  });
  window.openActivityMedia("tv_library", resourceId, option);
};
export function onQuizVideoClosed() {
  if (!activeQuiz || !activeQuiz.returnAfterVideo) return;
  activeQuiz.returnAfterVideo = false;
  document.getElementById("modal-community-quiz")?.classList.remove("hidden");
  renderActiveQuiz();
}
window.openCommunityQuiz = async function (resourceId) {
  const data = quizzes[resourceId];
  if (!data || data.published !== true || !Array.isArray(data.questions) || data.questions.length === 0) {
    alert("This video quiz is not published yet.");
    return;
  }
  await loadQuizUserData();
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x.id === resourceId; });
  const attempts = quizAttempts.filter(function (attempt) { return attempt.resourceId === resourceId; });
  const note = getQuizNoteRecord(resourceId);
  activeQuiz = {
    resourceId: resourceId,
    title: data.resourceTitle || item?.title || "Video quiz",
    questions: data.questions,
    index: 0,
    answers: [],
    selected: null,
    finished: false,
    saving: false,
    attemptNumber: attempts.length + 1,
    generalNotes: String(note.generalNotes || ""),
    questionNotes: Object.assign({}, note.questionNotes || {}),
    returnAfterVideo: false,
    questionNoteOpen: false,
    generalNoteOpen: false,
    resultNoteOpen: false
  };
  document.getElementById("modal-community-quiz")?.classList.remove("hidden");
  renderActiveQuiz();
};
window.closeCommunityQuiz = function () {
  document.getElementById("modal-community-quiz")?.classList.add("hidden");
  activeQuiz = null;
};
function formatQuizTimestamp(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return Math.floor(value / 60) + ":" + String(value % 60).padStart(2, "0");
}
function renderActiveQuiz() {
  const root = document.getElementById("community-quiz-modal-content");
  if (!root || !activeQuiz) return;
  if (activeQuiz.finished) { renderCommunityQuizResult(); return; }
  const q = activeQuiz.questions[activeQuiz.index];
  if (!q) return;
  const total = activeQuiz.questions.length;
  const current = activeQuiz.index + 1;
  const progress = Math.round((current / total) * 100);
  const chosen = activeQuiz.selected;
  const timestamp = q.videoTimestamp != null && Number.isFinite(Number(q.videoTimestamp)) && Number(q.videoTimestamp) >= 0 ? Number(q.videoTimestamp) : null;
  const watchLabel = timestamp !== null ? "▶ Review video · " + formatQuizTimestamp(timestamp) : "▶ Watch video";
  let html = '<div class="flex items-center justify-between gap-2"><div class="text-[9px] font-black tracking-wider text-emerald-700">QUESTION ' + current + ' OF ' + total + '</div><div class="text-[9px] text-slate-500">Attempt ' + activeQuiz.attemptNumber + '</div></div><div class="mt-2 h-1.5 rounded-full bg-emerald-100"><div class="h-full rounded-full bg-emerald-500" style="width:' + progress + '%"></div></div>';
  html += '<div class="mt-3 flex items-start justify-between gap-2"><h3 class="min-w-0 flex-1 text-sm font-black leading-relaxed text-emerald-950">' + safe(q.question) + '</h3><div class="flex shrink-0 items-center gap-1"><button type="button" title="Question note" aria-label="Question note" onclick="toggleCommunityQuizQuestionNote()" class="h-8 w-8 rounded-full border border-amber-200 bg-amber-50 text-sm text-amber-900">📝</button><button type="button" title="Overall quiz notes" aria-label="Overall quiz notes" onclick="toggleCommunityQuizGeneralNote()" class="h-8 w-8 rounded-full border border-emerald-200 bg-white text-sm text-emerald-800">📒</button><button type="button" title="' + watchLabel + '" aria-label="' + watchLabel + '" onclick="openCommunityQuizVideo(\'' + safe(activeQuiz.resourceId) + '\',' + (timestamp === null ? '0' : timestamp) + ',true)" class="h-8 w-8 rounded-full border border-emerald-200 bg-emerald-50 text-sm text-emerald-800">▶</button></div></div><div class="mt-3 space-y-2">';
  (q.options || []).forEach(function (opt, i) {
    const selected = chosen === i;
    html += '<button type="button" aria-pressed="' + (selected ? 'true' : 'false') + '" onclick="selectCommunityAnswer(' + i + ')" class="w-full rounded-xl border p-3 text-left text-xs font-semibold transition ' + (selected ? 'border-amber-400 bg-amber-50 text-amber-950 ring-1 ring-amber-200' : 'border-slate-200 bg-white text-slate-800') + '">' + String.fromCharCode(65+i) + '. ' + safe(opt) + '</button>';
  });
  html += '</div>';
  if (activeQuiz.questionNoteOpen) html += '<div class="mt-3 rounded-xl border border-amber-100 bg-amber-50/60 p-2.5"><div class="text-[10px] font-extrabold text-amber-900">Question note</div><textarea id="community-quiz-current-note" rows="2" maxlength="3000" class="mt-1 w-full rounded-lg border border-amber-100 bg-white p-2 text-[10px] text-slate-800" placeholder="Write a quick note…">' + safe(activeQuiz.questionNotes[String(activeQuiz.index)] || "") + '</textarea><div class="mt-1 flex items-center justify-between"><button type="button" onclick="saveCommunityQuizQuestionNote()" class="rounded-lg bg-white px-3 py-1.5 text-[9px] font-extrabold text-amber-900 border border-amber-200">Save</button><span id="community-quiz-current-note-status" class="text-[9px] text-amber-800"></span></div></div>';
  if (activeQuiz.generalNoteOpen) html += '<div class="mt-2 rounded-xl border border-emerald-100 bg-white p-2"><div class="text-[10px] font-extrabold text-emerald-800">Overall quiz notes</div><textarea id="community-quiz-general-note" rows="2" maxlength="12000" class="mt-2 w-full rounded-lg border border-emerald-100 bg-emerald-50 p-2 text-[10px] text-slate-800" placeholder="Your key learnings…">' + safe(activeQuiz.generalNotes || "") + '</textarea><button type="button" onclick="saveCommunityQuizGeneralNote()" class="mt-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[9px] font-extrabold text-white">Save</button></div>';
  html += '<div class="mt-3 grid grid-cols-2 gap-2"><button type="button" ' + (activeQuiz.index === 0 || activeQuiz.saving ? 'disabled' : 'onclick="backCommunityQuizQuestion()"') + ' class="rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-xs font-extrabold text-emerald-800 disabled:opacity-35">← Back</button><button type="button" ' + (chosen === null || activeQuiz.saving ? 'disabled' : 'onclick="nextCommunityQuizQuestion()"') + ' class="rounded-xl gold-gradient px-4 py-2.5 text-xs font-black text-amber-950 disabled:opacity-40">' + (activeQuiz.index === total - 1 ? 'Finish quiz →' : 'Next →') + '</button></div>';
  root.innerHTML = html;
}
window.toggleCommunityQuizQuestionNote = function () {
  if (!activeQuiz || activeQuiz.finished) return;
  activeQuiz.questionNoteOpen = !activeQuiz.questionNoteOpen;
  renderActiveQuiz();
};
window.toggleCommunityQuizGeneralNote = function () {
  if (!activeQuiz || activeQuiz.finished) return;
  activeQuiz.generalNoteOpen = !activeQuiz.generalNoteOpen;
  renderActiveQuiz();
};
window.toggleCommunityQuizResultNote = function () {
  if (!activeQuiz?.finished) return;
  activeQuiz.resultNoteOpen = !activeQuiz.resultNoteOpen;
  renderCommunityQuizResult();
};
window.saveCommunityQuizQuestionNote = async function () {
  if (!activeQuiz) return;
  const input = document.getElementById("community-quiz-current-note");
  if (!input) return;
  const index = activeQuiz.index;
  const questionNotes = Object.assign({}, activeQuiz.questionNotes);
  questionNotes[String(index)] = String(input.value || "").slice(0, 3000);
  const status = document.getElementById("community-quiz-current-note-status");
  if (status) status.textContent = "Saving…";
  try {
    const record = await saveQuizNoteRecord(activeQuiz.resourceId, { questionNotes: questionNotes, generalNotes: activeQuiz.generalNotes });
    activeQuiz.questionNotes = Object.assign({}, record.questionNotes || {});
    if (status) status.textContent = "Saved ✓";
  } catch (err) {
    console.error("Question note save failed:", err);
    if (status) status.textContent = "Could not save.";
  }
};
window.saveCommunityQuizGeneralNote = async function () {
  if (!activeQuiz) return;
  const input = document.getElementById("community-quiz-general-note");
  if (!input) return;
  const status = input.parentElement?.querySelector("button")?.nextElementSibling;
  try {
    const record = await saveQuizNoteRecord(activeQuiz.resourceId, {
      generalNotes: String(input.value || "").slice(0, 12000),
      questionNotes: activeQuiz.questionNotes
    });
    activeQuiz.generalNotes = String(record.generalNotes || "");
    if (status) status.textContent = "Saved ✓";
    showToast("Quiz notes saved", "📝");
  } catch (err) {
    console.error("General quiz note save failed:", err);
    showToast("Could not save quiz notes", "⚠️");
  }
};
window.selectCommunityAnswer = function (index) {
  if (!activeQuiz || activeQuiz.saving || !Number.isInteger(Number(index))) return;
  const optionIndex = Number(index);
  const question = activeQuiz.questions[activeQuiz.index];
  if (!question || optionIndex < 0 || optionIndex >= (question.options || []).length) return;
  // Tap the selected answer again to clear it; tap another option to change it.
  if (activeQuiz.selected === optionIndex) {
    activeQuiz.selected = null;
    delete activeQuiz.answers[activeQuiz.index];
  } else {
    activeQuiz.selected = optionIndex;
    activeQuiz.answers[activeQuiz.index] = optionIndex;
  }
  renderActiveQuiz();
};
window.backCommunityQuizQuestion = function () {
  if (!activeQuiz || activeQuiz.finished || activeQuiz.saving || activeQuiz.index <= 0) return;
  activeQuiz.index--;
  activeQuiz.selected = Number.isInteger(activeQuiz.answers[activeQuiz.index])
    ? activeQuiz.answers[activeQuiz.index] : null;
  activeQuiz.questionNoteOpen = false;
  activeQuiz.generalNoteOpen = false;
  renderActiveQuiz();
};
window.nextCommunityQuizQuestion = async function () {
  if (!activeQuiz || activeQuiz.selected === null || activeQuiz.saving) return;
  const total = activeQuiz.questions.length;
  if (activeQuiz.index < total - 1) {
    activeQuiz.index++;
    activeQuiz.selected = Number.isInteger(activeQuiz.answers[activeQuiz.index])
      ? activeQuiz.answers[activeQuiz.index] : null;
    activeQuiz.questionNoteOpen = false;
    activeQuiz.generalNoteOpen = false;
    renderActiveQuiz();
    return;
  }
  activeQuiz.saving = true;
  const score = activeQuiz.questions.reduce(function (n, q, i) { return n + (Number(activeQuiz.answers[i]) === Number(q.correctIndex) ? 1 : 0); }, 0);
  const percentage = Math.round((score / total) * 100);
  const result = {
    uid: uid,
    resourceId: activeQuiz.resourceId,
    resourceTitle: activeQuiz.title,
    attemptNumber: activeQuiz.attemptNumber,
    score: score,
    total: total,
    percentage: percentage,
    xpAwarded: score,
    answers: activeQuiz.answers.slice(),
    questions: activeQuiz.questions.map(function (q) {
      return {
        question: String(q.question || "").slice(0, 300),
        options: Array.isArray(q.options) ? q.options.map(function (option) { return String(option || "").slice(0, 180); }) : [],
        correctIndex: Number(q.correctIndex),
        explanation: String(q.explanation || "").slice(0, 400),
        videoTimestamp: q.videoTimestamp == null ? null : (Number.isFinite(Number(q.videoTimestamp)) ? Number(q.videoTimestamp) : null)
      };
    }),
    createdAt: Date.now()
  };
  let saved = false;
  try {
    const ref = await addDoc(baseCol("quiz_attempts"), result);
    result.id = ref.id;
    quizAttempts.push(result);
    saved = true;
    if (ctx && typeof ctx.awardQuizXP === "function" && score > 0) {
      try { await ctx.awardQuizXP(score); }
      catch (xpError) { console.warn("Quiz XP could not be synced:", xpError); }
    }
  } catch (err) {
    console.warn("Quiz result could not be saved:", err);
  }
  activeQuiz.resultSaved = saved;
  activeQuiz.finished = true;
  activeQuiz.saving = false;
  activeQuiz.result = result;
  renderCommunityQuizResult();
};
function renderCommunityQuizResult() {
  const root = document.getElementById("community-quiz-modal-content");
  if (!root || !activeQuiz?.finished) return;
  const questions = activeQuiz.questions || [];
  const answers = activeQuiz.answers || [];
  const score = questions.reduce(function (n, q, i) { return n + (Number(answers[i]) === Number(q.correctIndex) ? 1 : 0); }, 0);
  const total = questions.length;
  const percentage = total ? Math.round(score / total * 100) : 0;
  const earnedXP = Number(activeQuiz.result?.xpAwarded ?? score) || 0;
  const review = questions.map(function (q,index) {
    const selected = Number(answers[index]);
    const correct = Number(q.correctIndex);
    if (selected === correct) return '<details class="rounded-lg border border-emerald-100 bg-emerald-50 p-2"><summary class="cursor-pointer text-[10px] font-bold text-emerald-900">✓ Q' + (index+1) + ' · Correct</summary><div class="mt-1 text-[10px] text-emerald-800">' + safe(q.question) + '</div></details>';
    const timestamp = q.videoTimestamp != null && Number.isFinite(Number(q.videoTimestamp)) && Number(q.videoTimestamp) >= 0 ? Number(q.videoTimestamp) : 0;
    return '<article class="rounded-xl border border-rose-100 bg-rose-50 p-3"><div class="text-[10px] font-extrabold text-rose-900">Q' + (index+1) + ' · Review this one</div><div class="mt-1 text-[10px] font-bold text-slate-800">' + safe(q.question) + '</div><div class="mt-1 text-[9px] text-slate-600">Your answer: ' + safe(q.options?.[selected] || "Not answered") + '</div><div class="mt-1 text-[10px] font-extrabold text-emerald-900">Correct: ' + safe(q.options?.[correct] || "") + '</div>' + (q.explanation ? '<div class="mt-1 text-[9px] leading-relaxed text-slate-600">' + safe(q.explanation) + '</div>' : '') + '<button type="button" onclick="openCommunityQuizVideo(\'' + safe(activeQuiz.resourceId) + '\',' + timestamp + ',true)" class="mt-2 rounded-lg bg-white px-3 py-2 text-[9px] font-extrabold text-emerald-800 border border-emerald-200">▶ Review video' + (q.videoTimestamp != null ? ' · ' + formatQuizTimestamp(timestamp) : '') + '</button></article>';
  }).join("");
  const notes = getQuizNoteRecord(activeQuiz.resourceId);
  root.innerHTML = '<div class="py-4 text-center"><div class="text-4xl mb-2">' + (percentage >= 85 ? '🏆' : percentage >= 60 ? '👏' : '🌱') + '</div><div class="text-lg font-black text-emerald-950">' + score + ' / ' + total + ' correct</div><div class="mt-1 text-xs text-emerald-700">' + percentage + '% · +' + earnedXP + ' XP · ' + safe(activeQuiz.title) + '</div><div class="mt-1 text-[9px] text-slate-500">Attempt ' + activeQuiz.attemptNumber + ' · ' + (activeQuiz.resultSaved ? 'Saved to your history' : 'Could not save history — check connection') + '</div></div>' +
    '<div class="mb-3 rounded-xl border border-emerald-100 bg-emerald-50 p-3"><div class="text-xs font-extrabold text-emerald-950">📖 Review your answers</div><div class="mt-2 space-y-2">' + review + '</div></div>' +
    '<section class="mt-2 flex items-center justify-end gap-2"><button type="button" title="Add final note" aria-label="Add final note" onclick="toggleCommunityQuizResultNote()" class="h-8 w-8 rounded-full border border-amber-200 bg-amber-50 text-sm text-amber-900">📝</button><button type="button" title="All my quiz notes" aria-label="All my quiz notes" onclick="openCommunityQuizNotes(\'' + safe(activeQuiz.resourceId) + '\')" class="h-8 w-8 rounded-full border border-emerald-200 bg-white text-sm text-emerald-800">📒</button></section>' +
    (activeQuiz.resultNoteOpen ? '<section class="mt-2 rounded-xl border border-amber-100 bg-amber-50/60 p-3"><textarea id="community-quiz-result-note" rows="3" maxlength="12000" class="w-full rounded-lg border border-amber-100 bg-white p-2 text-[10px] text-slate-800" placeholder="Add a final learning or reminder…">' + safe(notes.generalNotes || activeQuiz.generalNotes || "") + '</textarea><button type="button" onclick="saveCommunityQuizResultNote()" class="mt-1 rounded-lg bg-amber-500 px-3 py-2 text-[9px] font-extrabold text-amber-950">Save</button></section>' : '') +
    '<div class="mt-3 grid grid-cols-2 gap-2"><button type="button" onclick="openCommunityQuizVideo(\'' + safe(activeQuiz.resourceId) + '\',0,true)" class="rounded-xl border border-emerald-200 bg-emerald-50 py-2.5 text-[10px] font-extrabold text-emerald-800">▶ Watch video again</button><button type="button" onclick="reattemptCommunityQuiz()" class="rounded-xl gold-gradient py-2.5 text-[10px] font-black text-amber-950">↻ Try again</button></div>' +
    '<button type="button" onclick="closeCommunityQuiz()" class="mt-2 w-full rounded-xl bg-emerald-800 py-2.5 text-xs font-extrabold text-white">Done</button>';
}
window.saveCommunityQuizResultNote = async function () {
  if (!activeQuiz?.finished) return;
  const input = document.getElementById("community-quiz-result-note");
  if (!input) return;
  try {
    const record = await saveQuizNoteRecord(activeQuiz.resourceId, {
      generalNotes: String(input.value || "").slice(0, 12000),
      questionNotes: activeQuiz.questionNotes
    });
    activeQuiz.generalNotes = String(record.generalNotes || "");
    showToast("Quiz notes saved", "📝");
  } catch (err) {
    console.error("Quiz result note save failed:", err);
    showToast("Could not save your note", "⚠️");
  }
};
window.reattemptCommunityQuiz = async function () {
  if (!activeQuiz) return;
  const resourceId = activeQuiz.resourceId;
  await window.openCommunityQuiz(resourceId);
};
function refreshCurrentQuizButton() {
  const btn = document.getElementById("media-take-quiz");
  if (!btn) return;
  const option = ctx && ctx.getCurrentActivity ? ctx.getCurrentActivity()?.option : null;
  const isVideo = option && option.type === "video" && !option.quizReturnToQuiz;
  btn.classList.toggle("hidden", !isVideo);
  if (isVideo) {
    const quiz = quizzes[option.id];
    const questionCount = Array.isArray(quiz?.questions) ? quiz.questions.length : 0;
    const available = !!(quiz && quiz.published === true && questionCount > 0);
    btn.textContent = available
      ? "🧠 Take Quiz · " + questionCount + (questionCount === 1 ? " Question" : " Questions")
      : "🧠 Quiz coming soon";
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
function linkedText(value) {
  return safe(value).replace(/https?:\/\/[^\s<]+/g, function (match) {
    let url = match, trailing = "";
    while (/[),.;!?]$/.test(url)) { trailing = url.slice(-1) + trailing; url = url.slice(0, -1); }
    return '<a href="' + url + '" target="_blank" rel="noopener noreferrer" class="break-all font-semibold text-emerald-700 underline">' + url + '</a>' + trailing;
  });
}
function renderInfoCentre() {
  const data = window.__rnInfoCentreData || DEFAULT_INFO;
  const root = document.getElementById("info-centre-content");
  if (!root) return;
  const embed = youtubeEmbed(data.videoUrl);
  root.innerHTML =
    (embed ? '<div class="mb-3 overflow-hidden rounded-xl bg-black aspect-video"><iframe class="w-full h-full" src="' + safe(embed) + '" title="RN Champions introduction" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe></div>' : '<div class="mb-3 rounded-xl bg-emerald-50 p-4 text-center text-xs text-emerald-800">The introduction video will be added soon.</div>') +
    '<div class="rounded-xl bg-emerald-50 p-3 mb-3"><div class="text-sm font-black text-emerald-950">Welcome to RN Champions</div><div class="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-emerald-800">' + safe(data.introText || "") + '</div></div><div class="rounded-xl border border-emerald-100 bg-white p-3"><div class="text-sm font-black text-emerald-950 mb-2">Complete Member Guide</div><div class="whitespace-pre-wrap break-words text-[11px] leading-relaxed text-slate-700">' + linkedText(data.documentation || "") + '</div></div>';
}

function getCoachChallengeProgressDays() {
  return coachChallengeProgress && coachChallengeProgress.days && typeof coachChallengeProgress.days === "object" ? coachChallengeProgress.days : {};
}
function isCoachChallengeDayComplete(dayNumber) {
  return !!getCoachChallengeProgressDays()[String(dayNumber)]?.completed;
}
function getNextCoachChallengeDay() {
  for (let day = 1; day <= 21; day++) if (!isCoachChallengeDayComplete(day)) return day;
  return 21;
}
function getCoachChallengeResources(day) {
  const lines = String(day?.content || "").split(/\r?\n/);
  const resources = [];
  const items = [];
  let language = "";
  let languageBookIndex = 0;
  let bookTitles = [];
  let lastText = "";

  function resourceType(url, label) {
    let host = "";
    try { host = new URL(url).hostname.toLowerCase(); } catch (_) {}
    if (youtubeEmbed(url) || /\.(mp4|webm|mov)(?:\?|$)/i.test(url)) return "video";
    if (/amazon\.|amzn\.to/i.test(host)) return "book";
    if (host.includes("chat.whatsapp.com")) return "whatsapp";
    if (/audio|listen/i.test(label) || /\.(mp3|m4a|aac|ogg|wav)(?:\?|$)/i.test(url)) return "audio";
    if (/pdf/i.test(label) || host.includes("drive.google.com") || host.includes("docs.google.com")) return "document";
    return "link";
  }
  function titleFromBookUrl(url) {
    try {
      const parts = new URL(url).pathname.split("/").filter(Boolean);
      const dpIndex = parts.findIndex(part => part.toLowerCase() === "dp");
      const slug = parts[dpIndex > 0 ? dpIndex - 1 : 0] || "";
      if (slug) return decodeURIComponent(slug).replace(/[-_]+/g, " ").replace(/\b\w/g, ch => ch.toUpperCase());
    } catch (_) {}
    return "Book recommendation";
  }
  function pushResource(url, preferredLabel) {
    const cleanUrl = String(url || "").replace(/[),.;!?]+$/g, "");
    const type = resourceType(cleanUrl, preferredLabel || "");
    let label = String(preferredLabel || lastText || "").replace(/^([0-9]+[.)]\s*|[📌✅👉⭐🎯⏰✨💡🚀📖💼🧠💊💰🤝]+\s*)/u, "").replace(/[:：]+$/g, "").trim();
    if (type === "book") {
      if (language && bookTitles[languageBookIndex]) label = bookTitles[languageBookIndex];
      else label = titleFromBookUrl(cleanUrl);
      languageBookIndex++;
    }
    if (!label || /^(english|hindi|optional|bonus|pdf link|link|video|videos)$/i.test(label)) {
      label = type === "book" ? titleFromBookUrl(cleanUrl) :
        type === "video" ? "Learning video " + (resources.filter(item => item.type === "video").length + 1) :
        type === "audio" ? "Audio lesson" :
        type === "whatsapp" ? "WhatsApp group" :
        type === "document" ? "Learning document" : "Learning resource";
    }
    const override = Array.isArray(day?.buttonOverrides) ? (day.buttonOverrides[resources.length] || {}) : {};
    const allowedActions = ["auto","video","audio","book","whatsapp","document","link"];
    const requestedAction = String(override.action || "auto").toLowerCase();
    const finalType = allowedActions.includes(requestedAction) && requestedAction !== "auto" ? requestedAction : type;
    const resource = {
      id:"coach_challenge_day_" + Number(day.day) + "_resource_" + resources.length,
      label:label.slice(0,120), url:cleanUrl, type:finalType, language:language,
      buttonText:String(override.label || "").trim().slice(0,60)
    };
    const resourceIndex = resources.push(resource) - 1;
    items.push({ kind:"resource", resource:resource, index:resourceIndex });
    lastText = "";
  }

  for (let i = 0; i < lines.length; i++) {
    const line = String(lines[i] || "").trim();
    if (!line) {
      items.push({ kind:"space" });
      continue;
    }
    const languageMatch = line.match(/^(?:or\s+)?(english|hindi)\s*:?$/i);
    if (languageMatch) {
      language = languageMatch[1].toLowerCase();
      languageBookIndex = 0;
      if (language === "english") {
        const recentTexts = [];
        for (let j = items.length - 1; j >= 0 && recentTexts.length < 3; j--) {
          if (items[j].kind === "space") continue;
          if (items[j].kind !== "text") break;
          recentTexts.unshift(items[j].text);
        }
        if (recentTexts.length === 3) {
          bookTitles = recentTexts.map(value => value.replace(/^([0-9]+[.)]\s*)/, "").trim());
          let removed = 0;
          while (items.length && removed < 3) {
            const last = items[items.length - 1];
            if (last.kind === "space") { items.pop(); continue; }
            if (last.kind === "text") { items.pop(); removed++; continue; }
            break;
          }
        }
      }
      lastText = language + " edition";
      continue;
    }

    const inlineMatches = Array.from(line.matchAll(/https?:\/\/[^\s]+/gi));
    if (inlineMatches.length) {
      let remainder = line;
      inlineMatches.forEach(match => {
        const url = String(match[0] || "");
        const prefix = remainder.slice(0, remainder.indexOf(url)).replace(/[:：\s]+$/g, "").trim();
        pushResource(url, prefix || lastText);
        remainder = remainder.replace(url, "");
      });
      const trailing = remainder.replace(/^[\s:：]+|[\s:：]+$/g, "").trim();
      if (trailing) items.push({ kind:"text", text:trailing });
      continue;
    }

    let next = i + 1;
    while (next < lines.length && !String(lines[next] || "").trim()) next++;
    const nextLine = String(lines[next] || "").trim();
    if (/^https?:\/\/[^\s]+/i.test(nextLine)) {
      pushResource(nextLine, line);
      i = next;
      continue;
    }

    items.push({ kind:"text", text:line });
    lastText = line;
  }
  while (items.length && items[items.length - 1].kind === "space") items.pop();
  return { resources:resources, items:items };
}
function getCoachDayWatchedSeconds(day) {
  const parsed = getCoachChallengeResources(day);
  const watch = ctx?.state?.profile?.tvWatchProgress || {};
  return parsed.resources.filter(function (item) { return item.type === "video"; }).reduce(function (sum, item) {
    return sum + Math.max(0, Number(watch[item.id]?.seconds || 0));
  }, 0);
}
function coachChallengeProgressDoc() {
  return doc(db(), "artifacts", appId(), "private_user_meta", uid, "coach_challenge_progress", "progress");
}
async function completeCoachChallengeDay(dayNumber, method) {
  const day = Math.max(1, Math.min(21, Number(dayNumber) || 1));
  if (!uid || coachChallengeWriteBusy || isCoachChallengeDayComplete(day)) return false;
  if (day > getNextCoachChallengeDay()) return false;
  coachChallengeWriteBusy = true;
  const previous = coachChallengeProgress;
  const nextDays = Object.assign({}, getCoachChallengeProgressDays(), {
    [String(day)]: { completed:true, completedAt:Date.now(), method:method === "watch" ? "watch" : "manual" }
  });
  const next = { uid:uid, days:nextDays, updatedAt:Date.now() };
  coachChallengeProgress = next;
  coachChallengeNotice = "";
  // Do not advance automatically. Keep the completed day on screen.
  activeCoachChallengeDay = day;
  renderCoachChallenge();
  try {
    await setDoc(coachChallengeProgressDoc(), next);
    coachChallengeWriteBusy = false;
    coachChallengeNotice = "";
    renderCoachChallenge();
    return true;
  } catch (err) {
    console.error("Coach Challenge progress could not be saved:", err);
    coachChallengeProgress = previous;
    coachChallengeNotice = "Could not save your progress. Check your connection and try again.";
    renderCoachChallenge();
    return false;
  } finally {
    coachChallengeWriteBusy = false;
  }
}
function getCoachChallengeResourceAction(resource, index, day) {
  const title = safe(resource.label);
  if (resource.type === "video") {
    return '<button type="button" onclick="openCoachChallengeVideo(' + Number(day.day) + ',' + index + ')" class="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[10px] font-extrabold text-white">▶ ' + safe(resource.buttonText || "Watch") + '</button>';
  }
  if (resource.type === "audio") {
    return '<button type="button" onclick="openCoachChallengeAudio(' + Number(day.day) + ',' + index + ')" class="shrink-0 rounded-lg bg-violet-700 px-3 py-1.5 text-[10px] font-extrabold text-white">▶ ' + safe(resource.buttonText || "Listen") + '</button>';
  }
  const actions = {
    book:["Order book","📚"],
    whatsapp:["Open WhatsApp","💬"],
    document:[/pdf/i.test(resource.label) ? "Open PDF" : "Open","↗"],
    link:["Open link","↗"]
  };
  const action = actions[resource.type] || actions.link;
  const buttonText = safe(resource.buttonText || action[0]);
  return '<a href="' + safe(resource.url) + '" target="_blank" rel="noopener noreferrer" class="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[10px] font-extrabold text-emerald-800">' + buttonText + ' ' + action[1] + '</a>';
}
function renderCoachChallenge() {
  const root = document.getElementById("coach-challenge-content");
  if (!root) return;
  const days = normalizeRoadmap(roadmapDays);
  const nextDay = getNextCoachChallengeDay();
  if (!isCoachChallengeDayComplete(activeCoachChallengeDay) && activeCoachChallengeDay !== nextDay) activeCoachChallengeDay = nextDay;
  const day = days[activeCoachChallengeDay - 1];
  if (!day) return;

  const completedCount = days.filter(item => isCoachChallengeDayComplete(item.day)).length;
  const dayIsComplete = isCoachChallengeDayComplete(day.day);
  const parsed = getCoachChallengeResources(day);
  const watchedSeconds = getCoachDayWatchedSeconds(day);
  const targetSeconds = Math.max(1, Number(day.completionMinutes || 10)) * 60;
  const videoCount = parsed.resources.filter(item => item.type === "video").length;
  const watchedMinutes = Math.min(day.completionMinutes, Math.floor(watchedSeconds / 60));
  const availableBookLanguages = [...new Set(parsed.resources.filter(item => item.type === "book").map(item => item.language).filter(Boolean))];
  if (availableBookLanguages.length > 1 && !availableBookLanguages.includes(coachChallengeBookLanguage)) coachChallengeBookLanguage = availableBookLanguages[0];
  const visibleItems = parsed.items.filter(item => item.kind !== "resource" || item.resource.type !== "book" || availableBookLanguages.length < 2 || item.resource.language === coachChallengeBookLanguage);
  const bookLanguageChoice = availableBookLanguages.length > 1
    ? '<div class="my-1 flex items-center gap-2 text-[10px]"><span class="font-semibold text-slate-600">Choose one:</span><button type="button" onclick="setCoachChallengeBookLanguage(this.dataset.language)" data-language="english" class="rounded-md px-2.5 py-1 ' + (coachChallengeBookLanguage === "english" ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-800") + '">English books</button><button type="button" onclick="setCoachChallengeBookLanguage(this.dataset.language)" data-language="hindi" class="rounded-md px-2.5 py-1 ' + (coachChallengeBookLanguage === "hindi" ? "bg-emerald-700 text-white" : "bg-emerald-50 text-emerald-800") + '">हिन्दी किताबें</button></div>'
    : "";
  let bookChoiceAdded = false;
  const contentHtml = visibleItems.map(item => {
    if (item.kind === "space") return '<div class="h-1"></div>';
    if (item.kind === "text") {
      const value = safe(item.text);
      const heading = /^(📌|⭐|🎯|✅|⏰|🎁|✨|[0-9]+[️⃣.)])/u.test(item.text) || /^(optional|bonus|english|hindi)/i.test(item.text);
      return '<div class="' + (heading ? "pt-1 text-[11px] font-bold text-emerald-900" : "text-[11px] leading-[1.4] text-slate-700") + '">' + value + '</div>';
    }
    const resource = item.resource;
    const languageChoice = resource.type === "book" && availableBookLanguages.length > 1 && !bookChoiceAdded ? (bookChoiceAdded = true, bookLanguageChoice) : "";
    return languageChoice + '<div class="flex min-w-0 items-center gap-2 border-b border-emerald-50 py-1.5"><div class="min-w-0 flex-1 text-[11px] font-semibold leading-tight text-emerald-950">' + safe(resource.label) + '</div>' + getCoachChallengeResourceAction(resource, item.index, day) + '</div>';
  }).join("");

  const progressRows = days.map(item => {
    const complete = isCoachChallengeDayComplete(item.day);
    const locked = item.day > nextDay && !complete;
    const current = item.day === nextDay && !complete;
    const selectable = !locked;
    return '<button type="button" ' + (selectable ? 'onclick="selectCoachChallengeDay(' + item.day + ')"' : 'disabled') + ' class="flex w-full items-center gap-2 border-b border-emerald-50 py-2 text-left disabled:opacity-45">' +
      '<span class="w-7 shrink-0 text-[10px] font-bold text-slate-500">' + String(item.day).padStart(2,"0") + '</span>' +
      '<span class="min-w-0 flex-1 truncate text-[10px] ' + (current ? "font-extrabold text-emerald-900" : "text-slate-700") + '">' + safe(item.theme || item.title) + '</span>' +
      '<span class="shrink-0 text-[10px]">' + (complete ? "✅" : current ? "●" : "🔒") + '</span></button>';
  }).join("");

  const watchLine = videoCount
    ? '<div class="mt-2 flex items-center justify-between gap-2 text-[9px] text-sky-800"><span>Video watch time</span><b>' + watchedMinutes + ' / ' + day.completionMinutes + ' min</b></div><div class="mt-1 h-1 overflow-hidden rounded-full bg-sky-50"><div class="h-full rounded-full bg-sky-500" style="width:' + Math.min(100, Math.round(watchedSeconds / targetSeconds * 100)) + '%"></div></div><div class="mt-1 text-[9px] text-slate-500">Watch ' + day.completionMinutes + ' minutes, or mark the day done after completing the tasks.</div>'
    : '<div class="mt-2 text-[9px] text-slate-500">Complete the tasks, then mark this day done to continue.</div>';
  const dayNavigation = '<div class="mt-3 grid grid-cols-2 gap-2">' +
    (day.day > 1 && isCoachChallengeDayComplete(day.day - 1)
      ? '<button type="button" onclick="goToPreviousCoachChallengeDay()" class="w-full rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-[10px] font-bold text-emerald-800">← Previous day</button>'
      : '<span></span>') +
    (dayIsComplete && day.day < 21
      ? '<button type="button" onclick="goToNextCoachChallengeDay()" ' + (coachChallengeWriteBusy ? "disabled" : "") + ' class="w-full rounded-lg bg-emerald-700 px-3 py-2.5 text-[10px] font-bold text-white disabled:opacity-60">' + (coachChallengeWriteBusy ? "Saving…" : "Day " + (day.day + 1) + " unlocked →") + '</button>'
      : dayIsComplete && day.day === 21
        ? '<div class="col-span-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-center text-[10px] font-bold text-emerald-800">🏆 You completed the 21-Day Coach Challenge!</div>'
        : '<span></span>') +
    '</div>';
  const completionCard = dayIsComplete
    ? '<div class="mt-3 w-full rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-center"><div class="text-base">🎉</div><div class="mt-1 text-sm font-extrabold text-emerald-950">Congratulations!</div><div class="mt-1 text-[10px] text-emerald-800">Day ' + day.day + ' completed. ' + (day.day < 21 ? 'Day ' + (day.day + 1) + ' is unlocked whenever you are ready.' : 'You have completed all 21 days!') + '</div></div>'
    : "";

  root.innerHTML =
    '<div class="mb-3"><div class="text-[9px] font-bold uppercase tracking-wide text-emerald-700">Day ' + day.day + ' of 21</div><h3 class="mt-0.5 text-sm font-extrabold leading-snug text-emerald-950">' + safe(day.theme || day.title) + '</h3></div>' +
    '<div class="space-y-0.5">' + (contentHtml || '<div class="text-[11px] text-slate-500">No tasks have been added for this day yet.</div>') + '</div>' +
    watchLine +
    '<div class="mt-3 grid grid-cols-2 gap-2 border-t border-emerald-100 pt-2">' +
      '<button type="button" onclick="shareCoachChallengeDay(' + day.day + ')" class="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-[10px] font-bold text-slate-700">↗ Share this day</button>' +
      (dayIsComplete ? '<span class="flex items-center justify-center rounded-lg bg-emerald-50 px-3 py-2.5 text-[10px] font-bold text-emerald-800">✅ Completed</span>' : '<button type="button" onclick="markCoachChallengeDayDone()" class="w-full rounded-lg bg-emerald-700 px-3 py-2.5 text-[10px] font-bold text-white">Mark day done ✓</button>') +
    '</div>' +
    completionCard + dayNavigation +
    '<details class="mt-3 border-t border-emerald-100 pt-2"><summary class="cursor-pointer list-none text-center text-[10px] font-bold text-emerald-800">21-day progress · ' + completedCount + ' / 21 completed <span class="ml-1">⌄</span></summary><div class="mt-2 max-h-52 overflow-y-auto rounded-lg border border-emerald-100 bg-white px-2">' + progressRows + '</div></details>' +
    (coachChallengeNotice ? '<div class="mt-2 text-center text-[10px] font-semibold text-emerald-700">' + safe(coachChallengeNotice) + '</div>' : '');
}
window.openCoachChallenge = function () {
  const modal = document.getElementById("modal-coach-challenge");
  if (!modal) return;
  activeCoachChallengeDay = getNextCoachChallengeDay();
  coachChallengeNotice = "";
  modal.classList.remove("hidden");
  renderCoachChallenge();
  window.refreshCoachChallengeWatchProgress?.();
};
window.closeCoachChallenge = function () {
  document.getElementById("modal-coach-challenge")?.classList.add("hidden");
};
window.setCoachChallengeBookLanguage = function(language) {
  coachChallengeBookLanguage = String(language || "").toLowerCase() === "hindi" ? "hindi" : "english";
  renderCoachChallenge();
};
window.selectCoachChallengeDay = function (dayNumber) {
  const day = Math.max(1, Math.min(21, Number(dayNumber) || 1));
  if (day > getNextCoachChallengeDay() && !isCoachChallengeDayComplete(day)) return;
  activeCoachChallengeDay = day;
  coachChallengeNotice = "";
  renderCoachChallenge();
};
window.goToPreviousCoachChallengeDay = function () {
  const target = Math.max(1, activeCoachChallengeDay - 1);
  if (!isCoachChallengeDayComplete(target)) return;
  activeCoachChallengeDay = target;
  coachChallengeNotice = "";
  renderCoachChallenge();
};
window.goToNextCoachChallengeDay = function () {
  if (coachChallengeWriteBusy) return;
  const current = activeCoachChallengeDay;
  if (!isCoachChallengeDayComplete(current) || current >= 21) return;
  const next = current + 1;
  if (next > getNextCoachChallengeDay()) return;
  activeCoachChallengeDay = next;
  coachChallengeNotice = "";
  renderCoachChallenge();
};
window.openCoachChallengeVideo = function (dayNumber, resourceIndex) {
  const day = normalizeRoadmap(roadmapDays)[Math.max(0, Math.min(20, Number(dayNumber) - 1))];
  const resource = getCoachChallengeResources(day).resources[Number(resourceIndex)];
  if (!resource || resource.type !== "video") return;
  if (typeof window.openActivityMedia !== "function") {
    coachChallengeNotice = "The in-app video player is still loading. Please try again.";
    renderCoachChallenge();
    return;
  }
  window.openActivityMedia("coach_challenge", resource.id, {
    id:resource.id, label:resource.label, title:resource.label, type:"video", url:resource.url,
    challengeWatchTracking:true, challengeWatchMinutes:Math.max(1,Number(day.completionMinutes || 10))
  });
};
window.openCoachChallengeAudio = function (dayNumber, resourceIndex) {
  const day = normalizeRoadmap(roadmapDays)[Math.max(0, Math.min(20, Number(dayNumber) - 1))];
  const resource = getCoachChallengeResources(day).resources[Number(resourceIndex)];
  if (!resource || resource.type !== "audio" || typeof window.openActivityMedia !== "function") return;
  window.openActivityMedia("coach_challenge", resource.id, {
    id:resource.id, label:resource.label, title:resource.label, type:"audio", url:resource.url, trackCompletion:false
  });
};
window.markCoachChallengeDayDone = function () {
  completeCoachChallengeDay(activeCoachChallengeDay, "manual");
};
window.shareCoachChallengeDay = async function (dayNumber) {
  const day = normalizeRoadmap(roadmapDays)[Math.max(0, Math.min(20, Number(dayNumber) - 1))];
  if (!day) return;
  const message = "🌱 21-DAY COACH CHALLENGE\nDAY " + day.day + ": " + day.title + "\n" + day.theme + "\n\n" + day.content + "\n\nLet’s complete today’s step together!";
  try {
    if (navigator.share) await navigator.share({ title:"21-Day Coach Challenge · Day " + day.day, text:message });
    else if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(message);
      coachChallengeNotice = "Day message copied. Open WhatsApp and paste it into your group.";
      renderCoachChallenge();
    } else {
      window.prompt("Copy today’s challenge message:", message);
    }
  } catch (err) {
    if (err && err.name !== "AbortError") {
      coachChallengeNotice = "Could not open the share menu. Please try again.";
      renderCoachChallenge();
    }
  }
};
window.refreshCoachChallengeWatchProgress = function () {
  const day = normalizeRoadmap(roadmapDays)[Math.max(0, Math.min(20, activeCoachChallengeDay - 1))];
  if (!day || isCoachChallengeDayComplete(day.day)) return;
  const videoCount = getCoachChallengeResources(day).resources.filter(function (item) { return item.type === "video"; }).length;
  const watched = getCoachDayWatchedSeconds(day);
  const required = Math.max(1, Number(day.completionMinutes || 10)) * 60;
  if (videoCount && watched >= required) {
    completeCoachChallengeDay(day.day, "watch");
    return;
  }
  if (!document.getElementById("modal-coach-challenge")?.classList.contains("hidden")) renderCoachChallenge();
};
window.showInfoCentreTab = function () {
  activeInfoTab = "guide";
  renderInfoCentre();
};
window.selectInfoRoadmapDay = function (day) {
  activeRoadmapDay = Math.max(1, Math.min(21, Number(day) || 1));
  activeInfoTab = "roadmap";
  renderInfoCentre();
};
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
    populateAdminRoadmapSelector();
    renderAdminRoadmapDay();
    populateQuizResourceSelect();
    renderAdminQuizWorkspace(selectedQuizResourceId);
    quizNotesLoadPromise = loadAdminQuizNotes(selectedQuizResourceId);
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
function populateAdminRoadmapSelector() {
  const select = document.getElementById("hub-roadmap-day");
  if (!select) return;
  select.innerHTML = normalizeRoadmap(roadmapDays).map(function (day) {
    return '<option value="' + day.day + '" ' + (day.day === adminRoadmapDay ? "selected" : "") + '>Day ' + day.day + '</option>';
  }).join("");
}
window.loadAdminRoadmapDay = function (day) {
  adminRoadmapDay = Math.max(1, Math.min(21, Number(day) || 1));
  renderAdminRoadmapDay();
};
function renderAdminRoadmapDay() {
  const day = normalizeRoadmap(roadmapDays)[adminRoadmapDay - 1];
  const title = document.getElementById("hub-roadmap-title");
  const theme = document.getElementById("hub-roadmap-theme");
  const content = document.getElementById("hub-roadmap-content");
  const minutes = document.getElementById("hub-roadmap-minutes");
  const select = document.getElementById("hub-roadmap-day");
  if (select) select.value = String(adminRoadmapDay);
  if (title) title.value = day.title || "";
  if (theme) theme.value = day.theme || "";
  if (content) content.value = day.content || "";
  if (minutes) minutes.value = String(day.completionMinutes || 10);
  const buttons = document.getElementById("hub-roadmap-buttons");
  if (buttons) buttons.value = (day.buttonOverrides || []).map(item => String(item.label || "") + " | " + String(item.action || "auto")).join("\n");
}
window.saveAdminRoadmapDay = async function () {
  if (!isAdmin() || !db()) return;
  const title = String(document.getElementById("hub-roadmap-title")?.value || "").trim();
  const theme = String(document.getElementById("hub-roadmap-theme")?.value || "").trim();
  const content = String(document.getElementById("hub-roadmap-content")?.value || "").trim();
  const completionMinutes = Math.min(180, Math.max(1, Number(document.getElementById("hub-roadmap-minutes")?.value || 10) || 10));
  const buttonOverrideText = String(document.getElementById("hub-roadmap-buttons")?.value || "").trim();
  const buttonOverrides = buttonOverrideText ? buttonOverrideText.split(/\r?\n/).map(line => {
    const parts = line.split("|");
    const label = String(parts[0] || "").trim().slice(0,60);
    const action = String(parts[1] || "auto").trim().toLowerCase();
    return { label:label, action:["auto","video","audio","book","whatsapp","document","link"].includes(action) ? action : "auto" };
  }) : [];
  const status = document.getElementById("hub-roadmap-status");
  if (!title || !content) { if (status) status.textContent = "Add a day title and the day’s instructions before saving."; return; }
  const next = normalizeRoadmap(roadmapDays);
  next[adminRoadmapDay - 1] = { day: adminRoadmapDay, title: title.slice(0,100), theme: theme.slice(0,180), content: content.slice(0,12000), completionMinutes: completionMinutes, buttonOverrides: buttonOverrides };
  try {
    if (status) status.textContent = "Saving Day " + adminRoadmapDay + "…";
    await setDoc(baseDoc("eagle_config", "coach_roadmap"), { days: next, updatedAt: Date.now(), updatedBy: uid });
    roadmapDays = next;
    window.__rnRoadmapData = roadmapDays;
    if (status) status.textContent = "Day " + adminRoadmapDay + " saved. Members will see the update immediately.";
    if (!document.getElementById("modal-coach-challenge")?.classList.contains("hidden")) renderCoachChallenge();
  } catch (err) {
    console.error("Could not save roadmap day:", err);
    if (status) status.textContent = "Could not save. Check administrator access.";
  }
};
function populateQuizResourceSelect() {
  const select = document.getElementById("hub-quiz-resource");
  if (!select) return;
  // Quiz creation is currently limited to the Dr Berg collection. Keep the
  // original RN TV records untouched; use their existing IDs for notes/quizzes.
  const items = (ctx.getTVItems ? ctx.getTVItems() : []).filter(function (x) {
    return x && x.url && x.type === "video" &&
      (String(x.source || "").toLowerCase().includes("dr berg") ||
       String(x.speaker || "").toLowerCase().includes("dr. berg") ||
       String(x.speaker || "").toLowerCase().includes("dr berg") ||
       String(x.id || "").toLowerCase().startsWith("drberg_"));
  });
  const categoryOrder = [
    "Basics", "Understanding The Rootcause", "Liver Type", "Adrenal Type",
    "Thyroid Type", "Ovary Type", "Understanding Ketosis and Diet Basics",
    "Keto Foods", "Keto Side Effects", "Keto Plateau", "Exercise in HWL diet",
    "Keto and Intermittent Fasting", "Understanding Insulin Resistance",
    "Benefits of the Diet", "Common Q&A and Misc"
  ];
  const groups = new Map();
  items.forEach(function (item) {
    const category = String(item.subcategory || "Other").trim() || "Other";
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(item);
  });
  const orderedGroups = categoryOrder.filter(function (category) { return groups.has(category); });
  groups.forEach(function (_, category) { if (!orderedGroups.includes(category)) orderedGroups.push(category); });
  let options = '<option value="">Choose a Dr Berg video (' + items.length + ')…</option>';
  orderedGroups.forEach(function (category) {
    options += '<optgroup label="' + safe(category) + '">';
    groups.get(category).forEach(function (item) {
      options += '<option value="' + safe(item.id) + '">' + safe(item.title || item.id) + '</option>';
    });
    options += '</optgroup>';
  });
  if (!items.length) options = '<option value="">No Dr Berg videos found in RN TV</option>';
  select.innerHTML = options;
  if (selectedQuizResourceId && items.some(function (x) { return x.id === selectedQuizResourceId; })) select.value = selectedQuizResourceId;
  else selectedQuizResourceId = "";
}
window.loadAdminQuizWorkspace = async function (resourceId) {
  const nextResourceId = String(resourceId || "");
  if (nextResourceId !== selectedQuizResourceId) {
    selectedQuizSummary = "";
    quizSummaryResourceId = "";
  }
  selectedQuizResourceId = nextResourceId;
  const status = document.getElementById("hub-quiz-ai-status");
  if (status) status.textContent = selectedQuizResourceId ? "Video selected. A summary is optional. You can generate questions directly or create a summary." : "Select a Dr Berg video to begin."; 
  const notesLoad = loadAdminQuizNotes(selectedQuizResourceId);
  quizNotesLoadPromise = notesLoad;
  await Promise.all([renderAdminQuizWorkspace(selectedQuizResourceId), notesLoad]);
};
function getAdminQuizNoteDocId(item) {
  const option = item || {};
  const source = String(option.id || "") + "|" + String(option.url || "");
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const slug = String(option.id || option.title || option.label || "resource")
    .toLowerCase().replace(/[^a-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48) || "resource";
  return slug + "_" + (hash >>> 0).toString(36);
}
async function loadAdminQuizNotes(resourceId) {
  const preview = document.getElementById("hub-quiz-saved-notes");
  const checkbox = document.getElementById("hub-quiz-include-saved-notes");
  const noteStatus = document.getElementById("hub-quiz-notes-status");
  const token = ++quizNotesLoadToken;
  selectedQuizNotes = "";
  quizNotesResourceId = String(resourceId || "");
  if (preview) preview.value = "";
  if (checkbox) { checkbox.checked = false; checkbox.disabled = true; }
  if (!resourceId) {
    if (noteStatus) noteStatus.textContent = "Choose a video to check whether you have saved RN TV notes.";
    return;
  }
  if (noteStatus) noteStatus.textContent = "Checking your private notes for this video…";
  try {
    const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x && x.id === resourceId; });
    if (!item || !uid || !db()) throw new Error("Sign in and select a valid RN TV video.");
    const noteRef = doc(db(), "artifacts", appId(), "private_user_meta", uid, "resource_notes", getAdminQuizNoteDocId(item));
    const snap = await getDoc(noteRef);
    if (token !== quizNotesLoadToken || quizNotesResourceId !== String(resourceId)) return;
    selectedQuizNotes = snap.exists() ? String(snap.data().content || "").trim() : "";
    if (preview) preview.value = selectedQuizNotes;
    if (checkbox) {
      checkbox.disabled = !selectedQuizNotes;
      checkbox.checked = false;
    }
    if (noteStatus) {
      noteStatus.textContent = selectedQuizNotes
        ? "Your saved RN TV notes are shown above. Tick the box to include them; they will not be changed."
        : "No saved cloud notes found for this video. You can still add separate extra context below.";
    }
  } catch (err) {
    console.warn("Could not load private RN TV notes for quiz builder:", err);
    if (token !== quizNotesLoadToken) return;
    if (noteStatus) noteStatus.textContent = "Could not load your saved notes. You can still generate from the video or add extra context.";
  }
}

const QUIZ_SUMMARY_START_MARKER = "--- BEGIN RN AI VIDEO SUMMARY ---";
const QUIZ_SUMMARY_END_MARKER = "--- END RN AI VIDEO SUMMARY ---";

window.saveAdminQuizSummaryToNotes = async function () {
  const status = document.getElementById("hub-quiz-summary-note-status");
  const button = document.getElementById("hub-quiz-save-summary-button");
  const resourceId = selectedQuizResourceId || String(document.getElementById("hub-quiz-resource")?.value || "");
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x && x.id === resourceId; });
  const summary = String(selectedQuizSummary || "").trim();

  if (!isAdmin() || !db() || !uid) {
    if (status) status.textContent = "Sign in with the administrator account to save notes.";
    return;
  }
  if (!resourceId || !item || quizSummaryResourceId !== resourceId || !summary) {
    if (status) status.textContent = "Generate or load this video's summary first.";
    return;
  }

  if (button) { button.disabled = true; button.textContent = "Saving to your notes…"; }
  if (status) status.textContent = "Adding the summary to your private RN TV notes. Existing notes will be kept.";
  try {
    const noteRef = doc(db(), "artifacts", appId(), "private_user_meta", uid, "resource_notes", getAdminQuizNoteDocId(item));
    const snap = await getDoc(noteRef);
    const existing = snap.exists() ? String(snap.data().content || "") : "";
    const start = existing.indexOf(QUIZ_SUMMARY_START_MARKER);
    const end = start >= 0 ? existing.indexOf(QUIZ_SUMMARY_END_MARKER, start + QUIZ_SUMMARY_START_MARKER.length) : -1;
    const oldBlockEnd = end >= 0 ? end + QUIZ_SUMMARY_END_MARKER.length : -1;
    const oldBlockLength = oldBlockEnd >= 0 ? oldBlockEnd - start : 0;
    const before = oldBlockEnd >= 0 ? existing.slice(0, start) : existing.trimEnd();
    const after = oldBlockEnd >= 0 ? existing.slice(oldBlockEnd) : "";
    const markerLength = QUIZ_SUMMARY_START_MARKER.length + QUIZ_SUMMARY_END_MARKER.length + 2;
    const availableSummaryLength = 12000 - (existing.length - oldBlockLength) - markerLength;
    if (availableSummaryLength <= 0) {
      throw new Error("Your notes are at the 12,000-character limit. Shorten the existing notes before adding the summary.");
    }
    if (summary.length > availableSummaryLength) {
      throw new Error("There is not enough room in these notes for the full summary. Shorten the existing notes first; nothing was changed.");
    }
    const summaryBlock = QUIZ_SUMMARY_START_MARKER + "\n" + summary + "\n" + QUIZ_SUMMARY_END_MARKER;
    const nextContent = (before ? before + (oldBlockEnd >= 0 ? "" : "\n\n") : "") + summaryBlock + after;

    await setDoc(noteRef, {
      resourceId: String(item.id || item.url || resourceId).slice(0, 500),
      resourceTitle: String(item.title || item.label || "Learning resource").slice(0, 200),
      resourceType: "video",
      content: nextContent,
      updatedAt: Date.now()
    }, { merge: true });

    selectedQuizNotes = nextContent;
    quizNotesResourceId = resourceId;
    const preview = document.getElementById("hub-quiz-saved-notes");
    const checkbox = document.getElementById("hub-quiz-include-saved-notes");
    if (preview) preview.value = nextContent;
    if (checkbox) checkbox.disabled = !nextContent;
    if (status) status.textContent = "Saved in your private RN TV notes. Your previous notes were preserved.";
    if (button) button.textContent = "Update saved summary";
  } catch (err) {
    console.error("Could not save AI video summary to private notes:", err);
    if (status) status.textContent = String(err?.message || "Could not save the summary. Please try again.");
    if (button) button.textContent = "Save summary to my notes";
  } finally {
    if (button) button.disabled = false;
  }
};

async function getQuizAIModel() {
  if (quizAIModelPromise) return quizAIModelPromise;
  quizAIModelPromise = (async function () {
    const config = ctx && ctx.firebaseConfig;
    const siteKey = String(config?.recaptchaSiteKey || "").trim();
    if (!config || !siteKey || siteKey.length < 20) {
      throw new Error("The reCAPTCHA Enterprise site key is missing from this app's Firebase configuration.");
    }

    const [appSdk, aiSdk, appCheckSdk] = await Promise.all([
      import("https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js"),
      import("https://www.gstatic.com/firebasejs/13.3.0/firebase-ai.js"),
      import("https://www.gstatic.com/firebasejs/13.3.0/firebase-app-check.js")
    ]);

    if (!quizAIApp) {
      quizAIApp = appSdk.getApps().find(function (entry) { return entry.name === "rn-ai-logic"; });
      if (!quizAIApp) quizAIApp = appSdk.initializeApp(config, "rn-ai-logic");
    }

    // App Check is mandatory for Firebase AI Logic. Initialize it once and
    // explicitly obtain a token before sending the slower video request.
    if (!quizAIAppCheck) {
      try {
        quizAIAppCheck = appCheckSdk.initializeAppCheck(quizAIApp, {
          provider: new appCheckSdk.ReCaptchaEnterpriseProvider(siteKey),
          isTokenAutoRefreshEnabled: true
        });
      } catch (err) {
        const code = String(err?.code || "");
        const message = String(err?.message || "");
        if (/already-initialized|already initialized/i.test(code + " " + message)) {
          throw new Error("App Check is already initialized for the AI app, but this page could not reuse its instance. Refresh the app and try again.");
        }
        throw err;
      }
    }

    let appCheckToken;
    try {
      appCheckToken = await appCheckSdk.getToken(quizAIAppCheck, false);
    } catch (err) {
      const detail = String(err?.message || err || "Token request failed");
      throw new Error("App Check could not obtain a valid reCAPTCHA token. Check that this Web app is registered in Firebase Console → Security → App Check and that its reCAPTCHA Enterprise key allows rnchamps.web.app. Details: " + detail.slice(0, 220));
    }
    if (!appCheckToken || !appCheckToken.token) {
      throw new Error("App Check did not return a token. Register the Web app with its reCAPTCHA Enterprise provider in Firebase Console → Security → App Check.");
    }

    const ai = aiSdk.getAI(quizAIApp, { backend: new aiSdk.GoogleAIBackend() });
    return aiSdk.getGenerativeModel(ai, {
      model: "gemini-3.5-flash-lite",
      // Gemini 3.x models do not accept temperature; keep the request to supported settings.
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 2200 }
    });
  })().catch(function (err) { quizAIModelPromise = null; throw err; });
  return quizAIModelPromise;
}

async function generateQuizContentWithRetry(model, contents, taskLabel) {
  const waits = [2500, 6000];
  for (let attempt = 0; ; attempt++) {
    try { return await model.generateContent(contents); }
    catch (err) {
      const detail = String(err?.message || err || "");
      const code = String(err?.code || "");
      const overloaded = /429|RESOURCE_EXHAUSTED|overloaded|rate.?limit|503|UNAVAILABLE/i.test(code + " " + detail);
      if (!overloaded) throw err;
      if (attempt >= waits.length) throw new Error("Gemini is temporarily overloaded while " + (taskLabel || "processing this video") + ". Nothing was lost. Please wait 30–60 seconds, then tap the same button again. (Temporary API capacity limit: 429)");
      await new Promise(function (resolve) { setTimeout(resolve, waits[attempt]); });
    }
  }
}
function normalizeQuizYouTubeUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  try {
    const parsed = new URL(value);
    let host = parsed.hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    if (host.startsWith("m.")) host = host.slice(2);
    let videoId = "";
    if (host === "youtu.be") videoId = parsed.pathname.split("/").filter(Boolean)[0] || "";
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (parsed.pathname === "/watch") videoId = parsed.searchParams.get("v") || "";
      else {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if (["shorts", "embed", "live", "v"].includes(parts[0])) videoId = parts[1] || "";
      }
    }
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) return "";
    return "https://www.youtube.com/watch?v=" + videoId;
  } catch (_) { return ""; }
}
function parseAIJsonObject(raw) {
  const fence = String.fromCharCode(96).repeat(3);
  let source = String(raw || "").trim();
  if (source.startsWith(fence)) {
    source = source.slice(3);
    if (source.slice(0,4).toLowerCase() === "json") source = source.slice(4);
  }
  if (source.endsWith(fence)) source = source.slice(0,-3);
  const data = JSON.parse(source.trim());
  if (data && data.error) throw new Error(String(data.error).slice(0, 300));
  return data;
}
function parseAIQuestion(raw) {
  let source = String(raw || "").trim().replace(/^\`\`\`(?:json)?/i, "").replace(/\`\`\`$/i, "").trim();
  const data = JSON.parse(source);
  const question = String(data.question || "").trim();
  const options = Array.isArray(data.options) ? data.options.map(function (x) { return String(x || "").trim(); }) : [];
  const correctIndex = Number(data.correctIndex);
  const explanation = String(data.explanation || "").trim();
  if (!question || options.length !== 4 || options.some(function (x) { return !x; }) || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
    throw new Error("AI returned an incomplete question. Generate it again.");
  }
  const timestamp = data.videoTimestamp == null ? null : Number(data.videoTimestamp);
  return { question: question.slice(0,300), options: options.map(function (x) { return x.slice(0,180); }), correctIndex: correctIndex, explanation: explanation.slice(0,400), videoTimestamp: Number.isInteger(timestamp) && timestamp >= 0 && timestamp <= 86400 ? timestamp : null };
}

function setQuizGenerationProgress(message, stage, busy) {
  const active = busy === true;
  quizGenerationBusy = active;

  const status = document.getElementById("hub-quiz-ai-status");
  if (status && message) status.textContent = String(message);

  const panel = document.getElementById("hub-quiz-progress");
  if (panel) {
    if (active) {
      const stageLabels = {
        prepare: "Preparing the selected video",
        analyze: "AI is analysing the video",
        save: "Saving your result"
      };
      const label = stageLabels[String(stage || "")] || "Working on your video";
      panel.classList.remove("hidden");
      panel.innerHTML =
        '<div class="flex items-center gap-2 text-[10px] font-black text-emerald-900">' +
          '<span aria-hidden="true" class="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-emerald-200 border-t-emerald-700"></span>' +
          '<span>' + safe(label) + '…</span>' +
        '</div>' +
        '<div class="mt-2 h-1.5 overflow-hidden rounded-full bg-emerald-100">' +
          '<div class="h-full w-1/2 animate-pulse rounded-full bg-emerald-600"></div>' +
        '</div>' +
        '<div class="mt-1 text-[9px] text-slate-500">Please keep this window open. Your progress will appear here.</div>';
    } else {
      panel.classList.add("hidden");
      panel.textContent = "";
    }
  }

  if (active) {
    ["hub-quiz-summary-button", "hub-quiz-generate-button", "hub-quiz-publish-button"].forEach(function (id) {
      const button = document.getElementById(id);
      if (button) button.disabled = true;
    });
  }
}

function renderQuizSetupChecks(rows, heading) {
  const panel = document.getElementById("hub-quiz-diagnostics");
  if (!panel) return;
  const allPassed = rows.length > 0 && rows.every(function (row) { return row.status === "pass"; });
  panel.classList.remove("hidden");
  panel.innerHTML =
    '<div class="text-[10px] font-black ' + (allPassed ? 'text-emerald-800' : 'text-slate-700') + '">' + safe(heading || "Setup check results") + '</div>' +
    rows.map(function (row) {
      const icon = row.status === "pass" ? "✅" : row.status === "fail" ? "❌" : row.status === "running" ? "⏳" : "◻️";
      const tone = row.status === "fail" ? "text-rose-700" : row.status === "pass" ? "text-emerald-800" : "text-slate-600";
      return '<div class="mt-1.5 flex items-start gap-2 border-t border-emerald-50 pt-1.5">' +
        '<span class="shrink-0">' + icon + '</span><div class="min-w-0"><div class="text-[9px] font-extrabold ' + tone + '">' + safe(row.label) + '</div>' +
        (row.detail ? '<div class="text-[9px] leading-relaxed text-slate-500">' + safe(row.detail) + '</div>' : '') +
        '</div></div>';
    }).join("");
}

window.createAdminQuizSummary = async function () {
  const status = document.getElementById("hub-quiz-ai-status");
  if (!isAdmin()) {
    if (status) status.textContent = "Verified administrator access is required to generate a summary.";
    return;
  }
  if (!db()) {
    if (status) status.textContent = "Firebase is not ready. Refresh the app and try again.";
    return;
  }
  if (quizGenerationBusy) {
    if (status) status.textContent = "Another AI task is already running. Please let it finish first.";
    return;
  }
  const resourceId = selectedQuizResourceId || String(document.getElementById("hub-quiz-resource")?.value || "");
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x && x.id === resourceId; });
  const videoUrl = normalizeQuizYouTubeUrl(item?.url || "");
  if (!resourceId || !videoUrl) {
    setQuizGenerationProgress(resourceId ? "This resource is not a supported public or unlisted YouTube video." : "Choose a Dr Berg video first.", "", false);
    return;
  }
  let finalMessage = "";
  try {
    setQuizGenerationProgress("Step 1 of 3 · Preparing the selected video…", "prepare", true);
    await new Promise(function (resolve) { requestAnimationFrame(resolve); });
    const model = await getQuizAIModel();
    setQuizGenerationProgress("Step 2 of 3 · Gemini is analysing the video audio and frames…", "analyze", true);
    await new Promise(function (resolve) { requestAnimationFrame(resolve); });
    const summaryPrompt = [
      "You are preparing a clear study summary for an RN Champions training video.",
      "Analyze the attached public or unlisted YouTube video itself. Listen to the spoken audio and inspect relevant visual frames. Use only information supported by the video. Do not add outside facts or guess where the video is unclear.",
      "Write a useful, beginner-friendly summary in simple language. Include the central idea, main teaching points, practical examples or recommendations mentioned, and important terms. Preserve the speaker's intended meaning. Do not create quiz questions.",
      "Return valid JSON only in this exact shape: { \"summary\": string }. Use short headings and bullet points where appropriate. If the video is inaccessible or unclear, return { \"error\": \"brief reason\" }. Do not include markdown fences or text outside JSON.",
      "Video title: " + String(item?.title || resourceId).slice(0,200)
    ].join("\n\n");
    const response = await generateQuizContentWithRetry(model, [{ fileData: { mimeType: "video/mp4", fileUri: videoUrl } }, summaryPrompt], "creating the video summary");
    const data = parseAIJsonObject(response.response.text());
    const summary = String(data.summary || "").trim();
    if (!summary) throw new Error(String(data.error || "Gemini did not return a usable summary. Try again."));
    setQuizGenerationProgress("Step 3 of 3 · Saving your video summary…", "save", true);
    await setDoc(baseDoc("quiz_video_summaries", resourceId), {
      resourceId: resourceId,
      resourceTitle: String(item?.title || resourceId).slice(0,200),
      sourceType: "youtube_video",
      sourceUrl: videoUrl,
      summary: summary.slice(0,14000),
      createdAt: Date.now(),
      createdBy: uid
    });
    selectedQuizSummary = summary.slice(0,14000);
    quizSummaryResourceId = resourceId;
    finalMessage = "Video summary created and saved. It is optional; you can now save it to your notes or generate questions directly.";
  } catch (err) {
    console.error("AI video summary generation failed:", err);
    finalMessage = "Could not create the summary: " + String(err?.message || "Please try again.");
  } finally {
    setQuizGenerationProgress("", "", false);
    const status = document.getElementById("hub-quiz-ai-status");
    if (status && finalMessage) status.textContent = finalMessage;
    await renderAdminQuizWorkspace(resourceId);
  }
};

window.generateAdminQuizQuestion = async function () {
  const status = document.getElementById("hub-quiz-ai-status");
  if (!isAdmin()) {
    if (status) status.textContent = "Verified administrator access is required to generate questions.";
    return;
  }
  if (!db()) {
    if (status) status.textContent = "Firebase is not ready. Refresh the app and try again.";
    return;
  }
  if (quizGenerationBusy) {
    if (status) status.textContent = "Another AI task is already running. Please let it finish first.";
    return;
  }
  const resourceId = selectedQuizResourceId || String(document.getElementById("hub-quiz-resource")?.value || "");
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x.id === resourceId; });
  const videoUrl = normalizeQuizYouTubeUrl(item?.url || "");
  if (!resourceId) {
    setQuizGenerationProgress("Choose a Dr Berg video first.", "", false);
    return;
  }
  if (!videoUrl) {
    setQuizGenerationProgress("This resource is not a supported public or unlisted YouTube video.", "", false);
    return;
  }

  let finalMessage = "";
  try {
    setQuizGenerationProgress("Step 1 of 4 · Preparing the video and review queue…", "prepare", true);
    await new Promise(function (resolve) { requestAnimationFrame(resolve); });

    const [draftSnap, summarySnap] = await Promise.all([
      getDocs(query(baseCol("quiz_question_drafts"), where("resourceId", "==", resourceId))),
      getDoc(baseDoc("quiz_video_summaries", resourceId))
    ]);
    quizDrafts = draftSnap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    const matching = quizDrafts.filter(function (d) { return d.resourceId === resourceId; });
    const approvedCount = matching.filter(function (d) { return d.status === "approved" || d.status === "published"; }).length;
    const pendingCount = matching.filter(function (d) { return d.status === "pending"; }).length;

    if (pendingCount > 0) {
      finalMessage = "Review the question currently waiting below. Approve, reject or delete it before generating the next one.";
      return;
    }

    if (summarySnap.exists()) {
      selectedQuizSummary = String(summarySnap.data().summary || "").trim();
      quizSummaryResourceId = resourceId;
    } else if (quizSummaryResourceId !== resourceId) {
      selectedQuizSummary = "";
      quizSummaryResourceId = resourceId;
    }

    if (quizNotesResourceId !== resourceId) {
      quizNotesLoadPromise = loadAdminQuizNotes(resourceId);
    }
    await quizNotesLoadPromise;
    const includeSavedNotes = !!document.getElementById("hub-quiz-include-saved-notes")?.checked;
    const savedNotesForQuiz = includeSavedNotes ? String(selectedQuizNotes || "").trim().slice(0,12000) : "";
    const additionalContext = String(document.getElementById("hub-quiz-extra-context")?.value || "").trim().slice(0,6000);

    setQuizGenerationProgress("Step 2 of 4 · Preparing Question " + (approvedCount + 1) + "…", "prepare", true);
    await new Promise(function (resolve) { requestAnimationFrame(resolve); });
    const model = await getQuizAIModel();

    const prompt = [
      "You are creating a beginner-friendly multiple-choice quiz for an RN Champions training video.",
      "Analyze the attached video itself. Listen to its spoken audio and inspect relevant visual frames. Use only information supported by the video. Do not require or assume a pre-created summary. Do not add outside facts.",
      selectedQuizSummary && quizSummaryResourceId === resourceId
        ? "OPTIONAL SAVED VIDEO SUMMARY (supplementary context only):\\n" + selectedQuizSummary
        : "No video summary was created. Analyse the video directly and create the question from its content.",
      savedNotesForQuiz ? "The administrator chose to include these saved private RN TV notes as supplementary learning material. Do not present note-only details as if they appeared in the video:\n" + savedNotesForQuiz : "Do not use saved private RN TV notes; they were not selected.",
      additionalContext ? "Additional admin context for this quiz, separate from saved notes. Use only as supplementary material and do not misattribute it to the video:\n" + additionalContext : "No additional admin context was supplied.",
      "Create exactly ONE distinct multiple-choice question. It must have one clear question, exactly four concise answer options, one correctIndex from 0 to 3, one short explanation, and videoTimestamp as an integer number of seconds pointing to the most useful moment in the video for studying this question. If no reliable relevant timestamp can be identified, use null. Do not invent a timestamp.",
      "Test understanding or practical recall. Keep it clear for a beginner. Make the distractors plausible but unambiguously wrong according to the source. Do not ask about the speaker identity or video production. Avoid repeating any existing question below.",
      "EXISTING QUESTIONS — DO NOT DUPLICATE:\n" + matching.map(function (d) { return String(d.question?.question || ""); }).filter(Boolean).join("\n"),
      "If there is not enough supported information to form a useful question, return { \"error\": \"brief reason\" } rather than guessing.",
      "Return valid JSON only in this exact shape: { \"question\": string, \"options\": [string,string,string,string], \"correctIndex\": integer, \"explanation\": string, \"videoTimestamp\": integer or null }. Do not include markdown fences or text outside JSON.",
      "Video title: " + String(item?.title || resourceId).slice(0,200)
    ].join("\n\n");

    setQuizGenerationProgress("Step 3 of 4 · Gemini is analysing the video and drafting one question…", "analyze", true);
    await new Promise(function (resolve) { requestAnimationFrame(resolve); });
    const response = await generateQuizContentWithRetry(model, [{ fileData: { mimeType: "video/mp4", fileUri: videoUrl } }, prompt], "generating a quiz question");
    const question = parseAIQuestion(JSON.stringify(parseAIJsonObject(response.response.text())));
    const questionKey = question.question.toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    if (matching.some(function (d) {
      return String(d.question?.question || "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim() === questionKey;
    })) {
      throw new Error("Gemini returned a question that already exists. Tap Generate again for a different question.");
    }

    setQuizGenerationProgress("Step 4 of 4 · Saving Question " + (approvedCount + 1) + "…", "save", true);
    await addDoc(baseCol("quiz_question_drafts"), {
      resourceId: resourceId,
      resourceTitle: String(item?.title || resourceId).slice(0,200),
      sourceType: "youtube_video",
      sourceUrl: videoUrl,
      quizInputSources: { videoSummary: !!(selectedQuizSummary && quizSummaryResourceId === resourceId), savedNotesIncluded: !!savedNotesForQuiz, additionalContextIncluded: !!additionalContext },
      question: question,
      status: "pending",
      questionNumber: approvedCount + 1,
      createdAt: Date.now(),
      createdBy: uid
    });
    finalMessage = "Question " + (approvedCount + 1) + " is ready. Review it below and approve, reject or delete it.";
  } catch (err) {
    console.error("AI video quiz generation failed:", err);
    const message = String(err?.message || "Could not process this video.");
    const code = String(err?.code || "");
    const combined = code + " " + message;
    if (/App Check|reCAPTCHA/i.test(combined)) {
      finalMessage = message;
    } else if (/Failed to fetch|NetworkError|Load failed|AI\/error/i.test(combined)) {
      finalMessage = "Firebase AI Logic could not be reached. Check project rnteam: Firebase Console → AI Services → AI Logic must be set up for Gemini Developer API; Google Cloud → APIs & Services → Credentials → this app's API key must allow Firebase AI Logic API (firebasevertexai.googleapis.com); and Firebase Console → Security → App Check must show this Web app as registered. The reCAPTCHA key must allow rnchamps.web.app.";
    } else if (/PERMISSION_DENIED|403/i.test(combined)) {
      finalMessage = "Firebase denied the AI request. Check App Check enforcement and confirm the Web app is registered with its reCAPTCHA Enterprise key.";
    } else {
      finalMessage = "Could not complete this step: " + message;
    }
  } finally {
    setQuizGenerationProgress("", "", false);
    await renderAdminQuizWorkspace(resourceId);
    const status = document.getElementById("hub-quiz-ai-status");
    if (status && finalMessage) status.textContent = finalMessage;
  }
};

async function renderAdminQuizWorkspace(resourceId) {
  const root = document.getElementById("hub-quiz-approval-queue");
  const generateButton = document.getElementById("hub-quiz-generate-button");
  const publishButton = document.getElementById("hub-quiz-publish-button");
  const summaryButton = document.getElementById("hub-quiz-summary-button");
  if (!root || !isAdmin()) return;
  if (summaryButton) summaryButton.disabled = !resourceId || quizGenerationBusy;
  if (!resourceId) {
    root.innerHTML = "";
    if (generateButton) { generateButton.disabled = true; generateButton.textContent = "Generate Questions Directly"; }
    const summaryButton = document.getElementById("hub-quiz-summary-button");
    if (summaryButton) summaryButton.disabled = true;
    if (publishButton) publishButton.disabled = true;
    return;
  }
  try {
    const results = await Promise.all([
      getDocs(query(baseCol("quiz_question_drafts"), where("resourceId", "==", resourceId))),
      getDoc(baseDoc("quiz_video_summaries", resourceId))
    ]);
    quizDrafts = results[0].docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
    const summarySnap = results[1];
    selectedQuizSummary = summarySnap.exists() ? String(summarySnap.data().summary || "").trim() : "";
    quizSummaryResourceId = resourceId;
    const matching = quizDrafts.filter(function (d) { return d.resourceId === resourceId; }).sort(function (a,b) { return Number(a.createdAt || 0) - Number(b.createdAt || 0); });
    const pending = matching.find(function (d) { return d.status === "pending"; });
    const approved = matching.filter(function (d) { return d.status === "approved" || d.status === "published"; });
    const approvedCount = approved.length;
    const awaitingPublishCount = matching.filter(function (d) { return d.status === "approved"; }).length;
    if (publishButton) {
      publishButton.disabled = approvedCount === 0;
      publishButton.textContent = approvedCount
        ? "Publish / update quiz · " + approvedCount + (approvedCount === 1 ? " question" : " questions")
        : "Publish approved questions";
    }

    if (generateButton) {
      if (quizGenerationBusy) generateButton.disabled = true;
      else if (pending) {
        generateButton.disabled = true;
        generateButton.textContent = "Review question first";
      } else {
        generateButton.disabled = false;
        generateButton.textContent = "Generate Question " + (approvedCount + 1);
      }
    }

    const summaryHtml = selectedQuizSummary
      ? '<div class="rounded-xl border border-sky-200 bg-sky-50 p-3"><div class="flex items-center justify-between gap-2"><div class="text-[10px] font-black text-sky-950">📘 Video summary</div><span class="rounded-full bg-white px-2 py-1 text-[8px] font-bold text-sky-800">Saved</span></div><div class="mt-2 flex flex-wrap items-center gap-2"><button type="button" id="hub-quiz-save-summary-button" onclick="saveAdminQuizSummaryToNotes()" class="rounded-lg border border-sky-300 bg-white px-3 py-2 text-[9px] font-extrabold text-sky-900">Save summary to my notes</button><span id="hub-quiz-summary-note-status" aria-live="polite" class="text-[9px] text-sky-800"></span></div><div class="mt-2 whitespace-pre-wrap break-words text-[10px] leading-relaxed text-slate-700">' + safe(selectedQuizSummary) + '</div></div>'
      : '<div class="rounded-xl border border-dashed border-sky-200 bg-white p-3 text-[10px] text-slate-600">No video summary yet.</div>';

    const approvedHtml = '<div class="rounded-lg border border-emerald-100 bg-white p-2"><div class="text-[10px] font-black text-emerald-900">Approved / published questions · ' + approvedCount + '</div>' +
      (approved.map(function (d,i) {
        return '<div class="mt-2 flex items-start justify-between gap-2 border-t border-emerald-50 pt-2"><div class="min-w-0 text-[10px] text-slate-700"><b>Q' + (i+1) + '.</b> ' + safe(d.question?.question || "") + (d.status === "published" ? ' <span class="text-emerald-700">(Published)</span>' : '') + '</div>' +
          (d.status === "approved" ? '<button type="button" onclick="deleteAIQuizQuestion(\'' + d.id + '\')" class="shrink-0 rounded-md border border-rose-200 px-2 py-1 text-[9px] font-bold text-rose-700">Delete</button>' : '') +
        '</div>';
      }).join("") || '<div class="mt-1 text-[9px] text-slate-500">No questions approved yet.</div>') +
      '</div>';

    if (pending) {
      const q = pending.question || {};
      root.innerHTML = summaryHtml +
        '<div class="rounded-xl border border-amber-200 bg-amber-50 p-3"><div class="flex items-center justify-between"><span class="text-[9px] font-black tracking-widest text-amber-800">QUESTION ' + (approvedCount + 1) + ' · REVIEW REQUIRED</span><span class="text-[9px] text-amber-800">Not published</span></div>' +
        '<div class="mt-2 text-xs font-black text-emerald-950">' + safe(q.question || "") + '</div>' +
        '<div class="mt-2 space-y-1">' + (q.options || []).map(function (option,i) {
          return '<div class="rounded-lg bg-white p-2 text-[10px] ' + (i === Number(q.correctIndex) ? 'font-black text-emerald-800 border border-emerald-200' : 'text-slate-700') + '">' + String.fromCharCode(65+i) + '. ' + safe(option) + (i === Number(q.correctIndex) ? ' ✓ Correct' : '') + '</div>';
        }).join("") + '</div>' +
        '<div class="mt-2 text-[9px] text-slate-600">' + safe(q.explanation || "") + '</div>' +
        '<div class="mt-3 grid grid-cols-3 gap-2">' +
          '<button type="button" onclick="reviewAIQuizQuestion(\'' + pending.id + '\',\'approved\')" class="rounded-lg bg-emerald-700 py-2 text-[10px] font-black text-white">Approve</button>' +
          '<button type="button" onclick="reviewAIQuizQuestion(\'' + pending.id + '\',\'rejected\')" class="rounded-lg border border-amber-300 bg-white py-2 text-[10px] font-black text-amber-800">Reject</button>' +
          '<button type="button" onclick="deleteAIQuizQuestion(\'' + pending.id + '\')" class="rounded-lg border border-rose-200 bg-white py-2 text-[10px] font-black text-rose-700">Delete</button>' +
        '</div></div>' + approvedHtml;
    } else {
      const queueMessage = awaitingPublishCount > 0
        ? "Ready to publish."
        : approvedCount > 0
          ? "Published. Generate more to expand."
          : "Generate questions from this video.";
      root.innerHTML = summaryHtml + approvedHtml +
        '<div class="rounded-lg border border-dashed border-emerald-200 bg-white p-3 text-[10px] text-slate-500">' + queueMessage + '</div>';
    }
  } catch (err) {
    console.error("AI quiz approvals could not be loaded:", err);
    root.textContent = "Could not load the approval queue. Check your connection and try again.";
  }
}

window.reviewAIQuizQuestion = async function (draftId, decision) {
  if (!isAdmin() || !["approved","rejected"].includes(decision)) return;
  const draft = quizDrafts.find(function (d) { return d.id === draftId; });
  if (!draft || draft.status !== "pending") return;
  try {
    await updateDoc(baseDoc("quiz_question_drafts", draftId), { status: decision, reviewedAt: Date.now(), reviewedBy: uid });
    await renderAdminQuizWorkspace(draft.resourceId);
    const status = document.getElementById("hub-quiz-ai-status");
    if (status) status.textContent = decision === "approved"
      ? "Question approved. Generate the next question when ready."
      : "Question rejected. You can generate a replacement now.";
  } catch (err) {
    console.error("Could not review AI quiz question:", err);
    const status = document.getElementById("hub-quiz-ai-status");
    if (status) status.textContent = "Could not update this question. Check administrator access.";
  }
};

window.deleteAIQuizQuestion = async function (draftId) {
  if (!isAdmin() || !db()) return;
  const draft = quizDrafts.find(function (d) { return d.id === draftId; });
  if (!draft || draft.status === "published") return;
  try {
    await deleteDoc(baseDoc("quiz_question_drafts", draftId));
    await renderAdminQuizWorkspace(draft.resourceId);
    const status = document.getElementById("hub-quiz-ai-status");
    if (status) status.textContent = "Question deleted. Generate a replacement when ready.";
  } catch (err) {
    console.error("Could not delete AI quiz question:", err);
    const status = document.getElementById("hub-quiz-ai-status");
    if (status) status.textContent = "Could not delete this question. Check administrator access.";
  }
};
window.publishApprovedVideoQuiz = async function () {
  if (!isAdmin() || !db()) return;
  const resourceId = selectedQuizResourceId || String(document.getElementById("hub-quiz-resource")?.value || "");
  const status = document.getElementById("hub-quiz-ai-status");
  const item = (ctx.getTVItems ? ctx.getTVItems() : []).find(function (x) { return x.id === resourceId; });
  if (!resourceId) { if (status) status.textContent = "Choose a video first."; return; }
  try {
    const snap = await getDocs(query(baseCol("quiz_question_drafts"), where("resourceId", "==", resourceId)));
    const approved = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); })
      .filter(function (d) { return d.resourceId === resourceId && (d.status === "approved" || d.status === "published"); })
      .sort(function (a,b) {
        const aOrder = Number(a.questionNumber || a.reviewedAt || a.createdAt || 0);
        const bOrder = Number(b.questionNumber || b.reviewedAt || b.createdAt || 0);
        return aOrder - bOrder || Number(a.createdAt || 0) - Number(b.createdAt || 0);
      });
    if (!approved.length) {
      if (status) status.textContent = "Approve at least one question before publishing. You can publish one or many questions.";
      return;
    }
    const questions = approved.map(function (d) { return d.question; });
    await setDoc(baseDoc("video_quizzes", resourceId), {
      resourceId: resourceId,
      resourceTitle: String(item?.title || approved[0].resourceTitle || resourceId).slice(0,200),
      questions: questions,
      published: true,
      updatedAt: Date.now(),
      updatedBy: uid
    });
    const newlyApproved = approved.filter(function (d) { return d.status === "approved"; });
    await Promise.all(newlyApproved.map(function (d) {
      return updateDoc(baseDoc("quiz_question_drafts", d.id), { status: "published", publishedAt: Date.now() });
    }));
    await renderAdminQuizWorkspace(resourceId);
    if (status) status.textContent = "Published / updated this video quiz with " + questions.length + (questions.length === 1 ? " question." : " questions.");
  } catch (err) {
    console.error("Could not publish approved quiz:", err);
    if (status) status.textContent = "Could not publish. Check administrator access and Firestore rules.";
  }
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
