/* ════════════════════════════════════════════════════
   StudyShelf — script.js
   All file/folder data is stored in Netlify Blobs
   via the serverless function at /.netlify/functions/files
   Files are permanent and visible to everyone with the link.
════════════════════════════════════════════════════ */

const API = '/.netlify/functions/files';

/* ══════════════════════════════════════
   STATE
══════════════════════════════════════ */
let folders       = [];
let files         = [];
let selectedFiles = [];
let currentFolder = null;
let folderStack   = [];
let renamingId    = null;
let totalFailed   = 0;

/* ══════════════════════════════════════
   INIT
══════════════════════════════════════ */
(async function init() {
  await loadAll();
})();

/* ══════════════════════════════════════
   LOAD ALL DATA FROM NETLIFY BLOBS
══════════════════════════════════════ */
async function loadAll() {
  setLoading(true);
  try {
    const res  = await fetch(`${API}?action=list`);
    const data = await res.json();
    folders = (data.folders || []).sort((a,b) => new Date(a.date) - new Date(b.date));
    files   = (data.files   || []).sort((a,b) => new Date(b.date) - new Date(a.date));
    buildFolderSelect();
    updateStats();
    renderBreadcrumb();
    renderView();
  } catch (err) {
    console.error(err);
    showStatus('Could not connect to cloud storage. Make sure you deployed to Netlify.', 'error');
    setLoading(false);
  }
}

function setLoading(on) {
  if (on) {
    document.getElementById('repository').innerHTML =
      `<li class="repo-loading"><div class="spinner"></div><span>Loading from cloud…</span></li>`;
  }
}

/* ══════════════════════════════════════
   FOLDER SELECT
══════════════════════════════════════ */
function buildFolderSelect() {
  const sel = document.getElementById('folderSelect');
  sel.innerHTML = `<option value="">📁 Root (no folder)</option>` +
    folders.map(f => `<option value="${f.id}">📁 ${escHtml(f.name)}</option>`).join('');
  if (currentFolder) sel.value = currentFolder;
}

/* ══════════════════════════════════════
   NEW FOLDER MODAL
══════════════════════════════════════ */
function openFolderModal() {
  document.getElementById('folderNameInput').value = '';
  document.getElementById('folderModal').classList.add('open');
  setTimeout(() => document.getElementById('folderNameInput').focus(), 80);
}
function closeFolderModal() {
  document.getElementById('folderModal').classList.remove('open');
}
async function confirmNewFolder() {
  const name = document.getElementById('folderNameInput').value.trim();
  if (!name) { showToast('Please enter a folder name', 'error'); return; }

  closeFolderModal();
  showToast('Creating folder…', 'info');

  try {
    const res = await fetch(`${API}?action=createFolder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const folder = await res.json();
    folders.push(folder);
    folders.sort((a,b) => new Date(a.date) - new Date(b.date));
    buildFolderSelect();
    updateStats();
    renderView();
    showToast(`Folder "${name}" created`, 'success');
  } catch (err) {
    showToast('Could not create folder', 'error');
  }
}

/* ══════════════════════════════════════
   RENAME FOLDER MODAL
══════════════════════════════════════ */
function openRenameModal(id, e) {
  e.stopPropagation();
  renamingId = id;
  const f = folders.find(x => x.id === id);
  document.getElementById('renameInput').value = f ? f.name : '';
  document.getElementById('renameModal').classList.add('open');
  setTimeout(() => document.getElementById('renameInput').focus(), 80);
}
function closeRenameModal() {
  document.getElementById('renameModal').classList.remove('open');
  renamingId = null;
}
async function confirmRename() {
  const name = document.getElementById('renameInput').value.trim();
  if (!name) { showToast('Enter a folder name', 'error'); return; }
  closeRenameModal();

  try {
    const res = await fetch(`${API}?action=renameFolder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: renamingId, name })
    });
    if (res.ok) {
      const f = folders.find(x => x.id === renamingId);
      if (f) f.name = name;
      buildFolderSelect();
      renderBreadcrumb();
      renderView();
      showToast(`Renamed to "${name}"`, 'success');
    }
  } catch (err) {
    showToast('Could not rename folder', 'error');
  }
}

/* ══════════════════════════════════════
   FOLDER NAVIGATION
══════════════════════════════════════ */
function openFolder(id) {
  folderStack.push(currentFolder);
  currentFolder = id;
  buildFolderSelect();
  renderBreadcrumb();
  renderView();
}
function goHome() {
  currentFolder = null; folderStack = [];
  buildFolderSelect(); renderBreadcrumb(); renderView();
}
function goToStack(idx) {
  currentFolder = folderStack[idx];
  folderStack   = folderStack.slice(0, idx);
  buildFolderSelect(); renderBreadcrumb(); renderView();
}
function renderBreadcrumb() {
  const bc = document.getElementById('breadcrumb');
  let html = `<button onclick="goHome()">🏠 Root</button>`;
  folderStack.forEach((fid, i) => {
    const f = fid ? folders.find(x => x.id === fid) : null;
    if (f) html += `<span class="sep">›</span><button onclick="goToStack(${i})">${escHtml(f.name)}</button>`;
  });
  if (currentFolder) {
    const cur = folders.find(f => f.id === currentFolder);
    if (cur) html += `<span class="sep">›</span><span class="cur">${escHtml(cur.name)}</span>`;
  }
  bc.innerHTML = html;
}

/* ══════════════════════════════════════
   DELETE FOLDER
══════════════════════════════════════ */
async function deleteFolder(id, e) {
  e.stopPropagation();
  const f = folders.find(x => x.id === id);
  if (!f || !confirm(`Delete folder "${f.name}" and all files inside?`)) return;

  try {
    await fetch(`${API}?action=deleteFolder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    folders = folders.filter(x => x.id !== id);
    files   = files.filter(x => x.folderId !== id);
    buildFolderSelect(); updateStats(); renderView();
    showToast(`Folder "${f.name}" deleted`, 'info');
  } catch (err) {
    showToast('Could not delete folder', 'error');
  }
}

/* ══════════════════════════════════════
   RENDER VIEW
══════════════════════════════════════ */
function renderView() {
  const ul = document.getElementById('repository');
  const viewFolders = currentFolder ? [] : folders;
  const viewFiles   = files.filter(f =>
    currentFolder ? f.folderId === currentFolder : !f.folderId || f.folderId === ''
  );

  if (viewFolders.length === 0 && viewFiles.length === 0) {
    ul.innerHTML = `
      <div class="repo-empty">
        <div class="repo-empty-icon">${currentFolder ? '📂' : '🗂'}</div>
        <h3>${currentFolder ? 'Folder is empty' : 'Repository empty'}</h3>
        <p>${currentFolder ? 'Upload PDFs into this folder using the left panel.' : 'Create a folder or upload PDFs to get started.'}</p>
      </div>`;
    document.getElementById('heroCount').textContent = files.length;
    return;
  }

  ul.innerHTML = '';

  /* render folders */
  for (const folder of viewFolders) {
    const count = files.filter(f => f.folderId === folder.id).length;
    const li = document.createElement('li');
    li.className = 'folder-item';
    li.onclick   = () => openFolder(folder.id);
    li.innerHTML = `
      <div class="folder-icon-wrap">📁</div>
      <div class="folder-info">
        <div class="folder-name">${escHtml(folder.name)}</div>
        <div class="folder-meta">${count} file${count !== 1 ? 's' : ''} · ${fmtDate(folder.date)}</div>
      </div>
      <div class="folder-actions">
        <button class="btn-icon" title="Rename" onclick="openRenameModal('${folder.id}',event)">✏️</button>
        <button class="btn-icon" title="Delete"  onclick="deleteFolder('${folder.id}',event)">🗑</button>
      </div>`;
    ul.appendChild(li);
  }

  /* render files */
  for (let i = 0; i < viewFiles.length; i++) {
    const file = viewFiles[i];
    const li = document.createElement('li');
    li.className  = 'repo-item';
    li.dataset.id = file.id;
    li.innerHTML  = `
      <div class="repo-index">${String(i+1).padStart(2,'0')}</div>
      <div class="repo-icon">📄</div>
      <div class="repo-info">
        <div class="repo-name" title="${escHtml(file.name)}">${escHtml(file.name)}</div>
        <div class="repo-meta">
          <span>${fmtSize(file.size)}</span>
          <span class="dot">·</span>
          <span>${fmtDate(file.date)}</span>
        </div>
      </div>
      <div class="repo-actions">
        <a class="btn-download" href="${escHtml(file.url)}" download="${escHtml(file.name)}" target="_blank">⬇ Download</a>
        <button class="btn-icon" onclick="removeFile('${file.id}')" title="Delete">🗑</button>
      </div>`;
    ul.appendChild(li);
  }

  document.getElementById('heroCount').textContent = files.length;
}

/* ══════════════════════════════════════
   DRAG & DROP
══════════════════════════════════════ */
function onDragOver(e) { e.preventDefault(); document.getElementById('dropZone').classList.add('drag-over'); }
function onDragLeave()  { document.getElementById('dropZone').classList.remove('drag-over'); }
function onDrop(e) { e.preventDefault(); onDragLeave(); if (e.dataTransfer.files.length) previewFiles(e.dataTransfer.files); }

/* ══════════════════════════════════════
   PREVIEW
══════════════════════════════════════ */
function previewFiles(fileList) {
  selectedFiles = Array.from(fileList);
  const preview = document.getElementById('filePreview');
  if (!selectedFiles.length) { preview.classList.remove('show'); return; }
  document.getElementById('filePreviewList').innerHTML = selectedFiles.map(f => {
    const ok = f.type === 'application/pdf';
    return `<div class="file-preview-item ${ok ? 'ok' : 'bad'}">${ok ? '✓' : '✗'} ${escHtml(f.name)}${ok ? '' : ' <em>(not PDF)</em>'}</div>`;
  }).join('');
  preview.classList.add('show');
  clearStatus();
}

/* ══════════════════════════════════════
   INGEST / UPLOAD TO NETLIFY BLOBS
══════════════════════════════════════ */
async function ingestFiles() {
  if (!selectedFiles.length) { showStatus('Select at least one PDF file first.', 'info'); return; }

  const btn      = document.getElementById('uploadBtn');
  const pw       = document.getElementById('progressWrap');
  const pb       = document.getElementById('progressBar');
  const pl       = document.getElementById('progressLabel');
  const folderId = document.getElementById('folderSelect').value || null;

  btn.disabled = true;
  pw.classList.add('show');

  let successCount = 0;
  let failCount    = 0;

  /* for loop — inspect every file */
  for (let i = 0; i < selectedFiles.length; i++) {
    const file = selectedFiles[i];
    pb.style.width = ((i / selectedFiles.length) * 80 + 5) + '%';
    pl.textContent = `Uploading "${file.name}"… (${i+1}/${selectedFiles.length})`;

    /* skip non-PDFs */
    if (file.type !== 'application/pdf') { failCount++; continue; }

    try {
      /* convert file to base64 to send to serverless function */
      const base64 = await toBase64(file);

      const res = await fetch(`${API}?action=upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name:     file.name,
          size:     file.size,
          folderId: folderId,
          base64
        })
      });

      if (!res.ok) throw new Error('Upload failed');
      const saved = await res.json();
      files.unshift(saved);
      successCount++;
    } catch (err) {
      console.error(err);
      failCount++;
    }
  }

  pb.style.width = '100%';
  pl.textContent = 'Done!';
  totalFailed   += failCount;

  clearStatus();
  if (successCount > 0 && failCount === 0) {
    showStatus(`✓ Success: ${successCount} file${successCount > 1 ? 's' : ''} uploaded to cloud.`, 'success');
  } else if (successCount > 0 && failCount > 0) {
    showStatus(`✓ Success: ${successCount} uploaded, ${failCount} failed (not PDF).`, 'success');
  } else {
    showStatus(`✗ Failed: ${failCount} file${failCount > 1 ? 's' : ''} rejected — PDFs only.`, 'error');
  }

  updateStats();
  renderView();

  if (successCount > 0) showToast(`${successCount} PDF${successCount > 1 ? 's' : ''} uploaded to cloud!`, 'success');
  else showToast('No valid PDFs found', 'error');

  selectedFiles = [];
  document.getElementById('filePreview').classList.remove('show');
  document.getElementById('fileInput').value = '';
  btn.disabled = false;
  setTimeout(() => { pw.classList.remove('show'); pb.style.width = '0%'; }, 1400);
}

/* ══════════════════════════════════════
   DELETE FILE
══════════════════════════════════════ */
async function removeFile(id) {
  const file = files.find(f => f.id === id);
  if (!file || !confirm(`Delete "${file.name}"?`)) return;

  try {
    await fetch(`${API}?action=deleteFile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });
    files = files.filter(f => f.id !== id);
    updateStats(); renderView();
    showToast('File deleted', 'info');
  } catch (err) {
    showToast('Could not delete file', 'error');
  }
}

/* ══════════════════════════════════════
   STATS
══════════════════════════════════════ */
function updateStats() {
  const bytes = files.reduce((a, f) => a + (f.size||0), 0);
  document.getElementById('statTotal').textContent   = files.length;
  document.getElementById('statFolders').textContent = folders.length;
  document.getElementById('statSize').textContent    = fmtSize(bytes);
  document.getElementById('statFailed').textContent  = totalFailed;
  document.getElementById('heroCount').textContent   = files.length;
}

/* ══════════════════════════════════════
   STATUS & TOAST
══════════════════════════════════════ */
function showStatus(msg, type='info') {
  document.getElementById('statusMessages').innerHTML =
    `<div class="status-line status-${type}">${msg}</div>`;
}
function clearStatus() { document.getElementById('statusMessages').innerHTML = ''; }

let toastTimer;
function showToast(msg, type='info') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = `toast ${type} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

/* ══════════════════════════════════════
   UTILITIES
══════════════════════════════════════ */
function toBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload  = e => res(e.target.result.split(',')[1]);
    r.onerror = () => rej(new Error('Read failed'));
    r.readAsDataURL(file);
  });
}
function fmtSize(b) { if (!b||b<1024) return (b||0)+' B'; if (b<1048576) return (b/1024).toFixed(1)+' KB'; return (b/1048576).toFixed(1)+' MB'; }
function fmtDate(iso) { return new Date(iso).toLocaleDateString('en-NG',{day:'numeric',month:'short',year:'numeric'}); }
function escHtml(s) { return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
