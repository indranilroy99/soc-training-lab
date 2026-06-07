'use strict';

const zlib = require('zlib');

const MAX_ROWS = 2000;
const MAX_CELL_CHARS = 500;

const COLUMN_ALIASES = {
  asset_name:  ['asset_name', 'asset', 'name', 'device_name', 'device', 'asset_title'],
  hostname:    ['hostname', 'host', 'fqdn', 'endpoint', 'computer_name', 'system_name'],
  ip_address:  ['ip_address', 'ip', 'ipv4', 'address', 'primary_ip', 'ipaddr'],
  asset_type:  ['asset_type', 'type', 'category', 'asset_category', 'device_type'],
  owner:       ['owner', 'business_owner', 'team', 'department', 'application_owner'],
  criticality: ['criticality', 'risk', 'priority', 'business_criticality'],
  environment: ['environment', 'env', 'stage', 'tier'],
  os:          ['os', 'operating_system', 'platform'],
  agent_status:['agent_status', 'agent', 'edr_status', 'sensor_status', 'protection_status'],
  last_seen:   ['last_seen', 'last_checkin', 'seen_at', 'last_seen_at', 'last_contact'],
  tags:        ['tags', 'labels', 'groups'],
  notes:       ['notes', 'description', 'context', 'comments'],
};

function parseInventoryBuffer(buffer, { filename = 'inventory.csv', mime = '' } = {}) {
  const ext = String(filename || '').toLowerCase().split('.').pop();
  let matrix;
  let source;
  if (ext === 'xlsx' || /spreadsheetml/.test(String(mime || ''))) {
    matrix = parseXlsx(buffer);
    source = 'xlsx';
  } else if (ext === 'csv' || /csv|text\/plain/.test(String(mime || ''))) {
    matrix = parseCsv(String(buffer || ''));
    source = 'csv';
  } else if (ext === 'xls') {
    throw new Error('Legacy .xls files are not supported. Please import .xlsx or CSV.');
  } else {
    throw new Error('Unsupported inventory file. Import a .xlsx workbook or CSV file.');
  }

  const normalised = normaliseRows(matrix);
  return { ...normalised, source };
}

function normaliseRows(matrix) {
  const rows = Array.isArray(matrix) ? matrix.filter(r => Array.isArray(r) && r.some(c => String(c || '').trim())) : [];
  if (rows.length < 2) throw new Error('Inventory must include a header row and at least one asset.');
  const headers = rows[0].map(key);
  const mapped = rows.slice(1, MAX_ROWS + 1).map(row => {
    const raw = {};
    headers.forEach((h, i) => { raw[h] = cleanCell(row[i]); });
    return {
      asset_name:  get(raw, COLUMN_ALIASES.asset_name) || get(raw, COLUMN_ALIASES.hostname) || get(raw, COLUMN_ALIASES.ip_address) || 'Unnamed asset',
      hostname:    get(raw, COLUMN_ALIASES.hostname),
      ip_address:  get(raw, COLUMN_ALIASES.ip_address),
      asset_type:  get(raw, COLUMN_ALIASES.asset_type) || 'Asset',
      owner:       get(raw, COLUMN_ALIASES.owner) || 'Unassigned',
      criticality: get(raw, COLUMN_ALIASES.criticality) || 'Medium',
      environment: get(raw, COLUMN_ALIASES.environment) || 'Unknown',
      os:          get(raw, COLUMN_ALIASES.os),
      agent_status:get(raw, COLUMN_ALIASES.agent_status) || 'Unknown',
      last_seen:   get(raw, COLUMN_ALIASES.last_seen),
      tags:        get(raw, COLUMN_ALIASES.tags),
      notes:       get(raw, COLUMN_ALIASES.notes),
    };
  }).filter(row => row.asset_name || row.hostname || row.ip_address);

  const recognisedHeaders = headers.filter(h => Object.values(COLUMN_ALIASES).some(list => list.includes(h)));
  if (!recognisedHeaders.length) {
    throw new Error('Inventory headers were not recognised. Use asset_name, hostname, ip_address, owner, criticality, and agent_status columns.');
  }
  if (!mapped.length) throw new Error('No asset rows were found in the inventory file.');
  return { rows: mapped, columns: Object.keys(COLUMN_ALIASES), imported: mapped.length };
}

function get(row, keys) {
  for (const k of keys) {
    if (row[k]) return row[k];
  }
  return '';
}

function key(value) {
  return cleanCell(value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

function cleanCell(value) {
  return String(value ?? '')
    .replace(/\0/g, '')
    .replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, MAX_CELL_CHARS);
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch !== '\r') {
      cell += ch;
    }
  }
  row.push(cell);
  rows.push(row);
  return rows.filter(r => r.some(v => String(v || '').trim()));
}

function parseXlsx(buffer) {
  const files = unzip(buffer);
  const workbook = xml(files['xl/workbook.xml']);
  const rels = parseWorkbookRels(xml(files['xl/_rels/workbook.xml.rels']));
  const firstSheet = firstSheetPath(workbook, rels);
  if (!firstSheet || !files[firstSheet]) throw new Error('Could not find the first worksheet in the workbook.');
  const shared = parseSharedStrings(xml(files['xl/sharedStrings.xml'] || ''));
  return parseWorksheet(xml(files[firstSheet]), shared);
}

function unzip(buffer) {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  const eocd = findSignature(buf, 0x06054b50, Math.max(0, buf.length - 65557));
  if (eocd < 0) throw new Error('Invalid .xlsx file: ZIP directory not found.');
  const totalEntries = buf.readUInt16LE(eocd + 10);
  const centralDirOffset = buf.readUInt32LE(eocd + 16);
  const files = {};
  let ptr = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(ptr) !== 0x02014b50) throw new Error('Invalid .xlsx file: ZIP central directory is corrupt.');
    const method = buf.readUInt16LE(ptr + 10);
    const compressedSize = buf.readUInt32LE(ptr + 20);
    const fileNameLength = buf.readUInt16LE(ptr + 28);
    const extraLength = buf.readUInt16LE(ptr + 30);
    const commentLength = buf.readUInt16LE(ptr + 32);
    const localOffset = buf.readUInt32LE(ptr + 42);
    const name = buf.slice(ptr + 46, ptr + 46 + fileNameLength).toString('utf8');
    const localNameLength = buf.readUInt16LE(localOffset + 26);
    const localExtraLength = buf.readUInt16LE(localOffset + 28);
    const dataOffset = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = buf.slice(dataOffset, dataOffset + compressedSize);
    let data;
    if (method === 0) data = compressed;
    else if (method === 8) data = zlib.inflateRawSync(compressed);
    else throw new Error(`Unsupported compression method ${method} in .xlsx file.`);
    files[name] = data.toString('utf8');
    ptr += 46 + fileNameLength + extraLength + commentLength;
  }
  return files;
}

function findSignature(buf, sig, start = 0) {
  for (let i = buf.length - 4; i >= start; i--) {
    if (buf.readUInt32LE(i) === sig) return i;
  }
  return -1;
}

function xml(value) {
  return String(value || '');
}

function parseWorkbookRels(relsXml) {
  const rels = {};
  const re = /<Relationship\b([^>]+?)\/?>/g;
  let m;
  while ((m = re.exec(relsXml))) {
    const attrs = attrsFrom(m[1]);
    if (attrs.Id && attrs.Target) {
      rels[attrs.Id] = attrs.Target.startsWith('xl/') ? attrs.Target : `xl/${attrs.Target.replace(/^\//, '')}`;
    }
  }
  return rels;
}

function firstSheetPath(workbookXml, rels) {
  const sheet = workbookXml.match(/<sheet\b([^>]+?)\/?>/);
  if (!sheet) return 'xl/worksheets/sheet1.xml';
  const attrs = attrsFrom(sheet[1]);
  const relId = attrs['r:id'] || attrs.id || attrs.Id;
  return rels[relId] || 'xl/worksheets/sheet1.xml';
}

function parseSharedStrings(sharedXml) {
  const items = [];
  const siRe = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let si;
  while ((si = siRe.exec(sharedXml))) {
    const parts = [];
    const tRe = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let t;
    while ((t = tRe.exec(si[1]))) parts.push(decodeXml(t[1]));
    items.push(parts.join(''));
  }
  return items;
}

function parseWorksheet(sheetXml, shared) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch;
  while ((rowMatch = rowRe.exec(sheetXml))) {
    const row = [];
    const cRe = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let c;
    while ((c = cRe.exec(rowMatch[1]))) {
      const attrs = attrsFrom(c[1]);
      const idx = columnIndex(attrs.r || '') ?? row.length;
      row[idx] = cellValue(c[2], attrs, shared);
    }
    rows.push(row.map(v => v || ''));
  }
  return rows;
}

function attrsFrom(source) {
  const attrs = {};
  const re = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
  let m;
  while ((m = re.exec(source || ''))) attrs[m[1]] = decodeXml(m[2]);
  return attrs;
}

function columnIndex(ref) {
  const letters = String(ref || '').match(/^[A-Z]+/i)?.[0];
  if (!letters) return null;
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function cellValue(body, attrs, shared) {
  const inline = body.match(/<is\b[^>]*>[\s\S]*?<t\b[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);
  if (inline) return decodeXml(inline[1]);
  const v = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1] || '';
  if (attrs.t === 's') return shared[Number(v)] || '';
  if (attrs.t === 'b') return v === '1' ? 'TRUE' : 'FALSE';
  return decodeXml(v);
}

function decodeXml(value) {
  return String(value || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

module.exports = { parseInventoryBuffer, parseCsv, parseXlsx };
