#!/usr/bin/env node
// Read-only: diffs each live accessLevels/{role-*} doc in Firestore against
// PERMISSION_CATALOG's seedRoles, to find permission keys added to the
// catalog after the one-time seedAccessLevels.js run that never got
// back-applied to the live levels. Also dumps the most recent
// `announcements` docs so we can see whether new petty-cash/leave system
// notifications are actually being written, and check their audience/read
// state, to separate "permission gap" from "bell isn't reading fresh data."
//
// Run from functions/ directory:
//   GOOGLE_APPLICATION_CREDENTIALS=<key path> node scripts/checkAccessLevelDrift.js

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('path');

const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!keyPath) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the service account key path.');
  process.exit(1);
}

initializeApp({ credential: cert(require(path.resolve(keyPath))) });
const db = getFirestore();

// Kept in sync with src/utils/permissionCatalog.js as of 2026-08-23.
const PERMISSION_CATALOG = [
  { key: 'view:dashboard',     seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'view:projects',      seedRoles: ['owner', 'manager', 'supervisor', 'staff', 'subcon-admin', 'subcon'] },
  { key: 'update:blocks',      seedRoles: ['owner', 'manager', 'supervisor', 'staff', 'subcon-admin', 'subcon'] },
  { key: 'manage:blocks',      seedRoles: ['owner', 'manager'] },
  { key: 'blocks:assign-team', seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'blocks:delete',      seedRoles: ['owner', 'manager'] },
  { key: 'blocks:bulk-edit',   seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'generate:reports',   seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'manage:customers',   seedRoles: ['owner', 'manager'] },
  { key: 'manage:service-reports', seedRoles: ['owner', 'manager', 'supervisor', 'staff'] },
  { key: 'jobs:assign',            seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'jobs:vet',               seedRoles: ['owner', 'manager'] },
  { key: 'view:claims',            seedRoles: ['owner', 'manager'] },
  { key: 'materials:view',         seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'materials:approve',      seedRoles: ['owner', 'manager'] },
  { key: 'materials:view-costs',   seedRoles: ['owner', 'manager'] },
  { key: 'salary:config',          seedRoles: ['owner', 'manager'] },
  { key: 'salary:manage-payslips', seedRoles: ['owner', 'manager'] },
  { key: 'pettycash:approve',      seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'materials:submit-do',    seedRoles: ['staff'] },
  { key: 'manage:workers',            seedRoles: ['owner', 'manager', 'subcon-admin'] },
  { key: 'workers:assign-any-team',   seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'workers:manage-cert-types', seedRoles: ['owner', 'manager'] },
  { key: 'view:hse',                  seedRoles: ['owner', 'manager', 'supervisor', 'staff', 'subcon-admin', 'subcon'] },
  { key: 'sitephotos:approve',        seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'snags:manage-status',       seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'toolbox:manage',            seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'approve:permits',           seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'incidents:view',            seedRoles: ['owner', 'manager', 'supervisor', 'staff'] },
  { key: 'attendance:manage',       seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'attendance:photo-review', seedRoles: ['owner', 'manager'] },
  { key: 'leave:approve',           seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'leave:settings',          seedRoles: ['owner', 'manager'] },
  { key: 'manage:announcements',   seedRoles: ['owner', 'manager'] },
  { key: 'view:management-alerts', seedRoles: ['owner', 'manager', 'supervisor'] },
  { key: 'create:subaccounts', seedRoles: ['owner', 'manager', 'subcon-admin'] },
  { key: 'reset:pins',         seedRoles: ['owner', 'manager', 'subcon-admin'] },
  { key: 'admin:settings',     seedRoles: ['owner'] },
  { key: 'view:uploads-audit', seedRoles: ['owner', 'manager'] },
];

const ROLE_LEVEL_IDS = {
  owner: 'role-owner', manager: 'role-manager', supervisor: 'role-supervisor',
  staff: 'role-staff', 'subcon-admin': 'role-subcon-admin', subcon: 'role-subcon',
};

(async () => {
  console.log('=== Access Level drift (catalog seedRoles vs live accessLevels docs) ===\n');
  for (const [role, levelId] of Object.entries(ROLE_LEVEL_IDS)) {
    const snap = await db.collection('accessLevels').doc(levelId).get();
    if (!snap.exists) {
      console.log(`${levelId}: MISSING ENTIRELY (no doc in Firestore)`);
      continue;
    }
    const live = new Set(snap.data().permissions ?? []);
    const shouldHave = PERMISSION_CATALOG.filter(p => p.seedRoles.includes(role)).map(p => p.key);
    const missing = shouldHave.filter(k => !live.has(k));
    console.log(`${levelId} (${role}) — ${live.size} live permissions, ${missing.length} missing vs catalog:`);
    if (missing.length) console.log('  MISSING:', missing.join(', '));
  }

  console.log('\n=== Most recent 15 announcements docs ===\n');
  const annSnap = await db.collection('announcements').orderBy('createdAt', 'desc').limit(15).get();
  annSnap.forEach(d => {
    const a = d.data();
    const created = a.createdAt?.toDate ? a.createdAt.toDate().toISOString() : String(a.createdAt);
    console.log(`  ${created} | audience=${JSON.stringify(a.audience)} | readBy=${(a.readBy ?? []).length} | sys=${!!a.isSystemNotification} | "${a.message}"`);
  });
})().catch(err => { console.error(err); process.exit(1); });
