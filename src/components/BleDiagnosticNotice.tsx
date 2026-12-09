import { AlertCircle } from 'lucide-react';
import type { Translations } from '../i18n';
import type { BluetoothDiagnostic } from '../lib/bluetooth';

export function getBleDiagnosticText(diag: BluetoothDiagnostic, t: Translations): string {
  switch (diag.code) {
    case 'insecure-context':
      return t.mesh.bleDiagInsecure;
    case 'in-iframe':
      return t.mesh.bleDiagIframe;
    case 'no-api-ios':
      return t.mesh.bleDiagIOS;
    case 'no-api-brave':
      return t.mesh.bleDiagBrave;
    case 'no-api-firefox':
      return t.mesh.bleDiagFirefox;
    case 'no-api-safari':
      return t.mesh.bleDiagSafari;
    case 'adapter-unavailable':
      return diag.isLinux
        ? `${t.mesh.bleDiagAdapterOff} ${t.mesh.bleDiagLinuxHint}`
        : t.mesh.bleDiagAdapterOff;
    case 'no-api-generic':
      return diag.isLinux
        ? `${t.mesh.bleNotSupported} ${t.mesh.bleDiagLinuxHint}`
        : t.mesh.bleNotSupported;
    case 'ready':
    default:
      return diag.isLinux ? t.mesh.bleDiagLinuxHint : t.mesh.bleDiagReady;
  }
}

interface BleDiagnosticNoticeProps {
  diagnostic: BluetoothDiagnostic | null;
  lastError?: string | null;
  t: Translations;
  className?: string;
}

export function BleDiagnosticNotice({
  diagnostic,
  lastError,
  t,
  className = '',
}: BleDiagnosticNoticeProps) {
  if (!diagnostic && !lastError) return null;
  const needsWarning = Boolean(lastError) || (diagnostic && diagnostic.code !== 'ready');
  const showLinuxHint = diagnostic?.code === 'ready' && diagnostic.isLinux && !lastError;

  if (!needsWarning && !showLinuxHint) return null;

  const message = lastError || (diagnostic ? getBleDiagnosticText(diagnostic, t) : '');

  return (
    <div
      className={`flex items-start gap-2.5 px-4 py-3 rounded-xl border text-xs leading-relaxed ${
        needsWarning
          ? 'bg-amber-50/80 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-900 dark:text-amber-200'
          : 'bg-slate-100/80 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/80 text-slate-600 dark:text-slate-300'
      } ${className}`}
    >
      <AlertCircle
        className={`w-4 h-4 mt-0.5 shrink-0 ${
          needsWarning ? 'text-amber-600 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'
        }`}
      />
      <span className="break-words">{message}</span>
    </div>
  );
}
