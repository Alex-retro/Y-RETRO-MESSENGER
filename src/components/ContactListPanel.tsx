import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  Link2,
  LogOut,
  Music,
  Phone,
  Search,
  Trash2,
  UserPlus,
  Volume2,
  VolumeX,
  Check,
  X,
} from 'lucide-react';
import {
  ContactEntry,
  ContactGroup,
  PresenceStatus,
  UserProfile,
} from '../types/messenger';
import {
  AVATAR_OPTIONS,
  CUSTOM_STATUS_PRESETS,
  PRESENCE_META,
  getAvatarSrc,
} from '../utils/emoticons';
import { downloadVerifiedDesktopFile } from '../utils/downloadDesktop';
import { ClientOsInfo } from '../utils/platformGuard';

interface ContactListPanelProps {
  me: UserProfile;
  contacts: ContactEntry[];
  liveProfiles: Record<string, UserProfile>;
  directoryUsers: UserProfile[];
  selectedUid: string | null;
  unreadCounts: Record<string, number>;
  soundEnabled: boolean;
  clientOs: ClientOsInfo;
  onToggleSound: () => void;
  onSelectContact: (uid: string) => void;
  onUpdateMyStatus: (patch: Partial<UserProfile>) => Promise<void>;
  onAddContactByYahooId: (yahooId: string, group: ContactGroup, nickname?: string) => Promise<string | null>;
  onAddContactByProfile: (profile: UserProfile, group: ContactGroup) => Promise<void>;
  onRemoveContact: (contactUid: string) => Promise<void>;
  onStartCall: (uid: string, mode: 'audio' | 'video' | 'screen') => void;
  onCopyInviteLink: () => void;
  inviteCopied: boolean;
  onSignOut: () => Promise<void>;
}

const GROUPS_ORDER: ContactGroup[] = ['Favoriți', 'Prieteni', 'Familie', 'Colegi'];

export function ContactListPanel({
  me,
  contacts,
  liveProfiles,
  directoryUsers,
  selectedUid,
  unreadCounts,
  soundEnabled,
  clientOs,
  onToggleSound,
  onSelectContact,
  onUpdateMyStatus,
  onAddContactByYahooId,
  onAddContactByProfile,
  onRemoveContact,
  onStartCall,
  onCopyInviteLink,
  inviteCopied,
  onSignOut,
}: ContactListPanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'online'>('all');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingStatus, setEditingStatus] = useState(false);
  const [statusDraft, setStatusDraft] = useState(me.customStatus);
  const [emojiDraft, setEmojiDraft] = useState(me.customStatusEmoji || '💬');
  const [listeningDraft, setListeningDraft] = useState(me.listeningTo || '');
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);

  const [showAddModal, setShowAddModal] = useState(false);
  const [newYahooId, setNewYahooId] = useState('');
  const [newNickname, setNewNickname] = useState('');
  const [newGroup, setNewGroup] = useState<ContactGroup>('Prieteni');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const getEffectivePresence = (uid: string): PresenceStatus => {
    const live = liveProfiles[uid];
    if (!live) return 'offline';
    return live.presence || 'offline';
  };

  const toggleGroup = (group: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [group]: !prev[group] }));
  };

  const handleSaveCustomStatus = async () => {
    await onUpdateMyStatus({
      customStatus: statusDraft.trim().slice(0, 120),
      customStatusEmoji: emojiDraft.trim().slice(0, 8),
      listeningTo: listeningDraft.trim().slice(0, 100),
    });
    setEditingStatus(false);
  };

  const handleApplyPreset = async (emoji: string, text: string) => {
    setEmojiDraft(emoji);
    setStatusDraft(text);
    await onUpdateMyStatus({
      customStatus: text,
      customStatusEmoji: emoji,
    });
    setEditingStatus(false);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (!newYahooId.trim()) {
      setAddError('Introdu ID-ul de utilizator al contactului.');
      return;
    }
    setAdding(true);
    const err = await onAddContactByYahooId(newYahooId.trim().toLowerCase(), newGroup, newNickname.trim());
    setAdding(false);
    if (err) {
      setAddError(err);
    } else {
      setNewYahooId('');
      setNewNickname('');
      setShowAddModal(false);
    }
  };

  const filteredContacts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return contacts.filter((c) => {
      const presence = getEffectivePresence(c.contactUid);
      if (filterMode === 'online' && (presence === 'offline' || presence === 'invisible')) {
        return false;
      }
      if (!q) return true;
      return (
        c.nickname.toLowerCase().includes(q) ||
        c.yahooId.toLowerCase().includes(q)
      );
    });
  }, [contacts, searchTerm, filterMode, liveProfiles]);

  const discoverableUsers = useMemo(() => {
    const contactSet = new Set(contacts.map((c) => c.contactUid));
    const merged = new Map<string, UserProfile>();
    for (const u of directoryUsers) {
      if (u.uid !== me.uid && !contactSet.has(u.uid)) {
        merged.set(u.uid, liveProfiles[u.uid] || u);
      }
    }
    for (const u of Object.values(liveProfiles)) {
      if (
        u.uid !== me.uid &&
        !contactSet.has(u.uid) &&
        u.presence !== 'invisible'
      ) {
        merged.set(u.uid, u);
      }
    }
    return Array.from(merged.values()).filter((u) => u.presence !== 'invisible');
  }, [liveProfiles, directoryUsers, contacts, me.uid]);

  const myMeta = PRESENCE_META[me.presence] || PRESENCE_META.available;

  return (
    <aside className="yim-window rounded-lg flex flex-col h-full overflow-hidden select-none">
      {/* Classic Purple Title Bar */}
      <div className="yim-titlebar px-3 py-2 flex items-center justify-between text-white shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-extrabold text-sm tracking-tight shrink-0">Y!</span>
          <span className="font-display font-semibold text-xs truncate">
            Y!Retro Messenger
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Dezactivează sunetele' : 'Activează sunetele'}
            className="p-1.5 rounded hover:bg-white/15 text-white transition-colors cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void onSignOut()}
            title="Deconectare"
            className="p-1.5 rounded hover:bg-white/15 text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* User Identity + Presence + Custom Status */}
      <div className="p-3 bg-white border-b border-[#d9d2e6] space-y-2.5 shrink-0">
        <div className="flex items-start gap-2.5">
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowAvatarMenu((v) => !v)}
              title="Schimbă avatarul retro"
              className="block rounded-lg overflow-hidden border-2 border-[#6a21a8] hover:opacity-90 transition-opacity cursor-pointer"
            >
              <img
                src={getAvatarSrc(me.avatarId)}
                alt={me.displayName}
                referrerPolicy="no-referrer"
                className="w-12 h-12 object-cover bg-purple-50"
              />
            </button>
            {showAvatarMenu && (
              <div className="absolute left-0 top-14 z-30 bg-white border border-[#b9b1ca] rounded-md shadow-lg p-2 w-48 grid grid-cols-2 gap-1.5">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => {
                      setShowAvatarMenu(false);
                      void onUpdateMyStatus({ avatarId: av.id });
                    }}
                    className={`p-1.5 rounded border text-left flex flex-col items-center gap-1 cursor-pointer ${
                      me.avatarId === av.id
                        ? 'border-[#5e1b96] bg-purple-50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <img
                      src={av.src}
                      alt={av.label}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded object-cover"
                    />
                    <span className="text-[11px] font-medium text-slate-700 truncate w-full text-center">
                      {av.label}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-display font-bold text-sm text-slate-900 truncate">
                {me.displayName}
              </p>
              <span className="text-[11px] font-mono text-slate-500 truncate">
                @{me.yahooId}
              </span>
            </div>

            {/* Presence Selector */}
            <div className="flex items-center gap-1.5">
              <span aria-hidden="true" className="text-xs">
                {myMeta.iconGlyph}
              </span>
              <select
                aria-label="Stare prezență"
                value={me.presence}
                onChange={(e) =>
                  void onUpdateMyStatus({ presence: e.target.value as PresenceStatus })
                }
                className="text-xs font-medium text-slate-800 bg-[#f3f0f8] border border-[#cfc7de] rounded px-2 py-1 focus:outline-none focus:border-[#5e1b96] cursor-pointer w-full"
              >
                <option value="available">Disponibil</option>
                <option value="brb">Revin imediat</option>
                <option value="busy">Ocupat</option>
                <option value="phone">La telefon</option>
                <option value="invisible">Invizibil</option>
              </select>
            </div>
          </div>
        </div>

        {/* Custom Status Inline Editor */}
        {!editingStatus ? (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setStatusDraft(me.customStatus);
                setEmojiDraft(me.customStatusEmoji || '💬');
                setListeningDraft(me.listeningTo || '');
                setEditingStatus(true);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded bg-[#f7f5fb] hover:bg-[#efeaf7] border border-[#ded8eb] flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <span className="text-xs text-slate-700 truncate">
                {me.customStatusEmoji ? `${me.customStatusEmoji} ` : ''}
                {me.customStatus || 'Setează un mesaj de stare personalizat...'}
              </span>
              <Edit3 className="w-3.5 h-3.5 text-[#5e1b96] shrink-0" />
            </button>
            {me.listeningTo && (
              <div className="px-2 flex items-center gap-1.5 text-[11px] text-[#5e1b96] truncate">
                <Music className="w-3 h-3 shrink-0" />
                <span className="truncate">Ascult acum: {me.listeningTo}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="p-2.5 rounded bg-[#f7f5fb] border border-[#b7a8d4] space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={emojiDraft}
                onChange={(e) => setEmojiDraft(e.target.value)}
                maxLength={8}
                aria-label="Iconiță stare"
                className="w-10 text-center text-xs bg-white border border-slate-300 rounded px-1 py-1.5"
              />
              <input
                type="text"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value)}
                maxLength={120}
                placeholder="Ex: La cafea sau disponibil pentru apel..."
                className="flex-1 text-xs bg-white border border-slate-300 rounded px-2 py-1.5 focus:outline-none focus:border-[#5e1b96]"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-[#5e1b96] shrink-0" />
              <input
                type="text"
                value={listeningDraft}
                onChange={(e) => setListeningDraft(e.target.value)}
                maxLength={100}
                placeholder="Ce ascult acum (Winamp style)..."
                className="flex-1 text-xs bg-white border border-slate-300 rounded px-2 py-1 focus:outline-none focus:border-[#5e1b96]"
              />
            </div>

            <div className="space-y-1">
              <p className="text-[11px] font-medium text-slate-500">Presetări rapide:</p>
              <div className="flex flex-col gap-1 max-h-24 overflow-y-auto">
                {CUSTOM_STATUS_PRESETS.map((preset) => (
                  <button
                    key={preset.text}
                    type="button"
                    onClick={() => void handleApplyPreset(preset.emoji, preset.text)}
                    className="text-left text-[11px] px-2 py-1 rounded hover:bg-purple-100 text-slate-700 truncate cursor-pointer"
                  >
                    {preset.emoji} {preset.text}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setEditingStatus(false)}
                className="px-2.5 py-1 rounded border border-slate-300 bg-white text-xs text-slate-700 hover:bg-slate-50 cursor-pointer flex items-center gap-1"
              >
                <X className="w-3 h-3" />
                <span>Anulează</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSaveCustomStatus()}
                className="px-2.5 py-1 rounded bg-[#5e1b96] text-white text-xs font-medium hover:bg-[#4b1479] cursor-pointer flex items-center gap-1"
              >
                <Check className="w-3 h-3" />
                <span>Salvează</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons: Add Contact & Share Invite Link */}
      <div className="px-3 py-2 bg-[#ebe7f3] border-b border-[#d1c9e0] flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="yim-toolbar-btn flex-1 py-1.5 px-2.5 rounded text-xs font-medium text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="w-3.5 h-3.5 text-[#5e1b96]" />
          <span>Adaugă contact</span>
        </button>
        <button
          type="button"
          onClick={onCopyInviteLink}
          className="yim-toolbar-btn flex-1 py-1.5 px-2.5 rounded text-xs font-medium text-slate-800 flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Link2 className="w-3.5 h-3.5 text-[#5e1b96]" />
          <span>{inviteCopied ? 'Link copiat!' : 'Partajează invitație'}</span>
        </button>
      </div>

      {/* Search & Filter */}
      <div className="p-2.5 bg-[#f7f5fb] border-b border-[#ded8eb] space-y-2 shrink-0">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Caută contacte după nume sau ID..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#cfc7de] rounded focus:outline-none focus:border-[#5e1b96]"
          />
        </div>
        <div className="flex items-center gap-1 bg-[#e8e3f2] p-0.5 rounded">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`flex-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              filterMode === 'all' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Toate ({contacts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('online')}
            className={`flex-1 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
              filterMode === 'online' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Doar Online
          </button>
        </div>
      </div>

      {/* Classic Categorized Buddy List */}
      <div className="flex-1 overflow-y-auto bg-white divide-y divide-slate-100">
        {GROUPS_ORDER.map((groupName) => {
          const groupContacts = filteredContacts.filter((c) => c.group === groupName);
          if (groupContacts.length === 0) return null;
          const isCollapsed = !!collapsedGroups[groupName];
          const onlineInGroup = groupContacts.filter((c) => {
            const st = getEffectivePresence(c.contactUid);
            return st !== 'offline' && st !== 'invisible';
          }).length;

          return (
            <div key={groupName}>
              <button
                type="button"
                onClick={() => toggleGroup(groupName)}
                className="w-full px-3 py-1.5 bg-[#f4f1fa] hover:bg-[#ebe5f6] flex items-center justify-between text-xs font-semibold text-[#451770] cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  {isCollapsed ? (
                    <ChevronRight className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>{groupName}</span>
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {onlineInGroup}/{groupContacts.length}
                </span>
              </button>

              {!isCollapsed && (
                <div className="divide-y divide-slate-100">
                  {groupContacts.map((contact) => {
                    const live = liveProfiles[contact.contactUid];
                    const presence = getEffectivePresence(contact.contactUid);
                    const meta = PRESENCE_META[presence];
                    const isSelected = selectedUid === contact.contactUid;
                    const unread = unreadCounts[contact.contactUid] || 0;

                    return (
                      <div
                        key={contact.contactUid}
                        onClick={() => onSelectContact(contact.contactUid)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onSelectContact(contact.contactUid);
                          }
                        }}
                        className={`group px-3 py-2 flex items-center gap-2.5 cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#ede5fb]' : 'hover:bg-[#faf8fd]'
                        }`}
                      >
                        <img
                          src={getAvatarSrc(live?.avatarId)}
                          alt={contact.nickname}
                          referrerPolicy="no-referrer"
                          className={`w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0 ${
                            presence === 'offline' ? 'opacity-55 grayscale' : ''
                          }`}
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-medium text-xs text-slate-900 truncate">
                              {contact.nickname}
                            </span>
                            {unread > 0 && (
                              <span className="font-mono text-[11px] font-bold text-[#5e1b96] shrink-0">
                                ({unread} noi)
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 truncate">
                            <span aria-hidden="true">{meta.iconGlyph}</span>
                            <span>{meta.badgeText}</span>
                            {live?.customStatus && presence !== 'offline' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="italic truncate">
                                  {live.customStatusEmoji ? `${live.customStatusEmoji} ` : ''}
                                  {live.customStatus}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onStartCall(contact.contactUid, 'audio');
                            }}
                            title="Apel vocal"
                            className="p-1.5 rounded hover:bg-purple-200 text-[#5e1b96] cursor-pointer"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onRemoveContact(contact.contactUid);
                            }}
                            title="Elimină din listă"
                            className="p-1.5 rounded hover:bg-rose-100 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {contacts.length === 0 && (
          <div className="p-5 text-center space-y-2">
            <p className="text-xs font-medium text-slate-700">
              Lista ta de contacte este goală
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Adaugă un prieten după ID-ul său de utilizator sau trimite-i linkul tău de invitație ca să vă conectați instant.
            </p>
          </div>
        )}

        {/* Registered / Active Users on Server (not yet in contacts) */}
        {discoverableUsers.length > 0 && (
          <div>
            <div className="px-3 py-1.5 bg-[#f4f1fa] text-xs font-semibold text-[#451770] flex items-center justify-between">
              <span>Utilizatori pe server</span>
              <span className="font-mono text-[11px] text-slate-500">
                {discoverableUsers.length}
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {discoverableUsers.map((u) => {
                const meta = PRESENCE_META[u.presence] || PRESENCE_META.available;
                return (
                  <div
                    key={u.uid}
                    className="px-3 py-2 flex items-center gap-2.5 hover:bg-[#faf8fd]"
                  >
                    <img
                      src={getAvatarSrc(u.avatarId)}
                      alt={u.displayName}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-md object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-900 truncate">
                        {u.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        @{u.yahooId} · {meta.badgeText}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onAddContactByProfile(u, 'Prieteni')}
                      className="yim-toolbar-btn px-2 py-1 rounded text-[11px] font-medium text-[#5e1b96] cursor-pointer whitespace-nowrap"
                    >
                      Adaugă
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {!clientOs.isDesktopClient ? (
        <div className="p-2.5 bg-[#f4f1fa] border-t border-[#d1c9e0] space-y-1.5 shrink-0">
          <p className="text-[11px] font-semibold text-[#451770]">
            Descarcă client nativ (Win 7/10/11 & Linux):
          </p>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void downloadVerifiedDesktopFile(
                  '/api/desktop-exe/win?v=4',
                  'YRetro-Messenger-Setup.exe',
                  'exe',
                );
              }}
              className="flex-1 py-1.5 px-2 rounded bg-[#5e1b96] hover:bg-[#4b1479] text-white text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3 h-3 shrink-0" />
              <span>Win 7/10/11 (.exe)</span>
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
              className="flex-1 py-1.5 px-2 rounded bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-semibold flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3 h-3 shrink-0" />
              <span>Linux (.zip)</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              void downloadVerifiedDesktopFile(
                '/api/desktop-exe/uninstall?v=1',
                'YRetro-Messenger-Uninstall.exe',
                'exe',
              );
            }}
            className="w-full py-1 px-2 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-3 h-3 shrink-0" />
            <span>Dezinstalează Windows (.exe)</span>
          </button>
        </div>
      ) : (
        <div className="p-2.5 bg-[#f4f1fa] border-t border-[#d1c9e0] shrink-0">
          <button
            type="button"
            onClick={() => {
              void window.yretroDesktop?.uninstallApp?.();
            }}
            className="w-full py-1.5 px-2 rounded bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Dezinstalează aplicația</span>
          </button>
        </div>
      )}

      {/* Add Contact Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="yim-window rounded-lg max-w-sm w-full overflow-hidden">
            <div className="yim-titlebar px-4 py-2.5 flex items-center justify-between text-white">
              <span className="font-display font-semibold text-sm">Adaugă contact în listă</span>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded hover:bg-white/15 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={(e) => void handleAddSubmit(e)} className="p-4 space-y-3 bg-white">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  ID Utilizator contact (exact)
                </label>
                <input
                  type="text"
                  value={newYahooId}
                  onChange={(e) => setNewYahooId(e.target.value)}
                  placeholder="ex: andrei_2006"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#5e1b96]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Poreclă afișată (opțional)
                </label>
                <input
                  type="text"
                  value={newNickname}
                  onChange={(e) => setNewNickname(e.target.value)}
                  placeholder="ex: Andrei"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded focus:outline-none focus:border-[#5e1b96]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">
                  Grup în listă
                </label>
                <select
                  value={newGroup}
                  onChange={(e) => setNewGroup(e.target.value as ContactGroup)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:border-[#5e1b96]"
                >
                  {GROUPS_ORDER.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
              {addError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-2.5 py-1.5">
                  {addError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3 py-1.5 rounded border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Anulează
                </button>
                <button
                  type="submit"
                  disabled={adding}
                  className="px-4 py-1.5 rounded bg-[#5e1b96] hover:bg-[#4b1479] text-white text-xs font-medium cursor-pointer disabled:opacity-60"
                >
                  {adding ? 'Se caută...' : 'Adaugă'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
}
