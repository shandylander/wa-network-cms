import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, addDoc, doc, updateDoc, arrayUnion, Timestamp, onSnapshot } from 'firebase/firestore';
import {
  BellIcon, XMarkIcon, MegaphoneIcon, ExclamationTriangleIcon,
  IdentificationIcon, ShieldExclamationIcon, BanknotesIcon, CalendarDaysIcon, PlusIcon,
} from '@heroicons/react/24/outline';
import { db } from '../../firebase';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useSeverities } from '../../hooks/useAppConfig';
import { getAlerts, SEVERITY_ORDER } from '../../utils/notificationEngine';
import styles from './NotificationBell.module.css';

const TYPE_ICON = {
  cert: IdentificationIcon,
  incident: ShieldExclamationIcon,
  permit: ExclamationTriangleIcon,
  claim: BanknotesIcon,
};

// System notifications (leave/petty-cash submissions) come through as
// type:'announcement' too, but carry a link — give those a more specific
// icon than the generic bulletin megaphone.
function iconFor(alert) {
  if (alert.type === 'announcement') {
    if (alert.link === '/leave') return CalendarDaysIcon;
    if (alert.link === '/petty-cash') return BanknotesIcon;
    return MegaphoneIcon;
  }
  return TYPE_ICON[alert.type] ?? BellIcon;
}

const AUDIENCE_OPTIONS = [
  { value: 'all',        label: 'Everyone' },
  { value: 'management', label: 'Management only' },
  { value: 'own',        label: 'WA! Direct Staff' },
  { value: 'kvm',        label: 'KVM' },
  { value: 'sree',       label: 'Sree Ram' },
  { value: 'habibur',    label: 'Habibur' },
  { value: 'alamin',     label: 'Alamin (Seabiz)' },
];

function Composer({ severities, onClose, onPosted }) {
  const { userProfile } = useAuth();
  const { toast }       = useToast();
  const [message,   setMessage]   = useState('');
  const [severity,  setSeverity]  = useState(severities[0]?.key ?? 'info');
  const [audiences, setAudiences] = useState(['all']);
  const [saving,    setSaving]    = useState(false);

  const toggleAudience = (value) => {
    setAudiences(prev => {
      if (value === 'all') return prev.includes('all') ? [] : ['all'];
      const withoutAll = prev.filter(a => a !== 'all');
      return withoutAll.includes(value)
        ? withoutAll.filter(a => a !== value)
        : [...withoutAll, value];
    });
  };

  const post = async () => {
    if (!message.trim() || audiences.length === 0) return;
    setSaving(true);
    try {
      await addDoc(collection(db, 'announcements'), {
        message: message.trim(),
        severity, audience: audiences,
        createdBy: userProfile.userId,
        createdByName: userProfile.name,
        createdAt: Timestamp.now(),
        readBy: [],
      });
      toast.success('Bulletin sent');
      onPosted();
      onClose();
    } catch {
      toast.error('Failed to send bulletin');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={styles.composer}>
      <textarea
        className={styles.composerInput}
        rows={3}
        placeholder="Safety bulletin, policy update, site notice…"
        value={message}
        onChange={e => setMessage(e.target.value)}
      />
      <select className={styles.composerSelect} value={severity} onChange={e => setSeverity(e.target.value)}>
        {severities.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
      <div className={styles.audienceGrid}>
        {AUDIENCE_OPTIONS.map(o => (
          <label key={o.value} className={styles.audienceOption}>
            <input
              type="checkbox"
              checked={audiences.includes(o.value)}
              onChange={() => toggleAudience(o.value)}
              disabled={o.value !== 'all' && audiences.includes('all')}
            />
            {o.label}
          </label>
        ))}
      </div>
      <p className={styles.composerHint}>
        Need to attach a photo or PDF? Use "View all announcements" → New Bulletin instead.
      </p>
      <div className={styles.composerActions}>
        <button className={styles.composerCancel} onClick={onClose}>Cancel</button>
        <button
          className={styles.composerSend}
          onClick={post}
          disabled={saving || !message.trim() || audiences.length === 0}
        >
          {saving ? 'Sending…' : 'Send Bulletin'}
        </button>
      </div>
    </div>
  );
}

export default function NotificationBell() {
  const { userProfile } = useAuth();
  const { can }          = usePermissions();
  const navigate          = useNavigate();
  const { severities }    = useSeverities();
  const [alerts,    setAlerts]    = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [open,      setOpen]      = useState(false);
  const [composing, setComposing] = useState(false);
  const ref = useRef(null);

  const load = useCallback(async () => {
    if (!userProfile) return;
    setLoading(true);
    try {
      const a = await getAlerts(userProfile);
      // Severity first, then most-recent-first within a tier. Only
      // announcement-type alerts (bulletins, leave/petty-cash system
      // notices) carry createdAt — standing alerts (cert expiry, open
      // incidents, pending claims) have none and sort after dated ones in
      // the same tier, since they're ongoing issues rather than new events.
      a.sort((x, y) => {
        const sev = (SEVERITY_ORDER[x.severity] ?? 9) - (SEVERITY_ORDER[y.severity] ?? 9);
        if (sev !== 0) return sev;
        const xt = x.createdAt?.toMillis ? x.createdAt.toMillis() : 0;
        const yt = y.createdAt?.toMillis ? y.createdAt.toMillis() : 0;
        return yt - xt;
      });
      setAlerts(a);
    } finally {
      setLoading(false);
    }
  }, [userProfile]);

  // Initial load
  useEffect(() => { load(); }, [load]);

  // Re-run whenever the announcements collection changes (real-time badge updates)
  useEffect(() => {
    if (!userProfile) return;
    const unsub = onSnapshot(collection(db, 'announcements'), () => load(), () => {});
    return unsub;
  }, [userProfile, load]);

  useEffect(() => {
    const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) { setOpen(false); setComposing(false); } };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const dismissAnnouncement = async (alert) => {
    try {
      await updateDoc(doc(db, 'announcements', alert.docId), { readBy: arrayUnion(userProfile.userId) });
      setAlerts(prev => prev.filter(a => a.id !== alert.id));
    } catch { /* ignore */ }
  };

  // Bulletins/system-notices with a link (leave, petty cash, or a future
  // bulletin type) navigate there in addition to being marked read; plain
  // bulletins with no link just acknowledge in place, as before.
  const handleClick = (alert) => {
    if (alert.type === 'announcement') {
      dismissAnnouncement(alert);
      if (alert.link) { setOpen(false); navigate(alert.link); }
      return;
    }
    setOpen(false);
    if (alert.link) navigate(alert.link);
  };

  const severityColor = (key) => severities.find(s => s.key === key)?.color ?? 'var(--text-sec)';

  return (
    <div className={styles.wrap} ref={ref}>
      <button className={styles.bellBtn} onClick={() => setOpen(o => !o)} aria-label="Notifications">
        <BellIcon width={20} />
        {alerts.length > 0 && <span className={styles.badge}>{alerts.length > 9 ? '9+' : alerts.length}</span>}
      </button>

      {open && (
        <div className={styles.panel}>
          <div className={styles.panelHead}>
            <span className={styles.panelTitle}>Notifications</span>
            {can('manage:announcements') && !composing && (
              <button className={styles.newBtn} onClick={() => setComposing(true)}>
                <PlusIcon width={13} /> Bulletin
              </button>
            )}
          </div>

          {composing && <Composer severities={severities} onClose={() => setComposing(false)} onPosted={load} />}

          <div className={styles.list}>
            {loading ? (
              <p className={styles.empty}>Loading…</p>
            ) : alerts.length === 0 ? (
              <p className={styles.empty}>You're all caught up.</p>
            ) : (
              alerts.map(a => {
                const Icon = iconFor(a);
                return (
                  <button
                    key={a.id}
                    className={styles.item}
                    onClick={() => handleClick(a)}
                  >
                    <Icon width={16} className={styles.itemIcon} style={{ color: severityColor(a.severity) }} />
                    <span className={styles.itemText}>{a.message}</span>
                    {a.type === 'announcement' && <XMarkIcon width={14} className={styles.itemDismiss} />}
                  </button>
                );
              })
            )}
          </div>
          <button className={styles.viewAll} onClick={() => { setOpen(false); navigate('/announcements'); }}>
            View all announcements →
          </button>
        </div>
      )}
    </div>
  );
}
