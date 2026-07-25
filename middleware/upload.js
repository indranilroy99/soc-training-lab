'use strict';
/**
 * OWASP-compliant multipart file upload middleware
 * Security measures applied:
 *  1. Magic-byte validation (not extension-only)
 *  2. Extension whitelist
 *  3. File size limit (10MB per file)
 *  4. Total payload limit (30MB)
 *  5. Max file count per upload (5)
 *  6. Filename sanitisation (null bytes, path traversal, special chars)
 *  7. Random UUID storage name (original name never used on disk)
 *  8. MIME type whitelist
 *  9. Content-Type validation before parsing
 * 10. Timeout protection
 */

const path   = require('path');
const crypto = require('crypto');
const fs     = require('fs');

// ── Constants ──────────────────────────────────────────────────────────────────
const MAX_FILE_BYTES  = 10 * 1024 * 1024;  // 10 MB per file
const MAX_TOTAL_BYTES = 30 * 1024 * 1024;  // 30 MB total payload
const MAX_FILES       = 5;
const UPLOAD_DIR      = path.join(__dirname, '..', 'uploads', 'capstone');

// Allowed capstone file types — extension + MIME + magic bytes all must match
const ALLOWED = [
  { ext: '.pdf',  mime: 'application/pdf',           magic: [0x25, 0x50, 0x44, 0x46] },
  { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4B, 0x03, 0x04] },
  { ext: '.doc',  mime: 'application/msword',        magic: [0xD0, 0xCF, 0x11, 0xE0] },
  { ext: '.txt',  mime: 'text/plain',                magic: null },  // text — check encoding
  { ext: '.md',   mime: 'text/markdown',             magic: null },
  { ext: '.png',  mime: 'image/png',                 magic: [0x89, 0x50, 0x4E, 0x47] },
  { ext: '.jpg',  mime: 'image/jpeg',                magic: [0xFF, 0xD8, 0xFF] },
  { ext: '.jpeg', mime: 'image/jpeg',                magic: [0xFF, 0xD8, 0xFF] },
  { ext: '.gif',  mime: 'image/gif',                 magic: [0x47, 0x49, 0x46, 0x38] },
  { ext: '.webp', mime: 'image/webp',                magic: null },
];

// Report / capstone deliverables are documents only — a written report is a
// PDF or a Word file. Nothing else is accepted (no images, archives, or text
// dumps), which keeps the deliverable format consistent and the attack surface
// minimal. PDF is the recommended format; .docx/.doc are accepted for drafts.
const REPORT_ALLOWED = [
  { ext: '.pdf',  mime: 'application/pdf',           magic: [0x25, 0x50, 0x44, 0x46] },
  { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', magic: [0x50, 0x4B, 0x03, 0x04] },
  { ext: '.doc',  mime: 'application/msword',        magic: [0xD0, 0xCF, 0x11, 0xE0] },
];

const EVIDENCE_ALLOWED = [
  ...ALLOWED,
  { ext: '.csv',   mime: 'text/csv',                         magic: null },
  { ext: '.json',  mime: 'application/json',                  magic: null },
  { ext: '.log',   mime: 'text/plain',                        magic: null },
  { ext: '.eml',   mime: 'message/rfc822',                    magic: null },
  { ext: '.pcap',  mime: 'application/vnd.tcpdump.pcap',      magic: [[0xD4,0xC3,0xB2,0xA1], [0xA1,0xB2,0xC3,0xD4], [0x4D,0x3C,0xB2,0xA1], [0xA1,0xB2,0x3C,0x4D]] },
  { ext: '.pcapng', mime: 'application/vnd.tcpdump.pcap',     magic: [0x0A,0x0D,0x0D,0x0A] },
  { ext: '.xlsx',  mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', magic: [0x50, 0x4B, 0x03, 0x04] },
  { ext: '.xlsm',  mime: 'application/vnd.ms-excel.sheet.macroenabled.12', magic: [0x50, 0x4B, 0x03, 0x04] },
];

// Ensure upload directory exists
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// ── Magic-byte validation ──────────────────────────────────────────────────────
function validateMagicBytes(buf, ext, allowed = ALLOWED) {
  const entry = allowed.find(a => a.ext === ext);
  if (!entry) return false;
  if (!entry.magic) return true;  // text files — no strict magic
  const signatures = Array.isArray(entry.magic[0]) ? entry.magic : [entry.magic];
  return signatures.some(sig => sig.every((byte, i) => buf[i] === byte));
}

// ── Filename sanitisation ──────────────────────────────────────────────────────
function sanitiseFilename(name, allowedExts = new Set(ALLOWED.map(a => a.ext))) {
  if (!name || typeof name !== 'string') return 'upload';
  // Remove null bytes, path separators, and dangerous chars
  let safe = name
    .replace(/\0/g, '')                    // null bytes
    .replace(/[/\\:*?"<>|]/g, '_')         // path/shell chars
    .replace(/\.{2,}/g, '.')               // consecutive dots (path traversal)
    .replace(/^\s+|\s+$/g, '')             // leading/trailing whitespace
    .substring(0, 200);                    // max length
  // Extension is validated by the caller. Missing extension becomes a safe text
  // default; unknown extensions are left intact so validation rejects them.
  const ext = path.extname(safe).toLowerCase();
  if (!ext) safe += '.txt';
  return safe || 'upload.txt';
}

// ── Multipart boundary parser ─────────────────────────────────────────────────
function parseBoundary(contentType) {
  const m = contentType.match(/boundary=([^\s;]+)/i);
  return m ? m[1].replace(/^"|"$/g, '') : null;
}

function parseMultipart(buf, boundary) {
  const sep    = Buffer.from('--' + boundary);
  const end    = Buffer.from('--' + boundary + '--');
  const parts  = [];
  let pos = 0;

  while (pos < buf.length) {
    const sepIdx = buf.indexOf(sep, pos);
    if (sepIdx === -1) break;
    pos = sepIdx + sep.length;
    // Check for end boundary
    if (buf.slice(pos, pos + 2).equals(Buffer.from('--'))) break;
    // Skip CRLF after boundary
    if (buf[pos] === 13 && buf[pos+1] === 10) pos += 2;

    // Find end of this part's headers (blank line = \r\n\r\n)
    const headerEnd = buf.indexOf(Buffer.from('\r\n\r\n'), pos);
    if (headerEnd === -1) break;
    const headerBuf = buf.slice(pos, headerEnd).toString('utf8');
    pos = headerEnd + 4;

    // Find the next boundary
    const nextSep = buf.indexOf(sep, pos);
    if (nextSep === -1) break;
    // Part data ends before \r\n before the boundary
    const dataEnd = nextSep - 2;
    const data    = buf.slice(pos, dataEnd);
    pos = nextSep;

    // Parse headers
    const headers = {};
    headerBuf.split('\r\n').forEach(line => {
      const colon = line.indexOf(':');
      if (colon > 0) headers[line.slice(0, colon).toLowerCase().trim()] = line.slice(colon+1).trim();
    });

    // Parse Content-Disposition
    const cd = headers['content-disposition'] || '';
    const nameM = cd.match(/name="([^"]+)"/);
    const fnM   = cd.match(/filename="([^"]+)"/);

    parts.push({
      name:     nameM ? nameM[1] : null,
      filename: fnM   ? fnM[1]   : null,
      ct:       headers['content-type'] || 'application/octet-stream',
      data,
    });
  }
  return parts;
}

// ── Main export ───────────────────────────────────────────────────────────────
/**
 * Parse multipart/form-data request.
 * Returns { fields: {key:value}, files: [{originalName, storedName, mimeType, size, path}] }
 * Throws with .status and .code on validation failure.
 */
function parseUpload(req, opts = {}) {
  return new Promise((resolve, reject) => {
    const allowed = opts.allowed || ALLOWED;
    const allowedExts = new Set(allowed.map(a => a.ext));
    const allowedMimes = new Set(allowed.map(a => a.mime));
    const uploadDir = opts.uploadDir || UPLOAD_DIR;
    const maxFiles = opts.maxFiles || MAX_FILES;
    const maxFileBytes = opts.maxFileBytes || MAX_FILE_BYTES;
    const maxTotalBytes = opts.maxTotalBytes || MAX_TOTAL_BYTES;
    if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });

    const ct = req.headers['content-type'] || '';
    if (!ct.includes('multipart/form-data')) {
      return reject(Object.assign(new Error('Expected multipart/form-data'), { status: 400, code: 'INVALID_CONTENT_TYPE' }));
    }

    const boundary = parseBoundary(ct);
    if (!boundary) {
      return reject(Object.assign(new Error('Missing multipart boundary'), { status: 400, code: 'MISSING_BOUNDARY' }));
    }

    const chunks = [];
    let totalBytes = 0;

    const timer = setTimeout(() => {
      reject(Object.assign(new Error('Upload timeout'), { status: 408, code: 'UPLOAD_TIMEOUT' }));
    }, 60_000);

    req.on('data', chunk => {
      totalBytes += chunk.length;
      if (totalBytes > maxTotalBytes) {
        clearTimeout(timer);
        req.destroy();
        return reject(Object.assign(new Error('Payload too large'), { status: 413, code: 'PAYLOAD_TOO_LARGE' }));
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      clearTimeout(timer);
      const buf   = Buffer.concat(chunks);
      let parts;
      try { parts = parseMultipart(buf, boundary); }
      catch (e) { return reject(Object.assign(e, { status: 400, code: 'PARSE_ERROR' })); }

      const fields = {};
      const savedFiles = [];
      const errors = [];

      for (const part of parts) {
        if (!part.filename) {
          // Text field
          if (part.name) fields[part.name] = part.data.toString('utf8');
          continue;
        }

        // File field — validate
        if (savedFiles.length >= maxFiles) {
          errors.push(`Too many files (max ${maxFiles})`);
          continue;
        }
        if (part.data.length > maxFileBytes) {
          errors.push(`File "${part.filename}" exceeds ${Math.round(maxFileBytes / 1024 / 1024)}MB limit`);
          continue;
        }
        if (part.data.length === 0) {
          errors.push(`File "${part.filename}" is empty`);
          continue;
        }

        const safeName = sanitiseFilename(part.filename, allowedExts);
        const ext      = path.extname(safeName).toLowerCase();

        if (!allowedExts.has(ext)) {
          errors.push(`File type "${ext}" not allowed`);
          continue;
        }

        // Magic byte check
        if (!validateMagicBytes(part.data, ext, allowed)) {
          errors.push(`File "${safeName}" failed content validation — file content does not match its extension`);
          continue;
        }

        // Determine MIME — use server-side extension lookup, not client-supplied
        const entry   = allowed.find(a => a.ext === ext);
        const mimeType = entry ? entry.mime : 'application/octet-stream';

        if (!allowedMimes.has(mimeType)) {
          errors.push(`MIME type "${mimeType}" not permitted`);
          continue;
        }

        // Generate random storage name — never use original name on disk
        const storedName = crypto.randomUUID() + ext;
        const storedPath = path.join(uploadDir, storedName);

        try {
          fs.writeFileSync(storedPath, part.data, { mode: 0o640 });
          savedFiles.push({
            originalName: safeName,
            storedName,
            storedPath,
            mimeType,
            size: part.data.length,
          });
        } catch (e) {
          errors.push(`Failed to save "${safeName}": ${e.message}`);
        }
      }

      if (errors.length && savedFiles.length === 0) {
        return reject(Object.assign(new Error(errors.join('; ')), { status: 400, code: 'VALIDATION_ERROR' }));
      }

      resolve({ fields, files: savedFiles, warnings: errors });
    });

    req.on('error', e => { clearTimeout(timer); reject(e); });
  });
}

module.exports = { parseUpload, UPLOAD_DIR, MAX_FILE_BYTES, MAX_FILES, EVIDENCE_ALLOWED, REPORT_ALLOWED };
