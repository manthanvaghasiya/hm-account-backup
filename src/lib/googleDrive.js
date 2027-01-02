// Google Drive storage for Hariram Motors accounting (authorised 2026-12-24).
// Same paths as MEGA: HARIRAM DATA/<IST year>/CAR PURCHASE AGREEMENTS and
// HARIRAM DATA/<IST year>/DOCUMENT PHOTOS/<REG>/ — no extra prefix.
// Auth from server env, either (preferred, no refresh-token paste):
// GOOGLE_DRIVE_APPS_SCRIPT_URL + GOOGLE_DRIVE_APPS_SCRIPT_SECRET — an
// Apps Script web app owned by hariramcar@gmail.com, HMAC-signed; or
// GOOGLE_DRIVE_CLIENT_ID/SECRET/REFRESH_TOKEN (OAuth). Never logged.
//
// Safety rules (2026-12-25 audit):
// - Every network call has a timeout; nothing can hang a request forever.
// - Same name + same size is NOT assumed identical: existing content is
//   downloaded and hash-compared. Identical = already saved (no re-upload).
//   Different + replaceExisting=false = timestamped variant, the existing
//   file is never silently kept as if it were the new one, and never
//   overwritten. replaceExisting=true is the only overwrite path.
// - Paths are validated: HARIRAM DATA/... only, no separators/traversal
//   inside a segment.
// - Listing never creates folders.
import crypto from 'crypto';
// Render env values are pasted by hand; tolerate surrounding quotes and
// stray whitespace/newlines so a copy-paste artefact cannot cause a 400.
const cleanEnv = (v) => String(v || '').trim().replace(/^(['"])(.*)\1$/, '$2').replace(/\s+/g, '');
const driveEnv = () => ({
  clientId: cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_ID),
  clientSecret: cleanEnv(process.env.GOOGLE_DRIVE_CLIENT_SECRET),
  refreshToken: cleanEnv(process.env.GOOGLE_DRIVE_REFRESH_TOKEN),
});
const appsScriptEnv = () => ({
  url: String(process.env.GOOGLE_DRIVE_APPS_SCRIPT_URL || '').trim(),
  secret: String(process.env.GOOGLE_DRIVE_APPS_SCRIPT_SECRET || '').trim(),
});
export function driveConfigured() {
  const a = appsScriptEnv();
  if (a.url && a.secret) return true;
  const { clientId, clientSecret, refreshToken } = driveEnv();
  return Boolean(clientId && clientSecret && refreshToken);
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
function assertSafeParts(parts, label) {
  if (!Array.isArray(parts) || !parts.length || parts[0] !== 'HARIRAM DATA') {
    throw new Error(`Google Drive ${label} must be under HARIRAM DATA.`);
  }
  for (const part of parts) {
    if (typeof part !== 'string' || !part.trim() || part.length > 120 ||
        /[\\/]/.test(part) || part === '.' || part === '..' ||
        /[\u0000-\u001f\u007f]/.test(part)) {
      throw new Error(`Google Drive ${label} has an invalid path segment.`);
    }
  }
}
function assertSafeFileName(fileName) {
  if (typeof fileName !== 'string' || !fileName.trim() || fileName.length > 160 ||
      /[\\/]/.test(fileName) || fileName === '.' || fileName === '..' ||
      /[\u0000-\u001f\u007f]/.test(fileName)) {
    throw new Error('Google Drive file name is invalid.');
  }
}
function variantName(fileName) {
  const stamp = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(new Date()).replace(/[^0-9]/g, '');
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? `${fileName.slice(0, dot)}-${stamp}${fileName.slice(dot)}` : `${fileName}-${stamp}`;
}
// Apps Script webhook: files are owned by hariramcar@gmail.com (Execute as
// Me), so consumer-Drive quota works — unlike a service account, which has
// zero quota and needs a Workspace Shared Drive. Requests are HMAC-SHA256
// signed with a shared secret + timestamp; the script rejects unsigned,
// stale, oversized or non-HARIRAM-DATA requests.
async function appsScriptCall(action, payload, timeoutMs = 30000) {
  const { url, secret } = appsScriptEnv();
  if (!/^https:\/\//i.test(url)) {
    throw new Error('Google Drive Apps Script URL must use HTTPS.');
  }
  const ts = String(Date.now());
  const body = JSON.stringify({ action, ts, ...payload });
  const signature = crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ts, signature, body }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.ok !== true) {
    const errTag = data.error ? ' ' + String(data.error).slice(0, 60) : '';
    const fileHint =
      data.error === 'bad_file' && payload?.fileName
        ? ` [${String(payload.fileName).slice(0, 60)}]`
        : '';
    throw new Error(`Google Drive Apps Script failed (${r.status}${errTag})${fileHint}.`);
  }
  return data;
}
const appsScriptConfigured = () => { const a = appsScriptEnv(); return Boolean(a.url && a.secret); };
async function accessToken() {
  const { clientId, clientSecret, refreshToken } = driveEnv();
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }).toString(),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) {
    // Sanitised Google error code only (e.g. invalid_grant, invalid_client);
    // never log or return any credential value.
    const code = /^[a-z_]+$/.test(data.error || '') ? ` ${data.error}` : '';
    throw new Error(`Google Drive auth failed (${r.status}${code}).`);
  }
  return data.access_token;
}
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
function assertSafeDriveId(id) {
  if (typeof id !== 'string' || (id !== 'root' && !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
    throw new Error('Google Drive returned an invalid resource identifier.');
  }
  return id;
}
async function api(token, path, opts = {}) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/${path}`, {
    ...opts,
    signal: opts.signal || AbortSignal.timeout(20000),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) },
  });
  if (!r.ok) throw new Error(`Google Drive request failed (${r.status}).`);
  return r.json();
}
async function findChild(token, parentId, name, folderOnly = false) {
  const safeParent = assertSafeDriveId(parentId);
  const q = `name='${esc(name)}' and '${safeParent}' in parents and trashed=false${folderOnly ? " and mimeType='application/vnd.google-apps.folder'" : ''}`;
  // Oldest first: if duplicate names ever exist, every caller resolves the
  // same node instead of whichever Drive happens to return first.
  const d = await api(token, `files?q=${encodeURIComponent(q)}&fields=files(id,name,size,mimeType)&orderBy=createdTime&pageSize=10`);
  return d.files?.[0] || null;
}
// Only called from the upload path, at the moment the file is written.
// Returns the folder id plus ids of folders created by this call, so a
// failed upload can remove them again instead of leaving empty folders
// behind (Bhaudip 2026-12-28: no empty folders).
async function ensureFolder(token, parts) {
  let parent = 'root';
  const createdIds = [];
  for (const part of parts) {
    let f = await findChild(token, parent, part, true);
    if (!f) {
      f = await api(token, 'files', { method: 'POST', body: JSON.stringify({ name: part, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) });
      createdIds.push(f.id);
    }
    parent = f.id;
  }
  return { id: parent, createdIds };
}
async function removeCreatedEmptyFolders(token, createdIds) {
  // Deepest first; only folders this call created, and only while empty.
  for (const id of [...createdIds].reverse()) {
    try {
      const safeId = assertSafeDriveId(id);
      const d = await api(token, `files?q=${encodeURIComponent(`'${safeId}' in parents and trashed=false`)}&fields=files(id)&pageSize=1`);
      if (!(d.files || []).length) {
        await api(token, `files/${safeId}`, { method: 'PATCH', body: JSON.stringify({ trashed: true }) });
      }
    } catch { /* best-effort cleanup; never mask the upload result */ }
  }
}
async function findFolder(token, parts) {
  let parent = 'root';
  for (const part of parts) {
    const f = await findChild(token, parent, part, true);
    if (!f) return null;
    parent = f.id;
  }
  return parent;
}
async function downloadById(token, fileId, expectedSize) {
  const safeFileId = assertSafeDriveId(fileId);
  if (Number(expectedSize) > 25 * 1024 * 1024) throw new Error('Google Drive file is too large to download.');
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${safeFileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`Google Drive download failed (${r.status}).`);
  return Buffer.from(await r.arrayBuffer());
}
const mimeFor = (fileName) => (/\.pdf$/i.test(fileName) ? 'application/pdf'
  : /\.jpe?g$/i.test(fileName) ? 'image/jpeg'
  : /\.png$/i.test(fileName) ? 'image/png'
  : /\.webp$/i.test(fileName) ? 'image/webp'
  : 'application/octet-stream');

const MAX_DRIVE_UPLOAD_BYTES = 15 * 1024 * 1024; // Protect 30 GB Google Drive quota

export async function driveUploadVerified({ folderParts, fileName, buffer, replaceExisting = false }) {
  assertSafeParts(folderParts, 'upload');
  assertSafeFileName(fileName);
  const data = Buffer.from(buffer);
  if (!data.length) throw new Error('Nothing to upload to Google Drive (empty file).');
  if (data.length > MAX_DRIVE_UPLOAD_BYTES) {
    throw new Error(`Google Drive upload blocked: file exceeds 15 MB limit (${(data.length / (1024 * 1024)).toFixed(1)} MB).`);
  }
  const result = (name, alreadyExisted) => ({
    megaSaved: true, // compatibility field; provider/driveSaved say the truth
    driveSaved: true, provider: 'google-drive', alreadyExisted,
    fileName: name, size: data.length, path: [...folderParts, name].join('/'),
  });

  if (appsScriptConfigured()) {
    // Only pre-download compare when NOT replacing existing file (avoids downloading 12-15MB base64 twice)
    let targetName = fileName;
    if (!replaceExisting) {
      try {
        const existing = await appsScriptCall('download', { pathParts: [...folderParts, fileName] });
        if (existing.contentBase64) {
          const existingBuf = Buffer.from(existing.contentBase64, 'base64');
          if (sha256(existingBuf) === sha256(data)) return result(fileName, true);
          targetName = variantName(fileName);
        }
      } catch { /* compare is best-effort; upload below is the real save */ }
    }
    const d = await appsScriptCall('upload',
      { folderParts, fileName: targetName, replaceExisting, contentBase64: data.toString('base64') }, 60000);
    if (Number(d.size) !== data.length) throw new Error(`Google Drive upload not verified for ${targetName}.`);
    return result(targetName, d.alreadyExisted === true);
  }

  const token = await accessToken();
  const { id: folderId, createdIds } = await ensureFolder(token, folderParts);
  try {
    return await oauthUploadIntoFolder(token, folderId, fileName, data, replaceExisting, result);
  } catch (err) {
    await removeCreatedEmptyFolders(token, createdIds);
    throw err;
  }
}
async function oauthUploadIntoFolder(token, folderId, fileName, data, replaceExisting, result) {
  const existing = await findChild(token, folderId, fileName);
  let targetName = fileName;
  let replaceId = null;
  if (existing && existing.mimeType !== 'application/vnd.google-apps.folder') {
    if (Number(existing.size) === data.length) {
      const existingBuf = await downloadById(token, existing.id, existing.size).catch(() => null);
      if (existingBuf && sha256(existingBuf) === sha256(data)) return result(fileName, true);
    }
    if (replaceExisting) replaceId = existing.id;
    else targetName = variantName(fileName);
  } else if (existing) {
    // A folder owns the name: never PATCH over it.
    if (replaceExisting) throw new Error(`Google Drive upload blocked: a folder named ${fileName} already exists.`);
    targetName = variantName(fileName);
  }
  const boundary = `hariram${Date.now()}`;
  const meta = replaceId ? {} : { name: targetName, parents: [folderId], mimeType: mimeFor(targetName) };
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${mimeFor(targetName)}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const safeReplaceId = replaceId ? assertSafeDriveId(replaceId) : null;
  const url = safeReplaceId
    ? `https://www.googleapis.com/upload/drive/v3/files/${safeReplaceId}?uploadType=multipart&fields=id,name,size`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size';
  const r = await fetch(url, {
    method: replaceId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
    signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`Google Drive upload failed (${r.status}).`);
  const up = await r.json();
  if (Number(up.size) !== data.length) throw new Error(`Google Drive upload not verified for ${targetName}.`);
  return result(targetName, false);
}
export async function driveDownload(pathParts) {
  assertSafeParts(pathParts, 'download');
  if (appsScriptConfigured()) {
    const d = await appsScriptCall('download', { pathParts });
    return d.contentBase64 ? Buffer.from(d.contentBase64, 'base64') : null;
  }
  const token = await accessToken();
  let parent = 'root'; let node = null;
  for (const part of pathParts) { node = await findChild(token, parent, part); if (!node) return null; parent = node.id; }
  if (!node || node.mimeType === 'application/vnd.google-apps.folder') return null;
  return downloadById(token, node.id, node.size);
}
let warnedMissingFoldersField = false;

export async function driveListFolder(folderParts) {
  assertSafeParts(folderParts, 'list');
  if (appsScriptConfigured()) {
    const d = await appsScriptCall('list', { folderParts });
    const files = Array.isArray(d.files) ? d.files : [];
    const foldersSupported = Array.isArray(d.folders);
    const folders = foldersSupported
      ? d.folders
          .map((f) => (typeof f === 'string' ? f : typeof f?.name === 'string' ? f.name : ''))
          .filter(Boolean)
      : [];
    if (!foldersSupported && !warnedMissingFoldersField) {
      warnedMissingFoldersField = true;
      console.warn(JSON.stringify({
        kind: 'WARN',
        event: 'DRIVE_LIST_NO_FOLDERS_FIELD',
        note: 'Deployed Apps Script list handler omitted `folders[]`. Update script.google.com list response to return folders for same-car folder reuse.',
      }));
    }
    return { folder: folderParts.join('/'), fileCount: files.length, files, folders, foldersSupported };
  }
  const token = await accessToken();
  const folderId = await findFolder(token, folderParts); // list must not create
  if (!folderId) return { folder: folderParts.join('/'), fileCount: 0, files: [], folders: [], foldersSupported: true };
  const d = await api(token, `files?q=${encodeURIComponent(`'${folderId}' in parents and trashed=false`)}&fields=files(id,name,size,mimeType)&pageSize=200`);
  const files = (d.files || []).filter((x) => x.mimeType !== 'application/vnd.google-apps.folder').map((x) => ({ name: x.name, size: Number(x.size || 0) }));
  const folders = (d.files || []).filter((x) => x.mimeType === 'application/vnd.google-apps.folder').map((x) => x.name);
  return { folder: folderParts.join('/'), fileCount: files.length, files, folders, foldersSupported: true };
}
