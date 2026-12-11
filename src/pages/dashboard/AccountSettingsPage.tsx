import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAppState } from '../../context/AppStateContext';
import { useTheme } from '../../context/ThemeContext';

const PREFS_STORAGE_PREFIX = 'ghourismm_user_prefs_';

interface AccountPrefs {
  timezone: string;
  notifyOrders: boolean;
  notifyTickets: boolean;
}

const DEFAULT_PREFS: AccountPrefs = {
  timezone: 'UTC+05:00 (Pakistan / PKT)',
  notifyOrders: true,
  notifyTickets: true,
};

function loadAccountPrefs(uid: string): AccountPrefs {
  if (!uid || typeof window === 'undefined') return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(`${PREFS_STORAGE_PREFIX}${uid}`);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<AccountPrefs>;
    return {
      timezone: typeof parsed.timezone === 'string' && parsed.timezone ? parsed.timezone : DEFAULT_PREFS.timezone,
      notifyOrders: typeof parsed.notifyOrders === 'boolean' ? parsed.notifyOrders : DEFAULT_PREFS.notifyOrders,
      notifyTickets: typeof parsed.notifyTickets === 'boolean' ? parsed.notifyTickets : DEFAULT_PREFS.notifyTickets,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function AccountSettingsPage() {
  const { userId, userName, userEmail, updateUserProfile, updatePasswordAction, showToast } = useAppState();
  const { themeId, themes, setTheme, resetUserThemeToDefault } = useTheme();

  const [name, setName] = useState(userName);
  const [timezone, setTimezone] = useState(() => loadAccountPrefs(userId).timezone);
  const [notifyOrders, setNotifyOrders] = useState(() => loadAccountPrefs(userId).notifyOrders);
  const [notifyTickets, setNotifyTickets] = useState(() => loadAccountPrefs(userId).notifyTickets);

  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');

  useEffect(() => {
    if (userName && userName !== 'Guest') {
      setName(userName);
    }
  }, [userName]);

  useEffect(() => {
    const prefs = loadAccountPrefs(userId);
    setTimezone(prefs.timezone);
    setNotifyOrders(prefs.notifyOrders);
    setNotifyTickets(prefs.notifyTickets);
  }, [userId]);

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (userId) {
        window.localStorage.setItem(
          `${PREFS_STORAGE_PREFIX}${userId}`,
          JSON.stringify({ timezone, notifyOrders, notifyTickets })
        );
      }
    } catch {
      // Ignore storage errors
    }
    await updateUserProfile(name);
  };

  const handlePwdSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPwd.length < 8) {
      showToast('error', 'Password too short', 'New password must be at least 8 characters.');
      return;
    }
    if (newPwd !== confirmPwd) {
      showToast('error', 'Passwords do not match', 'Confirm password must match the new password.');
      return;
    }
    const res = await updatePasswordAction(newPwd);
    if (!res.ok) {
      showToast('error', 'Password update failed', res.error);
      return;
    }
    setNewPwd('');
    setConfirmPwd('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-7 space-y-6">
        <form
          onSubmit={handleProfileSave}
          className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Profile Information</h2>
            <p className="text-xs text-[var(--text-muted)]">Update your display name and reporting preferences.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="acc-name" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Full Name
              </label>
              <input
                id="acc-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
              />
            </div>
            <div>
              <label htmlFor="acc-email" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Email Address (Verified Identity)
              </label>
              <input
                id="acc-email"
                type="email"
                value={userEmail}
                readOnly
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] opacity-80"
              />
            </div>
          </div>

          <div>
            <label htmlFor="acc-tz" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
              Timezone
            </label>
            <select
              id="acc-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
            >
              <option>UTC+05:00 (Pakistan / PKT)</option>
              <option>UTC-08:00 (Pacific Time)</option>
              <option>UTC-05:00 (Eastern Time)</option>
              <option>UTC+00:00 (London / UTC)</option>
              <option>UTC+04:00 (Dubai)</option>
              <option>UTC+08:00 (Singapore)</option>
            </select>
          </div>

          <div className="pt-2 space-y-2.5 border-t border-[var(--border)]">
            <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
              <span className="text-[var(--text)]">Email me on partial or canceled orders</span>
              <input
                type="checkbox"
                checked={notifyOrders}
                onChange={(e) => setNotifyOrders(e.target.checked)}
                className="w-4 h-4 accent-[var(--primary)]"
              />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm cursor-pointer">
              <span className="text-[var(--text)]">Email me when support replies to a ticket</span>
              <input
                type="checkbox"
                checked={notifyTickets}
                onChange={(e) => setNotifyTickets(e.target.checked)}
                className="w-4 h-4 accent-[var(--primary)]"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] cursor-pointer"
              style={{ backgroundColor: 'var(--primary)', color: 'var(--primary-fg)' }}
            >
              Save Changes
            </button>
          </div>
        </form>

        <form
          onSubmit={handlePwdSave}
          className="p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
          style={{ boxShadow: 'var(--shadow)' }}
        >
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Security & Password</h2>
            <p className="text-xs text-[var(--text-muted)]">Rotate your login password periodically.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="acc-new-pwd" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                New Password (min. 8 chars)
              </label>
              <input
                id="acc-new-pwd"
                type="password"
                value={newPwd}
                onChange={(e) => setNewPwd(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
            <div>
              <label htmlFor="acc-confirm-pwd" className="block text-xs font-semibold text-[var(--text)] mb-1.5">
                Confirm New Password
              </label>
              <input
                id="acc-confirm-pwd"
                type="password"
                value={confirmPwd}
                onChange={(e) => setConfirmPwd(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-semibold rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)] text-[var(--text)] cursor-pointer"
            >
              Update Password
            </button>
          </div>
        </form>
      </div>

      {/* Personal Theme Preference Card */}
      <div
        className="lg:col-span-5 p-5 sm:p-6 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--card)] space-y-4"
        style={{ boxShadow: 'var(--shadow)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[var(--text)]">Appearance Preference</h2>
            <p className="text-xs text-[var(--text-muted)]">Stored locally in your browser without flicker.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              resetUserThemeToDefault();
              showToast('info', 'Reset to site default theme');
            }}
            className="text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
          >
            Use Site Default
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
          {themes.map((t) => {
            const active = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTheme(t.id)}
                className={`flex items-center justify-between gap-3 p-3 rounded-[var(--radius)] border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--card-hover)]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1 p-1.5 rounded-md border border-[var(--border)] bg-[var(--card)]">
                    {t.preview.map((hex, idx) => (
                      <span
                        key={idx}
                        className="w-3 h-3 rounded-full border border-black/10"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[var(--text)]">{t.name}</div>
                    <div className="text-xs text-[var(--text-muted)]">{t.tagline}</div>
                  </div>
                </div>
                {active && <Check className="w-4 h-4 text-[var(--primary)] shrink-0" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
