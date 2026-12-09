import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Cloud,
  Copy,
  Link2,
  Loader2,
  Lock,
  Share2,
  Wifi,
  X,
} from 'lucide-react';
import type { Translations } from '../i18n';
import type { LocalNodeIdentity, PeerDevice } from '../types';
import {
  createLiveRelayRoom,
  formatRoomCodeDisplay,
  joinLiveRelayRoom,
} from '../lib/liveRelay';
import {
  acceptWebRtcOfferToken,
  completeWebRtcWithAnswerToken,
  createWebRtcOfferToken,
  isWebRtcSupported,
  type WebRtcCallbacks,
} from '../lib/webrtc';

export type P2PModalTab = 'firebase' | 'webrtc';

interface P2PConnectModalProps {
  open: boolean;
  initialTab: P2PModalTab;
  initialRoomCode?: string;
  t: Translations;
  user: User | null;
  identity: LocalNodeIdentity;
  isOnline: boolean;
  offlineOnlyMode: boolean;
  webrtcCallbacks: WebRtcCallbacks;
  onClose: () => void;
  onLoginGoogle: () => Promise<void>;
  onResendVerification: () => Promise<void>;
  onOpenAccountSettings: () => void;
  onPeerReady: (peer: PeerDevice, openChat: boolean, toastKind: 'created' | 'joined' | 'webrtc') => void;
}

function mapFriendlyError(err: unknown, t: Translations): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('INVALID_ROOM_CODE')) return t.p2p.errInvalidRoomCode;
  if (raw.includes('ROOM_NOT_FOUND')) return t.p2p.errRoomNotFound;
  if (raw.includes('ROOM_CLOSED')) return t.p2p.errRoomClosed;
  if (raw.includes('ROOM_FULL')) return t.p2p.errRoomFull;
  if (raw.includes('EMAIL_NOT_VERIFIED')) return t.p2p.errEmailNotVerified;
  if (raw.includes('EXPECTED_OFFER_TOKEN')) return t.p2p.errExpectedOffer;
  if (raw.includes('EXPECTED_ANSWER_TOKEN')) return t.p2p.errExpectedAnswer;
  if (raw.includes('NO_PENDING_OFFER')) return t.p2p.errNoPendingOffer;
  if (raw.includes('INVALID_WEBRTC_TOKEN') || raw.includes('atob') || raw.includes('JSON')) {
    return t.p2p.errInvalidToken;
  }
  if (raw.includes('WEBRTC_UNSUPPORTED')) return t.p2p.webrtcUnsupported;
  return `${t.p2p.errGeneric} (${raw.slice(0, 90)})`;
}

export function P2PConnectModal({
  open,
  initialTab,
  initialRoomCode = '',
  t,
  user,
  identity,
  isOnline,
  offlineOnlyMode,
  webrtcCallbacks,
  onClose,
  onLoginGoogle,
  onResendVerification,
  onOpenAccountSettings,
  onPeerReady,
}: P2PConnectModalProps) {
  const [tab, setTab] = useState<P2PModalTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Firebase E2EE room state
  const [createdRoom, setCreatedRoom] = useState<{
    peer: PeerDevice;
    roomCode: string;
    inviteUrl: string;
  } | null>(null);
  const [joinInput, setJoinInput] = useState('');

  // WebRTC direct P2P state
  const [rtcRole, setRtcRole] = useState<'host' | 'guest'>('host');
  const [offerOut, setOfferOut] = useState('');
  const [answerIn, setAnswerIn] = useState('');
  const [offerIn, setOfferIn] = useState('');
  const [answerOut, setAnswerOut] = useState('');
  const [guestPeer, setGuestPeer] = useState<PeerDevice | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setError(null);
    if (initialRoomCode) {
      setJoinInput(formatRoomCodeDisplay(initialRoomCode));
    }
  }, [open, initialTab, initialRoomCode]);

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    } catch {
      // Fallback: ignore if clipboard blocked in restricted frame
    }
  };

  const handleCreateRoom = async () => {
    if (!user) return;
    setError(null);
    setBusy(true);
    try {
      const res = await createLiveRelayRoom(user, identity);
      setCreatedRoom({ peer: res.peer, roomCode: res.roomCode, inviteUrl: res.inviteUrl });
      onPeerReady(res.peer, false, 'created');
    } catch (err) {
      setError(mapFriendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !joinInput.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const res = await joinLiveRelayRoom(user, identity, joinInput);
      setJoinInput('');
      onPeerReady(res.peer, true, 'joined');
      onClose();
    } catch (err) {
      setError(mapFriendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await onLoginGoogle();
    } catch (err) {
      setError(mapFriendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateOffer = async () => {
    setError(null);
    setBusy(true);
    try {
      const token = await createWebRtcOfferToken(identity);
      setOfferOut(token);
      setAnswerIn('');
    } catch (err) {
      setError(mapFriendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteAnswer = async () => {
    if (!answerIn.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const peer = await completeWebRtcWithAnswerToken(answerIn, webrtcCallbacks);
      onPeerReady(peer, true, 'webrtc');
      setOfferOut('');
      setAnswerIn('');
      onClose();
    } catch (err) {
      setError(mapFriendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptOffer = async () => {
    if (!offerIn.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const res = await acceptWebRtcOfferToken(offerIn, identity, webrtcCallbacks);
      setAnswerOut(res.answerToken);
      setGuestPeer(res.peer);
      onPeerReady(res.peer, false, 'webrtc');
    } catch (err) {
      setError(mapFriendlyError(err, t));
    } finally {
      setBusy(false);
    }
  };

  const rtcSupported = isWebRtcSupported();
  const firebaseAvailable = isOnline && !offlineOnlyMode;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[2px] p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {t.p2p.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {t.p2p.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t.safetyModal.close}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Segmented Tab Switch */}
            <div className="px-5 pt-4 shrink-0">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0B0F17]">
                <button
                  type="button"
                  onClick={() => {
                    setTab('firebase');
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === 'firebase'
                      ? 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Cloud className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.p2p.tabFirebase}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('webrtc');
                    setError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    tab === 'webrtc'
                      ? 'bg-white dark:bg-[#161F2E] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.p2p.tabWebRtc}</span>
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4">
              {error && (
                <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/80 dark:bg-rose-500/10 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <span className="leading-relaxed">{error}</span>
                </div>
              )}

              {tab === 'firebase' ? (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
                    <span>{t.p2p.firebaseIntro}</span>
                  </p>

                  {!firebaseAvailable ? (
                    <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                      {t.p2p.firebaseOfflineNotice}
                    </div>
                  ) : !user ? (
                    <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] space-y-3">
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {t.p2p.firebaseSignInPrompt}
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleGoogleSignIn()}
                          disabled={busy}
                          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{t.settings.signInGoogle}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAccountSettings();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <span>{t.p2p.firebaseOpenSettings}</span>
                        </button>
                      </div>
                    </div>
                  ) : !user.emailVerified ? (
                    <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 space-y-3 text-xs text-amber-900 dark:text-amber-200">
                      <p className="leading-relaxed">{t.p2p.firebaseVerifyPrompt}</p>
                      <button
                        type="button"
                        onClick={() => void onResendVerification()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 font-medium hover:bg-amber-100/80 dark:hover:bg-amber-500/20 transition-colors whitespace-nowrap"
                      >
                        {t.settings.resendVerification}
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* Create Room Card */}
                      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {t.p2p.createRoomTitle}
                          </h3>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {t.p2p.createRoomDesc}
                          </p>
                        </div>

                        {createdRoom ? (
                          <div className="space-y-3 pt-1">
                            <div className="px-3.5 py-2.5 rounded-lg bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                  {t.p2p.roomCodeLabel}
                                </span>
                                <span className="font-mono text-lg font-semibold tracking-wider text-slate-900 dark:text-slate-100 select-all tabular-nums">
                                  {formatRoomCodeDisplay(createdRoom.roomCode)}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => void copyText(formatRoomCodeDisplay(createdRoom.roomCode), 'code')}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111827] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                              >
                                {copiedKey === 'code' ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span>{t.settings.copied}</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>{t.p2p.copyCode}</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void copyText(createdRoom.inviteUrl, 'link')}
                                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                              >
                                {copiedKey === 'link' ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span>{t.settings.copied}</span>
                                  </>
                                ) : (
                                  <>
                                    <Share2 className="w-3.5 h-3.5" />
                                    <span>{t.p2p.copyLink}</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  onPeerReady(createdRoom.peer, true, 'created');
                                  onClose();
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                              >
                                <span>{t.p2p.openRoomChat}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleCreateRoom()}
                            disabled={busy}
                            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap"
                          >
                            {busy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Link2 className="w-3.5 h-3.5" />
                            )}
                            <span>{busy ? t.p2p.creatingRoom : t.p2p.createRoomBtn}</span>
                          </button>
                        )}
                      </div>

                      {/* Hairline Divider */}
                      <div className="flex items-center gap-3 text-[11px] text-slate-400 dark:text-slate-500">
                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                        <span>{t.p2p.orDivider}</span>
                        <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                      </div>

                      {/* Join Room Form */}
                      <form
                        onSubmit={(e) => void handleJoinRoom(e)}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                      >
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {t.p2p.joinRoomTitle}
                        </h3>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={joinInput}
                            onChange={(e) => setJoinInput(e.target.value)}
                            placeholder={t.p2p.joinRoomPlaceholder}
                            className="flex-1 min-w-0 h-10 px-3 rounded-lg text-sm font-mono bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 focus:border-sky-600/60 dark:focus:border-sky-400/60 text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-xs placeholder:text-slate-400"
                          />
                          <button
                            type="submit"
                            disabled={busy || !joinInput.trim()}
                            className="h-10 px-4 rounded-lg bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-slate-900 text-xs font-medium transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                          >
                            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>{busy ? t.p2p.joiningRoom : t.p2p.joinRoomBtn}</span>
                          </button>
                        </div>
                      </form>
                    </>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed flex items-start gap-2">
                    <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.p2p.webrtcIntro}</span>
                  </p>

                  {!rtcSupported ? (
                    <div className="p-3.5 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200">
                      {t.p2p.webrtcUnsupported}
                    </div>
                  ) : (
                    <>
                      {/* Role toggle */}
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRtcRole('host');
                            setError(null);
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                            rtcRole === 'host'
                              ? 'border-sky-600 dark:border-sky-400 bg-sky-50/80 dark:bg-sky-500/10 text-sky-800 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          {t.p2p.roleHost}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRtcRole('guest');
                            setError(null);
                          }}
                          className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                            rtcRole === 'guest'
                              ? 'border-sky-600 dark:border-sky-400 bg-sky-50/80 dark:bg-sky-500/10 text-sky-800 dark:text-sky-300'
                              : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          {t.p2p.roleGuest}
                        </button>
                      </div>

                      {rtcRole === 'host' ? (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {t.p2p.hostStep1Title}
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleGenerateOffer()}
                              disabled={busy}
                              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap"
                            >
                              {busy && !offerOut && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{busy && !offerOut ? t.p2p.generatingToken : t.p2p.hostStep1Btn}</span>
                            </button>

                            {offerOut && (
                              <div className="space-y-2 pt-1">
                                <textarea
                                  readOnly
                                  rows={3}
                                  value={offerOut}
                                  onFocus={(e) => e.target.select()}
                                  className="w-full p-2.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 break-all resize-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => void copyText(offerOut, 'offer')}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  {copiedKey === 'offer' ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>{t.settings.copied}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>{t.p2p.copyOffer}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {t.p2p.hostStep2Title}
                            </p>
                            <textarea
                              rows={3}
                              value={answerIn}
                              onChange={(e) => setAnswerIn(e.target.value)}
                              placeholder={t.p2p.hostStep2Placeholder}
                              className="w-full p-2.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 focus:border-sky-600/60 dark:focus:border-sky-400/60 text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 resize-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleCompleteAnswer()}
                              disabled={busy || !offerOut || !answerIn.trim()}
                              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap"
                            >
                              {busy && offerOut && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{busy && offerOut ? t.p2p.connecting : t.p2p.hostStep2Btn}</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {t.p2p.guestStep1Title}
                            </p>
                            <textarea
                              rows={3}
                              value={offerIn}
                              onChange={(e) => setOfferIn(e.target.value)}
                              placeholder={t.p2p.guestStep1Placeholder}
                              className="w-full p-2.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 focus:border-sky-600/60 dark:focus:border-sky-400/60 text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:text-slate-400 resize-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleAcceptOffer()}
                              disabled={busy || !offerIn.trim()}
                              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap"
                            >
                              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>{busy ? t.p2p.generatingToken : t.p2p.guestStep1Btn}</span>
                            </button>
                          </div>

                          {answerOut && (
                            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {t.p2p.guestStep2Title}
                              </p>
                              <textarea
                                readOnly
                                rows={3}
                                value={answerOut}
                                onFocus={(e) => e.target.select()}
                                className="w-full p-2.5 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 break-all resize-none"
                              />
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                {t.p2p.guestStep2Hint}
                              </p>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => void copyText(answerOut, 'answer')}
                                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                                >
                                  {copiedKey === 'answer' ? (
                                    <>
                                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                      <span>{t.settings.copied}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>{t.p2p.copyAnswer}</span>
                                    </>
                                  )}
                                </button>
                                {guestPeer && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onPeerReady(guestPeer, true, 'webrtc');
                                      onClose();
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                                  >
                                    <span>{t.p2p.openPeerChat}</span>
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
