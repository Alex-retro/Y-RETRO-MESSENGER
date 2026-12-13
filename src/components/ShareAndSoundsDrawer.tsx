import { useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Monitor,
  Music,
  Share2,
  ShieldCheck,
  Terminal,
  Trash2,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { SharedItem, UserProfile } from '../types/messenger';
import { formatBytes } from '../utils/emoticons';
import { downloadVerifiedDesktopFile } from '../utils/downloadDesktop';
import { ClientOsInfo } from '../utils/platformGuard';
import { yahooSounds } from '../utils/yahooSounds';

interface ShareAndSoundsDrawerProps {
  me: UserProfile;
  sharedItems: SharedItem[];
  soundEnabled: boolean;
  volume: number;
  clientOs: ClientOsInfo;
  onVolumeChange: (val: number) => void;
  onToggleSound: () => void;
  onUpdateProfileIdentity: (displayName: string, yahooId: string) => Promise<string | null>;
  onDeleteSharedItem: (shareId: string) => Promise<void>;
  onCopyInviteLink: () => void;
  inviteCopied: boolean;
}

const DESKTOP_COMMANDS: { label: string; cmd: string }[] = [
  { label: 'Lansare nativă (dev)', cmd: 'npm run desktop:dev' },
  { label: 'Build Windows 7 (x64 & 32-bit)', cmd: 'npm run desktop:build:win7' },
  { label: 'Build Windows 10 & 11', cmd: 'npm run desktop:build:win' },
  { label: 'Build Linux (AppImage & deb)', cmd: 'npm run desktop:build:linux' },
];

export function ShareAndSoundsDrawer({
  me,
  sharedItems,
  soundEnabled,
  volume,
  clientOs,
  onVolumeChange,
  onToggleSound,
  onUpdateProfileIdentity,
  onDeleteSharedItem,
  onCopyInviteLink,
  inviteCopied,
}: ShareAndSoundsDrawerProps) {
  const [activeTab, setActiveTab] = useState<'shares' | 'sounds' | 'desktop'>('shares');
  const [displayNameDraft, setDisplayNameDraft] = useState(me.displayName);
  const [yahooIdDraft, setYahooIdDraft] = useState(me.yahooId);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    const err = await onUpdateProfileIdentity(displayNameDraft.trim(), yahooIdDraft.trim().toLowerCase());
    setSavingProfile(false);
    setProfileMsg(err || 'Profil actualizat!');
  };

  const handleCopyCommand = (cmd: string) => {
    void navigator.clipboard?.writeText(cmd);
    setCopiedCmd(cmd);
    window.setTimeout(() => setCopiedCmd(null), 2000);
  };

  const soundTests = [
    { label: 'Intrare în aplicație (Start)', action: () => yahooSounds.playAppStartup() },
    { label: 'Ieșire din aplicație (Exit)', action: () => yahooSounds.playAppExit() },
    { label: 'Intrare contact (Ușă)', action: () => yahooSounds.playDoorOpen() },
    { label: 'Ieșire contact', action: () => yahooSounds.playDoorClose() },
    { label: 'Mesaj nou Y!M', action: () => yahooSounds.playMessageReceived() },
    { label: 'BUZZ! clasic', action: () => yahooSounds.playBuzz() },
    {
      label: 'Sonerie apel (1 sec)',
      action: () => {
        yahooSounds.startRingtone();
        window.setTimeout(() => yahooSounds.stopRingtone(), 1100);
      },
    },
    { label: 'Partajare fișier', action: () => yahooSounds.playFileShare() },
  ];

  return (
    <aside className="yim-window rounded-lg flex flex-col h-full overflow-hidden">
      <div className="yim-titlebar px-3 py-2 flex items-center justify-between text-white shrink-0">
        <span className="font-display font-semibold text-xs">
          Partajări, Sunete & Desktop
        </span>
      </div>

      {/* Tab Switch */}
      <div className="p-2 bg-[#ebe7f3] border-b border-[#d1c9e0] flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('shares')}
          className={`flex-1 py-1.5 px-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'shares' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Partajări ({sharedItems.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sounds')}
          className={`flex-1 py-1.5 px-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'sounds' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Sunete
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('desktop')}
          className={`flex-1 py-1.5 px-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'desktop' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          Desktop
        </button>
      </div>

      {activeTab === 'shares' && (
        <div className="flex-1 overflow-y-auto bg-white p-3 space-y-3">
          {/* Invite Card */}
          <div className="p-3 rounded border border-[#d7cfe6] bg-[#faf8fd] space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#451770]">
              <Share2 className="w-3.5 h-3.5" />
              <span>Link de conectare rapidă</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Trimite linkul prietenilor ca să te adauge direct în lista lor de contacte.
            </p>
            <button
              type="button"
              onClick={onCopyInviteLink}
              className="w-full py-1.5 px-3 rounded bg-[#5e1b96] hover:bg-[#4b1479] text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>{inviteCopied ? 'Copiat în clipboard!' : 'Copiază link invitație'}</span>
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-700">
              Fișiere, capturi și linkuri partajate
            </h3>
            {sharedItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Nu ai partajat încă fișiere sau linkuri. Folosește butoanele „Partajează Fișier” sau „Partajează Link” din conversație.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded">
                {sharedItems.map((item) => (
                  <div key={item.id} className="p-2.5 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 truncate">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {item.kind === 'link' ? 'Link extern' : formatBytes(item.sizeBytes)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          download={item.kind !== 'link' ? item.title : undefined}
                          className="p-1.5 rounded hover:bg-purple-100 text-[#5e1b96]"
                          title="Deschide / Descarcă"
                        >
                          {item.kind === 'link' ? (
                            <ExternalLink className="w-3.5 h-3.5" />
                          ) : (
                            <Download className="w-3.5 h-3.5" />
                          )}
                        </a>
                        {item.ownerId === me.uid && (
                          <button
                            type="button"
                            onClick={() => void onDeleteSharedItem(item.id)}
                            title="Șterge"
                            className="p-1.5 rounded hover:bg-rose-100 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'sounds' && (
        <div className="flex-1 overflow-y-auto bg-white p-3 space-y-4">
          {/* Volume & Mute */}
          <div className="p-3 rounded border border-[#d7cfe6] bg-[#faf8fd] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#451770] flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5" />
                <span>Sunete clasice retro</span>
              </span>
              <button
                type="button"
                onClick={onToggleSound}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  soundEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-300 text-slate-800'
                }`}
              >
                {soundEnabled ? 'Activate' : 'Oprite'}
              </button>
            </div>
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Volum notificări</span>
                <span className="font-mono">{Math.round(volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="w-full accent-[#5e1b96] cursor-pointer"
              />
            </div>
          </div>

          {/* Soundboard */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-[#5e1b96]" />
              <span>Testează sunetele retro</span>
            </p>
            <div className="grid grid-cols-1 gap-1.5">
              {soundTests.map((s) => (
                <button
                  key={s.label}
                  type="button"
                  onClick={s.action}
                  className="yim-toolbar-btn px-3 py-1.5 rounded text-left text-xs font-medium text-slate-800 flex items-center justify-between cursor-pointer"
                >
                  <span>{s.label}</span>
                  <BellRing className="w-3.5 h-3.5 text-[#5e1b96]" />
                </button>
              ))}
            </div>
          </div>

          {/* Profile Identity Editor */}
          <form onSubmit={(e) => void handleSaveIdentity(e)} className="pt-3 border-t border-slate-200 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-[#5e1b96]" />
              <span>Identitatea ta</span>
            </p>
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-600">Nume afișat</label>
              <input
                type="text"
                value={displayNameDraft}
                onChange={(e) => setDisplayNameDraft(e.target.value)}
                maxLength={60}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#5e1b96]"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] text-slate-600">ID Utilizator (litere mici, cifre, _ . -)</label>
              <input
                type="text"
                value={yahooIdDraft}
                onChange={(e) => setYahooIdDraft(e.target.value)}
                maxLength={32}
                className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded focus:outline-none focus:border-[#5e1b96]"
              />
            </div>
            {profileMsg && (
              <p className="text-[11px] text-[#5e1b96] font-medium">{profileMsg}</p>
            )}
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full py-1.5 px-3 rounded bg-[#5e1b96] hover:bg-[#4b1479] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
            >
              {savingProfile ? 'Se salvează...' : 'Actualizează profilul'}
            </button>
          </form>
        </div>
      )}

      {activeTab === 'desktop' && (
        <div className="flex-1 overflow-y-auto bg-white p-3 space-y-3">
          {/* Detected OS Status */}
          <div
            className={`p-3 rounded border space-y-2 ${
              clientOs.supported
                ? 'border-[#d7cfe6] bg-[#faf8fd]'
                : 'border-amber-300 bg-amber-50'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#451770] flex items-center gap-1.5">
                {clientOs.supported ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                )}
                <span>Mediu detectat</span>
              </span>
              <span
                className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                  clientOs.isDesktopClient
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {clientOs.isDesktopClient ? 'Nativ Electron 22' : 'Browser'}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-900">{clientOs.label}</p>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Rulare nativă permisă strict pe: <strong>Windows 7 SP1</strong>,{' '}
              <strong>Windows 10</strong>, <strong>Windows 11</strong> și{' '}
              <strong>Linux</strong> (x64 / ia32 / AppImage / deb).
            </p>
          </div>

          {!clientOs.supported && (
            <div className="p-2.5 rounded border border-rose-200 bg-rose-50 text-[11px] text-rose-800 leading-relaxed">
              Clientul nativ blochează pornirea pe macOS, Windows XP/Vista/8 sau sisteme mobile.
            </div>
          )}

          {clientOs.isDesktopClient && (
            <div className="p-2.5 rounded border border-emerald-200 bg-emerald-50 space-y-2">
              <p className="text-xs font-semibold text-emerald-900 flex items-center gap-1.5">
                <Monitor className="w-3.5 h-3.5" />
                <span>Funcții native active</span>
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => window.yretroDesktop?.buzzWindow()}
                  className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 cursor-pointer text-left"
                >
                  Testează vibrarea ferestrei (BUZZ nativ)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    window.yretroDesktop?.flashWindow(
                      'Y!Retro Messenger',
                      'Notificările native ale sistemului de operare funcționează!',
                    )
                  }
                  className="yim-toolbar-btn px-2.5 py-1.5 rounded text-xs font-medium text-slate-800 cursor-pointer text-left"
                >
                  Testează notificare desktop nativă
                </button>
              </div>
            </div>
          )}

          {/* Direct EXE & Linux Packages */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-700">
              Descarcă client nativ Desktop
            </h3>
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  void downloadVerifiedDesktopFile(
                    '/api/desktop-exe/win?v=4',
                    'YRetro-Messenger-Setup.exe',
                    'exe',
                  );
                }}
                className="w-full py-2 px-3 rounded bg-[#5e1b96] hover:bg-[#4b1479] text-white text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span>Windows 7 / 10 / 11 (.exe)</span>
                <Download className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => {
                  void downloadVerifiedDesktopFile(
                    '/api/desktop-bundle/linux',
                    'YRetro-Messenger-Linux.zip',
                    'zip',
                  );
                }}
                className="w-full py-2 px-3 rounded bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center justify-between cursor-pointer"
              >
                <span>Linux (.zip)</span>
                <Download className="w-3.5 h-3.5 shrink-0" />
              </button>
              {clientOs.isDesktopClient ? (
                <button
                  type="button"
                  onClick={() => {
                    void window.yretroDesktop?.uninstallApp?.();
                  }}
                  className="w-full py-2 px-3 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span>Dezinstalează aplicația</span>
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void downloadVerifiedDesktopFile(
                      '/api/desktop-exe/uninstall?v=1',
                      'YRetro-Messenger-Uninstall.exe',
                      'exe',
                    );
                  }}
                  className="w-full py-2 px-3 rounded bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center justify-between cursor-pointer"
                >
                  <span>Dezinstalează din Windows (.exe)</span>
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>
            <div className="pt-1 flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  void downloadVerifiedDesktopFile(
                    '/api/desktop-bundle/win',
                    'YRetro-Messenger-Windows-7-10-11.zip',
                    'zip',
                  );
                }}
                className="flex-1 py-1 px-2 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 text-center cursor-pointer"
              >
                Kit sursă Windows (.zip)
              </button>
              <button
                type="button"
                onClick={() => {
                  void downloadVerifiedDesktopFile(
                    '/api/desktop-launcher/linux',
                    'yretro-messenger-linux.sh',
                    'script',
                  );
                }}
                className="flex-1 py-1 px-2 rounded border border-slate-200 hover:bg-slate-50 text-slate-700 text-center cursor-pointer"
              >
                Script Linux (.sh)
              </button>
            </div>
          </div>

          {/* Packaging & Run Commands */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-[#5e1b96]" />
              <span>Comenzi pachete native</span>
            </p>
            <div className="space-y-1.5">
              {DESKTOP_COMMANDS.map((item) => (
                <div
                  key={item.cmd}
                  className="p-2 rounded border border-slate-200 bg-slate-50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-700">
                      {item.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCommand(item.cmd)}
                      className="p-1 rounded hover:bg-purple-100 text-[#5e1b96] cursor-pointer"
                      title="Copiază comanda"
                    >
                      {copiedCmd === item.cmd ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                  </div>
                  <code className="block text-[11px] font-mono text-slate-900 break-all">
                    {item.cmd}
                  </code>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
}
