#!/usr/bin/env node
// Applies the specific permission-drift fixes found by
// checkAccessLevelDrift.js on 2026-08-23: adds catalog permissions that
// were never back-applied to these 3 role-named accessLevels docs after
// being added to src/utils/permissionCatalog.js post-seed. Union-merges
// (adds only, never removes) so any custom additions/removals an admin has
// since made are preserved.
//
// Dry-run by default — pass --apply to write.
// Run from functions/ directory:
//   GOOGLE_APPLICATION_CREDENTIALS=<key path> node scripts/fixAccessLevelDrift.js [--apply]

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const path = require('path');

const APPLY = process.argv.includes('--apply');
const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
if (!keyPath) {
  console.error('Set GOOGLE_APPLICATION_CREDENTIALS to the service account key path.');
  process.exit(1);
}

initializeApp({ credential: cert(require(path.resolve(keyPath))) });
const db = getFirestore();

const FIXES = {
  'role-manager':    ['manage:customers', 'manage:service-reports', 'jobs:assign', 'jobs:vet'],
  'role-supervisor': ['manage:service-reports', 'jobs:assign'],
  'role-staff':      ['manage:service-reports', 'materials:submit-do'],
};

(async () => {
  console.log(APPLY ? '=== APPLY MODE — writing to Firestore ===\n' : '=== DRY RUN — no writes (pass --apply to write) ===\n');

  for (const [levelId, toAdd] of Object.entries(FIXES)) {
    const ref = db.collection('accessLevels').doc(levelId);
    const snap = await ref.get();
    if (!snap.exists) {
      console.log(`${levelId}: NOT FOUND — skipping`);
      continue;
    }
    const current = new Set(snap.data().permissions ?? []);
    const actuallyMissing = toAdd.filter(k => !current.has(k));
    if (actuallyMissing.length === 0) {
      console.log(`${levelId}: already up to date, nothing to add`);
      continue;
    }
    const next = [...current, ...actuallyMissing].sort();
    console.log(`${levelId}: adding [${actuallyMissing.join(', ')}]  (${current.size} → ${next.length} total)`);
    if (APPLY) {
      await ref.update({ permissions: next });
    }
  }

  console.log(APPLY ? '\nDone.' : '\nRe-run with --apply to write these changes.');
})().catch(err => { console.error(err); process.exit(1); });
