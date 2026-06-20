/* ════════════════════════════════════════════════════
   StudyShelf — netlify/functions/files.js
   Serverless function that handles all storage
   operations using Netlify Blobs (free, permanent).

   Actions handled:
   - list          → returns all folders and files
   - upload        → saves a PDF to Netlify Blobs
   - deleteFile    → removes a file
   - createFolder  → creates a folder record
   - renameFolder  → renames a folder
   - deleteFolder  → removes folder and its files
════════════════════════════════════════════════════ */

const { getStore } = require('@netlify/blobs');

exports.handler = async function(event) {
  const headers = {
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json'
  };

  /* handle preflight */
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  const action = event.queryStringParameters?.action;

  /* two Netlify Blob stores — one for metadata, one for actual PDF bytes */
  const metaStore = getStore('studyshelf-meta');
  const fileStore = getStore('studyshelf-files');

  try {

    /* ── LIST ─────────────────────────────────────── */
    if (action === 'list') {
      const [folderList, fileList] = await Promise.all([
        metaStore.list({ prefix: 'folder:' }),
        metaStore.list({ prefix: 'file:' })
      ]);

      const folders = await Promise.all(
        folderList.blobs.map(b => metaStore.get(b.key, { type: 'json' }))
      );
      const files = await Promise.all(
        fileList.blobs.map(b => metaStore.get(b.key, { type: 'json' }))
      );

      return {
        statusCode: 200, headers,
        body: JSON.stringify({
          folders: folders.filter(Boolean),
          files:   files.filter(Boolean)
        })
      };
    }

    /* ── UPLOAD ───────────────────────────────────── */
    if (action === 'upload' && event.httpMethod === 'POST') {
      const { name, size, folderId, base64 } = JSON.parse(event.body);
      const id      = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const safeKey = name.replace(/[^a-zA-Z0-9._-]/g, '_');

      /* store the actual PDF bytes */
      const buffer = Buffer.from(base64, 'base64');
      await fileStore.set(`pdf:${id}:${safeKey}`, buffer, {
        metadata: { contentType: 'application/pdf' }
      });

      /* public URL for downloading */
      const url = `/.netlify/functions/files?action=download&id=${id}&name=${encodeURIComponent(name)}`;

      /* store metadata */
      const record = { id, name, size, folderId: folderId || null, date: new Date().toISOString(), url };
      await metaStore.setJSON(`file:${id}`, record);

      return { statusCode: 200, headers, body: JSON.stringify(record) };
    }

    /* ── DOWNLOAD ─────────────────────────────────── */
    if (action === 'download') {
      const { id, name } = event.queryStringParameters;
      const safeKey = (name || '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const blob    = await fileStore.get(`pdf:${id}:${safeKey}`);

      if (!blob) return { statusCode: 404, headers, body: 'Not found' };

      const buffer = await blob.arrayBuffer();

      return {
        statusCode: 200,
        headers: {
          'Content-Type':        'application/pdf',
          'Content-Disposition': `attachment; filename="${name || 'file.pdf'}"`,
          'Access-Control-Allow-Origin': '*'
        },
        body:            Buffer.from(buffer).toString('base64'),
        isBase64Encoded: true
      };
    }

    /* ── CREATE FOLDER ────────────────────────────── */
    if (action === 'createFolder' && event.httpMethod === 'POST') {
      const { name } = JSON.parse(event.body);
      const id       = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const folder   = { id, name, date: new Date().toISOString() };
      await metaStore.setJSON(`folder:${id}`, folder);
      return { statusCode: 200, headers, body: JSON.stringify(folder) };
    }

    /* ── RENAME FOLDER ────────────────────────────── */
    if (action === 'renameFolder' && event.httpMethod === 'POST') {
      const { id, name } = JSON.parse(event.body);
      const folder = await metaStore.get(`folder:${id}`, { type: 'json' });
      if (!folder) return { statusCode: 404, headers, body: 'Not found' };
      folder.name = name;
      await metaStore.setJSON(`folder:${id}`, folder);
      return { statusCode: 200, headers, body: JSON.stringify(folder) };
    }

    /* ── DELETE FOLDER ────────────────────────────── */
    if (action === 'deleteFolder' && event.httpMethod === 'POST') {
      const { id } = JSON.parse(event.body);

      /* delete all files inside the folder */
      const fileList = await metaStore.list({ prefix: 'file:' });
      for (const b of fileList.blobs) {
        const record = await metaStore.get(b.key, { type: 'json' });
        if (record && record.folderId === id) {
          const safeKey = record.name.replace(/[^a-zA-Z0-9._-]/g, '_');
          await Promise.all([
            fileStore.delete(`pdf:${record.id}:${safeKey}`),
            metaStore.delete(b.key)
          ]);
        }
      }

      /* delete the folder record */
      await metaStore.delete(`folder:${id}`);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    }

    /* ── DELETE FILE ──────────────────────────────── */
    if (action === 'deleteFile' && event.httpMethod === 'POST') {
      const { id } = JSON.parse(event.body);
      const record  = await metaStore.get(`file:${id}`, { type: 'json' });
      if (record) {
        const safeKey = record.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        await Promise.all([
          fileStore.delete(`pdf:${id}:${safeKey}`),
          metaStore.delete(`file:${id}`)
        ]);
      }
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    }

    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Unknown action' }) };

  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: err.message }) };
  }
};
