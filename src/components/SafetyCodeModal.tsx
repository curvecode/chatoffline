import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ShieldCheck, X } from 'lucide-react';
import type { Translations } from '../i18n';
import type { LocalNodeIdentity, PeerDevice } from '../types';
import { computeCombinedSafetyCode, formatSafetyCode } from '../lib/crypto';
import { getPeerDisplayName } from '../lib/meshRouting';

interface SafetyCodeModalProps {
  peer: PeerDevice | null;
  identity: LocalNodeIdentity;
  t: Translations;
  onClose: () => void;
  onToggleVerified: (peerId: string) => void;
}

export function SafetyCodeModal({
  peer,
  identity,
  t,
  onClose,
  onToggleVerified,
}: SafetyCodeModalProps) {
  const [combined, setCombined] = useState('');

  useEffect(() => {
    if (!peer) return;
    let active = true;
    void computeCombinedSafetyCode(identity.keyFingerprint, peer.keyFingerprint).then((code) => {
      if (active) setCombined(code);
    });
    return () => {
      active = false;
    };
  }, [peer, identity.keyFingerprint]);

  return (
    <AnimatePresence>
      {peer && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {t.safetyModal.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {getPeerDisplayName(peer)} · <span className="font-mono">{peer.deviceAddress}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label={t.safetyModal.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {t.safetyModal.subtitle}
            </p>

            <div className="py-4 px-4 rounded-lg bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-center space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.safetyModal.combinedCode}
              </p>
              <p className="font-mono tabular-nums text-base sm:text-lg font-semibold tracking-wider text-slate-900 dark:text-slate-100 select-all">
                {combined || '•••• •••• •••• •••• •••• ••••'}
              </p>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">{t.safetyModal.yourFingerprint}</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 truncate">
                  {formatSafetyCode(identity.keyFingerprint)}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400 shrink-0">{t.safetyModal.peerFingerprint}</span>
                <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 truncate">
                  {formatSafetyCode(peer.keyFingerprint)}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.safetyModal.algorithm}
            </p>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {t.safetyModal.close}
              </button>
              <button
                type="button"
                onClick={() => onToggleVerified(peer.id)}
                className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                  peer.verifiedFingerprint
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                {peer.verifiedFingerprint ? <Check className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
                {peer.verifiedFingerprint ? t.safetyModal.verifiedDone : t.safetyModal.markVerified}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
