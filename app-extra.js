function openFolder(name) {
  folder = name;
  presencePage = name === "photos" ? "Photos" : name === "videos" ? "Videos" : "Home";
  updatePresence(false);
  $("home").hidden = !!name; $("folder").hidden = !name;
  document.querySelectorAll("[data-tab]").forEach(b => b.dataset.tab === (name || "") ? b.setAttribute("aria-current","page") : b.removeAttribute("aria-current"));
  window.scrollTo(0, 0);
  if (!name) { loadId++; return counts() }
  $("title").textContent = name === "photos" ? "Photos" : "Videos";
  $("upText").textContent = "Add " + name;
  $("file").accept = name === "photos" ? "image/*" : "video/*";
  refresh();
}

async function counts() {
  try {
    const result = await api("counts");
    for (const b of ["photos","videos"]) {
      const count = result.counts[b] || 0;
      $("count-" + b).textContent = `${count} ${count === 1 ? b.slice(0, -1) : b}`;
    }
  } catch (error) { status("Couldn’t load album counts: " + error.message) }
}

function refresh() { items = []; viewerQueueCache = null; viewerQueueLoadedAt = 0; offset = 0; $("grid").replaceChildren(); $("more").hidden = true; load() }

function status(text, spinning) {
  $("status").replaceChildren();
  if (spinning) $("status").append(Object.assign(document.createElement("span"), { className: "spin" }));
  $("status").append(text);
}

let loadId = 0;
async function load() {
  const id = ++loadId, bucket = folder, from = offset;
  $("more").disabled = true;
  if (!busy) status("Loading…", true);
  try {
    const result = await api("list", { bucket, from, limit: PAGE });
    if (id !== loadId || bucket !== folder) return;
    $("more").disabled = false;
    const rows = result.rows || [];
    rows.forEach(row => $("grid").append(card(row, row.signedUrl)));
    offset = from + rows.length;
    $("more").hidden = rows.length < PAGE;
    if (!busy) status(offset ? "" : `No ${bucket} yet. Tap “Add ${bucket}” to share the first one.`);
  } catch (error) {
    if (id !== loadId) return;
    $("more").disabled = false;
    status("Couldn’t load files: " + error.message);
  }
}

function card(row, url) {
  const el = document.createElement("article"); el.className = "item";
  const thumb = document.createElement("button");
  thumb.className = "thumb" + (row.bucket === "videos" ? " play" : "");
  thumb.setAttribute("aria-label", "Open " + row.name);
  const media = document.createElement(row.bucket === "photos" ? "img" : "video");
  if (row.bucket === "photos") { media.loading = "lazy"; media.alt = ""; media.src = url }
  else { media.preload = "metadata"; media.muted = true; media.playsInline = true; media.src = url + "#t=0.1" }
  media.onerror = () => thumb.textContent = "No preview";
  thumb.append(media);
  const index = items.push({ row, url }) - 1;
  thumb.onclick = () => { openViewer(index); $("viewer").showModal() };
  const meta = document.createElement("div"); meta.className = "meta";
  const who = document.createElement("strong"); who.textContent = "Uploaded by " + row.uploader;
  const when = document.createElement("small"); when.textContent = new Date(row.created_at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
  const dl = document.createElement("button"); dl.textContent = "Download"; dl.onclick = () => download(row);
  meta.append(who, when, dl);
  const del = document.createElement("button");
  del.textContent = row.bucket === "photos" ? "Delete photo" : "Delete video";
  del.className = "danger";
  del.onclick = event => { event.stopPropagation(); deleteMedia(row, del); };
  meta.append(del);
  el.append(thumb, meta);
  return el;
}

function updateViewerControls() {
  const entry = viewerItems[current];
  if (!entry) return;
  const total = viewerItems.length;
  const kind = entry.row.bucket === "photos" ? "Photo" : "Video";
  $("viewerCounter").textContent = total > 1 ? kind + " · " + (current + 1) + " / " + total : kind;
  $("prev").disabled = current <= 0;
  $("next").disabled = current >= total - 1;
  $("deleteMedia").hidden = false;
  $("deleteMedia").textContent = entry.row.bucket === "photos" ? "Delete photo" : "Delete video";
}

function renderViewerMedia() {
  const entry = viewerItems[current];
  if (!entry) return;
  const row = entry.row;
  $("caption").textContent = row.name + " · Uploaded by " + row.uploader + " · " +
    new Date(row.created_at).toLocaleDateString([], { dateStyle: "medium" });
  const media = document.createElement(row.bucket === "photos" ? "img" : "video");
  media.src = entry.url;
  if (row.bucket === "videos") {
    media.controls = true;
    media.autoplay = true;
    media.playsInline = true;
    media.preload = "metadata";
  } else {
    media.alt = row.name;
    media.decoding = "async";
  }
  media.onerror = () => $("stage").textContent = "This browser can’t show this format. Download it to view it.";
  $("stage").replaceChildren(media);
  updateViewerControls();
}

function applyViewerQueue(queue) {
  const activePath = viewerItems[current] && viewerItems[current].row.path;
  if (!activePath) return;
  const nextIndex = queue.findIndex(entry => entry.row.path === activePath);
  if (nextIndex < 0) return;
  viewerItems = queue;
  current = nextIndex;
  updateViewerControls();
}

async function loadCombinedViewerQueue() {
  if (viewerQueueCache && Date.now() - viewerQueueLoadedAt < 30 * 60 * 1000) {
    applyViewerQueue(viewerQueueCache);
    return;
  }
  if (viewerQueueLoading) {
    await viewerQueueLoading;
    return;
  }
  viewerQueueLoading = (async () => {
    const buckets = ["photos", "videos"];
    const collections = await Promise.all(buckets.map(async bucket => {
      const collected = [];
      let from = 0;
      while (from < 10000) {
        const result = await api("list", { bucket, from, limit: PAGE });
        const rows = result.rows || [];
        collected.push(...rows.map(row => ({ row, url: row.signedUrl })));
        from += rows.length;
        if (rows.length < PAGE) break;
      }
      return collected;
    }));
    const combined = collections.flat().sort((a, b) =>
      new Date(b.row.created_at).getTime() - new Date(a.row.created_at).getTime()
    );
    viewerQueueCache = combined;
    viewerQueueLoadedAt = Date.now();
    if ($("viewer").open) applyViewerQueue(combined);
  })();
  try {
    await viewerQueueLoading;
  } catch (error) {
    console.warn("Could not load the combined Photos and Videos viewer queue:", error);
  } finally {
    viewerQueueLoading = null;
  }
}

function openViewer(i) {
  viewerItems = items.slice();
  current = i;
  renderViewerMedia();
  loadCombinedViewerQueue();
}

function step(direction) {
  if (current + direction < 0 || current + direction >= viewerItems.length) return;
  current += direction;
  renderViewerMedia();
}
$("prev").onclick = () => step(-1);
$("next").onclick = () => step(1);

function syncFullscreenButton() {
  const active = document.fullscreenElement === $("viewer") || $("viewer").classList.contains("viewer-fullscreen");
  $("fullscreen").textContent = active ? "⛶ Exit fullscreen" : "⛶ Fullscreen";
  $("fullscreen").setAttribute("aria-label", active ? "Exit fullscreen" : "Enter fullscreen");
}

async function toggleViewerFullscreen() {
  const viewer = $("viewer");
  try {
    if (document.fullscreenElement === viewer) { await document.exitFullscreen(); return; }
    if (viewer.classList.contains("viewer-fullscreen")) {
      viewer.classList.remove("viewer-fullscreen");
      syncFullscreenButton();
      return;
    }
    if (viewer.requestFullscreen) await viewer.requestFullscreen();
    else viewer.classList.add("viewer-fullscreen");
  } catch {
    viewer.classList.add("viewer-fullscreen");
  }
  syncFullscreenButton();
}

$("fullscreen").onclick = toggleViewerFullscreen;
document.addEventListener("fullscreenchange", syncFullscreenButton);
$("viewer").onkeydown = e => {
  if (e.target.tagName === "VIDEO" || e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
  if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
};
$("close").onclick = () => $("viewer").close();
$("viewer").onclose = async () => {
  $("stage").replaceChildren();
  $("viewer").classList.remove("viewer-fullscreen");
  if (document.fullscreenElement === $("viewer")) { try { await document.exitFullscreen(); } catch {} }
  syncFullscreenButton();
};
$("dl").onclick = () => { if (viewerItems[current]) download(viewerItems[current].row); };
$("deleteMedia").onclick = () => { if (viewerItems[current]) deleteMedia(viewerItems[current].row, $("deleteMedia")); };

async function deleteMedia(row, button) {
  if (row.bucket !== "photos" && row.bucket !== "videos") return;
  const label = row.bucket === "photos" ? "photo" : "video";
  const album = row.bucket === "photos" ? "Photos" : "Videos";
  const confirmed = confirm(`Permanently delete this ${label}, “${row.name}”, from the shared ${album} album? Everyone will lose access to it.`);
  if (!confirmed) return;
  if (button) button.disabled = true;
  try {
    await api("delete", { bucket: row.bucket, path: row.path });
    viewerQueueCache = null; viewerQueueLoadedAt = 0;
    if ($("viewer").open && viewerItems[current]?.row.path === row.path) $("viewer").close();
    status((label === "photo" ? "Photo" : "Video") + " deleted.");
    refresh();
    await counts();
  } catch (error) {
    if (button) button.disabled = false;
    alert("Couldn’t delete file: " + error.message);
  }
}

async function download(row) {
  try {
    const result = await api("download", { bucket: row.bucket, path: row.path, name: row.name });
    const a = document.createElement("a"); a.href = result.signedUrl; a.download = row.name;
    document.body.append(a); a.click(); a.remove();
  } catch (error) { alert("Download failed: " + error.message) }
}

async function sendDriveUploadChunk(ticket, chunk, contentRange) {
  let response;
  try {
    response = await fetch(FUNCTION_URL, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${accessToken}`,
        "Content-Type": "application/octet-stream",
        "Content-Range": contentRange,
        "x-drive-upload-ticket": ticket
      },
      cache: "no-store",
      body: chunk
    });
  } catch (networkError) {
    throw new TypeError("The connection to the upload service was interrupted.");
  }
  let result;
  try { result = await response.json(); }
  catch { throw new Error("The upload service returned an unreadable response."); }
  if (!response.ok) throw new Error(result.error || `Upload request failed (${response.status}).`);
  return result;
}

async function uploadGoogleDriveFile(ticket, file, onProgress) {
  const chunkSize = 8 * 1024 * 1024; // Google resumable uploads use chunks divisible by 256 KB.
  let start = 0, noProgressAttempts = 0;
  while (start < file.size) {
    const end = Math.min(start + chunkSize, file.size);
    let result;
    try {
      result = await sendDriveUploadChunk(ticket, file.slice(start, end), `bytes ${start}-${end - 1}/${file.size}`);
    } catch (networkError) {
      if (!(networkError instanceof TypeError)) throw networkError;
      // Query the upload session through our server; the browser never contacts Google directly.
      let check;
      try { check = await sendDriveUploadChunk(ticket, new Blob([]), `bytes */${file.size}`); }
      catch { throw new Error("Connection interrupted while uploading. Check your connection and re-select the file to retry."); }
      if (check.complete && check.file?.id) return check.file;
      const next = Number(check.nextStart ?? 0);
      if (!Number.isFinite(next) || next < 0 || next > file.size) throw new Error("Google Drive returned an invalid upload position.");
      if (next <= start) {
        noProgressAttempts++;
        if (noProgressAttempts > 2) throw new Error("The upload connection is not making progress. Please retry the file.");
      } else {
        noProgressAttempts = 0;
        start = next;
        onProgress(Math.min(99, Math.round((start / file.size) * 100)));
      }
      continue;
    }
    if (result.complete && result.file?.id) {
      onProgress(100);
      return result.file;
    }
    const next = Number(result.nextStart ?? end);
    if (!Number.isFinite(next) || next < 0 || next > file.size) throw new Error("Google Drive returned an invalid upload position.");
    if (next <= start) {
      noProgressAttempts++;
      if (noProgressAttempts > 2) throw new Error("Google Drive did not confirm receipt of the upload chunk. Please retry.");
    } else {
      noProgressAttempts = 0;
      start = next;
      onProgress(Math.min(99, Math.round((start / file.size) * 100)));
    }
  }
  throw new Error("Google Drive did not confirm the completed upload.");
}

$("file").onchange = async () => {
  const files = [...$("file").files], bucket = folder, uploader = user, failed = [];
  if (!files.length) return;
  busy = true;
  $("upLabel").classList.add("off");
  $("file").disabled = true;
  const kind = bucket === "photos" ? "image/" : "video/";
  let cursor = 0, completed = 0;
  const activeUploads = new Map();

  const paintUploadStatus = () => {
    const active = [...activeUploads.values()]
      .map(item => item.name + " (" + item.percent + "%)")
      .join(" · ");
    status(completed + "/" + files.length + " complete" + (active ? " · " + active : ""), true);
  };

  const uploadOne = async (f, i) => {
    if (f.type && !f.type.startsWith(kind)) {
      failed.push(f.name + " (wrong file type)");
      completed++;
      paintUploadStatus();
      return;
    }

    const type = f.type || kind + "octet-stream";
    let path = null, driveAccount = null;
    activeUploads.set(i, { name: f.name, percent: 0 });
    paintUploadStatus();

    try {
      const prepared = await api("prepare-upload", { bucket, name: f.name, contentType: type, size: f.size });
      path = prepared.path;

      if (prepared.provider === "google_drive") {
        driveAccount = prepared.driveAccount;
        const uploaded = await uploadGoogleDriveFile(prepared.uploadTicket, f, percent => {
          activeUploads.set(i, { name: f.name, percent });
          paintUploadStatus();
        });
        if (!uploaded || !uploaded.id) throw new Error("Google Drive did not return the uploaded file ID.");
        try {
          await api("save", {
            bucket, path, name: f.name, uploader, provider: "google_drive",
            driveAccount, driveFileId: uploaded.id, mimeType: type, size: f.size
          });
        } catch (error) {
          await api("remove", { bucket, path, provider: "google_drive", driveAccount, driveFileId: uploaded.id }).catch(() => {});
          throw error;
        }
      } else {
        const up = await db.storage.from(bucket).uploadToSignedUrl(path, prepared.token, f, { contentType: type });
        if (up.error) throw up.error;
        try {
          await api("save", { bucket, path, name: f.name, uploader, provider: "supabase", mimeType: type, size: f.size });
        } catch (error) {
          await api("remove", { bucket, path }).catch(() => {});
          throw error;
        }
      }
    } catch (error) {
      failed.push(f.name + " (" + error.message + ")");
    } finally {
      completed++;
      activeUploads.delete(i);
      paintUploadStatus();
    }
  };

  const worker = async () => {
    while (true) {
      const i = cursor++;
      if (i >= files.length) return;
      await uploadOne(files[i], i);
    }
  };

  status("Starting " + files.length + (files.length === 1 ? " upload…" : " uploads…"), true);
  await Promise.all(Array.from({ length: Math.min(2, files.length) }, () => worker()));

  busy = false;
  $("upLabel").classList.remove("off");
  $("file").disabled = false;
  $("file").value = "";
  if (folder === bucket) refresh();
  if (failed.length) alert("These didn’t upload:\n" + failed.join("\n"));
};
