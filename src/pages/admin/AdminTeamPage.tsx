import React, { useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Loader2,
  MailPlus,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAppState } from '../../context/AppStateContext';
import type { AdminMemberRecord, AdminPermissions } from '../../types/smm';
import {
  canModifyAdminTarget,
  createDefaultAdminPermissions,
  DEFAULT_OWNER_EMAIL,
  GRANTABLE_PERMISSION_KEYS,
  PERMISSION_META,
  sanitizePermissionsForAdmin,
} from '../../utils/rbac';

export function AdminTeamPage() {
  const {
    userId,
    adminRole,
    teamMembers,
    adminInvites,
    inviteAdmin,
    updateAdminPermissions,
    toggleAdminStatus,
    removeAdmin,
    revokeAdminInvite,
    showToast,
  } = useAppState();

  const [inviteEmail, setInviteEmail] = useState('');
  const [invitePerms, setInvitePerms] = useState<AdminPermissions>(() => createDefaultAdminPermissions());
  const [inviting, setInviting] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [editingMember, setEditingMember] = useState<AdminMemberRecord | null>(null);
  const [draftPerms, setDraftPerms] = useState<AdminPermissions>(() => createDefaultAdminPermissions());
  const [savingPerms, setSavingPerms] = useState(false);

  const [confirmRemove, setConfirmRemove] = useState<AdminMemberRecord | null>(null);
  const [removing, setRemoving] = useState(false);

  const ownerMember = teamMembers.find((m) => m.role === 'owner' || m.email.toLowerCase() === DEFAULT_OWNER_EMAIL);
  const activeAdmins = teamMembers.filter((m) => m.role !== 'owner' && m.email.toLowerCase() !== DEFAULT_OWNER_EMAIL);
  const pendingInvites = adminInvites.filter((i) => i.status === 'Pending');

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inviteEmail.trim().toLowerCase();
    if (!cleaned || !cleaned.includes('@')) {
      showToast('error', 'Invalid email', 'Enter a valid Gmail or Google Workspace address.');
      return;
    }
    setActionFeedback(null);
    setInviting(true);
    const res = await inviteAdmin(cleaned, sanitizePermissionsForAdmin(invitePerms));
    setInviting(false);
    if (res.ok) {
      setActionFeedback({
        ok: true,
        message: `Added admins/${cleaned} to Firestore. They now have ADMIN access upon signing in.`,
      });
      setInviteEmail('');
      setInvitePerms(createDefaultAdminPermissions());
    } else {
      setActionFeedback({
        ok: false,
        message: res.error || 'Failed to save administrator.',
      });
    }
  };

  const openEditPermissions = (member: AdminMemberRecord) => {
    setEditingMember(member);
    setDraftPerms(sanitizePermissionsForAdmin(member.permissions));
  };

  const handleSavePermissions = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSavingPerms(true);
    const ok = await updateAdminPermissions(editingMember.uid, sanitizePermissionsForAdmin(draftPerms));
    setSavingPerms(false);
    if (ok) {
      setEditingMember(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!confirmRemove) return;
    setRemoving(true);
    const ok = await removeAdmin(confirmRemove.uid);
    setRemoving(false);
    if (ok) {
      setConfirmRemove(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Permanent Owner Banner Card */}
      <div
        className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="flex items-start gap-3.5">
          <div
            className="w-11 h-11 rounded-[var(--radius)] flex items-center justify-center shrink-0"
            style={{ background: 'var(--gradient)', color: 'var(--gradient-fg)' }}
          >
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-display font-bold text-[var(--text)]">
                {ownerMember?.email || DEFAULT_OWNER_EMAIL}
              </h2>
              <span
                className="px-2 py-0.5 text-[11px] font-bold rounded uppercase tracking-wide"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--primary)' }}
              >
                Permanent Owner (Super Admin)
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-relaxed">
              Root authority locked by server configuration and Firestore rules. Cannot be removed, suspended, or downgraded by anyone.
            </p>
            {ownerMember?.lastLoginAt && (
              <p className="text-[11px] font-mono text-[var(--text-muted)] mt-1">
                Last authenticated: {ownerMember.lastLoginAt}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold shrink-0" style={{ color: 'var(--success-text)' }}>
          <CheckCircle2 className="w-4 h-4" />
          <span>Full Unconditional Access</span>
        </div>
      </div>

      {/* Invite Admin + Team List Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Invite Admin Form */}
        <form
          onSubmit={handleInviteSubmit}
          className="lg:col-span-5 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] mb-1">
              <MailPlus className="w-4 h-4" />
              <span>Owner-Only Access Control</span>
            </div>
            <h3 className="text-base font-semibold text-[var(--text)]">Add Administrator Gmail</h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 leading-relaxed">
              Saves directly to Firestore at <code className="font-mono">admins/&#123;email&#125;</code>. That user immediately gets ADMIN role on login.
            </p>
          </div>

          {actionFeedback && (
            <div
              role="status"
              className="p-3 rounded-[var(--radius)] text-xs font-mono break-all"
              style={{
                backgroundColor: actionFeedback.ok ? 'var(--success-soft)' : 'var(--danger-soft)',
                color: actionFeedback.ok ? 'var(--success-text)' : 'var(--danger-text)',
              }}
            >
              {actionFeedback.message}
            </div>
          )}

          <div>
            <label htmlFor="invite-admin-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Google / Admin Email Address
            </label>
            <input
              id="invite-admin-email"
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@gmail.com"
              required
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold text-[var(--text)]">Granular Permissions</div>
            <div className="space-y-2">
              {GRANTABLE_PERMISSION_KEYS.map((key) => {
                const meta = PERMISSION_META[key];
                return (
                  <label
                    key={key}
                    className="flex items-start gap-2.5 p-2.5 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] cursor-pointer hover:bg-[var(--card-hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={invitePerms[key]}
                      onChange={(e) =>
                        setInvitePerms((prev) => ({ ...prev, [key]: e.target.checked }))
                      }
                      className="w-4 h-4 mt-0.5 accent-[var(--primary)] shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text)]">{meta.label}</div>
                      <div className="text-[11px] text-[var(--text-muted)] leading-snug">{meta.description}</div>
                    </div>
                  </label>
                );
              })}

              <div className="flex items-start gap-2.5 p-2.5 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] opacity-60">
                <input type="checkbox" checked={false} disabled className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs font-semibold text-[var(--text)]">
                    {PERMISSION_META.manageAdmins.label}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Reserved strictly for the permanent Owner account. Never grantable to sub-admins.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={inviting}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
          >
            {inviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <MailPlus className="w-4 h-4" />}
            <span>{inviting ? 'Saving to Firestore...' : 'Add Admin'}</span>
          </button>
        </form>

        {/* Active Team Members + Pending Invites */}
        <div className="lg:col-span-7 space-y-6">
          <div
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow)' }}
          >
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[var(--text)]">Administrator Roster</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Manage active sub-admins, suspend sessions, or revoke Firebase Auth tokens immediately.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold text-[var(--primary)]">
                {teamMembers.length} member(s)
              </span>
            </div>

            <div className="divide-y divide-[var(--border)]">
              {activeAdmins.length === 0 ? (
                <div className="px-5 py-10 text-center space-y-1.5">
                  <Shield className="w-7 h-7 mx-auto text-[var(--text-muted)]" />
                  <p className="text-sm font-medium text-[var(--text)]">No additional admins added yet</p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Invite a verified Google email on the left to delegate specific panel sections.
                  </p>
                </div>
              ) : (
                activeAdmins.map((member) => {
                  const guard = canModifyAdminTarget({
                    actorRole: adminRole,
                    actorUid: userId,
                    targetUid: member.uid,
                    targetRole: member.role,
                    targetEmail: member.email,
                  });
                  const enabledPerms = GRANTABLE_PERMISSION_KEYS.filter(
                    (k) => member.permissions?.[k]
                  );

                  return (
                    <div key={member.uid} className="p-4 sm:p-5 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--text)] truncate">
                              {member.email}
                            </span>
                            <StatusBadge status={member.status === 'Active' ? 'Active' : 'Suspended'} />
                          </div>
                          <div className="mt-1 text-[11px] font-mono text-[var(--text-muted)] flex flex-wrap gap-x-3 gap-y-0.5">
                            <span>Added: {member.createdAt || '—'}</span>
                            <span>Last Login: {member.lastLoginAt || 'Pending sign-in'}</span>
                          </div>
                        </div>

                        {guard.allowed && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openEditPermissions(member)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--primary)]" />
                              <span>Permissions</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleAdminStatus(
                                  member.uid,
                                  member.status === 'Active' ? 'Suspended' : 'Active'
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
                            >
                              {member.status === 'Active' ? (
                                <>
                                  <UserX className="w-3.5 h-3.5" style={{ color: 'var(--warning-text)' }} />
                                  <span>Suspend</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5" style={{ color: 'var(--success-text)' }} />
                                  <span>Reactivate</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemove(member)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer"
                              style={{ color: 'var(--danger-text)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {enabledPerms.length === 0 ? (
                          <span className="text-[11px] text-[var(--text-muted)]">No permissions assigned</span>
                        ) : (
                          enabledPerms.map((k) => (
                            <span
                              key={k}
                              className="px-2 py-0.5 text-[11px] font-medium rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text)]"
                            >
                              {PERMISSION_META[k].label}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Pending Admin Invites */}
          <div
            className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] overflow-hidden"
            style={{ boxShadow: 'var(--shadow)' }}
          >
            <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[var(--text)]">Pending Admin Invites</h3>
                <p className="text-xs text-[var(--text-muted)]">
                  Accounts auto-promoted to Admin as soon as they sign in with verified Google Auth.
                </p>
              </div>
              <span className="text-xs font-mono text-[var(--text-muted)]">{pendingInvites.length} pending</span>
            </div>

            <div className="divide-y divide-[var(--border)]">
              {adminInvites.length === 0 ? (
                <div className="px-5 py-6 text-center text-xs text-[var(--text-muted)]">
                  No invitations recorded yet.
                </div>
              ) : (
                adminInvites.map((inv) => {
                  const grantedLabels = GRANTABLE_PERMISSION_KEYS.filter(
                    (k) => inv.permissions?.[k]
                  ).map((k) => PERMISSION_META[k].label);
                  return (
                    <div key={inv.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[var(--text)] truncate">{inv.email}</span>
                          <StatusBadge status={inv.status} />
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Invited {inv.createdAt || '—'} · {grantedLabels.length} perm(s):{' '}
                          {grantedLabels.join(', ') || 'None'}
                        </div>
                      </div>
                      {inv.status === 'Pending' && (
                        <button
                          type="button"
                          onClick={() => revokeAdminInvite(inv.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-md border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] cursor-pointer"
                          style={{ color: 'var(--danger-text)' }}
                        >
                          Revoke Invite
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Permissions Modal */}
      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Edit Admin Permissions`}
        subtitle={editingMember?.email}
      >
        <form onSubmit={handleSavePermissions} className="space-y-3">
          {GRANTABLE_PERMISSION_KEYS.map((key) => {
            const meta = PERMISSION_META[key];
            return (
              <label
                key={key}
                className="flex items-start gap-2.5 p-2.5 rounded-[calc(var(--radius)-4px)] border border-[var(--border)] bg-[var(--surface)] cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={draftPerms[key]}
                  onChange={(e) => setDraftPerms((prev) => ({ ...prev, [key]: e.target.checked }))}
                  className="w-4 h-4 mt-0.5 accent-[var(--primary)] shrink-0"
                />
                <div>
                  <div className="text-xs font-semibold text-[var(--text)]">{meta.label}</div>
                  <div className="text-[11px] text-[var(--text-muted)]">{meta.description}</div>
                </div>
              </label>
            );
          })}
          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setEditingMember(null)}
              className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingPerms}
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              {savingPerms ? 'Saving...' : 'Save Permissions'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirm Remove Admin Modal */}
      <Modal
        open={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        title="Remove Administrator?"
        subtitle={`This revokes ${confirmRemove?.email ?? ''} back to a standard user and invalidates active tokens immediately.`}
      >
        <div className="space-y-4">
          <div
            className="p-3 rounded-[var(--radius)] flex items-start gap-2 text-xs"
            style={{ backgroundColor: 'var(--danger-soft)', color: 'var(--danger-text)' }}
          >
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              This deletes <code className="font-mono">admins/{confirmRemove?.email ?? ''}</code> from Firestore so their account immediately reverts to a normal USER.
            </span>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmRemove(null)}
              className="px-4 py-2 text-sm font-medium rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={removing}
              onClick={handleConfirmRemove}
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: 'var(--danger)', color: '#ffffff' }}
            >
              {removing ? 'Revoking...' : 'Confirm Remove'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
