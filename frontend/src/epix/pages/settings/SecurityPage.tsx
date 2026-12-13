import React, { useState, useEffect, useCallback } from 'react';
import { EpixPage, EpixCard, EpixField } from '../../components/EpixPage';
import { epixSettings } from '../../lib/api';
import { getEpixSupabase } from '../../lib/supabase';
import { Lock, Phone, ShieldCheck, Eye, EyeOff, Check, KeyRound } from 'lucide-react';

const SecurityPage: React.FC = () => {
  // Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  // Contact
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [contactSaving, setContactSaving] = useState(false);

  // 2FA
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollData, setEnrollData] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const supabase = getEpixSupabase();
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setEmail(user.email || '');
        const meta = user.user_metadata || {};
        setName(meta.name || '');
        setPhone(meta.phone || '');
        setTwoFactorEnabled((user.factors || []).some((f) => f.status === 'verified'));
      }
    } catch { /* empty */ }
  }, []);

  useEffect(() => { load(); }, [load]);

  const show = (kind: 'ok' | 'err', text: string) => {
    setNotice({ kind, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const handleChangePassword = async () => {
    if (!newPassword) return show('err', 'Enter a new password.');
    if (newPassword.length < 8) return show('err', 'Password must be at least 8 characters.');
    if (newPassword !== confirmPassword) return show('err', 'Passwords do not match.');
    setPasswordSaving(true);
    try {
      const supabase = getEpixSupabase();
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      show('ok', 'Password updated successfully.');
    } catch (e: any) {
      show('err', e?.message || 'Failed to update password.');
    }
    setPasswordSaving(false);
  };

  const handleUpdateContact = async () => {
    setContactSaving(true);
    try {
      await epixSettings.security.update({ name: name.trim(), phone: phone.trim() });
      show('ok', 'Contact info updated.');
    } catch (e: any) {
      show('err', e?.response?.data?.error || 'Failed to update contact info.');
    }
    setContactSaving(false);
  };

  const startEnroll = async () => {
    setEnrolling(true);
    try {
      const supabase = getEpixSupabase();
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (error) throw error;
      setEnrollData({
        factorId: data.id,
        qr: data.totp?.qr_code || '',
        secret: data.totp?.secret || '',
      });
    } catch (e: any) {
      show('err', e?.message || 'Could not start 2FA setup.');
    }
    setEnrolling(false);
  };

  const verifyEnroll = async () => {
    if (!enrollData || otpCode.length < 6) return;
    setVerifying(true);
    try {
      const supabase = getEpixSupabase();
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enrollData.factorId,
        code: otpCode,
      });
      if (error) throw error;
      setTwoFactorEnabled(true);
      setEnrollData(null);
      setOtpCode('');
      show('ok', 'Two-factor authentication is now enabled.');
    } catch (e: any) {
      show('err', e?.message || 'Invalid code — try again.');
    }
    setVerifying(false);
  };

  const passwordField = (
    label: string,
    value: string,
    onChange: (v: string) => void,
    showPwd: boolean,
    toggle: () => void,
    placeholder: string
  ) => (
    <div>
      <label className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-neutral-400">{label}</label>
      <div className="relative">
        <input
          type={showPwd ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 pr-10 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
        />
        <button
          type="button"
          onClick={toggle}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
          tabIndex={-1}
        >
          {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );

  return (
    <EpixPage title="Security" subtitle="Password, contact details and two-factor authentication">
      {notice && (
        <p className={`rounded-lg px-4 py-3 text-sm ${
          notice.kind === 'ok'
            ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400'
            : 'bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400'
        }`}>
          {notice.text}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-4">
          {/* Change password */}
          <EpixCard title="Change Password" description="Minimum 8 characters">
            <div className="space-y-3">
              {passwordField('Current Password', currentPassword, setCurrentPassword, showCurrent, () => setShowCurrent(!showCurrent), 'Enter current password')}
              {passwordField('New Password', newPassword, setNewPassword, showNew, () => setShowNew(!showNew), 'Min. 8 characters')}
              {passwordField('Confirm New Password', confirmPassword, setConfirmPassword, showConfirm, () => setShowConfirm(!showConfirm), 'Re-enter new password')}
              <button
                onClick={handleChangePassword}
                disabled={passwordSaving}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Lock className="w-4 h-4" />
                {passwordSaving ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </EpixCard>

          {/* Contact info */}
          <EpixCard title="Contact Info" description="How the platform and clients reach you">
            <div className="space-y-3">
              <EpixField label="Display Name" value={name} onChange={setName} placeholder="Your name" />
              <EpixField label="Phone" value={phone} onChange={setPhone} placeholder="+254..." />
              <EpixField label="Email" value={email} onChange={() => {}} disabled hint="Email changes go through Support" />
              <button
                onClick={handleUpdateContact}
                disabled={contactSaving}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-accent-dark/40 px-4 py-2.5 text-sm font-semibold text-accent-dark hover:bg-accent-dark/5 disabled:opacity-50"
              >
                <Phone className="w-4 h-4" />
                {contactSaving ? 'Saving...' : 'Save Contact Info'}
              </button>
            </div>
          </EpixCard>
        </div>

        {/* 2FA */}
        <div className="space-y-4">
          <EpixCard title="Two-Factor Authentication" description="Add a second step at sign-in with an authenticator app">
            <div className="flex items-center gap-3 rounded-lg border border-neutral-200 p-3.5 dark:border-neutral-700">
              <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${
                twoFactorEnabled
                  ? 'bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400'
                  : 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400'
              }`}>
                <ShieldCheck className="w-5 h-5" />
              </span>
              <div className="flex-1">
                <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  2FA is <span className={twoFactorEnabled ? 'text-green-600 dark:text-green-400' : 'text-neutral-500'}>
                    {twoFactorEnabled ? 'ENABLED' : 'DISABLED'}
                  </span>
                </p>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  {twoFactorEnabled
                    ? 'Your account requires an authenticator code at sign-in.'
                    : 'Protect your account with an authenticator app (Google Authenticator, Authy, 1Password).'}
                </p>
              </div>
              {!twoFactorEnabled && !enrollData && (
                <button
                  onClick={startEnroll}
                  disabled={enrolling}
                  className="rounded-lg bg-accent-dark px-3.5 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {enrolling ? 'Starting...' : 'Set up 2FA'}
                </button>
              )}
            </div>

            {enrollData && (
              <div className="mt-4 space-y-3 rounded-lg border border-accent-dark/30 bg-accent-dark/5 p-4">
                <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                  1. Scan this QR with your authenticator app
                </p>
                <div className="flex justify-center">
                  {enrollData.qr ? (
                    <img src={enrollData.qr} alt="2FA QR code" className="h-40 w-40 rounded-lg bg-white p-2" />
                  ) : (
                    <div className="rounded-lg bg-white p-3 text-center">
                      <p className="text-[11px] text-neutral-500">Manual key</p>
                      <p className="font-mono text-sm font-bold break-all">{enrollData.secret}</p>
                    </div>
                  )}
                </div>
                {enrollData.qr && (
                  <p className="text-center text-[11px] text-neutral-500 dark:text-neutral-400">
                    Or enter manually: <span className="font-mono font-semibold">{enrollData.secret}</span>
                  </p>
                )}
                <p className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">
                  2. Enter the 6-digit code
                </p>
                <div className="flex gap-2">
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    inputMode="numeric"
                    className="flex-1 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-3.5 py-2.5 text-center font-mono text-sm tracking-[0.3em] text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-accent-dark"
                  />
                  <button
                    onClick={verifyEnroll}
                    disabled={verifying || otpCode.length < 6}
                    className="flex items-center gap-1.5 rounded-lg bg-accent-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    {verifying ? 'Verifying...' : 'Verify'}
                  </button>
                </div>
                <button
                  onClick={() => { setEnrollData(null); setOtpCode(''); }}
                  className="w-full text-center text-xs text-neutral-500 hover:underline"
                >
                  Cancel setup
                </button>
              </div>
            )}
          </EpixCard>

          <EpixCard title="Security Tips">
            <ul className="space-y-2.5 text-sm text-neutral-600 dark:text-neutral-300">
              <li className="flex gap-2.5">
                <KeyRound className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-dark" />
                Use a unique password you don't reuse on other sites.
              </li>
              <li className="flex gap-2.5">
                <KeyRound className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-dark" />
                Enable 2FA — it blocks sign-in even if your password leaks.
              </li>
              <li className="flex gap-2.5">
                <KeyRound className="mt-0.5 h-4 w-4 flex-shrink-0 text-accent-dark" />
                Sign out on shared computers after every session.
              </li>
            </ul>
          </EpixCard>
        </div>
      </div>
    </EpixPage>
  );
};

export default SecurityPage;
