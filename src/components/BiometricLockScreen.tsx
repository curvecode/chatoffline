import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import type { Translations } from '../i18n';
import type { BiometricConfig } from '../types';
import { verifyBiometricCredential } from '../lib/biometric';
import { verifyPin } from '../lib/crypto';

interface BiometricLockScreenProps {
  config: BiometricConfig;
  t: Translations;
  onUnlock: () => void;
  onUpgradePinHash?: (nextHash: string) => void;
}

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'del'] as const;

export function BiometricLockScreen({
  config,
  t,
  onUnlock,
  onUpgradePinHash,
}: BiometricLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checkingBio, setCheckingBio] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [lockedUntilMs, setLockedUntilMs] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (lockedUntilMs <= Date.now()) {
      setCooldownSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((lockedUntilMs - Date.now()) / 1000));
      setCooldownSec(rem);
    };
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [lockedUntilMs]);

  const handleBiometric = async () => {
    if (!config.credentialId) return;
    setCheckingBio(true);
    setError('');
    const ok = await verifyBiometricCredential(config.credentialId);
    setCheckingBio(false);
    if (ok) {
      setFailedAttempts(0);
      setLockedUntilMs(0);
      onUnlock();
    } else {
      setError(t.lockScreen.biometricFailed);
    }
  };

  const handleDigit = async (key: string) => {
    if (lockedUntilMs > Date.now()) return;
    setError('');
    if (key === 'clear') {
      setPin('');
      return;
    }
    if (key === 'del') {
      setPin((prev) => prev.slice(0, -1));
      return;
    }
    if (pin.length >= 6) return;
    const next = pin + key;
    setPin(next);

    if (next.length === 6 && config.pinHash) {
      const res = await verifyPin(next, config.pinHash);
      if (res.valid) {
        if (res.upgradedHash) {
          onUpgradePinHash?.(res.upgradedHash);
        }
        setFailedAttempts(0);
        setLockedUntilMs(0);
        setPin('');
        onUnlock();
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        if (nextAttempts >= 5) {
          const penaltyMs = Math.min(300_000, 30_000 * 2 ** Math.min(3, nextAttempts - 5));
          setLockedUntilMs(Date.now() + penaltyMs);
        } else {
          setError(t.lockScreen.wrongPin);
        }
        setTimeout(() => setPin(''), 260);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-50 dark:bg-[#0B0F17] p-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-xs flex flex-col items-center text-center space-y-6"
      >
        <div className="w-12 h-12 rounded-xl bg-sky-600/10 dark:bg-sky-400/10 border border-sky-600/20 dark:border-sky-400/20 flex items-center justify-center text-sky-600 dark:text-sky-400">
          <Lock className="w-5 h-5" />
        </div>

        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {t.lockScreen.title}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            {t.lockScreen.subtitle}
          </p>
        </div>

        {config.webAuthnRegistered && config.credentialId && (
          <button
            type="button"
            disabled={checkingBio}
            onClick={() => void handleBiometric()}
            className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-medium transition-colors"
          >
            <Fingerprint className="w-4 h-4" />
            {t.lockScreen.unlockBiometric}
          </button>
        )}

        {config.pinHash && (
          <div className="w-full space-y-5">
            {config.webAuthnRegistered && (
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.lockScreen.usePin}</p>
            )}

            <div className="flex items-center justify-center gap-3" aria-label={t.lockScreen.enterPin}>
              {Array.from({ length: 6 }).map((_, idx) => (
                <span
                  key={idx}
                  className={`w-3 h-3 rounded-full transition-colors duration-150 ${
                    idx < pin.length
                      ? 'bg-sky-600 dark:bg-sky-400'
                      : 'bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700'
                  }`}
                />
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {KEYPAD.map((key) => (
                <button
                  key={key}
                  type="button"
                  disabled={cooldownSec > 0}
                  onClick={() => void handleDigit(key)}
                  className="h-12 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-45 active:scale-95 transition-all flex items-center justify-center font-mono tabular-nums text-base font-medium"
                >
                  {key === 'clear' ? (
                    <span className="font-sans text-xs text-slate-500 dark:text-slate-400">
                      {t.lockScreen.clear}
                    </span>
                  ) : key === 'del' ? (
                    <Delete className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                  ) : (
                    key
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {(cooldownSec > 0 || error) && (
          <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
            {cooldownSec > 0
              ? t.lockScreen.tooManyAttempts.replace('{s}', String(cooldownSec))
              : error}
          </p>
        )}
      </motion.div>
    </div>
  );
}
