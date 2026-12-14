import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { initializeAppCheck, ReCaptchaV3Provider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js";
import {
  getFirestore, collection, addDoc, query, where, orderBy, getDocs,
  doc, updateDoc, deleteDoc, setDoc, serverTimestamp, getDoc, writeBatch, limit
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import {
  getAuth, signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged, signOut,
  GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getStorage, ref as storageRef, uploadBytes, getDownloadURL, getBytes, deleteObject
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

const configReady = firebaseConfig.apiKey !== "PASTE_YOUR_API_KEY" &&
  firebaseConfig.projectId !== "PASTE_YOUR_PROJECT_ID";
const localDemoMode = ["localhost", "127.0.0.1", "::1"].includes(location.hostname)
  && new URLSearchParams(location.search).get("demo") === "1";
const $ = (id) => document.getElementById(id);
const categoryNames = {
  news: ["Village news", "గ్రామ వార్తలు"], event: ["Event", "కార్యక్రమం"],
  development: ["Development", "అభివృద్ధి"], history: ["History & memories", "చరిత్ర & జ్ఞాపకాలు"],
  education: ["Education & jobs", "విద్య & ఉద్యోగాలు"],
  announcement: ["Announcement", "ప్రకటన"]
};
const complaintCategories = {
  road_transport: ["Road and transportation", "రోడ్లు మరియు రవాణా"],
  drinking_water: ["Drinking water", "తాగునీరు"],
  drainage_sanitation: ["Drainage and sanitation", "డ్రైనేజీ మరియు పారిశుధ్యం"],
  electricity_lighting: ["Electricity and streetlights", "విద్యుత్ మరియు వీధి దీపాలు"],
  schemes_pensions: ["Government schemes and pensions", "ప్రభుత్వ పథకాలు మరియు పెన్షన్లు"],
  ration_shop: ["Ration shop problems", "రేషన్ దుకాణ సమస్యలు"],
  school_education: ["School and education", "పాఠశాల మరియు విద్య"],
  health_medical: ["Health and medical facilities", "ఆరోగ్యం మరియు వైద్య సదుపాయాలు"],
  agriculture_farmers: ["Agriculture and farmers", "వ్యవసాయం మరియు రైతులు"],
  public_safety: ["Public safety", "ప్రజా భద్రత"],
  other: ["Other village problems", "ఇతర గ్రామ సమస్యలు"]
};
const complaintStatuses = {
  submitted: ["Submitted", "సమర్పించబడింది"],
  under_review: ["Under review", "పరిశీలనలో ఉంది"],
  verified: ["Verified", "ధృవీకరించబడింది"],
  forwarded_to_department: ["Forwarded to concerned department", "సంబంధిత శాఖకు తెలియజేయబడింది"],
  action_in_progress: ["Action in progress", "చర్య కొనసాగుతోంది"],
  resolved: ["Resolved", "పరిష్కరించబడింది"],
  rejected: ["Rejected", "తిరస్కరించబడింది"]
};
const helpKinds = {
  villager_help: ["Request help from villagers", "గ్రామస్థుల సహాయం"],
  urgent_infrastructure: ["Urgent infrastructure problem", "అత్యవసర మౌలిక సమస్య"],
  development_suggestion: ["Development project suggestion", "అభివృద్ధి ప్రాజెక్ట్ సూచన"],
  volunteer: ["Volunteer for village activities", "గ్రామ కార్యక్రమాల్లో స్వచ్ఛంద సేవ"],
  blood_donation: ["Blood donation offer", "రక్తదానం"],
  community_assistance: ["Community assistance", "సామాజిక సహాయం"]
};
const IMAGE_MAX = 10 * 1024 * 1024;
const VIDEO_MAX = 50 * 1024 * 1024;
const COMPLAINT_COOLDOWN_MS = 60 * 1000;
const ALLOWED_TYPES = ["image/jpeg","image/png","image/webp","image/gif","video/mp4","video/webm","video/quicktime"];
const IMAGE_TYPES = ["image/jpeg","image/png","image/webp","image/gif"];
let app, db, auth, storage;
let currentUser = null, verifiedResidentEmail = "", localDemoEmail = "", language = "en";
let complaintCache = [], communityRequestCache = [], leaderCache = [], trackedComplaint = null, trackedPhotoUrls = [];
const localDemoComplaints = new Map();

function setStatus(id, message, isError = false) {
  const el = $(id); if (!el) return;
  el.textContent = message; el.style.color = isError ? "#a23d32" : "";
}
function escapeText(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function dateText(value) {
  if (!value) return "";
  const d = value.toDate ? value.toDate() : /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`) : new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(language === "te" ? "te-IN" : "en-IN", {day:"numeric",month:"short",year:"numeric"});
}
function card(post) {
  const category = categoryNames[post.category] || categoryNames.news;
  const date = post.category === "event" && !post.eventDate
    ? (language === "te" ? "తేదీ త్వరలో ప్రకటిస్తారు" : "Date to be announced")
    : dateText(post.eventDate || post.createdAt) || "Ajjada Village";
  return `<article class="update-card"><span class="tag">${escapeText(language === "te" ? category[1] : category[0])}</span><h3>${escapeText(post.title || "")}</h3><p>${escapeText(post.body || "")}</p><div class="card-meta">${escapeText(date)}</div></article>`;
}
function empty(message) { return `<p class="empty-state">${escapeText(message)}</p>`; }
function safeMediaMarkup(url, type, title) {
  const safeUrl = escapeText(url);
  const safeTitle = escapeText(title || "Ajjada village festival memory");
  if (type === "video") return `<video controls preload="metadata" playsinline src="${safeUrl}"></video>`;
  return `<img loading="lazy" src="${safeUrl}" alt="${safeTitle}">`;
}
function localized(en, te) { return language === "te" ? te : en; }
function updateLocalDemoUi() {
  if (!localDemoMode) return;
  $("localDemoNotice").classList.remove("hidden");
  $("residentSignIn").textContent = localized("Use demo Gmail (localhost only)", "డెమో Gmail వాడండి (లోకల్‌హోస్ట్ మాత్రమే)");
}
function categoryText(category) {
  const labels = complaintCategories[category] || complaintCategories.other;
  return labels[language === "te" ? 1 : 0];
}
function statusText(status) {
  const labels = complaintStatuses[status] || complaintStatuses.submitted;
  return labels[language === "te" ? 1 : 0];
}
function currentResidentEmail() { return localDemoMode ? localDemoEmail : verifiedResidentEmail; }
function dateInputValue(value) {
  if (!value) return "";
  const date = value.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function isVerifiedGmail(user) {
  return Boolean(user && user.emailVerified && user.email
    && user.email.toLowerCase().endsWith("@gmail.com")
    && user.providerData.some(provider => provider.providerId === "google.com"));
}
function setResidentVerificationState(user, email = currentResidentEmail()) {
  const verified = Boolean((user || (localDemoMode && localDemoEmail)) && email);
  const note = $("verifiedEmailNote");
  const complaintNote = $("verifiedEmailForComplaint");
  if (verified) {
    const message = localDemoMode
      ? localized(`Demo Gmail: ${email}. This is not a verified account.`, `డెమో Gmail: ${email}. ఇది ధృవీకరించిన ఖాతా కాదు.`)
      : localized(`Verified Gmail: ${email}. This email is private and visible only to authorized administrators.`, `ధృవీకరించిన Gmail: ${email}. ఈ ఈమెయిల్ గోప్యంగా ఉంటుంది; అనుమతించిన నిర్వాహకులకు మాత్రమే కనిపిస్తుంది.`);
    note.textContent = message;
    complaintNote.textContent = message;
    note.classList.remove("hidden");
    complaintNote.classList.remove("hidden");
    $("residentSignOut").textContent = localDemoMode
      ? localized("Clear demo Gmail", "డెమో Gmail తొలగించండి")
      : localized("Sign out resident", "నివాసి ఖాతా నుండి బయటకు వెళ్లండి");
    $("residentSignOut").classList.remove("hidden");
  } else {
    note.classList.add("hidden");
    complaintNote.classList.add("hidden");
    $("residentSignOut").classList.add("hidden");
  }
}
function renderComplaintStats(stats = {}) {
  const count = value => Number.isFinite(value) ? value : 0;
  $("complaintStatTotal").textContent = String(count(stats.total));
  $("complaintStatVerified").textContent = String(count(stats.verified));
  $("complaintStatResolved").textContent = String(count(stats.resolved));
  $("complaintStatPending").textContent = String(count(stats.pending));
  const categoryCounts = stats.byCategory || {};
  const max = Math.max(1, ...Object.values(categoryCounts).map(count));
  $("complaintCategoryStats").innerHTML = Object.keys(complaintCategories).map(key => {
    const amount = count(categoryCounts[key]);
    const width = Math.round(amount / max * 100);
    return `<div class="category-stat"><span>${escapeText(categoryText(key))}</span><div class="category-stat-track" aria-hidden="true"><div class="category-stat-bar" style="width:${width}%"></div></div><strong class="category-stat-count">${amount}</strong></div>`;
  }).join("");
}
async function loadComplaintTransparency() {
  if (!db) {
    ["complaintStatTotal", "complaintStatVerified", "complaintStatResolved", "complaintStatPending"].forEach(id => $(id).textContent = "—");
    $("complaintCategoryStats").innerHTML = empty("Connect Firebase to display public complaint statistics.");
    $("publicComplaintUpdates").innerHTML = empty("Connect Firebase to display complaint transparency information.");
    return;
  }
  try {
    const statsSnap = await getDoc(doc(db, "publicComplaintStats", "overview"));
    renderComplaintStats(statsSnap.exists() ? statsSnap.data() : {});
  } catch (err) {
    console.error("Could not load public complaint statistics", err);
    $("complaintCategoryStats").innerHTML = empty("Public complaint statistics are not available.");
  }
  try {
    const updatesQuery = query(collection(db, "publicComplaintUpdates"), orderBy("createdAt", "desc"), limit(8));
    const updatesSnap = await getDocs(updatesQuery);
    const updates = await Promise.all(updatesSnap.docs.map(async updateDoc => {
      const update = updateDoc.data();
      let photo = "";
      if (update.photoPath) {
        try {
          const url = await getDownloadURL(storageRef(storage, update.photoPath));
          photo = `<img loading="lazy" src="${escapeText(url)}" alt="Public village progress update">`;
        } catch (err) { console.warn("Public progress photo unavailable", err); }
      }
      return `<article class="public-update-card"><span class="tag">${escapeText(categoryText(update.category))}</span><h4>${escapeText(statusText(update.status))}</h4><p>${escapeText(update.message)}</p><div class="card-meta">${escapeText(dateText(update.createdAt))}</div>${photo}</article>`;
    }));
    $("publicComplaintUpdates").innerHTML = updates.length ? updates.join("") : empty(language === "te" ? "ఇంకా బహిరంగ పురోగతి సమాచారం లేదు." : "No public progress updates yet.");
  } catch (err) {
    console.error("Could not load public complaint updates", err);
    $("publicComplaintUpdates").innerHTML = empty("Public progress updates are not available.");
  }
}
function renderTrackedComplaint() {
  if (!trackedComplaint) return;
  const { id, data, updates } = trackedComplaint;
  const updateItems = updates.map(update => `<li><strong>${escapeText(statusText(update.status))}</strong>${update.message ? ` — ${escapeText(update.message)}` : ""}<br><span class="card-meta">${escapeText(dateText(update.createdAt))}</span>${update.photoUrl ? `<img class="track-resolution-photo" loading="lazy" src="${escapeText(update.photoUrl)}" alt="Resolution progress photo">` : ""}</li>`).join("");
  const rejected = data.status === "rejected" && data.rejectionReason
    ? `<p class="notice notice-info">${escapeText(localized("Reason: ", "కారణం: "))}${escapeText(data.rejectionReason)}</p>` : "";
  const referralNote = data.status === "forwarded_to_department"
    ? `<p class="muted">${escapeText(localized("This status is an administrator-recorded follow-up. The website does not file complaints with government departments.", "ఈ స్థితి నిర్వాహకుడు నమోదు చేసిన తదుపరి చర్య మాత్రమే. వెబ్‌సైట్ ప్రభుత్వ శాఖలకు ఫిర్యాదులు పంపదు."))}</p>` : "";
  $("complaintTrackResult").innerHTML = `<article class="track-result-card"><span class="tag">${escapeText(categoryText(data.category))}</span><h4>${escapeText(data.title)}</h4><p><strong>${escapeText(localized("Status:", "స్థితి:"))}</strong> ${escapeText(statusText(data.status))}</p><p class="card-meta">${escapeText(localized("Complaint ID:", "ఫిర్యాదు ID:"))} AJJ-${escapeText(id.toUpperCase())} · ${escapeText(dateText(data.reportedAt))}</p>${rejected}${referralNote}${updateItems ? `<h4>${escapeText(localized("Progress history", "పురోగతి వివరాలు"))}</h4><ul class="track-updates">${updateItems}</ul>` : ""}</article>`;
}
async function lookupComplaint(event) {
  event.preventDefault();
  trackedPhotoUrls.forEach(url => URL.revokeObjectURL(url));
  trackedPhotoUrls = [];
  trackedComplaint = null;
  const trackingCode = String(new FormData(event.currentTarget).get("trackingCode") || "").trim().toUpperCase();
  if (!currentResidentEmail()) return setStatus("complaintTrackResult", localized("Sign in with the Gmail account used for this complaint first.", "ఈ ఫిర్యాదుకు ఉపయోగించిన Gmail ఖాతాతో ముందుగా సైన్ ఇన్ చేయండి."), true);
  if (!/^AJJ-[A-Z0-9]{20}$/.test(trackingCode)) return setStatus("complaintTrackResult", localized("Enter a valid complaint ID (AJJ- followed by 20 characters).", "సరైన ఫిర్యాదు ID నమోదు చేయండి (AJJ- తర్వాత 20 అక్షరాలు)."), true);
  const complaintId = trackingCode.slice(4).toLowerCase();
  if (localDemoMode) {
    const complaint = localDemoComplaints.get(complaintId);
    if (!complaint || complaint.ownerEmail !== currentResidentEmail()) {
      return setStatus("complaintTrackResult", localized("Demo complaint not found in this page session.", "ఈ పేజీ సెషన్‌లో డెమో ఫిర్యాదు కనబడలేదు."), true);
    }
    trackedComplaint = { id: complaintId, data: complaint, updates: [] };
    renderTrackedComplaint();
    return;
  }
  setStatus("complaintTrackResult", localized("Checking complaint status…", "ఫిర్యాదు స్థితిని చూస్తున్నాం…"));
  try {
    const complaintRef = doc(db, "complaints", complaintId);
    const complaintSnap = await getDoc(complaintRef);
    if (!complaintSnap.exists()) throw new Error("not-found");
    const updatesSnap = await getDocs(query(collection(db, "complaints", complaintId, "updates"), orderBy("createdAt", "desc")));
    const updates = await Promise.all(updatesSnap.docs.map(async updateDoc => {
      const update = updateDoc.data();
      if (update.photoPath) {
        try {
          if (update.photoPath.startsWith("complaint-private-updates/")) {
            const bytes = await getBytes(storageRef(storage, update.photoPath), IMAGE_MAX);
            update.photoUrl = URL.createObjectURL(new Blob([bytes], { type: update.photoMime || "image/jpeg" }));
            trackedPhotoUrls.push(update.photoUrl);
          } else update.photoUrl = await getDownloadURL(storageRef(storage, update.photoPath));
        }
        catch (err) { console.warn("Complaint progress photo unavailable", err); }
      }
      return update;
    }));
    trackedComplaint = {
      id: complaintId,
      data: complaintSnap.data(),
      updates
    };
    renderTrackedComplaint();
  } catch (err) {
    console.error("Complaint status lookup failed", err);
    trackedComplaint = null;
    setStatus("complaintTrackResult", localized("Complaint not found or access denied. Check the ID and sign in with the Gmail account used to report it.", "ఫిర్యాదు కనబడలేదు లేదా అనుమతి లేదు. ID సరిచూసి నివేదించడానికి ఉపయోగించిన Gmail ఖాతాతో సైన్ ఇన్ చేయండి."), true);
  }
}

async function loadPublicPosts() {
  if (!db) {
    ["newsGrid","eventsGrid","developmentGrid","educationGrid","galleryGrid"].forEach(id => $(id).innerHTML = empty("Connect Firebase to display live village updates."));
    return;
  }
  try {
    const q = query(collection(db, "posts"), where("status", "==", "published"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    const posts = snap.docs.map(d => ({id:d.id,...d.data()}));
    const groups = {
      news: posts.filter(p => ["news","announcement","history"].includes(p.category)),
      events: posts.filter(p => p.category === "event" && (!p.eventDate || p.eventDate >= localDateString())),
      development: posts.filter(p => p.category === "development"),
      education: posts.filter(p => p.category === "education")
    };
    groups.events.sort((a, b) => {
      if (!a.eventDate) return b.eventDate ? 1 : 0;
      if (!b.eventDate) return -1;
      return a.eventDate.localeCompare(b.eventDate);
    });
    $("newsGrid").innerHTML = groups.news.length ? groups.news.map(card).join("") : empty(language === "te" ? "ఇంకా వార్తలు లేవు." : "No approved village news yet.");
    $("eventsGrid").innerHTML = groups.events.length ? groups.events.map(card).join("") : empty(language === "te" ? "రాబోయే కార్యక్రమాలు ఇంకా లేవు." : "No upcoming events yet.");
    $("developmentGrid").innerHTML = groups.development.length ? groups.development.map(card).join("") : empty(language === "te" ? "అభివృద్ధి సమాచారం త్వరలో." : "No development updates yet.");
    $("educationGrid").innerHTML = groups.education.length ? groups.education.map(card).join("") : empty(language === "te" ? "విద్య లేదా ఉద్యోగ సమాచారం ఇంకా లేదు." : "No education or job updates yet.");
    await loadGallery();
  } catch (err) {
    console.error(err);
    ["newsGrid","eventsGrid","developmentGrid","educationGrid","galleryGrid"].forEach(id => $(id).innerHTML = empty("Could not load updates. Check Firebase setup, rules and indexes."));
  }
}
function localDateString() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}
async function loadGallery() {
  try {
    const q = query(collection(db, "gallery"), where("status", "==", "published"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    const items = snap.docs.map(d => ({id:d.id,...d.data()}));
    $("galleryGrid").innerHTML = items.length ? items.map(item => `
      <article class="gallery-card">${safeMediaMarkup(item.url, item.mediaType, item.title)}
        <div class="gallery-caption"><h3>${escapeText(item.title || "Village festival")}</h3><p>${escapeText(item.caption || "")} ${escapeText(dateText(item.createdAt))}</p></div>
      </article>`).join("") : empty(language === "te" ? "ఆమోదించిన ఫోటోలు, వీడియోలు త్వరలో ఇక్కడ కనిపిస్తాయి." : "Approved festival photos and videos will appear here.");
  } catch (err) { console.error(err); $("galleryGrid").innerHTML = empty("Gallery is not available yet. Check Firebase Storage and Firestore setup."); }
}
async function renderLeaderDirectory(leaders) {
  if (!leaders.length) {
    $("leaderDirectoryGrid").innerHTML = empty(localized(
      "No local leader profiles have been published yet.",
      "స్థానిక నాయకుల వివరాలు ఇంకా ప్రచురించబడలేదు."
    ));
    return;
  }
  const cards = await Promise.all(leaders.map(async leader => {
    const name = language === "te" && leader.nameTe ? leader.nameTe : leader.name;
    const role = language === "te" && leader.roleTe ? leader.roleTe : leader.role;
    const bio = language === "te" && leader.bioTe ? leader.bioTe : leader.bio;
    let photo = `<div class="leader-photo leader-photo-placeholder" aria-hidden="true">${escapeText((name || "A").trim().charAt(0))}</div>`;
    if (leader.photoPath) {
      try {
        const url = await getDownloadURL(storageRef(storage, leader.photoPath));
        photo = `<img class="leader-photo" loading="lazy" src="${escapeText(url)}" alt="${escapeText(name)}">`;
      } catch (err) {
        console.warn("Published leader photo unavailable", err);
      }
    }
    const contact = leader.showContact && leader.publicContact
      ? `<p class="leader-contact"><strong>${escapeText(localized("Public contact", "బహిరంగ సంప్రదింపు"))}:</strong> ${escapeText(leader.publicContact)}</p>`
      : "";
    return `<article class="leader-card">${photo}<div class="leader-card-content">
      <p class="eyebrow">${escapeText(role || "")}</p><h3>${escapeText(name || "")}</h3>
      ${bio ? `<p>${escapeText(bio)}</p>` : ""}${contact}
    </div></article>`;
  }));
  $("leaderDirectoryGrid").innerHTML = cards.join("");
}
async function loadPublicLeaders() {
  if (!db) {
    $("leaderDirectoryGrid").innerHTML = empty(localized(
      "Connect Firebase to display local leader profiles.",
      "స్థానిక నాయకుల వివరాల కోసం Firebaseను కనెక్ట్ చేయండి."
    ));
    return;
  }
  try {
    const q = query(collection(db, "leaders"), where("status", "==", "published"));
    const snap = await getDocs(q);
    const leaders = snap.docs.map(d => ({id:d.id,...d.data()}));
    leaders.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    await renderLeaderDirectory(leaders);
  } catch (err) {
    console.error("Could not load published leader profiles", err);
    $("leaderDirectoryGrid").innerHTML = empty(localized(
      "The leader directory is unavailable. Check Firebase setup and rules.",
      "నాయకుల వివరాలు అందుబాటులో లేవు. Firebase సెటప్ మరియు నియమాలను తనిఖీ చేయండి."
    ));
  }
}
function applyLanguage() {
  document.documentElement.lang = language;
  document.querySelectorAll("[data-en][data-te]").forEach(el => el.textContent = el.dataset[language]);
  $("languageToggle").textContent = language === "en" ? "తెలుగు" : "English";
  updateLocalDemoUi();
  loadPublicPosts();
  loadPublicLeaders();
  loadComplaintTransparency();
  setResidentVerificationState(currentUser, currentResidentEmail());
  renderTrackedComplaint();
  if (complaintCache.length) renderComplaintAdminList();
  if (communityRequestCache.length) renderCommunityRequestAdminList();
}
$("languageToggle").addEventListener("click", () => { language = language === "en" ? "te" : "en"; applyLanguage(); });
$("complaintTrackForm").addEventListener("submit", lookupComplaint);

function updateAnonymousNameRequirement(checkboxId, formId) {
  const anonymous = $(checkboxId).checked;
  const nameInput = $(`${formId}`).elements.namedItem("reporterName");
  nameInput.required = !anonymous;
}
["anonymousComplaint", "anonymousRequest"].forEach((id, index) => {
  const formId = index === 0 ? "complaintForm" : "communityRequestForm";
  $(id).addEventListener("change", () => updateAnonymousNameRequirement(id, formId));
  updateAnonymousNameRequirement(id, formId);
});

$("residentSignIn").addEventListener("click", async () => {
  if (localDemoMode) {
    localDemoEmail = "demo@gmail.com";
    setResidentVerificationState(null, localDemoEmail);
    return setStatus("residentAuthStatus", localized(
      "Local demo only: no Google sign-in or Firebase request was made.",
      "లోకల్ డెమో మాత్రమే: Google సైన్-ఇన్ లేదా Firebase అభ్యర్థన చేయలేదు."
    ));
  }
  if (!auth) return setStatus("residentAuthStatus", localized("Firebase Authentication is not configured yet.", "Firebase Authentication ఇంకా సెటప్ కాలేదు."), true);
  if ($("residentSignIn").disabled) return;
  $("residentSignIn").disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    setStatus("residentAuthStatus", localized("Opening Google sign-in…", "Google సైన్-ఇన్ తెరుస్తున్నాం…"));
    let credential;
    try {
      credential = await signInWithPopup(auth, provider);
    } catch (err) {
      if (!err || err.code !== "auth/popup-blocked") throw err;
      setStatus("residentAuthStatus", localized("Popup blocked. Redirecting to Google sign-in…", "పాప్‌అప్ నిలిపివేయబడింది. Google సైన్-ఇన్‌కు మళ్లిస్తున్నాం…"));
      await signInWithRedirect(auth, provider);
      return;
    }
    if (!isVerifiedGmail(credential.user)) {
      await signOut(auth);
      setStatus("residentAuthStatus", localized(
        "Use a verified Google account with an @gmail.com address.",
        "@gmail.com చిరునామా ఉన్న ధృవీకరించిన Google ఖాతాను ఉపయోగించండి."
      ), true);
      return;
    }
    verifiedResidentEmail = credential.user.email.toLowerCase();
    setResidentVerificationState(credential.user, verifiedResidentEmail);
    setStatus("residentAuthStatus", localized(
      "Gmail verified. You can now submit or track a complaint.",
      "Gmail ధృవీకరించబడింది. ఇప్పుడు ఫిర్యాదు పంపవచ్చు లేదా స్థితి తెలుసుకోవచ్చు."
    ));
  } catch (err) {
    console.error("Google resident sign-in failed", err);
    const message = err && err.code === "auth/operation-not-allowed"
      ? localized("Google sign-in is disabled. Enable the Google provider in Firebase Authentication.", "Google సైన్-ఇన్ నిలిపివేయబడింది. Firebase Authenticationలో Google providerను ప్రారంభించండి.")
      : err && err.code === "auth/unauthorized-domain"
        ? localized(`This site domain (${location.hostname}) is not authorized in Firebase Authentication.`, `ఈ సైట్ డొమైన్ (${location.hostname}) Firebase Authenticationలో అనుమతించబడలేదు.`)
        : localized(`Could not start Google sign-in (error: ${err && err.code ? err.code : "unknown"}). Check Firebase Authentication and authorized domains.`, `Google సైన్-ఇన్ ప్రారంభించలేకపోయాం (లోపం: ${err && err.code ? err.code : "unknown"}). Firebase Authentication మరియు అనుమతించిన డొమైన్‌లను తనిఖీ చేయండి.`);
    setStatus("residentAuthStatus", message, true);
  } finally {
    $("residentSignIn").disabled = false;
  }
});
$("residentSignOut").addEventListener("click", async () => {
  if (localDemoMode) {
    localDemoEmail = "";
    setResidentVerificationState(null, "");
    setStatus("residentAuthStatus", localized("Local demo account cleared.", "లోకల్ డెమో ఖాతా తొలగించబడింది."));
    return;
  }
  try { await signOut(auth); }
  catch (err) {
    console.error("Could not sign out resident", err);
    setStatus("residentAuthStatus", localized("Could not sign out. Please try again.", "సైన్ అవుట్ కాలేదు. మళ్లీ ప్రయత్నించండి."), true);
  }
});

function validateUpload(file, types, maxBytes, label) {
  if (!file || !file.size) return "";
  if (!types.includes(file.type)) return localized(`Choose a supported ${label} file.`, `మద్దతు ఉన్న ${label} ఫైల్‌ను ఎంచుకోండి.`);
  if (file.size > maxBytes) return localized(`${label} file exceeds the allowed size.`, `${label} ఫైల్ పరిమితి మించిపోయింది.`);
  return "";
}
function cleanFileName(file) {
  return file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90) || "village-upload";
}
function containsIndianMobileNumber(text) {
  return /(?:\+91[\s-]?)?[6-9](?:[\s-]?\d){9}/.test(text);
}
function requireVerifiedResident(statusId) {
  if (localDemoMode) {
    if (currentResidentEmail()) return true;
    setStatus(statusId, localized("Use the local demo Gmail button above first.", "ముందుగా పైన ఉన్న లోకల్ డెమో Gmail బటన్‌ను ఉపయోగించండి."), true);
    $("residentSignIn").focus();
    return false;
  }
  if (!db || !storage) {
    setStatus(statusId, localized("Firebase is not configured yet. Follow the setup instructions first.", "Firebase సెటప్ చేయలేదు. ముందుగా సూచనలను అనుసరించండి."), true);
    return false;
  }
  if (!currentResidentEmail()) {
    setStatus(statusId, localized("Sign in with Google using your @gmail.com account above before submitting.", "పంపే ముందు పైన మీ @gmail.com ఖాతాతో Googleలో సైన్ ఇన్ చేయండి."), true);
    $("residentSignIn").focus();
    return false;
  }
  return true;
}
function trackingCodeFor(id) { return `AJJ-${id.toUpperCase()}`; }
function createLocalDemoId() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, byte => alphabet[byte % alphabet.length]).join("");
}

$("complaintForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!requireVerifiedResident("complaintSubmitStatus")) return;
  const form = event.currentTarget;
  const values = new FormData(form);
  const anonymous = $("anonymousComplaint").checked;
  const reporterName = anonymous ? "" : String(values.get("reporterName") || "").trim();
  const title = String(values.get("title") || "").trim();
  const description = String(values.get("description") || "").trim();
  const location = String(values.get("location") || "").trim();
  const file = values.get("evidence");
  const uploadError = validateUpload(file, ALLOWED_TYPES, file && file.type.startsWith("video/") ? VIDEO_MAX : IMAGE_MAX, "evidence");
  if (uploadError) return setStatus("complaintSubmitStatus", uploadError, true);
  if (!title || !description || !location || (!anonymous && !reporterName)) {
    return setStatus("complaintSubmitStatus", localized("Complete all required fields.", "అవసరమైన అన్ని వివరాలను నమోదు చేయండి."), true);
  }
  if (localDemoMode) {
    if (file && file.size) {
      return setStatus("complaintSubmitStatus", localized("File uploads are disabled in local demo mode.", "లోకల్ డెమోలో ఫైల్ అప్‌లోడ్‌లు నిలిపివేయబడ్డాయి."), true);
    }
    const id = createLocalDemoId();
    localDemoComplaints.set(id, {
      category: String(values.get("category")),
      title,
      status: "submitted",
      reportedAt: new Date().toISOString(),
      ownerEmail: currentResidentEmail()
    });
    form.reset();
    updateAnonymousNameRequirement("anonymousComplaint", "complaintForm");
    const trackingCode = trackingCodeFor(id);
    $("complaintTrackForm").elements.namedItem("trackingCode").value = trackingCode;
    return setStatus("complaintSubmitStatus", localized(
      `Local demo only: nothing was sent to admins or Firebase. Track this temporary ID before reloading: ${trackingCode}.`,
      `లోకల్ డెమో మాత్రమే: నిర్వాహకులకు లేదా Firebaseకు ఏదీ పంపబడలేదు. రీలోడ్ చేయడానికి ముందు ఈ తాత్కాలిక IDతో స్థితి చూడండి: ${trackingCode}.`
    ));
  }
  const complaintRef = doc(collection(db, "complaints"));
  const evidencePath = file && file.size
    ? `complaint-evidence/${currentUser.uid}/${complaintRef.id}/${cleanFileName(file)}` : "";
  const evidenceType = file && file.size ? (file.type.startsWith("video/") ? "video" : "image") : "";
  try {
    if (evidencePath) await uploadBytes(storageRef(storage, evidencePath), file, { contentType: file.type });
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.set(complaintRef, {
      reporterName, anonymous, ownerEmail: currentResidentEmail(),
      category: String(values.get("category")), title, description, location,
      evidencePath, evidenceType, evidenceMime: file && file.size ? file.type : "",
      status: "submitted", reportedAt: now, createdAt: now, updatedAt: now
    });
    batch.set(doc(db, "userSubmissionLimits", currentUser.uid), { lastSubmittedAt: now });
    await batch.commit();
    form.reset();
    updateAnonymousNameRequirement("anonymousComplaint", "complaintForm");
    const trackingCode = trackingCodeFor(complaintRef.id);
    setStatus("complaintSubmitStatus", localized(
      `Complaint recorded for Ajjada website admin review. Save this private tracking ID: ${trackingCode}. It has not been filed with a government department.`,
      `అజ్జాడ వెబ్‌సైట్ నిర్వాహకుల పరిశీలన కోసం ఫిర్యాదు నమోదు అయింది. ఈ ప్రైవేట్ ట్రాకింగ్ ID భద్రపరచండి: ${trackingCode}. ఇది ప్రభుత్వ శాఖకు పంపబడలేదు.`
    ));
    $("complaintTrackForm").elements.namedItem("trackingCode").value = trackingCode;
    loadComplaintTransparency();
  } catch (err) {
    console.error("Complaint submission failed", err);
    if (evidencePath) {
      try { await deleteObject(storageRef(storage, evidencePath)); }
      catch (cleanupError) { console.warn("Could not remove failed complaint evidence upload", cleanupError); }
    }
    const code = err && err.code ? err.code : "unknown";
    const message = code === "permission-denied"
      ? localized(
        "Firebase denied this complaint (permission-denied). Verify the updated Firestore rules are deployed, the signed-in Gmail is eligible, and 60 seconds have passed since your last complaint or help request.",
        "Firebase ఈ ఫిర్యాదును తిరస్కరించింది (permission-denied). తాజా Firestore నియమాలు అమల్లో ఉన్నాయా, సైన్-ఇన్ Gmail అర్హత కలిగిందా, గత ఫిర్యాదు లేదా సహాయ అభ్యర్థన తర్వాత 60 సెకన్లు గడిచాయా తనిఖీ చేయండి."
      )
      : code === "storage/unauthorized"
        ? localized(
          "Firebase denied the evidence upload (storage/unauthorized). Verify the updated Storage rules are deployed and sign in with the eligible Gmail account.",
          "Firebase ఆధార ఫైల్ అప్‌లోడ్‌ను తిరస్కరించింది (storage/unauthorized). తాజా Storage నియమాలు అమల్లో ఉన్నాయా, అర్హమైన Gmail ఖాతాతో సైన్-ఇన్ చేశారా తనిఖీ చేయండి."
        )
        : localized(
          `Could not submit the complaint (Firebase error: ${code}). Check Google sign-in, Firebase rules and the one-minute submission limit.`,
          `ఫిర్యాదు పంపలేకపోయాం (Firebase లోపం: ${code}). Google సైన్-ఇన్, Firebase నియమాలు మరియు ఒక నిమిషం పరిమితిని తనిఖీ చేయండి.`
        );
    setStatus("complaintSubmitStatus", message, true);
  }
});

$("communityRequestForm").addEventListener("submit", async event => {
  event.preventDefault();
  if (!requireVerifiedResident("communityRequestStatus")) return;
  const form = event.currentTarget;
  const values = new FormData(form);
  const anonymous = $("anonymousRequest").checked;
  const reporterName = anonymous ? "" : String(values.get("reporterName") || "").trim();
  const title = String(values.get("title") || "").trim();
  const description = String(values.get("description") || "").trim();
  if (!title || !description || (!anonymous && !reporterName)) {
    return setStatus("communityRequestStatus", localized("Complete all required fields.", "అవసరమైన అన్ని వివరాలను నమోదు చేయండి."), true);
  }
  if (localDemoMode) {
    form.reset();
    updateAnonymousNameRequirement("anonymousRequest", "communityRequestForm");
    return setStatus("communityRequestStatus", localized(
      "Local demo only: your request was not saved or sent to admins.",
      "లోకల్ డెమో మాత్రమే: మీ అభ్యర్థన సేవ్ చేయబడలేదు లేదా నిర్వాహకులకు పంపబడలేదు."
    ));
  }
  try {
    const requestRef = doc(collection(db, "communityRequests"));
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.set(requestRef, {
      reporterName, anonymous, ownerEmail: currentResidentEmail(),
      kind: String(values.get("kind")), title, description,
      location: String(values.get("location") || "").trim(),
      status: "submitted", createdAt: now, updatedAt: now
    });
    batch.set(doc(db, "userSubmissionLimits", currentUser.uid), { lastSubmittedAt: now });
    await batch.commit();
    form.reset();
    updateAnonymousNameRequirement("anonymousRequest", "communityRequestForm");
    setStatus("communityRequestStatus", localized("Your private request was sent to Ajjada website administrators for review.", "మీ గోప్య అభ్యర్థన అజ్జాడ వెబ్‌సైట్ నిర్వాహకుల పరిశీలనకు పంపబడింది."));
  } catch (err) {
    console.error("Community request submission failed", err);
    setStatus("communityRequestStatus", localized("Could not send the request. Check Google sign-in, Firebase rules and the one-minute submission limit.", "అభ్యర్థన పంపలేకపోయాం. Google సైన్-ఇన్, Firebase నియమాలు మరియు ఒక నిమిషం పరిమితిని తనిఖీ చేయండి."), true);
  }
});

document.querySelectorAll("[data-request-kind]").forEach(button => button.addEventListener("click", () => {
  $("communityRequestForm").elements.namedItem("kind").value = button.dataset.requestKind;
  $("community-request-form-wrap").scrollIntoView({ behavior: "smooth", block: "start" });
  $("communityRequestForm").elements.namedItem("title").focus({ preventScroll: true });
}));

updateLocalDemoUi();

$("submissionForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!db || !storage) return setStatus("submitStatus", "Website setup is not finished yet. Configure Firebase first.", true);
  const form = new FormData(e.currentTarget);
  const file = form.get("mediaFile");
  let mediaPath = "", mediaType = "", mediaMime = "";
  if (file && file.size) {
    if (!ALLOWED_TYPES.includes(file.type)) return setStatus("submitStatus", "Choose a JPG, PNG, WEBP, GIF, MP4, WEBM or MOV file.", true);
    const isVideo = file.type.startsWith("video/");
    if (file.size > (isVideo ? VIDEO_MAX : IMAGE_MAX)) return setStatus("submitStatus", isVideo ? "Video must be 50 MB or smaller." : "Image must be 10 MB or smaller.", true);
    mediaType = isVideo ? "video" : "image";
    mediaMime = file.type;
  }
  const submissionRef = doc(collection(db, "submissions"));
  try {
    if (file && file.size) {
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-90) || "village-media";
      mediaPath = `pending-media/${submissionRef.id}/${cleanName}`;
      await uploadBytes(storageRef(storage, mediaPath), file, {contentType:file.type});
    }
    await setDoc(submissionRef, {
      senderName: String(form.get("senderName")).trim(),
      contact: String(form.get("contact") || "").trim(),
      category: String(form.get("category")),
      title: String(form.get("title")).trim(),
      body: String(form.get("body")).trim(),
      eventDate: String(form.get("eventDate") || ""),
      mediaPath, mediaType, mediaMime, status: "pending", createdAt: serverTimestamp()
    });
    e.currentTarget.reset();
    setStatus("submitStatus", language === "te" ? "ధన్యవాదాలు! మీ సమాచారం మరియు మీడియా ఆమోదం కోసం పంపబడ్డాయి." : "Thank you! Your update and media have been sent for admin approval.");
  } catch (err) {
    console.error(err);
    if (mediaPath) { try { await deleteObject(storageRef(storage, mediaPath)); } catch (_) {} }
    setStatus("submitStatus", "Could not send your update. Check Storage setup and try again.", true);
  }
});

function openAdmin() {
  $("adminModal").classList.remove("hidden");
  if ($("dashboardPanel").classList.contains("hidden")) $("loginPanel").classList.remove("hidden");
}
function closeAdmin() { $("adminModal").classList.add("hidden"); }
$("adminOpen").addEventListener("click", openAdmin);
$("adminClose").addEventListener("click", closeAdmin);
$("adminModal").addEventListener("click", e => { if (e.target === $("adminModal")) closeAdmin(); });

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (!auth) return setStatus("loginStatus", "Firebase setup is not complete.", true);
  const form = new FormData(e.currentTarget);
  try { await signInWithEmailAndPassword(auth, String(form.get("email")), String(form.get("password"))); setStatus("loginStatus", ""); }
  catch (err) {
    console.error("Administrator sign-in failed", err);
    const code = err && typeof err.code === "string" ? err.code : "auth/unknown";
    const messages = {
      "auth/too-many-requests": "Too many sign-in attempts. Wait a while before trying again.",
      "auth/network-request-failed": "Network error while signing in. Check your connection and try again.",
      "auth/operation-not-allowed": "Email/Password sign-in is disabled in Firebase Authentication.",
      "auth/invalid-email": "Enter a valid administrator email address.",
      "auth/user-disabled": "This administrator account is disabled in Firebase Authentication.",
      "auth/user-not-found": "No Email/Password account exists for this address. Create one in Firebase Authentication.",
      "auth/wrong-password": "The administrator password is incorrect. Use the password-reset button.",
      "auth/invalid-credential": "Email/password was not accepted. Use a Firebase Email/Password account; your Google password alone will not work."
    };
    const message = messages[code] || "Administrator sign-in failed. Check Firebase Authentication settings and account details.";
    setStatus("loginStatus", `${message} (${code})`, true);
  }
});
$("resetAdminPassword").addEventListener("click", async () => {
  if (!auth) return setStatus("loginStatus", "Firebase setup is not complete.", true);
  const email = $("loginForm").elements.namedItem("email").value.trim();
  if (!email) return setStatus("loginStatus", "Enter your administrator email first.", true);
  try {
    await sendPasswordResetEmail(auth, email);
    setStatus("loginStatus", "If this account can receive a reset email, Firebase will send instructions shortly.");
  } catch (err) {
    console.error("Administrator password reset failed", err);
    setStatus("loginStatus", "Could not send the reset email. Check the email address and Firebase Authentication settings.", true);
  }
});
$("logoutBtn").addEventListener("click", () => signOut(auth));

async function isAdmin(user) {
  if (!user || !db) return false;
  const snap = await getDoc(doc(db, "admins", user.uid));
  return snap.exists() && snap.data().enabled === true && snap.data().role === "admin";
}
async function renderPending(items) {
  if (!items.length) { $("pendingList").innerHTML = "<h3>Pending submissions (0)</h3>" + empty("There are no pending submissions."); return; }
  const cards = await Promise.all(items.map(async item => {
    let media = "";
    if (item.mediaPath) {
      try {
        const url = await getDownloadURL(storageRef(storage, item.mediaPath));
        media = `<div>${safeMediaMarkup(url, item.mediaType, item.title)}</div>`;
      } catch (err) { console.warn("Pending media preview unavailable", err); media = `<p class="muted">Media preview unavailable.</p>`; }
    }
    return `<article class="pending-item" data-id="${escapeText(item.id)}">
      <span class="tag">${escapeText((categoryNames[item.category]||categoryNames.news)[0])}</span>
      <h4>${escapeText(item.title)}</h4><p>${escapeText(item.body)}</p>${media}
      <div class="card-meta">From: ${escapeText(item.senderName)} · ${escapeText(item.contact || "No contact")} · ${escapeText(item.eventDate || "")}</div>
      <div class="pending-actions"><button class="btn btn-primary btn-small" data-action="approve">Approve & publish</button><button class="btn btn-danger btn-small" data-action="reject">Reject</button></div>
    </article>`;
  }));
  $("pendingList").innerHTML = `<h3>Pending submissions (${items.length})</h3>` + cards.join("");
  $("pendingList").querySelectorAll("button[data-action]").forEach(btn => btn.addEventListener("click", async () => {
    const itemEl = btn.closest("[data-id]"); const id = itemEl.dataset.id;
    const data = items.find(x => x.id === id);
    btn.disabled = true;
    try {
      if (btn.dataset.action === "approve") {
        let galleryId = "";
        if (data.mediaPath) {
          const sourceRef = storageRef(storage, data.mediaPath);
          const bytes = await getBytes(sourceRef, VIDEO_MAX + 1024);
          const ext = (data.mediaPath.split(".").pop() || "bin").toLowerCase();
          const publishedPath = `gallery/${id}.${ext}`;
          await uploadBytes(storageRef(storage, publishedPath), bytes, {contentType: data.mediaMime});
          const url = await getDownloadURL(storageRef(storage, publishedPath));
          const galleryDoc = await addDoc(collection(db, "gallery"), {
            title:data.title, caption:data.body, mediaType:data.mediaType, mediaMime:data.mediaMime, path:publishedPath,
            url, status:"published", createdAt:serverTimestamp(), sourceSubmissionId:id
          });
          galleryId = galleryDoc.id;
          await deleteObject(sourceRef);
        }
        await addDoc(collection(db, "posts"), {
          title:data.title, body:data.body, category:data.category, eventDate:data.eventDate || "",
          status:"published", createdAt:serverTimestamp(), sourceSubmissionId:id, galleryId
        });
      } else if (data.mediaPath) {
        try { await deleteObject(storageRef(storage, data.mediaPath)); } catch (_) {}
      }
      await updateDoc(doc(db, "submissions", id), {status:btn.dataset.action === "approve" ? "approved" : "rejected", reviewedAt:serverTimestamp(), reviewedBy:currentUser.uid});
      await refreshDashboard(); await loadPublicPosts();
    } catch (err) { console.error(err); btn.disabled = false; alert("Action failed. Check Firestore and Storage rules."); }
  }));
}
function initializeAdminFilters() {
  const categorySelect = $("complaintFilterCategory");
  if (categorySelect.options.length === 1) {
    Object.keys(complaintCategories).forEach(key => categorySelect.add(new Option(complaintCategories[key][0], key)));
  }
  const kindSelect = $("requestFilterKind");
  if (kindSelect.options.length === 1) {
    Object.keys(helpKinds).forEach(key => kindSelect.add(new Option(helpKinds[key][0], key)));
  }
}
function complaintStatusOptions(selected) {
  return Object.keys(complaintStatuses).map(status => `<option value="${status}"${status === selected ? " selected" : ""}>${escapeText(complaintStatuses[status][0])}</option>`).join("");
}
function filterComplaints(items) {
  const category = $("complaintFilterCategory").value;
  const selectedStatus = $("complaintFilterStatus").value;
  const from = $("complaintFilterFrom").value;
  const to = $("complaintFilterTo").value;
  return items.filter(item => {
    const date = dateInputValue(item.reportedAt);
    if (category && item.category !== category) return false;
    if (from && (!date || date < from)) return false;
    if (to && (!date || date > to)) return false;
    if (selectedStatus === "unresolved") return item.status !== "resolved" && item.status !== "rejected";
    if (selectedStatus === "resolved") return item.status === "resolved";
    return !selectedStatus || item.status === selectedStatus;
  });
}
async function renderComplaintAdminList() {
  initializeAdminFilters();
  const items = filterComplaints(complaintCache);
  if (!items.length) {
    $("complaintsAdminList").innerHTML = empty("No complaints match these filters.");
    return;
  }
  const rendered = await Promise.all(items.map(async item => {
    let evidence = "";
    if (item.evidencePath) {
      try {
        const url = await getDownloadURL(storageRef(storage, item.evidencePath));
        evidence = `<div>${safeMediaMarkup(url, item.evidenceType, "Private complaint evidence")}</div>`;
      } catch (err) {
        console.warn("Complaint evidence preview unavailable", err);
        evidence = `<p class="muted">Evidence preview is unavailable.</p>`;
      }
    }
    const contactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.ownerEmail || "")
      ? `<a class="admin-contact" href="mailto:${escapeText(item.ownerEmail)}">${escapeText(item.ownerEmail)}</a>` : escapeText(item.ownerEmail || "");
    const rejectionReason = item.rejectionReason || "";
    return `<details class="complaint-admin-item" data-id="${escapeText(item.id)}">
      <summary><span class="tag">${escapeText(categoryText(item.category))}</span><h4>${escapeText(item.title)}</h4><span class="card-meta">${escapeText(statusText(item.status))} · ${escapeText(dateText(item.reportedAt))}</span></summary>
      <div class="admin-complaint-details">
        <p><strong>ID:</strong> AJJ-${escapeText(item.id.toUpperCase())} · <strong>From:</strong> ${item.anonymous ? "Anonymous" : escapeText(item.reporterName || "No name")}</p>
        <p><strong>Private Gmail:</strong> ${contactEmail} · <strong>Location:</strong> ${escapeText(item.location)}</p>
        <p>${escapeText(item.description)}</p>${evidence}
        <div class="admin-card-controls">
          <label>Status<select data-role="status">${complaintStatusOptions(item.status)}</select></label>
          <label>Rejection reason (required when rejecting)<input data-role="rejection-reason" maxlength="500" value="${escapeText(rejectionReason)}"></label>
          <label class="admin-wide">Progress update for the complainant<textarea data-role="progress-message" rows="3" maxlength="2000" placeholder="Do not include phone numbers, full home addresses, or sensitive details in public updates."></textarea></label>
          <label class="check-field admin-wide"><input type="checkbox" data-role="public-update"><span>Share this progress note publicly (no names, phone numbers, complaint ID or exact location).</span></label>
          <label class="check-field admin-wide"><input type="checkbox" data-role="privacy-confirm"><span>I checked that the public note/photo contains no personal names, phone numbers, home addresses, health details or identifying metadata.</span></label>
          <label class="admin-wide">Resolution photo (optional)<input data-role="resolution-photo" type="file" accept="image/jpeg,image/png,image/webp,image/gif"><small class="file-help">Public photos are visible to everyone. Remove location/EXIF metadata before sharing.</small></label>
          <button class="btn btn-primary btn-small" type="button" data-action="save-complaint">Save status and progress</button>
          <p class="admin-card-status" data-role="save-status" role="status"></p>
        </div>
      </div>
    </details>`;
  }));
  $("complaintsAdminList").innerHTML = `<div class="complaint-admin-list">${rendered.join("")}</div>`;
  $("complaintsAdminList").querySelectorAll('[data-action="save-complaint"]').forEach(button => {
    button.addEventListener("click", () => saveComplaintManagement(button));
  });
}
async function refreshComplaintManagement() {
  initializeAdminFilters();
  try {
    const complaintsSnap = await getDocs(query(collection(db, "complaints"), orderBy("reportedAt", "desc")));
    complaintCache = complaintsSnap.docs.map(item => ({ id: item.id, ...item.data() }));
    await renderComplaintAdminList();
  } catch (err) {
    console.error("Could not load complaints for admin", err);
    $("complaintsAdminList").innerHTML = empty("Could not load complaints. Check admin role and Firestore rules.");
  }
  try {
    const requestsSnap = await getDocs(query(collection(db, "communityRequests"), orderBy("createdAt", "desc")));
    communityRequestCache = requestsSnap.docs.map(item => ({ id: item.id, ...item.data() }));
    renderCommunityRequestAdminList();
  } catch (err) {
    console.error("Could not load private community requests", err);
    $("communityRequestsAdminList").innerHTML = empty("Could not load private requests. Check admin role and Firestore rules.");
  }
}
async function saveComplaintManagement(button) {
  const itemEl = button.closest("[data-id]");
  const item = complaintCache.find(complaint => complaint.id === itemEl.dataset.id);
  const status = itemEl.querySelector('[data-role="status"]').value;
  const reason = itemEl.querySelector('[data-role="rejection-reason"]').value.trim();
  const message = itemEl.querySelector('[data-role="progress-message"]').value.trim();
  const publish = itemEl.querySelector('[data-role="public-update"]').checked;
  const privacyConfirmed = itemEl.querySelector('[data-role="privacy-confirm"]').checked;
  const photo = itemEl.querySelector('[data-role="resolution-photo"]').files[0];
  const statusEl = itemEl.querySelector('[data-role="save-status"]');
  if (status === "rejected" && !reason) {
    statusEl.textContent = "A reason is required to reject a complaint.";
    statusEl.style.color = "#a23d32";
    return;
  }
  if (publish && !message) {
    statusEl.textContent = "Enter a public-safe progress note before sharing.";
    statusEl.style.color = "#a23d32";
    return;
  }
  if (publish && !privacyConfirmed) {
    statusEl.textContent = "Confirm the public note and image contain no private information.";
    statusEl.style.color = "#a23d32";
    return;
  }
  if (publish && containsIndianMobileNumber(message)) {
    statusEl.textContent = "Remove mobile numbers from public progress notes.";
    statusEl.style.color = "#a23d32";
    return;
  }
  if (photo) {
    const uploadError = validateUpload(photo, IMAGE_TYPES, IMAGE_MAX, "resolution photo");
    if (uploadError) { statusEl.textContent = uploadError; statusEl.style.color = "#a23d32"; return; }
  }
  button.disabled = true;
  statusEl.textContent = "Saving…";
  statusEl.style.color = "";
  let photoPath = "";
  const updateRef = doc(collection(db, "complaints", item.id, "updates"));
  try {
    if (photo) {
      photoPath = publish
        ? `complaint-public-updates/${updateRef.id}/${cleanFileName(photo)}`
        : `complaint-private-updates/${item.id}/${updateRef.id}/${cleanFileName(photo)}`;
      await uploadBytes(storageRef(storage, photoPath), photo, publish
        ? { contentType: photo.type, customMetadata: { visibility: "public" } }
        : { contentType: photo.type });
    }
    const updateMessage = message || `Status changed to ${complaintStatuses[status][0]}.`;
    const batch = writeBatch(db);
    const now = serverTimestamp();
    batch.update(doc(db, "complaints", item.id), {
      status,
      rejectionReason: status === "rejected" ? reason : "",
      updatedAt: now
    });
    batch.set(updateRef, {
      status, message: updateMessage, public: publish, photoPath,
      photoMime: photo ? photo.type : "",
      createdAt: now, createdBy: currentUser.uid
    });
    if (publish) {
      batch.set(doc(db, "publicComplaintUpdates", updateRef.id), {
        category: item.category, status, message,
        photoPath, createdAt: now
      });
    }
    await batch.commit();
    await refreshComplaintManagement();
    await loadComplaintTransparency();
    setStatus("complaintAdminStatus", "Complaint status and progress saved.");
  } catch (err) {
    console.error("Could not update complaint status", err);
    if (photoPath) {
      try { await deleteObject(storageRef(storage, photoPath)); }
      catch (cleanupError) { console.warn("Could not remove failed resolution photo", cleanupError); }
    }
    statusEl.textContent = "Could not save this update. Check Firestore and Storage rules.";
    statusEl.style.color = "#a23d32";
  } finally {
    button.disabled = false;
  }
}
function renderCommunityRequestAdminList() {
  initializeAdminFilters();
  const selectedKind = $("requestFilterKind").value;
  const selectedStatus = $("requestFilterStatus").value;
  const items = communityRequestCache.filter(item =>
    (!selectedKind || item.kind === selectedKind) && (!selectedStatus || item.status === selectedStatus)
  );
  if (!items.length) {
    $("communityRequestsAdminList").innerHTML = empty("No private requests match these filters.");
    return;
  }
  $("communityRequestsAdminList").innerHTML = `<div class="request-admin-list">${items.map(item => {
    const contactEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(item.ownerEmail || "")
      ? `<a class="admin-contact" href="mailto:${escapeText(item.ownerEmail)}">${escapeText(item.ownerEmail)}</a>` : escapeText(item.ownerEmail || "");
    return `<details class="request-admin-item" data-id="${escapeText(item.id)}">
      <summary><span class="tag">${escapeText(helpKinds[item.kind] ? helpKinds[item.kind][0] : "Community request")}</span><h4>${escapeText(item.title)}</h4><span class="card-meta">${escapeText(item.status)} · ${escapeText(dateText(item.createdAt))}</span></summary>
      <p><strong>From:</strong> ${item.anonymous ? "Anonymous" : escapeText(item.reporterName || "No name")} · <strong>Private Gmail:</strong> ${contactEmail}</p>
      <p><strong>Location:</strong> ${escapeText(item.location || "Not provided")}</p><p>${escapeText(item.description)}</p>
      <div class="admin-request-actions">
        <button class="btn btn-light" type="button" data-request-status="contacted">Mark contacted</button>
        <button class="btn btn-primary" type="button" data-request-status="in_progress">Mark in progress</button>
        <button class="btn btn-primary" type="button" data-request-status="completed">Mark completed</button>
        <button class="btn btn-danger" type="button" data-request-status="closed">Close request</button>
      </div>
    </details>`;
  }).join("")}</div>`;
  $("communityRequestsAdminList").querySelectorAll("[data-request-status]").forEach(button => button.addEventListener("click", async () => {
    const itemEl = button.closest("[data-id]");
    button.disabled = true;
    try {
      await updateDoc(doc(db, "communityRequests", itemEl.dataset.id), {
        status: button.dataset.requestStatus, updatedAt: serverTimestamp()
      });
      await refreshComplaintManagement();
    } catch (err) {
      console.error("Could not update community request", err);
      alert("Could not update request. Check Firestore rules.");
      button.disabled = false;
    }
  }));
}
async function refreshLeaderAdminList() {
  if (!db || !currentUser) return;
  try {
    if (!(await isAdmin(currentUser))) {
      $("leaderAdminList").innerHTML = empty("Admin access required.");
      return;
    }
    const snap = await getDocs(query(collection(db, "leaders"), orderBy("name")));
    leaderCache = snap.docs.map(d => ({id:d.id,...d.data()}));
    if (!leaderCache.length) {
      $("leaderAdminList").innerHTML = empty("No leader profiles yet. Add the first profile above.");
      return;
    }
    const items = await Promise.all(leaderCache.map(async leader => {
      let photo = `<div class="leader-admin-photo leader-photo-placeholder" aria-hidden="true">${escapeText((leader.name || "A").trim().charAt(0))}</div>`;
      if (leader.photoPath) {
        try {
          const url = await getDownloadURL(storageRef(storage, leader.photoPath));
          photo = `<img class="leader-admin-photo" loading="lazy" src="${escapeText(url)}" alt="">`;
        } catch (err) {
          console.warn("Leader photo preview unavailable", err);
        }
      }
      const visibility = leader.status === "published" ? "Published" : "Hidden draft";
      const nextAction = leader.status === "published" ? "Hide from directory" : "Publish";
      return `<article class="leader-admin-item" data-id="${escapeText(leader.id)}">
        ${photo}<div class="leader-admin-info"><h4>${escapeText(leader.name || "")}</h4>
        <p>${escapeText(leader.role || "")} · ${escapeText(visibility)}</p>
        ${leader.showContact && leader.publicContact ? `<p>${escapeText(leader.publicContact)}</p>` : ""}</div>
        <div class="leader-admin-actions"><button class="btn btn-light btn-small" type="button" data-leader-action="edit">Edit</button>
        <button class="btn btn-light btn-small" type="button" data-leader-action="toggle">${escapeText(nextAction)}</button></div>
      </article>`;
    }));
    $("leaderAdminList").innerHTML = `<div class="leader-admin-list">${items.join("")}</div>`;
  } catch (err) {
    console.error("Could not load leader profiles for admin", err);
    $("leaderAdminList").innerHTML = empty("Could not load leader profiles. Check Firestore rules.");
  }
}
async function refreshDashboard() {
  if (!currentUser || !db) return;
  const allowed = await isAdmin(currentUser);
  if (!allowed) {
    $("dashboardPanel").classList.add("hidden"); $("loginPanel").classList.remove("hidden");
    setStatus("loginStatus", `Signed in, but this account has no admin role. In Firestore, create admins/${currentUser.uid} with enabled (Boolean) = true and role (String) = admin, then sign out and back in.`, true);
    if (!currentResidentEmail()) await signOut(auth);
    return;
  }
  $("loginPanel").classList.add("hidden"); $("dashboardPanel").classList.remove("hidden");
  try {
    const q = query(collection(db, "submissions"), where("status", "==", "pending"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    await renderPending(snap.docs.map(d => ({id:d.id,...d.data()})));
  } catch (err) { console.error(err); $("pendingList").innerHTML = empty("Could not load submissions. Check Firestore rules."); }
  await refreshComplaintManagement();
  await refreshLeaderAdminList();
}
$("leaderFormReset").addEventListener("click", () => {
  $("leaderForm").reset();
  $("leaderForm").elements.namedItem("leaderId").value = "";
  setStatus("leaderAdminStatus", "");
});
$("leaderAdminList").addEventListener("click", async e => {
  const button = e.target.closest("button[data-leader-action]");
  if (!button) return;
  const item = button.closest("[data-id]");
  if (!item) return;
  const leader = leaderCache.find(profile => profile.id === item.dataset.id);
  if (!leader) return;
  if (button.dataset.leaderAction === "edit") {
    const form = $("leaderForm");
    ["leaderId", "name", "nameTe", "role", "roleTe", "bio", "bioTe", "publicContact", "status"].forEach(name => {
      form.elements.namedItem(name).value = leader[name] || "";
    });
    form.elements.namedItem("showContact").checked = leader.showContact === true;
    setStatus("leaderAdminStatus", `Editing ${leader.name}.`);
    form.scrollIntoView({behavior:"smooth", block:"start"});
    return;
  }
  button.disabled = true;
  try {
    if (!(await isAdmin(currentUser))) throw new Error("Administrator access is required.");
    const status = leader.status === "published" ? "draft" : "published";
    await updateDoc(doc(db, "leaders", leader.id), {status, updatedAt:serverTimestamp()});
    await refreshLeaderAdminList();
    await loadPublicLeaders();
    setStatus("leaderAdminStatus", status === "published" ? "Leader profile published." : "Leader profile hidden from the public directory.");
  } catch (err) {
    console.error("Could not change leader profile visibility", err);
    setStatus("leaderAdminStatus", "Could not update profile visibility. Check admin access and Firestore rules.", true);
    button.disabled = false;
  }
});
$("leaderForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!currentUser) return setStatus("leaderAdminStatus", "Admin access required.", true);
  if (!db || !storage) return setStatus("leaderAdminStatus", "Firebase Firestore and Storage must be configured first.", true);
  const values = new FormData(form);
  const photoFile = values.get("photoFile");
  const uploadError = validateUpload(photoFile, IMAGE_TYPES, IMAGE_MAX, "leader photo");
  if (uploadError) return setStatus("leaderAdminStatus", uploadError, true);
  const name = String(values.get("name") || "").trim();
  const role = String(values.get("role") || "").trim();
  if (!name || !role) return setStatus("leaderAdminStatus", "Enter the leader’s name and role.", true);
  const button = form.querySelector('button[type="submit"]');
  const leaderId = String(values.get("leaderId") || "");
  const existing = leaderCache.find(profile => profile.id === leaderId);
  const leaderRef = leaderId ? doc(db, "leaders", leaderId) : doc(collection(db, "leaders"));
  let uploadedPath = "";
  button.disabled = true;
  try {
    if (!(await isAdmin(currentUser))) throw new Error("Administrator access is required.");
    let photoPath = existing ? existing.photoPath || "" : "";
    let photoMime = existing ? existing.photoMime || "" : "";
    if (photoFile && photoFile.size) {
      const extension = {
        "image/jpeg":"jpg", "image/png":"png", "image/webp":"webp", "image/gif":"gif"
      }[photoFile.type];
      uploadedPath = `leader-photos/${leaderRef.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
      await uploadBytes(storageRef(storage, uploadedPath), photoFile, {contentType:photoFile.type});
      photoPath = uploadedPath;
      photoMime = photoFile.type;
    }
    const profile = {
      name,
      nameTe: String(values.get("nameTe") || "").trim(),
      role,
      roleTe: String(values.get("roleTe") || "").trim(),
      bio: String(values.get("bio") || "").trim(),
      bioTe: String(values.get("bioTe") || "").trim(),
      publicContact: form.elements.namedItem("showContact").checked
        ? String(values.get("publicContact") || "").trim() : "",
      showContact: form.elements.namedItem("showContact").checked,
      photoPath,
      photoMime,
      status: String(values.get("status")) === "published" ? "published" : "draft",
      updatedAt: serverTimestamp()
    };
    if (existing) {
      await updateDoc(leaderRef, profile);
    } else {
      await setDoc(leaderRef, {...profile, createdAt:serverTimestamp()});
    }
    if (uploadedPath && existing && existing.photoPath && existing.photoPath !== uploadedPath) {
      try { await deleteObject(storageRef(storage, existing.photoPath)); }
      catch (cleanupError) { console.warn("Could not remove the replaced leader photo", cleanupError); }
    }
    form.reset();
    form.elements.namedItem("leaderId").value = "";
    await refreshLeaderAdminList();
    await loadPublicLeaders();
    setStatus("leaderAdminStatus", profile.status === "published"
      ? "Leader profile saved and published."
      : "Leader profile saved as a hidden draft.");
  } catch (err) {
    console.error("Could not save leader profile", err);
    if (uploadedPath) {
      try { await deleteObject(storageRef(storage, uploadedPath)); }
      catch (cleanupError) { console.warn("Could not remove failed leader photo upload", cleanupError); }
    }
    setStatus("leaderAdminStatus", "Could not save profile. Check admin access, Firestore rules and Storage setup.", true);
  } finally {
    button.disabled = false;
  }
});
$("adminPostForm").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!currentUser) return setStatus("adminPostStatus", "Admin access required.", true);
  if (!db || !storage) return setStatus("adminPostStatus", "Firebase Firestore and Storage must be configured before publishing.", true);
  const f = new FormData(form);
  const file = f.get("mediaFile");
  const uploadError = validateUpload(file, ALLOWED_TYPES, file && file.type.startsWith("video/") ? VIDEO_MAX : IMAGE_MAX, "media");
  if (uploadError) return setStatus("adminPostStatus", uploadError, true);
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  let mediaPath = "";
  try {
    if (!(await isAdmin(currentUser))) return setStatus("adminPostStatus", "Admin access required.", true);
    const category = String(f.get("category"));
    const title = String(f.get("title")).trim();
    const body = String(f.get("body")).trim();
    const eventDate = String(f.get("eventDate") || "");
    const postRef = doc(collection(db, "posts"));
    const batch = writeBatch(db);
    const createdAt = serverTimestamp();
    let galleryRef = null;

    if (file && file.size) {
      const extension = {
        "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
        "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov"
      }[file.type];
      galleryRef = doc(collection(db, "gallery"));
      mediaPath = `gallery/${galleryRef.id}.${extension}`;
      await uploadBytes(storageRef(storage, mediaPath), file, { contentType: file.type });
      const url = await getDownloadURL(storageRef(storage, mediaPath));
      batch.set(galleryRef, {
        title, caption: body, mediaType: file.type.startsWith("video/") ? "video" : "image",
        mediaMime: file.type, path: mediaPath, url, status: "published",
        createdAt, sourcePostId: postRef.id, createdBy: currentUser.uid
      });
    }

    batch.set(postRef, {
      category, title, body, eventDate, galleryId: galleryRef ? galleryRef.id : "",
      status: "published", createdAt, createdBy: currentUser.uid
    });
    await batch.commit();
    form.reset();
    setStatus("adminPostStatus", file && file.size
      ? "Update published and media added to the village gallery."
      : "Update published.");
    await loadPublicPosts();
  } catch (err) {
    console.error("Could not publish administrator update", err);
    if (mediaPath) {
      try { await deleteObject(storageRef(storage, mediaPath)); }
      catch (cleanupError) { console.warn("Could not remove failed admin media upload", cleanupError); }
    }
    setStatus("adminPostStatus", "Could not publish. Check admin access, Firebase rules and Storage setup.", true);
  } finally {
    button.disabled = false;
  }
});

if (configReady) {
  try {
    const { appCheckSiteKey, ...appOptions } = firebaseConfig;
    app = initializeApp(appOptions);
    if (appCheckSiteKey && appCheckSiteKey !== "PASTE_YOUR_RECAPTCHA_V3_SITE_KEY") {
      initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true
      });
    } else console.warn("Firebase App Check is not configured. Configure a reCAPTCHA v3 site key before public launch.");
    db = getFirestore(app); auth = getAuth(app); storage = getStorage(app);
    getRedirectResult(auth).then(async result => {
      if (!result) return;
      if (!isVerifiedGmail(result.user)) {
        await signOut(auth);
        setStatus("residentAuthStatus", localized(
          "Use a verified Google account with an @gmail.com address.",
          "@gmail.com చిరునామా ఉన్న ధృవీకరించిన Google ఖాతాను ఉపయోగించండి."
        ), true);
        return;
      }
      verifiedResidentEmail = result.user.email.toLowerCase();
      setResidentVerificationState(result.user, verifiedResidentEmail);
      setStatus("residentAuthStatus", localized(
        "Gmail verified. You can now submit or track a complaint.",
        "Gmail ధృవీకరించబడింది. ఇప్పుడు ఫిర్యాదు పంపవచ్చు లేదా స్థితి తెలుసుకోవచ్చు."
      ));
    }).catch(err => {
      console.error("Google redirect sign-in failed", err);
      const code = err && err.code ? err.code : "unknown";
      const message = code === "auth/unauthorized-domain"
        ? localized(`This site domain (${location.hostname}) is not authorized in Firebase Authentication.`, `ఈ సైట్ డొమైన్ (${location.hostname}) Firebase Authenticationలో అనుమతించబడలేదు.`)
        : localized(`Google sign-in failed (error: ${code}). Check Firebase Authentication and authorized domains.`, `Google సైన్-ఇన్ విఫలమైంది (లోపం: ${code}). Firebase Authentication మరియు అనుమతించిన డొమైన్‌లను తనిఖీ చేయండి.`);
      setStatus("residentAuthStatus", message, true);
    });
    onAuthStateChanged(auth, async user => {
      currentUser = user;
      verifiedResidentEmail = isVerifiedGmail(user) ? user.email.toLowerCase() : "";
      if (auth.currentUser !== user) return;
      setResidentVerificationState(user, verifiedResidentEmail);
      if (user) {
        try {
          if (await isAdmin(user)) await refreshDashboard();
          else if (verifiedResidentEmail) {
            $("dashboardPanel").classList.add("hidden");
            $("loginPanel").classList.add("hidden");
          } else await refreshDashboard();
        } catch (err) {
          console.error("Could not check administrator access", err);
          $("dashboardPanel").classList.add("hidden");
          $("loginPanel").classList.remove("hidden");
          setStatus("loginStatus", "Could not verify admin access. Check Firebase configuration and rules.", true);
        }
      } else {
        verifiedResidentEmail = "";
        trackedPhotoUrls.forEach(url => URL.revokeObjectURL(url));
        trackedPhotoUrls = [];
        trackedComplaint = null;
        $("complaintTrackForm").reset();
        $("complaintTrackResult").textContent = "";
        $("dashboardPanel").classList.add("hidden");
        $("loginPanel").classList.remove("hidden");
      }
    });
  } catch (err) { console.error("Firebase initialization failed", err); }
}
["complaintFilterCategory", "complaintFilterStatus", "complaintFilterFrom", "complaintFilterTo"].forEach(id =>
  $(id).addEventListener("change", renderComplaintAdminList)
);
["requestFilterKind", "requestFilterStatus"].forEach(id =>
  $(id).addEventListener("change", renderCommunityRequestAdminList)
);
loadPublicPosts();
loadPublicLeaders();
loadComplaintTransparency();
