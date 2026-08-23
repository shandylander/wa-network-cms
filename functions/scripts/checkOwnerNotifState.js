#!/usr/bin/env node
// Read-only: inspects the actual owner user doc(s) — their stored
// effectivePermissions (not just the accessLevels template), to see
// whether the resolved per-user field actually contains
// view:management-alerts, and whether it's stale relative to accessLevels.
//
// Run from functions/ directory:
//   GOOGLE_APPLICATION_CREDENTIALS=<key path> node scripts/checkOwnerNotifState.js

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

(async () => {
  const usersSnap = await db.collection('users').where('role', '==', 'owner').get();
  console.log(`Found ${usersSnap.size} owner user doc(s):\n`);
  usersSnap.forEach(d => {
    const u = d.data();
    const eff = u.effectivePermissions ?? null;
    console.log(`userId=${d.id} name=${u.name}`);
    console.log(`  accessLevels: ${JSON.stringify(u.accessLevels ?? null)}`);
    console.log(`  effectivePermissions: ${eff ? eff.length + ' keys' : 'UNDEFINED/null'}`);
    console.log(`  has view:management-alerts: ${eff ? eff.includes('view:management-alerts') : 'n/a'}`);
    console.log(`  effectivePermissionsComputedAt: ${u.effectivePermissionsComputedAt?.toDate?.().toISOString() ?? u.effectivePermissionsComputedAt}`);
    console.log('');
  });
})().catch(err => { console.error(err); process.exit(1); });
