// ====== BALI FILE SHARE CONFIG ======
const SUPABASE_URL = "https://votxqpfqrjwlvyudhaov.supabase.co";
const SUPABASE_KEY = "sb_publishable_q91Vk_QYAmH_JUe2AsD6kg_iZEGlX0s"; // public publishable key only
const FUNCTION_URL = `${SUPABASE_URL}/functions/v1/bali-fileshare`;
const NAMES = ["Mitch", "Hudson", "Cooper", "Toby", "Pete", "Kaz", "Shaun", "Jaz"];
// The shared passcode is checked by the server-side Edge Function. No Supabase Auth is used.
// ====================================

const PAGE = 40;
const $ = id => document.getElementById(id);
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
});
const store = {
  get: k => { try { return localStorage.getItem(k) } catch { return null } },
  set: (k, v) => { try { localStorage.setItem(k, v) } catch {} },
  del: k => { try { localStorage.removeItem(k) } catch {} }
};
let accessToken = store.get("shelf-access-token");
let user = store.get("shelf-name"), folder = null, offset = 0, current = 0, items = [], busy = false;
let viewerItems = [], viewerQueueCache = null, viewerQueueLoading = null, viewerQueueLoadedAt = 0;
let siteSessionId = store.get("shelf-visit-id"), presenceStarted = false, presencePage = "Home";
let adminToken = store.get("shelf-admin-token");

async function api(action, payload = {}, includeToken = true) {
  const headers = { "Content-Type": "application/json", "apikey": SUPABASE_KEY };
  if (includeToken && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetch(FUNCTION_URL, {
    method: "POST", headers, cache: "no-store",
    body: JSON.stringify({ action, ...payload })
  });
  let result;
  try { result = await response.json() } catch { throw new Error("The server returned an unreadable response.") }
  if (!response.ok) throw new Error(result.error || `Request failed (${response.status})`);
  return result;
}

function show(screen) { ["gate","who","app"].forEach(s => $(s).hidden = s !== screen) }

function updatePresence(enter = false) {
  if (!NAMES.includes(user) || !accessToken) return;
  if (!siteSessionId) {
    siteSessionId = crypto.randomUUID();
    store.set("shelf-visit-id", siteSessionId);
    enter = true;
  }
  const action = enter && !presenceStarted ? "presence-enter" : "presence-heartbeat";
  presenceStarted = true;
  api(action, { user, sessionId: siteSessionId, page: presencePage }).catch(() => {});
}

function route() {
  if (!NAMES.includes(user)) return show("who");
  $("hello").textContent = "Hi, " + user;
  show("app");
  $("driveAdmin").hidden = user !== "Mitch";
  updatePresence(!presenceStarted);
  openFolder(null);
  if (user === "Mitch") loadDriveStatus();
  const params = new URLSearchParams(location.search);
  if (params.has("driveConnected")) {
    $("driveMessage").textContent = `Google Drive ${params.get("driveConnected") === "drive1" ? "account 1" : "account 2"} connected successfully.`;
    history.replaceState(null, "", location.pathname);
    if (user === "Mitch") loadDriveStatus();
  } else if (params.has("driveError")) {
    $("driveMessage").textContent = "Google Drive connection failed: " + params.get("driveError");
    history.replaceState(null, "", location.pathname);
  }
}

async function restoreSession() {
  if (!accessToken) return show("gate");
  try { await api("session"); route() }
  catch { accessToken = null; store.del("shelf-access-token"); show("gate") }
}
restoreSession();

$("gateForm").onsubmit = async e => {
  e.preventDefault();
  const passcode = $("code").value;
  $("gateErr").textContent = "Checking…";
  try {
    const result = await api("login", { passcode }, false);
    accessToken = result.token;
    store.set("shelf-access-token", accessToken);
    $("gateErr").textContent = ""; $("code").value = "";
    route();
  } catch (error) {
    $("gateErr").textContent = error.message === "Wrong passcode" ? "Wrong passcode. Try again." : "Couldn’t connect: " + error.message;
  }
};


$("toggleCode").onclick = () => {
  const reveal = $("code").type === "password";
  $("code").type = reveal ? "text" : "password";
  $("toggleCode").textContent = reveal ? "Hide" : "Show";
  $("toggleCode").setAttribute("aria-pressed", String(reveal));
  $("code").focus();
};

NAMES.forEach(n => {
  const b = document.createElement("button");
  const dot = document.createElement("i");
  dot.textContent = n[0]; dot.setAttribute("aria-hidden", "true");
  dot.style.setProperty("--c", ["#ffc445","#ff8f7c","#6fd3c4","#b9dc6a"][NAMES.indexOf(n) % 4]);
  b.append(dot, n);
  b.onclick = () => {
    user = n;
    siteSessionId = crypto.randomUUID();
    presenceStarted = false;
    store.set("shelf-name", n);
    store.set("shelf-visit-id", siteSessionId);
    route();
  };
  $("names").append(b);
});

$("switch").onclick = () => {
  if (user && siteSessionId && accessToken) api("presence-leave", { user, sessionId: siteSessionId }).catch(() => {});
  presenceStarted = false; siteSessionId = null; adminToken = null;
  store.del("shelf-visit-id"); store.del("shelf-admin-token");
  user = null; store.del("shelf-name"); show("who");
};
$("lock").onclick = () => {
  // Lock the shared passcode session but remember this device's selected person.
  if (user && siteSessionId && accessToken) api("presence-leave", { user, sessionId: siteSessionId }).catch(() => {});
  presenceStarted = false;
  accessToken = null;
  store.del("shelf-access-token");
  show("gate");
};
document.querySelectorAll("[data-open]").forEach(b => b.onclick = () => openFolder(b.dataset.open));
document.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => openFolder(b.dataset.tab || null));
$("more").onclick = () => load();


function formatAdminBytes(value) {
  const bytes = Number(value || 0);
  if (bytes < 1024) return bytes + " B";
  const units = ["KB","MB","GB","TB"];
  let n = bytes / 1024, i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return n.toFixed(n >= 100 ? 0 : 1) + " " + units[i];
}
function adminDate(value) {
  if (!value) return "Never";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown" : date.toLocaleString([], { dateStyle:"medium", timeStyle:"short" });
}
function addAdminRow(container, title, detail, tag) {
  const row = document.createElement("div"); row.className = "admin-row";
  const left = document.createElement("div");
  const strong = document.createElement("strong"); strong.textContent = title;
  left.append(strong);
  if (detail) { const small = document.createElement("small"); small.textContent = detail; left.append(small); }
  row.append(left);
  if (tag) { const badge = document.createElement("span"); badge.className = "admin-pill"; badge.textContent = tag; row.append(badge); }
  container.append(row);
}
function adminEmpty(container, message) {
  const node = document.createElement("div"); node.className = "admin-empty"; node.textContent = message; container.append(node);
}
async function refreshAdminDashboard() {
  if (user !== "Mitch" || !adminToken || !accessToken) return;
  const button = $("adminRefresh");
  if (button) button.disabled = true;
  try {
    const data = await api("admin-dashboard", { user:"Mitch", adminToken });
    const stats = data.stats || {}, storage = data.storage || {};
    $("statOnline").textContent = stats.onlineNow ?? 0;
    $("statVisits").textContent = stats.totalVisits ?? 0;
    $("statPeople").textContent = stats.peopleWhoJoined ?? 0;
    $("statUploads").textContent = stats.totalUploads ?? 0;
    $("storageTotal").textContent = formatAdminBytes(storage.totalBytes);
    $("photosStorage").textContent = formatAdminBytes(storage.photosBytes) + " · " + (storage.photoCount || 0) + " files";
    $("videosStorage").textContent = formatAdminBytes(storage.videosBytes) + " · " + (storage.videoCount || 0) + " files";
    $("driveStorage").textContent = formatAdminBytes(storage.googleDriveBytes);
    $("supabaseStorage").textContent = formatAdminBytes(storage.supabaseBytes);
    $("adminUpdated").textContent = "Updated " + new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
    const drive = $("adminDriveAccounts"); drive.replaceChildren();
    (data.driveAccounts || []).forEach(a => addAdminRow(drive, a.slot === "drive1" ? "Drive account 1" : "Drive account 2",
      a.email + " · connected " + adminDate(a.connected_at) + " · last used " + adminDate(a.last_used_at), "Connected"));
    if (!(data.driveAccounts || []).length) adminEmpty(drive, "No Google Drive accounts connected yet.");
    const online = $("adminOnline"); online.replaceChildren();
    (data.online || []).forEach(person => addAdminRow(online, person.name,
      person.current_page + " · active " + adminDate(person.last_seen_at), "Online"));
    if (!(data.online || []).length) adminEmpty(online, "Nobody is currently active.");
    const people = $("adminPeople"); people.replaceChildren();
    (data.people || []).forEach(person => addAdminRow(people, person.name,
      person.visits + " visit" + (person.visits === 1 ? "" : "s") + " · last joined " + adminDate(person.lastVisit),
      person.visits ? "Joined" : "Not joined"));
    const visits = $("adminVisits"); visits.replaceChildren();
    (data.recentVisits || []).forEach(v => addAdminRow(visits, v.name, adminDate(v.entered_at), "Visit"));
    if (!(data.recentVisits || []).length) adminEmpty(visits, "No one has joined yet.");
    const uploads = $("adminUploads"); uploads.replaceChildren();
    (data.recentUploads || []).forEach(file => addAdminRow(uploads, file.name,
      (file.bucket === "photos" ? "Photo" : "Video") + " · " + file.uploader + " · " + formatAdminBytes(file.size_bytes) + " · " + adminDate(file.created_at),
      file.provider === "google_drive" ? "Drive" : "Supabase"));
    if (!(data.recentUploads || []).length) adminEmpty(uploads, "No media has been uploaded yet.");
    $("adminGate").hidden = true; $("adminView").hidden = false;
  } catch (error) {
    if (/admin access expired/i.test(error.message)) {
      adminToken = null; store.del("shelf-admin-token"); $("adminView").hidden = true; $("adminGate").hidden = false;
    }
    $("adminErr").textContent = error.message;
  } finally {
    if (button) button.disabled = false;
  }
}

async function loadDriveStatus() {
  if (user !== "Mitch" || !accessToken) return;
  try {
    const result = await api("drive-status");
    const accounts = result.accounts || [];
    for (const slot of ["drive1", "drive2"]) {
      const account = accounts.find(a => a.slot === slot);
      $(slot + "State").textContent = account ? account.email : "Not connected";
      $(slot === "drive1" ? "connectDrive1" : "connectDrive2").textContent = account ? "Reconnect" : "Connect";
    }
    if (!result.configured) {
      $("driveMessage").textContent = "The site controls are ready, but Google OAuth Client ID and Client Secret still need to be added to Supabase Edge Function Secrets.";
      $("connectDrive1").disabled = true;
      $("connectDrive2").disabled = true;
    } else {
      $("connectDrive1").disabled = false;
      $("connectDrive2").disabled = false;
      $("driveMessage").textContent = accounts.length === 2
        ? "Both Drive accounts are connected. New photos and videos will use the connected Drive accounts."
        : `${accounts.length} of 2 Drive accounts connected. Connect both accounts to spread new uploads across them.`;
    }
  } catch (error) {
    $("driveMessage").textContent = "Could not check Drive connections: " + error.message;
  }
}

async function connectDrive(slot) {
  const button = $(slot === "drive1" ? "connectDrive1" : "connectDrive2");
  button.disabled = true;
  $("driveMessage").textContent = "Opening Google sign-in…";
  try {
    const result = await api("drive-connect-url", { slot, user });
    location.assign(result.url);
  } catch (error) {
    $("driveMessage").textContent = error.message;
    button.disabled = false;
  }
}
$("adminToggle").onclick = () => {
  const panel = $("adminPanel");
  panel.hidden = !panel.hidden;
  if (!panel.hidden) {
    if (adminToken) refreshAdminDashboard();
    else { $("adminGate").hidden = false; $("adminView").hidden = true; $("adminCode").focus(); }
  }
};
$("adminLoginForm").onsubmit = async e => {
  e.preventDefault();
  $("adminErr").textContent = "Checking admin passcode…";
  $("adminLoginButton").disabled = true;
  try {
    const result = await api("admin-login", { user:"Mitch", passcode:$("adminCode").value });
    adminToken = result.adminToken;
    store.set("shelf-admin-token", adminToken);
    $("adminCode").value = "";
    $("adminErr").textContent = "";
    await refreshAdminDashboard();
  } catch (error) { $("adminErr").textContent = error.message; }
  finally { $("adminLoginButton").disabled = false; }
};
$("adminRefresh").onclick = refreshAdminDashboard;
$("adminLock").onclick = () => {
  adminToken = null; store.del("shelf-admin-token");
  $("adminView").hidden = true; $("adminGate").hidden = false; $("adminCode").value = "";
  $("adminErr").textContent = "Admin panel locked.";
};
setInterval(() => {
  updatePresence(false);
  if (user === "Mitch" && adminToken && !$("adminPanel").hidden) refreshAdminDashboard();
}, 30000);

$("connectDrive1").onclick = () => connectDrive("drive1");
$("connectDrive2").onclick = () => connectDrive("drive2");
