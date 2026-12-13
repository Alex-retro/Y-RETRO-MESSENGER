import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  Camera,
  Download,
  ExternalLink,
  FileUp,
  Link2,
  Mic,
  MicOff,
  MonitorUp,
  Music,
  Phone,
  PhoneOff,
  Send,
  Smile,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import {
  ActiveCall,
  CallMode,
  ChatMessage,
  ContactEntry,
  IncomingCall,
  UserProfile,
} from '../types/messenger';
import {
  PRESENCE_META,
  RETRO_EMOTICONS,
  formatBytes,
  getAvatarSrc,
  renderEmoticonsInText,
} from '../utils/emoticons';

interface ChatCallWindowProps {
  me: UserProfile;
  contact: ContactEntry | null;
  contactProfile: UserProfile | null;
  messages: ChatMessage[];
  peerTyping: boolean;
  buzzShaking: boolean;
  incomingCall: IncomingCall | null;
  activeCall: ActiveCall | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onSendMessage: (text: string) => Promise<void>;
  onSendBuzz: () => Promise<void>;
  onTypingChange: (isTyping: boolean) => void;
  onShareFile: (file: File) => Promise<void>;
  onShareLink: (url: string, title: string) => Promise<void>;
  onStartCall: (uid: string, mode: CallMode) => Promise<void>;
  onAcceptCall: (asVideo: boolean) => Promise<void>;
  onRejectCall: () => void;
  onHangupCall: () => Promise<void>;
  onToggleMic: () => void;
  onToggleCamera: () => void;
  onToggleScreenShare: () => Promise<void>;
  onCaptureScreenSnapshot: () => Promise<void>;
  onCopyInviteLink: () => void;
}

export function ChatCallWindow({
  me,
  contact,
  contactProfile,
  messages,
  peerTyping,
  buzzShaking,
  incomingCall,
  activeCall,
  localStream,
  remoteStream,
  onSendMessage,
  onSendBuzz,
  onTypingChange,
  onShareFile,
  onShareLink,
  onStartCall,
  onAcceptCall,
  onRejectCall,
  onHangupCall,
  onToggleMic,
  onToggleCamera,
  onToggleScreenShare,
  onCaptureScreenSnapshot,
  onCopyInviteLink,
}: ChatCallWindowProps) {
  const [draft, setDraft] = useState('');
  const [showEmoticons, setShowEmoticons] = useState(false);
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, peerTyping]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeCall?.status]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
    }
  }, [remoteStream, activeCall?.status]);

  useEffect(() => {
    if (!activeCall || activeCall.status !== 'connected' || !activeCall.startedAt) {
      setCallSeconds(0);
      return;
    }
    const tick = () => {
      setCallSeconds(Math.floor((Date.now() - activeCall.startedAt!) / 1000));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [activeCall?.status, activeCall?.startedAt]);

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const formatTimestamp = (ts?: { seconds: number } | null) => {
    const d = ts?.seconds ? new Date(ts.seconds * 1000) : new Date();
    return d.toLocaleTimeString('ro-RO', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    onTypingChange(true);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => onTypingChange(false), 1600);
  };

  const handleSubmitMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    onTypingChange(false);
    await onSendMessage(trimmed);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setUploading(true);
    try {
      await onShareFile(file);
    } finally {
      setUploading(false);
    }
  };

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkUrl.trim()) return;
    const normalized = /^https?:\/\//i.test(linkUrl.trim())
      ? linkUrl.trim()
      : `https://${linkUrl.trim()}`;
    await onShareLink(normalized, linkTitle.trim() || normalized);
    setLinkUrl('');
    setLinkTitle('');
    setShowLinkForm(false);
  };

  const presence = contactProfile?.presence || 'offline';
  const presenceMeta = PRESENCE_META[presence];

  return (
    <section
      className={`yim-window rounded-lg flex flex-col h-full overflow-hidden ${
        buzzShaking ? 'animate-yim-buzz' : ''
      }`}
    >
      {/* Title Bar */}
      <div className="yim-titlebar px-4 py-2 flex items-center justify-between text-white shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-bold text-sm truncate">
            {contact
              ? `${contact.nickname} (@${contact.yahooId}) — Mesaj Instant`
              : 'Y!Retro Messenger — Spațiu de conversație'}
          </span>
        </div>
        {contact && (
          <span className="text-xs font-medium text-purple-100 whitespace-nowrap shrink-0">
            {presenceMeta.iconGlyph} {presenceMeta.label}
          </span>
        )}
      </div>

      {/* Incoming Call Banner (visible regardless of selected contact) */}
      {incomingCall && (
        <div className="bg-[#3d1166] text-white px-4 py-3 border-b border-[#2c0a4a] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <img
              src={getAvatarSrc(incomingCall.fromAvatar)}
              alt={incomingCall.fromName}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg border border-purple-300 object-cover"
            />
            <div>
              <p className="font-display font-bold text-sm">
                Apel {incomingCall.mode === 'video' ? 'video' : incomingCall.mode === 'screen' ? 'partajare ecran' : 'vocal'} de la {incomingCall.fromName}
              </p>
              <p className="text-xs text-purple-200">@{incomingCall.fromYahooId} sună acum...</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onAcceptCall(false)}
              className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Răspunde Audio</span>
            </button>
            <button
              type="button"
              onClick={() => void onAcceptCall(true)}
              className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Răspunde Video</span>
            </button>
            <button
              type="button"
              onClick={onRejectCall}
              className="px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Respinge</span>
            </button>
          </div>
        </div>
      )}

      {!contact ? (
        /* Empty Workspace State */
        <div className="flex-1 bg-white flex flex-col items-center justify-center p-8 text-center space-y-5">
          <img
            src={getAvatarSrc(me.avatarId)}
            alt={me.displayName}
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-xl border-2 border-[#5e1b96] object-cover shadow-sm"
          />
          <div className="max-w-md space-y-2">
            <h2 className="font-display font-bold text-xl text-slate-900">
              Selectează un contact pentru a începe
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Alege un prieten din lista clasică din stânga pentru a trimite mesaje cu emoticoane retro, a da un BUZZ!, a iniția un apel audio/video sau a partaja ecranul și fișiere.
            </p>
          </div>
          <button
            type="button"
            onClick={onCopyInviteLink}
            className="px-4 py-2 rounded-md bg-[#5e1b96] hover:bg-[#4b1479] text-white text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Link2 className="w-4 h-4" />
            <span>Copiază linkul de invitație pentru prieteni</span>
          </button>
        </div>
      ) : (
        <>
          {/* Contact Identity & Classic Toolbar */}
          <div className="bg-[#f4f1fa] border-b border-[#d4cce3] px-4 py-2.5 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={getAvatarSrc(contactProfile?.avatarId)}
                  alt={contact.nickname}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-md border border-[#9e8cc2] object-cover shrink-0 bg-white"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display font-bold text-sm text-slate-900 truncate">
                      {contact.nickname}
                    </h2>
                    <span className="text-xs font-mono text-slate-500">
                      @{contact.yahooId}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 truncate">
                    {contactProfile?.customStatus
                      ? `${contactProfile.customStatusEmoji || ''} ${contactProfile.customStatus}`
                      : `Stare: ${presenceMeta.label}`}
                  </p>
                  {contactProfile?.listeningTo && (
                    <p className="text-[11px] text-[#5e1b96] flex items-center gap-1 truncate">
                      <Music className="w-3 h-3 shrink-0" />
                      <span className="truncate">{contactProfile.listeningTo}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Single-line Retro Action Toolbar */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                disabled={!!activeCall}
                onClick={() => void onStartCall(contact.contactUid, 'audio')}
                className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-700" />
                <span>Apel Vocal</span>
              </button>
              <button
                type="button"
                disabled={!!activeCall}
                onClick={() => void onStartCall(contact.contactUid, 'video')}
                className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Video className="w-3.5 h-3.5 text-sky-700" />
                <span>Apel Video</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  activeCall
                    ? void onToggleScreenShare()
                    : void onStartCall(contact.contactUid, 'screen')
                }
                className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <MonitorUp className="w-3.5 h-3.5 text-[#5e1b96]" />
                <span>
                  {activeCall?.screenSharing ? 'Oprește ecranul' : 'Partajează Ecran'}
                </span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <FileUp className="w-3.5 h-3.5 text-[#5e1b96]" />
                <span>{uploading ? 'Se încarcă...' : 'Partajează Fișier'}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowLinkForm((v) => !v)}
                className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5 text-[#5e1b96]" />
                <span>Partajează Link</span>
              </button>
              <button
                type="button"
                onClick={() => void onSendBuzz()}
                className="px-3 py-1.5 rounded border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 font-display font-extrabold text-xs flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>BUZZ!</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />

            {showLinkForm && (
              <form
                onSubmit={(e) => void handleLinkSubmit(e)}
                className="p-2.5 rounded bg-white border border-[#cfc7de] flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://exemplu.ro/resursa"
                  className="flex-1 min-w-[180px] px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#5e1b96]"
                />
                <input
                  type="text"
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="Titlu opțional..."
                  className="w-40 px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#5e1b96]"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-[#5e1b96] text-white text-xs font-medium hover:bg-[#4b1479] cursor-pointer whitespace-nowrap"
                >
                  Trimite link
                </button>
                <button
                  type="button"
                  onClick={() => setShowLinkForm(false)}
                  className="p-1.5 rounded hover:bg-slate-100 text-slate-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            )}
          </div>

          {/* Active Call & Screen Share Stage */}
          {activeCall && (
            <div className="bg-[#160f24] text-white p-3 border-b border-[#3a285e] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-display font-semibold">
                    {activeCall.status === 'dialing'
                      ? `Se apelează ${activeCall.peerName}...`
                      : `În apel cu ${activeCall.peerName}`}
                  </span>
                  {activeCall.screenSharing && (
                    <span className="text-sky-300">· Partajezi ecranul</span>
                  )}
                  {activeCall.remoteScreenSharing && (
                    <span className="text-emerald-300">· Ecran partajat de {activeCall.peerName}</span>
                  )}
                </div>
                <span className="font-mono text-purple-200">
                  {activeCall.status === 'connected' ? formatDuration(callSeconds) : 'Conectare...'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <div className="md:col-span-2 relative rounded bg-[#0c0814] border border-purple-900/60 overflow-hidden h-48 flex items-center justify-center">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain"
                  />
                  {!remoteStream && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-purple-200">
                      <img
                        src={getAvatarSrc(activeCall.peerAvatar)}
                        alt={activeCall.peerName}
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg border border-purple-400 object-cover"
                      />
                      <span className="text-xs">
                        {activeCall.status === 'dialing' ? 'Așteaptă răspuns...' : 'Stream audio activ'}
                      </span>
                    </div>
                  )}
                </div>
                <div className="relative rounded bg-[#0c0814] border border-purple-900/60 overflow-hidden h-48 flex items-center justify-center">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-1.5 left-2 text-[11px] bg-black/60 px-1.5 py-0.5 rounded text-slate-200">
                    Tu ({me.yahooId})
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={onToggleMic}
                  className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    activeCall.micMuted
                      ? 'bg-rose-700 text-white'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  {activeCall.micMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                  <span>{activeCall.micMuted ? 'Microfon oprit' : 'Microfon'}</span>
                </button>
                <button
                  type="button"
                  onClick={onToggleCamera}
                  className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    !activeCall.cameraEnabled
                      ? 'bg-white/10 hover:bg-white/20 text-slate-200'
                      : 'bg-sky-600 hover:bg-sky-500 text-white'
                  }`}
                >
                  {activeCall.cameraEnabled ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                  <span>{activeCall.cameraEnabled ? 'Cameră activă' : 'Pornește camera'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onToggleScreenShare()}
                  className={`px-3 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    activeCall.screenSharing
                      ? 'bg-purple-600 hover:bg-purple-500 text-white'
                      : 'bg-white/15 hover:bg-white/25 text-white'
                  }`}
                >
                  <MonitorUp className="w-3.5 h-3.5" />
                  <span>{activeCall.screenSharing ? 'Oprește ecranul' : 'Partajează ecran'}</span>
                </button>
                {activeCall.screenSharing && (
                  <button
                    type="button"
                    onClick={() => void onCaptureScreenSnapshot()}
                    className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Trimite captură în chat</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void onHangupCall()}
                  className="px-3.5 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                  <span>Închide apelul</span>
                </button>
              </div>
            </div>
          )}

          {/* Message Transcript */}
          <div className="flex-1 overflow-y-auto bg-white p-4 space-y-2.5">
            {messages.length === 0 && (
              <div className="py-12 text-center text-xs text-slate-500">
                Niciun mesaj încă cu {contact.nickname}. Trimite un salut clasic sau un BUZZ!
              </div>
            )}

            {messages.map((msg) => {
              const isMe = msg.senderId === me.uid;
              const timeStr = formatTimestamp(msg.createdAt);

              if (msg.type === 'buzz') {
                return (
                  <div
                    key={msg.id}
                    className="py-1.5 px-3 rounded bg-rose-50 border border-rose-200 flex items-center gap-2"
                  >
                    <span className="font-mono text-[11px] text-slate-500">[{timeStr}]</span>
                    <span className="font-display font-extrabold text-sm text-rose-700 tracking-wide">
                      {msg.senderName}: BUZZ!!!
                    </span>
                  </div>
                );
              }

              if (msg.type === 'call_log') {
                return (
                  <div
                    key={msg.id}
                    className="py-1 px-2.5 text-xs text-slate-500 flex items-center gap-2 border-y border-slate-100"
                  >
                    <span className="font-mono text-[11px]">[{timeStr}]</span>
                    <Phone className="w-3.5 h-3.5 text-[#5e1b96]" />
                    <span>{msg.text}</span>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="text-sm leading-relaxed space-y-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      [{timeStr}]
                    </span>
                    <span
                      className={`font-semibold text-xs shrink-0 ${
                        isMe ? 'text-slate-700' : 'text-[#5e1b96]'
                      }`}
                    >
                      {msg.senderName}:
                    </span>
                    <span className="text-slate-900 break-words">
                      {renderEmoticonsInText(msg.text)}
                    </span>
                  </div>

                  {msg.type === 'share_file' && msg.shareUrl && (
                    <div className="ml-16 p-2.5 rounded border border-[#d4cce3] bg-[#faf8fd] max-w-sm space-y-2">
                      {msg.shareMime?.startsWith('image/') && (
                        <img
                          src={msg.shareUrl}
                          alt={msg.shareName || 'Imagine partajată'}
                          referrerPolicy="no-referrer"
                          className="max-h-52 rounded border border-slate-200 object-contain bg-white"
                        />
                      )}
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">
                            {msg.shareName || 'Fișier partajat'}
                          </p>
                          {typeof msg.shareSize === 'number' && (
                            <p className="text-[11px] font-mono text-slate-500">
                              {formatBytes(msg.shareSize)}
                            </p>
                          )}
                        </div>
                        <a
                          href={msg.shareUrl}
                          download={msg.shareName || true}
                          target="_blank"
                          rel="noreferrer"
                          className="yim-toolbar-btn px-2.5 py-1 rounded text-xs font-medium text-[#5e1b96] flex items-center gap-1 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Descarcă</span>
                        </a>
                      </div>
                    </div>
                  )}

                  {msg.type === 'share_link' && msg.shareUrl && (
                    <div className="ml-16 p-2.5 rounded border border-[#d4cce3] bg-[#faf8fd] max-w-sm flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          {msg.shareName || msg.shareUrl}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{msg.shareUrl}</p>
                      </div>
                      <a
                        href={msg.shareUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="yim-toolbar-btn px-2.5 py-1 rounded text-xs font-medium text-[#5e1b96] flex items-center gap-1 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Deschide</span>
                      </a>
                    </div>
                  )}
                </div>
              );
            })}

            {peerTyping && (
              <p className="text-xs italic text-slate-500 pt-1">
                {contact.nickname} scrie un mesaj...
              </p>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Classic Composer & Emoticon Picker */}
          <div className="bg-[#f4f1fa] border-t border-[#d4cce3] p-3 space-y-2 relative shrink-0">
            {showEmoticons && (
              <div className="absolute bottom-28 left-3 z-20 bg-white border border-[#b9b1ca] rounded-md shadow-lg p-2.5 w-72">
                <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-slate-100">
                  <span className="text-xs font-semibold text-[#451770]">
                    Emoticoane clasice retro
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowEmoticons(false)}
                    className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {RETRO_EMOTICONS.map((em) => (
                    <button
                      key={em.code}
                      type="button"
                      title={`${em.label} (${em.code})`}
                      onClick={() => {
                        setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${em.code} `);
                        setShowEmoticons(false);
                      }}
                      className="p-1.5 rounded hover:bg-purple-100 text-base flex items-center justify-center cursor-pointer"
                    >
                      {em.glyph}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowEmoticons((v) => !v)}
                  className="yim-toolbar-btn px-2.5 py-1 rounded text-xs font-medium text-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Smile className="w-3.5 h-3.5 text-amber-500" />
                  <span>Emoticoane</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onSendBuzz()}
                  className="yim-toolbar-btn px-2.5 py-1 rounded text-xs font-bold text-rose-700 cursor-pointer whitespace-nowrap"
                >
                  BUZZ!
                </button>
              </div>
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                Enter pentru a trimite · Shift+Enter linie nouă
              </span>
            </div>

            <form onSubmit={(e) => void handleSubmitMessage(e)} className="flex items-stretch gap-2">
              <textarea
                rows={2}
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmitMessage();
                  }
                }}
                placeholder={`Scrie un mesaj pentru ${contact.nickname}... (ex: Salut :) )`}
                className="flex-1 resize-none rounded border border-[#c2bad4] bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:border-[#5e1b96]"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                className="px-4 rounded bg-[#5e1b96] hover:bg-[#4b1479] disabled:opacity-50 text-white font-semibold text-xs flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Trimite</span>
              </button>
            </form>
          </div>
        </>
      )}
    </section>
  );
}
