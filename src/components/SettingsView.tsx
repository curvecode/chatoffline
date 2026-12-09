import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Bell,
  Check,
  CloudDownload,
  CloudUpload,
  Copy,
  Download,
  Fingerprint,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Shield,
  Upload,
} from 'lucide-react';
import type { Translations } from '../i18n';
import {
  SCHEMA_LIMITS,
  type AppSettings,
  type BiometricConfig,
  type Language,
  type LocalNodeIdentity,
  type ThemeMode,
} from '../types';
import { formatSafetyCode } from '../lib/crypto';
import { checkPlatformBiometricAvailable } from '../lib/biometric';
import { getNotificationPermission } from '../lib/notifications';
import { firebaseProjectId } from '../lib/firebase';

type AuthTab = 'google' | 'email' | 'phone' | 'apple';

interface SettingsViewProps {
  t: Translations;
  user: User | null;
  identity: LocalNodeIdentity;
  settings: AppSettings;
  biometric: BiometricConfig;
  isOnline: boolean;
  syncing: boolean;
  pendingSyncCount: number;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateIdentity: (displayName: string, deviceName: string) => void;
  onLoginGoogle: () => Promise<void>;
  onLoginApple: () => Promise<void>;
  onLoginEmail: (email: string, password: string, mode: 'login' | 'register') => Promise<void>;
  onResendVerification: () => Promise<void>;
  onLogout: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onPullCloud: () => Promise<void>;
  onRotateKeys: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (raw: string) => void;
  onRegisterBiometric: () => Promise<void>;
  onSavePin: (pin: string) => Promise<void>;
  onDisableLock: () => void;
  onToggleAutoLock: () => void;
  onLockNow: () => void;
  onRequestNotifications: () => Promise<void>;
  onTestNotification: () => void;
}

export function SettingsView({
  t,
  user,
  identity,
  settings,
  biometric,
  isOnline,
  syncing,
  pendingSyncCount,
  onUpdateSettings,
  onUpdateIdentity,
  onLoginGoogle,
  onLoginApple,
  onLoginEmail,
  onResendVerification,
  onLogout,
  onSyncNow,
  onPullCloud,
  onRotateKeys,
  onExportBackup,
  onImportBackup,
  onRegisterBiometric,
  onSavePin,
  onDisableLock,
  onToggleAutoLock,
  onLockNow,
  onRequestNotifications,
  onTestNotification,
}: SettingsViewProps) {
  const [authTab, setAuthTab] = useState<AuthTab>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [displayName, setDisplayName] = useState(identity.displayName);
  const [deviceName, setDeviceName] = useState(identity.deviceName);
  const [pinDraft, setPinDraft] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [copiedKey, setCopiedKey] = useState<'fp' | 'mac' | null>(null);
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission(),
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(identity.displayName);
    setDeviceName(identity.deviceName);
  }, [identity.displayName, identity.deviceName]);

  useEffect(() => {
    void checkPlatformBiometricAvailable().then(setBioAvailable);
  }, []);

  const copyText = (text: string, which: 'fp' | 'mac') => {
    void navigator.clipboard?.writeText(text);
    setCopiedKey(which);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const runAuthAction = async (fn: () => Promise<void>) => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await fn();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setAuthError(
          `${t.settings.providerConsoleHint} (Firebase Console → ${firebaseProjectId} → Authentication → Sign-in method)`,
        );
      } else if (msg.includes('popup-closed-by-user')) {
        setAuthError('');
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleRequestNotif = async () => {
    await onRequestNotifications();
    setNotifPerm(getNotificationPermission());
  };

  const consoleAuthUrl = `https://console.firebase.google.com/project/${firebaseProjectId}/authentication/providers`;

  const languages: Array<{ id: Language; label: string }> = [
    { id: 'vi', label: 'Tiếng Việt' },
    { id: 'en', label: 'English' },
    { id: 'ja', label: '日本語' },
  ];

  const themes: Array<{ id: ThemeMode; label: string }> = [
    { id: 'light', label: t.settings.themeLight },
    { id: 'dark', label: t.settings.themeDark },
    { id: 'system', label: t.settings.themeSystem },
  ];

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-slate-50 dark:bg-[#0B0F17] overflow-y-auto">
      <header className="px-5 sm:px-8 py-5 bg-white dark:bg-[#111827] border-b border-slate-200 dark:border-slate-800 shrink-0">
        <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {t.settings.title}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
          {t.settings.subtitle}
        </p>
      </header>

      <div className="max-w-3xl w-full mx-auto px-5 sm:px-8 py-8 space-y-10">
        {/* 01. Firebase Account & Sign-In */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.accountSection}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.settings.accountDesc}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            {user ? (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {user.displayName || user.email || user.phoneNumber || user.uid}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                    {user.email && <span className="mx-1.5" aria-hidden="true">·</span>}
                    <span
                      className={
                        user.emailVerified
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-amber-600 dark:text-amber-400 font-medium'
                      }
                    >
                      {user.emailVerified ? t.settings.emailVerified : t.settings.emailNotVerified}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!user.emailVerified && user.email && (
                    <button
                      type="button"
                      onClick={() => void runAuthAction(onResendVerification)}
                      disabled={authBusy}
                      className="px-3 py-2 rounded-lg text-xs font-medium border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 whitespace-nowrap"
                    >
                      {t.settings.resendVerification}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void runAuthAction(onLogout)}
                    disabled={authBusy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    {t.settings.signOut}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {t.settings.offlineGuest}
                </p>

                {/* Segmented auth method selector */}
                <div className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17]">
                  {(
                    [
                      { id: 'google', label: t.settings.tabGoogle },
                      { id: 'email', label: t.settings.tabEmail },
                      { id: 'phone', label: t.settings.tabPhone },
                      { id: 'apple', label: t.settings.tabApple },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setAuthTab(tab.id);
                        setAuthError('');
                      }}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate ${
                        authTab === tab.id
                          ? 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {authTab === 'google' && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void runAuthAction(onLoginGoogle)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium transition-colors whitespace-nowrap"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3v2.49h3.18c1.86-1.71 2.94-4.24 2.94-7.24 0-.4-.04-.79-.24-1.17Z"
                        />
                        <path
                          fill="currentColor"
                          fillOpacity="0.85"
                          d="M12.17 21c2.66 0 4.89-.88 6.52-2.39l-3.18-2.49c-.88.59-2.01.94-3.34.94-2.57 0-4.74-1.73-5.52-4.06H3.36v2.56C4.98 18.78 8.32 21 12.17 21Z"
                        />
                        <path
                          fill="currentColor"
                          fillOpacity="0.7"
                          d="M6.65 13a5.64 5.64 0 0 1 0-3.6V6.84H3.36a9.42 9.42 0 0 0 0 8.72L6.65 13Z"
                        />
                        <path
                          fill="currentColor"
                          fillOpacity="0.9"
                          d="M12.17 5.94c1.45 0 2.75.5 3.77 1.47l2.83-2.83C17.05 2.98 14.83 2 12.17 2 8.32 2 4.98 4.22 3.36 7.44L6.65 10c.78-2.33 2.95-4.06 5.52-4.06Z"
                        />
                      </svg>
                      {t.settings.signInGoogle}
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t.settings.providerConsoleHint}
                    </p>
                  </div>
                )}

                {authTab === 'email' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder={t.settings.emailLabel}
                        className="h-10 px-3 text-sm rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder={t.settings.passwordLabel}
                        className="h-10 px-3 text-sm rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={authBusy || !email.trim() || password.length < 6}
                        onClick={() => void runAuthAction(() => onLoginEmail(email, password, 'login'))}
                        className="px-4 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white whitespace-nowrap"
                      >
                        {t.settings.signInBtn}
                      </button>
                      <button
                        type="button"
                        disabled={authBusy || !email.trim() || password.length < 6}
                        onClick={() => void runAuthAction(() => onLoginEmail(email, password, 'register'))}
                        className="px-4 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                      >
                        {t.settings.registerBtn}
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {t.settings.emailGuide}{' '}
                      <a
                        href={consoleAuthUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-700 dark:text-sky-400 underline"
                      >
                        Firebase Console
                      </a>
                    </p>
                  </div>
                )}

                {authTab === 'phone' && (
                  <div className="space-y-3">
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder={t.settings.phoneLabel}
                      className="w-full sm:max-w-xs h-10 px-3 text-sm font-mono rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                    />
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {t.settings.phoneGuide}{' '}
                      <a
                        href={consoleAuthUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-700 dark:text-sky-400 underline"
                      >
                        Firebase Console → Sign-in method
                      </a>
                    </p>
                  </div>
                )}

                {authTab === 'apple' && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void runAuthAction(onLoginApple)}
                      className="px-5 py-2.5 rounded-lg text-sm font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap"
                    >
                      Apple ID
                    </button>
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {t.settings.appleGuide}{' '}
                      <a
                        href={consoleAuthUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-sky-700 dark:text-sky-400 underline"
                      >
                        Firebase Console → Sign-in method
                      </a>
                    </p>
                  </div>
                )}

                {authError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
                    {authError}
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 02. Cloud Sync & Offline Mode */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.syncSection}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.settings.syncDesc}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            <label className="p-5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.offlineOnlyLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.offlineOnlyHint}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.offlineOnlyMode}
                onChange={(e) => onUpdateSettings({ offlineOnlyMode: e.target.checked })}
                className="w-4 h-4 accent-sky-600 rounded shrink-0"
              />
            </label>

            <label className="p-5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.autoSyncLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.autoSyncHint}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.autoSyncOnOnline}
                onChange={(e) => onUpdateSettings({ autoSyncOnOnline: e.target.checked })}
                className="w-4 h-4 accent-sky-600 rounded shrink-0"
              />
            </label>

            <div className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1 tabular-nums">
                <p>
                  {t.settings.lastSynced}:{' '}
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {settings.lastSyncedAt
                      ? new Date(settings.lastSyncedAt).toLocaleString()
                      : t.settings.neverSynced}
                  </span>
                </p>
                <p>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                    {pendingSyncCount}
                  </span>{' '}
                  {t.settings.pendingItems}
                  <span aria-hidden="true" className="mx-1.5">·</span>
                  <span>{isOnline && !settings.offlineOnlyMode ? t.status.onlineReady : t.status.offlineMode}</span>
                </p>
                {!user?.emailVerified && (
                  <p className="text-amber-700 dark:text-amber-400">{t.settings.signInToSync}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={syncing || !user?.emailVerified || settings.offlineOnlyMode || !isOnline}
                  onClick={() => void onPullCloud()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  {t.settings.pullFromCloud}
                </button>
                <button
                  type="button"
                  disabled={syncing || !user?.emailVerified || settings.offlineOnlyMode || !isOnline}
                  onClick={() => void onSyncNow()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white transition-colors whitespace-nowrap"
                >
                  {syncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" />
                  )}
                  {syncing ? t.status.syncing : t.settings.syncNow}
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 03. End-to-End Encryption & Local Backup */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.securitySection}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.settings.securityDesc}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  {t.settings.fingerprintLabel}
                </p>
                <p className="font-mono tabular-nums text-sm font-medium text-slate-900 dark:text-slate-100 break-all select-all">
                  {formatSafetyCode(identity.keyFingerprint)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => copyText(formatSafetyCode(identity.keyFingerprint), 'fp')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                {copiedKey === 'fp' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'fp' ? t.settings.copied : 'Copy'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void onRotateKeys()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {t.settings.rotateKeys}
              </button>
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                {t.settings.exportBackup}
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {t.settings.importBackup}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
        </section>

        {/* 04. Biometric Lock & PIN */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.biometricSection}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.settings.biometricDesc}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {bioAvailable ? t.settings.biometricAvailable : t.settings.biometricUnavailable}
              </p>
              <button
                type="button"
                onClick={() => void onRegisterBiometric()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Fingerprint className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                {t.settings.enableWebAuthn}
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300 block">
                  {t.settings.setPinLabel}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={t.settings.pinPlaceholder}
                  className="w-44 h-10 px-3 text-sm font-mono tracking-widest rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="button"
                disabled={pinDraft.length !== 6}
                onClick={async () => {
                  await onSavePin(pinDraft);
                  setPinDraft('');
                }}
                className="h-10 px-4 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white whitespace-nowrap"
              >
                {t.settings.savePin}
              </button>
            </div>

            {biometric.enabled && (
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {t.settings.autoLockLabel}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.settings.autoLockHint}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={biometric.autoLockOnHide}
                    onChange={onToggleAutoLock}
                    className="w-4 h-4 accent-sky-600 rounded shrink-0"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    {t.settings.lockNow}
                  </button>
                  <button
                    type="button"
                    onClick={onDisableLock}
                    className="px-3.5 py-2 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 whitespace-nowrap"
                  >
                    {t.settings.disableLock}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* 05. Real-Time Push Notifications */}
        <section className="space-y-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.settings.notifySection}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              {t.settings.notifyDesc}
            </p>
          </div>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            <div className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.pushLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.pushHint}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {notifPerm === 'granted' ? (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {t.settings.pushGranted}
                  </span>
                ) : notifPerm === 'denied' ? (
                  <span className="text-xs text-rose-600 dark:text-rose-400">
                    {t.settings.pushDenied}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRequestNotif()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    {t.settings.requestPush}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onTestNotification}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-sky-700 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-500/10 whitespace-nowrap"
                >
                  {t.settings.testNotify}
                </button>
              </div>
            </div>

            <label className="p-5 flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.soundLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.soundHint}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) => onUpdateSettings({ soundEnabled: e.target.checked })}
                className="w-4 h-4 accent-sky-600 rounded shrink-0"
              />
            </label>
          </div>
        </section>

        {/* 06. Appearance & Language */}
        <section className="space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.settings.appearanceSection}
          </h2>

          <div className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
            <div className="p-5 flex flex-wrap items-center justify-between gap-4">
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.settings.themeLabel}
              </span>
              <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] gap-1">
                {themes.map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: mode.id })}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      settings.theme === mode.id
                        ? 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 flex flex-wrap items-center justify-between gap-4">
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {t.settings.languageLabel}
              </span>
              <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17] gap-1">
                {languages.map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    onClick={() => onUpdateSettings({ language: lang.id })}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      settings.language === lang.id
                        ? 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 07. Local Node Identity */}
        <section className="space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            {t.settings.nodeSection}
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onUpdateIdentity(
                displayName.trim().slice(0, SCHEMA_LIMITS.DISPLAY_NAME_MAX) || identity.displayName,
                deviceName.trim().slice(0, SCHEMA_LIMITS.DEVICE_NAME_MAX) || identity.deviceName,
              );
            }}
            className="bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.settings.displayNameLabel}
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.DISPLAY_NAME_MAX}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full h-10 px-3 text-sm rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t.settings.bleNameLabel}
                </label>
                <input
                  type="text"
                  maxLength={SCHEMA_LIMITS.DEVICE_NAME_MAX}
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="w-full h-10 px-3 text-sm font-mono rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 py-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">{t.settings.bleAddressLabel}</span>
              <button
                type="button"
                onClick={() => copyText(identity.deviceAddress, 'mac')}
                className="inline-flex items-center gap-1.5 font-mono text-slate-800 dark:text-slate-200 hover:text-sky-600 dark:hover:text-sky-400"
              >
                <span>{identity.deviceAddress}</span>
                {copiedKey === 'mac' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>

            <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {t.settings.meshRelayLabel}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t.settings.meshRelayHint}
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.meshRelayEnabled}
                onChange={(e) => onUpdateSettings({ meshRelayEnabled: e.target.checked })}
                className="w-4 h-4 accent-sky-600 rounded shrink-0"
              />
            </label>

            <div className="pt-2">
              <button
                type="submit"
                className="px-4 py-2 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-700 text-white transition-colors whitespace-nowrap"
              >
                {t.settings.saveNode}
              </button>
            </div>
          </form>
        </section>

        <footer className="pb-6 text-xs text-slate-400 dark:text-slate-500">
          {t.settings.rulesNote}
        </footer>
      </div>
    </div>
  );
}
