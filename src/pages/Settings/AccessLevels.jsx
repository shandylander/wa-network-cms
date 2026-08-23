import React, { useState } from 'react';
import { PlusIcon, ShieldCheckIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { useAccessLevels } from '../../hooks/useAccessLevels';
import { PERMISSION_CATALOG, ROLE_LEVEL_SEED } from '../../utils/permissionCatalog';
import Button from '../../components/UI/Button';
import AccessLevelModal from './AccessLevelModal';
import styles from './AccessLevels.module.css';

// Catalog permission keys are only copied onto the 6 role-named seed
// levels once, at migration time (see permissionCatalog.js's seedRoles
// comment) — a permission key added to the catalog afterward never
// reaches an existing level on its own. This compares each seed level's
// live permissions against what the catalog says that role should have,
// so a gap like that surfaces here instead of silently breaking a
// feature weeks later (see the 2026-08-23/24 notification-bell incident).
function findDrift(levels) {
  const drift = [];
  Object.entries(ROLE_LEVEL_SEED).forEach(([role, meta]) => {
    const level = levels.find((l) => l.id === meta.id);
    if (!level) return; // seed level itself deleted/renamed — not this check's concern
    const shouldHave = PERMISSION_CATALOG.filter((p) => p.seedRoles.includes(role)).map((p) => p.key);
    const live = new Set(level.permissions ?? []);
    const missing = shouldHave.filter((k) => !live.has(k));
    if (missing.length > 0) drift.push({ level, missing });
  });
  return drift;
}

// Owner/manager only. Not exposed to any other role via the Settings nav
// card, but self-gated here too since routes aren't otherwise guarded
// (matches the existing pattern in UserManagement.jsx) — and matches
// firestore.rules, where accessLevels writes are hard-coded owner/manager,
// never delegable via the permission system itself, to prevent
// self-escalation.
export default function AccessLevels() {
  const { userProfile } = useAuth();
  const { toast } = useToast();
  const isOwnerOrManager = ['owner', 'manager'].includes(userProfile?.role);
  const { levels, loading, saveLevel, deleteLevel } = useAccessLevels();
  const [modal, setModal] = useState(null); // null | 'add' | level object
  const [localLevels, setLocalLevels] = useState(null);
  const [syncing, setSyncing] = useState(false);

  if (!isOwnerOrManager) {
    return <p className={styles.empty}>You don't have access to this page.</p>;
  }

  const displayed = localLevels ?? levels;
  const drift = findDrift(displayed);

  const applyDrift = async () => {
    setSyncing(true);
    try {
      const existingIds = displayed.map((l) => l.id);
      const updated = [];
      for (const { level, missing } of drift) {
        const permissions = [...new Set([...(level.permissions ?? []), ...missing])].sort();
        await saveLevel({ ...level, permissions }, existingIds);
        updated.push({ ...level, permissions });
      }
      setLocalLevels((levels_) => {
        const base = levels_ ?? levels;
        return base.map((l) => updated.find((u) => u.id === l.id) ?? l);
      });
      toast.success(`Synced ${updated.length} access level${updated.length !== 1 ? 's' : ''}`);
    } catch {
      toast.error('Failed to sync some access levels');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaved = (saved) => {
    setLocalLevels((levels_) => {
      const base = levels_ ?? levels;
      const exists = base.find((l) => l.id === saved.id);
      const next = exists ? base.map((l) => (l.id === saved.id ? saved : l)) : [...base, saved];
      return next.sort((a, b) => a.label.localeCompare(b.label));
    });
    setModal(null);
  };

  const handleDeleted = (id) => {
    setLocalLevels((levels_) => (levels_ ?? levels).filter((l) => l.id !== id));
    setModal(null);
  };

  if (loading) return <div className={styles.loadingWrap}><div className={styles.spinner} /></div>;

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Access Levels</h1>
          <p className={styles.sub}>
            {displayed.length} level{displayed.length !== 1 ? 's' : ''} — assign any combination to a user
            in Settings → User Management.
          </p>
        </div>
        <Button size="sm" onClick={() => setModal('add')}>
          <PlusIcon width={16} /> New Level
        </Button>
      </div>

      {drift.length > 0 && (
        <div className={styles.driftBanner}>
          <div>
            <p className={styles.driftTitle}>
              {drift.reduce((n, d) => n + d.missing.length, 0)} permission{drift.reduce((n, d) => n + d.missing.length, 0) !== 1 ? 's' : ''} added
              to the system since these levels were last synced
            </p>
            <p className={styles.driftDetail}>
              {drift.map((d) => `${d.level.label} (${d.missing.length})`).join(' · ')}
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={applyDrift} disabled={syncing}>
            <ArrowPathIcon width={14} /> {syncing ? 'Syncing…' : 'Sync now'}
          </Button>
        </div>
      )}

      {displayed.length === 0 ? (
        <div className={styles.empty}>
          <ShieldCheckIcon className={styles.emptyIcon} />
          <p>No access levels yet. Create one to start assigning fine-grained permissions.</p>
        </div>
      ) : (
        <div className={styles.grid}>
          {displayed.map((level) => (
            <button key={level.id} className={styles.card} onClick={() => setModal(level)}>
              <div className={styles.cardHead}>
                <span className={styles.cardDot} style={{ background: level.color }} />
                <span className={styles.cardLabel}>{level.label}</span>
              </div>
              <span className={styles.cardCount}>
                {(level.permissions ?? []).length} permission{(level.permissions ?? []).length !== 1 ? 's' : ''}
              </span>
            </button>
          ))}
        </div>
      )}

      {modal && (
        <AccessLevelModal
          level={modal === 'add' ? null : modal}
          existingIds={displayed.map((l) => l.id)}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
          saveLevel={saveLevel}
          deleteLevel={deleteLevel}
        />
      )}
    </div>
  );
}
