#!/usr/bin/env node
// Adds one encrypted update to updates.json, the file the Life OS page reads
// when it opens.
//
//   LIFEOS_PASS=<passphrase> node tools/publish-update.js <id> <payload.json>
//
// <id> is a short unique name such as 2027-01-01-bb; publishing the same id
// again replaces that update. The payload is the same shape as a pasted code:
//   { "at": "Jan 1, 2027", "n": {"bb_rev_mo@2026-12": [123456, "h"]},
//     "j": [["2026-Q4", "mem", "Text (Dec 4)"]],
//     "g": [[2, "monthly", "2026-12", "Board meeting with Nel"]] }
//
// The passphrase is never written to disk. Without it the file is unreadable,
// which is the point: this repository and the site it serves are public.
const crypto = require('crypto'), fs = require('fs'), path = require('path');
const [id, payloadFile] = process.argv.slice(2);
const pass = String(process.env.LIFEOS_PASS || '').toLowerCase().replace(/[^a-z0-9]/g, '');
if (!id || !payloadFile || !pass) { console.error('usage: LIFEOS_PASS=... node tools/publish-update.js <id> <payload.json>'); process.exit(1); }
if (!/^[a-z0-9-]{4,40}$/.test(id)) { console.error('id must be lowercase letters, digits and dashes'); process.exit(1); }

const payload = JSON.parse(fs.readFileSync(payloadFile, 'utf8'));
if (!payload.at) payload.at = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

const ITER = 250000;
const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
const key = crypto.pbkdf2Sync(pass, salt, ITER, 32, 'sha256');
const c = crypto.createCipheriv('aes-256-gcm', key, iv);
const data = Buffer.concat([c.update(JSON.stringify(payload), 'utf8'), c.final(), c.getAuthTag()]);

const out = path.join(__dirname, '..', 'updates.json');
let file = { v: 1, updates: [] };
try { file = JSON.parse(fs.readFileSync(out, 'utf8')); } catch (e) {}
if (!Array.isArray(file.updates)) file.updates = [];
file.updates = file.updates.filter(u => u.id !== id);
file.updates.push({ id, at: payload.at, iter: ITER, salt: salt.toString('base64'), iv: iv.toString('base64'), data: data.toString('base64') });
file.updates = file.updates.slice(-12);   // a year of history is plenty; devices skip what they've already taken
fs.writeFileSync(out, JSON.stringify(file, null, 1) + '\n');
console.log('published', id, '—', file.updates.length, 'update(s) in updates.json');
