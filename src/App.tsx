import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Monitor } from 'lucide-react';
import { LoginScreen } from './components/LoginScreen';
import { ContactListPanel } from './components/ContactListPanel';
import { ChatCallWindow } from './components/ChatCallWindow';
import { ShareAndSoundsDrawer } from './components/ShareAndSoundsDrawer';
import {
  ActiveCall,
  CallMode,
  ChatMessage,
  ContactEntry,
  ContactGroup,
  IncomingCall,
  SharedItem,
  UserProfile,
} from './types/messenger';
import { DESKTOP_WALLPAPER, PRESENCE_META, formatConversationId } from './utils/emoticons';
import { downloadVerifiedDesktopFile } from './utils/downloadDesktop';
import { ClientOsInfo, detectClientPlatform } from './utils/platformGuard';
import { yahooSounds } from './utils/yahooSounds';

const SESSION_TOKEN_KEY = 'yretro_session_token';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function getStoredToken(): string | null {
  try {
    return (
      window.sessionStorage.getItem(SESSION_TOKEN_KEY) ||
      window.localStorage.getItem(SESSION_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

function saveStoredToken(token: string): void {
  try {
    window.sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    window.localStorage.setItem(SESSION_TOKEN_KEY, token);
  } catch {
    // ignore storage quota errors
  }
}

function clearStoredToken(): void {
  try {
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    window.localStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [me, setMe] = useState<UserProfile | null>(null);
  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [liveProfiles, setLiveProfiles] = useState<Record<string, UserProfile>>({});
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sharedItems, setSharedItems] = useState<SharedItem[]>([]);
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [volume, setVolume] = useState(0.65);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'contacts' | 'chat' | 'shares'>('contacts');

  const [peerTypingMap, setPeerTypingMap] = useState<Record<string, boolean>>({});
  const [buzzShaking, setBuzzShaking] = useState(false);
  const [clientOs, setClientOs] = useState<ClientOsInfo>(() => ({
    id: 'linux',
    label: 'Detectare sistem...',
    supported: true,
    isDesktopClient: typeof window !== 'undefined' && Boolean(window.yretroDesktop?.isDesktop),
  }));

  useEffect(() => {
    void detectClientPlatform().then(setClientOs);
  }, []);

  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCall | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const activeCallRef = useRef<ActiveCall | null>(null);
  const meRef = useRef<UserProfile | null>(null);
  const selectedUidRef = useRef<string | null>(null);
  const tokenRef = useRef<string | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  useEffect(() => {
    selectedUidRef.current = selectedUid;
  }, [selectedUid]);

  useEffect(() => {
    tokenRef.current = sessionToken;
  }, [sessionToken]);

  // --- Sound Sync ---
  useEffect(() => {
    yahooSounds.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    yahooSounds.setVolume(volume);
  }, [volume]);

  // --- App Startup & Exit Retro Sounds ---
  useEffect(() => {
    let playedStartup = false;
    let checkingStartup = false;

    const triggerStartup = async () => {
      if (playedStartup || checkingStartup) return;
      checkingStartup = true;
      const startedNow = await yahooSounds.tryPlayAppStartup();
      checkingStartup = false;
      if (startedNow) {
        playedStartup = true;
        window.removeEventListener('pointerdown', onGesture);
        window.removeEventListener('keydown', onGesture);
      }
    };

    const onGesture = () => {
      void triggerStartup();
    };

    void triggerStartup();
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });

    const unsubscribeExit = window.yretroDesktop?.onAppExit?.(() => {
      yahooSounds.playAppExit();
    });

    const handlePageHide = () => {
      yahooSounds.playAppExit();
    };
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      window.removeEventListener('pagehide', handlePageHide);
      unsubscribeExit?.();
    };
  }, []);

  const apiFetch = useCallback(
    async (url: string, init?: RequestInit): Promise<Response> => {
      const headers = new Headers(init?.headers || {});
      if (!headers.has('Content-Type') && init?.body) {
        headers.set('Content-Type', 'application/json');
      }
      const token = tokenRef.current;
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(url, { ...init, headers });
    },
    [],
  );

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const refreshDirectoryAndContacts = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const [contactsResp, dirResp] = await Promise.all([
        apiFetch('/api/contacts'),
        apiFetch('/api/users/directory'),
      ]);

      if (contactsResp.ok) {
        const data = (await contactsResp.json()) as {
          contacts: ContactEntry[];
          profiles: Record<string, UserProfile>;
        };
        setContacts(data.contacts || []);
        setLiveProfiles((prev) => ({ ...prev, ...(data.profiles || {}) }));
      }
      if (dirResp.ok) {
        const dirData = (await dirResp.json()) as { users: UserProfile[] };
        setDirectoryUsers(dirData.users || []);
      }
    } catch (err) {
      console.error('Failed to load contacts/directory:', err);
    }
  }, [apiFetch]);

  const refreshShares = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const resp = await apiFetch('/api/shares');
      if (resp.ok) {
        const data = (await resp.json()) as { items: SharedItem[] };
        setSharedItems(data.items || []);
      }
    } catch (err) {
      console.error('Failed to load shared items:', err);
    }
  }, [apiFetch]);

  // --- Initial Session Check ---
  useEffect(() => {
    const existing = getStoredToken();
    if (!existing) {
      setAuthReady(true);
      return;
    }

    tokenRef.current = existing;
    void (async () => {
      try {
        const resp = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${existing}` },
        });
        if (!resp.ok) {
          clearStoredToken();
          tokenRef.current = null;
          setAuthReady(true);
          return;
        }
        const data = (await resp.json()) as { user: UserProfile; soundEnabled: boolean };
        setSessionToken(existing);
        setMe(data.user);
        setLiveProfiles((prev) => ({ ...prev, [data.user.uid]: data.user }));
        if (typeof data.soundEnabled === 'boolean') {
          setSoundEnabled(data.soundEnabled);
        }
        window.yretroDesktop?.updatePresence(
          (PRESENCE_META[data.user.presence] || PRESENCE_META.available).label,
        );
      } catch {
        clearStoredToken();
        tokenRef.current = null;
      } finally {
        setAuthReady(true);
      }
    })();
  }, []);

  // --- Load Contacts, Directory & Shares Once Logged In ---
  useEffect(() => {
    if (!authReady || !sessionToken || !me) return;
    void refreshDirectoryAndContacts();
    void refreshShares();
  }, [authReady, sessionToken, me?.uid, refreshDirectoryAndContacts, refreshShares]);

  // --- Handle ?invite=UID query parameter ---
  useEffect(() => {
    if (!authReady || !sessionToken || !me) return;
    const params = new URLSearchParams(window.location.search);
    const inviteUid = params.get('invite');
    if (!inviteUid || inviteUid === me.uid) return;

    const cleanUrl = window.location.pathname;
    window.history.replaceState({}, '', cleanUrl);

    void (async () => {
      const resp = await apiFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ contactUid: inviteUid, group: 'Prieteni' }),
      });
      if (resp.ok) {
        await refreshDirectoryAndContacts();
        setSelectedUid(inviteUid);
        setMobilePanel('chat');
      }
    })();
  }, [authReady, sessionToken, me?.uid, apiFetch, refreshDirectoryAndContacts]);

  // --- Load Messages When Active Contact Changes ---
  useEffect(() => {
    if (!authReady || !sessionToken || !me || !selectedUid) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const resp = await apiFetch(`/api/conversations/${encodeURIComponent(selectedUid)}/messages`);
        if (resp.ok && !cancelled) {
          const data = (await resp.json()) as { messages: ChatMessage[] };
          setMessages(data.messages || []);
        }
      } catch (err) {
        console.error('Failed to load messages:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, sessionToken, me?.uid, selectedUid, apiFetch]);

  // --- WebRTC Cleanup Helper ---
  const cleanupCallResources = useCallback(() => {
    yahooSounds.stopRingtone();
    yahooSounds.stopDialTone();

    if (pcRef.current) {
      pcRef.current.ontrack = null;
      pcRef.current.onicecandidate = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setActiveCall(null);
    setIncomingCall(null);
  }, []);

  const createPeerConnection = useCallback(
    (peerUid: string, callId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remote = new MediaStream();
      setRemoteStream(remote);

      pc.ontrack = (event) => {
        event.streams[0]?.getTracks().forEach((track) => {
          remote.addTrack(track);
        });
        if (event.track && !remote.getTracks().includes(event.track)) {
          remote.addTrack(event.track);
        }
        setRemoteStream(new MediaStream(remote.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'webrtc:ice',
            toUid: peerUid,
            callId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          yahooSounds.playCallConnect();
          setActiveCall((prev) =>
            prev ? { ...prev, status: 'connected', startedAt: prev.startedAt || Date.now() } : null,
          );
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupCallResources();
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [sendWs, cleanupCallResources],
  );

  // --- WebSocket Connection & Real-Time Signaling ---
  useEffect(() => {
    if (!me || !sessionToken) return;
    let closedByEffect = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closedByEffect) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (tokenRef.current) {
          ws.send(JSON.stringify({ type: 'auth', token: tokenRef.current }));
        }
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data as string) as Record<string, unknown>;
          const type = msg.type as string;

          if (type === 'presence:snapshot') {
            const users = (msg.users as UserProfile[]) || [];
            setLiveProfiles((prev) => {
              const next = { ...prev };
              for (const u of users) next[u.uid] = u;
              return next;
            });
            return;
          }

          if (type === 'presence:update') {
            const u = msg.user as UserProfile;
            if (!u?.uid) return;
            setLiveProfiles((prev) => ({ ...prev, [u.uid]: u }));
            if (msg.justLoggedIn) {
              yahooSounds.playDoorOpen();
              void refreshDirectoryAndContacts();
            } else if (msg.justLoggedOut) {
              yahooSounds.playDoorClose();
            }
            return;
          }

          if (type === 'shares:update') {
            void refreshShares();
            return;
          }

          if (type === 'chat:message') {
            const convId = msg.conversationId as string;
            const incomingMsg = msg.message as ChatMessage | undefined;
            const fromUid = msg.fromUid as string;
            if (!incomingMsg?.id) return;

            const currentMe = meRef.current;
            const currentSelected = selectedUidRef.current;
            if (
              currentMe &&
              currentSelected &&
              formatConversationId(currentMe.uid, currentSelected) === convId
            ) {
              setMessages((prev) =>
                prev.some((m) => m.id === incomingMsg.id) ? prev : [...prev, incomingMsg],
              );
            }

            if (currentMe && incomingMsg.senderId !== currentMe.uid) {
              if (incomingMsg.type === 'buzz') {
                yahooSounds.playBuzz();
              } else if (incomingMsg.type === 'share_file' || incomingMsg.type === 'share_link') {
                yahooSounds.playFileShare();
              } else {
                yahooSounds.playMessageReceived();
              }

              if (currentSelected !== fromUid) {
                setUnreadCounts((prev) => ({ ...prev, [fromUid]: (prev[fromUid] || 0) + 1 }));
              }
              window.yretroDesktop?.flashWindow(
                `Mesaj de la ${incomingMsg.senderName}`,
                incomingMsg.text,
              );
            }
            return;
          }

          if (type === 'chat:typing') {
            const fromUid = msg.fromUid as string;
            const isTyping = Boolean(msg.isTyping);
            setPeerTypingMap((prev) => ({ ...prev, [fromUid]: isTyping }));
            return;
          }

          if (type === 'chat:buzz') {
            const fromUid = msg.fromUid as string;
            const fromUser = msg.fromUser as UserProfile | undefined;
            yahooSounds.playBuzz();
            setBuzzShaking(true);
            window.setTimeout(() => setBuzzShaking(false), 600);
            window.yretroDesktop?.buzzWindow();
            window.yretroDesktop?.flashWindow(
              'BUZZ!!! — Y!Retro Messenger',
              `${fromUser?.displayName || 'Un contact'} ți-a trimis un BUZZ!`,
            );
            if (selectedUidRef.current !== fromUid) {
              setUnreadCounts((prev) => ({ ...prev, [fromUid]: (prev[fromUid] || 0) + 1 }));
            }
            return;
          }

          if (type === 'chat:ping') {
            return;
          }

          if (type === 'call:invite') {
            const fromUser = msg.fromUser as UserProfile | undefined;
            if (activeCallRef.current) {
              sendWs({
                type: 'call:reject',
                toUid: msg.fromUid,
                callId: msg.callId,
                reason: 'busy',
              });
              return;
            }
            yahooSounds.startRingtone();
            window.yretroDesktop?.flashWindow(
              'Apel nou — Y!Retro Messenger',
              `${fromUser?.displayName || 'Contact'} te sună (${msg.mode === 'video' ? 'Video' : msg.mode === 'screen' ? 'Ecran' : 'Vocal'}).`,
            );
            setIncomingCall({
              callId: msg.callId as string,
              fromUid: msg.fromUid as string,
              fromYahooId: fromUser?.yahooId || 'contact',
              fromName: fromUser?.displayName || 'Contact',
              fromAvatar: fromUser?.avatarId || 'smiley',
              mode: (msg.mode as CallMode) || 'audio',
            });
            return;
          }

          if (type === 'call:accept') {
            const call = activeCallRef.current;
            if (!call || call.callId !== msg.callId) return;
            yahooSounds.stopDialTone();
            const pc = pcRef.current;
            if (pc) {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              sendWs({
                type: 'webrtc:offer',
                toUid: call.peerUid,
                callId: call.callId,
                sdp: offer,
              });
            }
            return;
          }

          if (type === 'call:reject' || type === 'call:hangup') {
            yahooSounds.playCallHangup();
            cleanupCallResources();
            return;
          }

          if (type === 'call:screen-state') {
            const sharing = Boolean(msg.sharing);
            setActiveCall((prev) =>
              prev && prev.callId === msg.callId
                ? { ...prev, remoteScreenSharing: sharing }
                : prev,
            );
            return;
          }

          if (type === 'webrtc:offer') {
            const pc = pcRef.current;
            if (!pc) return;
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingIceRef.current = [];
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendWs({
              type: 'webrtc:answer',
              toUid: msg.fromUid,
              callId: msg.callId,
              sdp: answer,
            });
            return;
          }

          if (type === 'webrtc:answer') {
            const pc = pcRef.current;
            if (!pc) return;
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            }
            pendingIceRef.current = [];
            yahooSounds.playCallConnect();
            setActiveCall((prev) =>
              prev ? { ...prev, status: 'connected', startedAt: Date.now() } : null,
            );
            return;
          }

          if (type === 'webrtc:ice') {
            const cand = msg.candidate as RTCIceCandidateInit;
            const pc = pcRef.current;
            if (pc && pc.remoteDescription) {
              await pc.addIceCandidate(new RTCIceCandidate(cand));
            } else {
              pendingIceRef.current.push(cand);
            }
          }
        } catch (err) {
          console.error('WS handler error:', err);
        }
      };

      ws.onclose = () => {
        if (!closedByEffect) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };
    };

    connect();

    return () => {
      closedByEffect = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [me?.uid, sessionToken, sendWs, cleanupCallResources, refreshDirectoryAndContacts, refreshShares]);

  // --- Auth Actions (Local/Server Account + Valid Yahoo Recovery Email) ---
  const handleEnter = async (payload: {
    handle: string;
    displayName: string;
    yahooEmail: string;
    password: string;
  }) => {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const resp = await fetch('/api/auth/enter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        token?: string;
        user?: UserProfile;
        soundEnabled?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Nu s-a putut realiza conectarea.');
      }

      saveStoredToken(data.token);
      tokenRef.current = data.token;
      setSessionToken(data.token);
      setMe(data.user);
      setLiveProfiles((prev) => ({ ...prev, [data.user!.uid]: data.user! }));
      if (typeof data.soundEnabled === 'boolean') {
        setSoundEnabled(data.soundEnabled);
      }
      window.yretroDesktop?.updatePresence(
        (PRESENCE_META[data.user.presence] || PRESENCE_META.available).label,
      );
      yahooSounds.playDoorOpen();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Eroare la conectare.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    cleanupCallResources();
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error during logout
    }
    yahooSounds.playAppExit();
    clearStoredToken();
    tokenRef.current = null;
    setSessionToken(null);
    setMe(null);
    setContacts([]);
    setDirectoryUsers([]);
    setMessages([]);
    setSharedItems([]);
    setSelectedUid(null);
  };

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (me) {
      try {
        await apiFetch('/api/profile', {
          method: 'PATCH',
          body: JSON.stringify({ soundEnabled: next }),
        });
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleUpdateMyStatus = async (patch: Partial<UserProfile>) => {
    if (!me) return;
    const updated: UserProfile = { ...me, ...patch };
    setMe(updated);
    setLiveProfiles((prev) => ({ ...prev, [me.uid]: updated }));
    sendWs({ type: 'presence:set', ...updated });
    window.yretroDesktop?.updatePresence(
      (PRESENCE_META[updated.presence] || PRESENCE_META.available).label,
    );

    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
    } catch (err) {
      console.error('Failed to update profile:', err);
    }
  };

  const handleUpdateProfileIdentity = async (
    displayName: string,
    yahooId: string,
  ): Promise<string | null> => {
    if (!me) return 'Neautentificat.';
    if (!displayName || displayName.length < 1) return 'Numele nu poate fi gol.';
    if (!/^[a-z0-9._-]{2,32}$/.test(yahooId)) {
      return 'ID Utilizator trebuie să aibă 2–32 caractere (litere mici, cifre, ., _, -).';
    }

    try {
      const resp = await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, yahooId }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        user?: UserProfile;
        error?: string;
      };
      if (!resp.ok || !data.user) {
        return data.error || 'Nu s-a putut actualiza profilul.';
      }
      setMe(data.user);
      setLiveProfiles((prev) => ({ ...prev, [data.user!.uid]: data.user! }));
      sendWs({ type: 'presence:set', ...data.user });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Eroare la actualizare.';
    }
  };

  const handleAddContactByYahooId = async (
    yahooId: string,
    group: ContactGroup,
    nickname?: string,
  ): Promise<string | null> => {
    if (!me) return 'Neautentificat.';
    try {
      const resp = await apiFetch('/api/contacts', {
        method: 'POST',
        body: JSON.stringify({ yahooId, group, nickname }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        contact?: ContactEntry;
        profile?: UserProfile;
        error?: string;
      };
      if (!resp.ok || !data.contact) {
        return data.error || 'Eroare la adăugarea contactului.';
      }
      if (data.profile) {
        setLiveProfiles((prev) => ({ ...prev, [data.profile!.uid]: data.profile! }));
      }
      await refreshDirectoryAndContacts();
      setSelectedUid(data.contact.contactUid);
      setMobilePanel('chat');
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Eroare la adăugarea contactului.';
    }
  };

  const handleAddContactByProfile = async (profile: UserProfile, group: ContactGroup) => {
    if (!me) return;
    const resp = await apiFetch('/api/contacts', {
      method: 'POST',
      body: JSON.stringify({ contactUid: profile.uid, group }),
    });
    if (resp.ok) {
      await refreshDirectoryAndContacts();
      setSelectedUid(profile.uid);
      setMobilePanel('chat');
    }
  };

  const handleRemoveContact = async (contactUid: string) => {
    if (!me) return;
    const resp = await apiFetch(`/api/contacts/${encodeURIComponent(contactUid)}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      setContacts((prev) => prev.filter((c) => c.contactUid !== contactUid));
      if (selectedUid === contactUid) setSelectedUid(null);
    }
  };

  const appendMessage = async (
    targetUid: string,
    payload: {
      type: ChatMessage['type'];
      text: string;
      shareUrl?: string;
      shareName?: string;
      shareMime?: string;
      shareSize?: number;
    },
  ) => {
    if (!me) return;
    const resp = await apiFetch(`/api/conversations/${encodeURIComponent(targetUid)}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { message?: ChatMessage };
      if (data.message && selectedUidRef.current === targetUid) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message!.id) ? prev : [...prev, data.message!],
        );
      }
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!me || !selectedUid) return;
    yahooSounds.playMessageSent();
    await appendMessage(selectedUid, { type: 'text', text });
  };

  const handleSendBuzz = async () => {
    if (!me || !selectedUid) return;
    yahooSounds.playBuzz();
    setBuzzShaking(true);
    window.setTimeout(() => setBuzzShaking(false), 600);
    window.yretroDesktop?.buzzWindow();
    sendWs({ type: 'chat:buzz', toUid: selectedUid });
    await appendMessage(selectedUid, { type: 'buzz', text: 'BUZZ!!!' });
  };

  const handleTypingChange = (isTyping: boolean) => {
    if (!selectedUid) return;
    sendWs({ type: 'chat:typing', toUid: selectedUid, isTyping });
  };

  const handleShareFile = async (file: File) => {
    if (!me || !selectedUid) return;
    const reader = new FileReader();
    const base64: string = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Nu s-a putut citi fișierul.'));
      reader.readAsDataURL(file);
    });

    const resp = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        dataBase64: base64,
      }),
    });

    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errData.error || 'Eroare la partajarea fișierului.');
    }

    const uploaded = (await resp.json()) as {
      url: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
    };

    yahooSounds.playFileShare();

    await appendMessage(selectedUid, {
      type: 'share_file',
      text: `A partajat fișierul: ${uploaded.fileName}`,
      shareUrl: uploaded.url,
      shareName: uploaded.fileName,
      shareMime: uploaded.mimeType,
      shareSize: uploaded.sizeBytes,
    });

    await apiFetch('/api/shares', {
      method: 'POST',
      body: JSON.stringify({
        peerUid: selectedUid,
        title: uploaded.fileName.slice(0, 200),
        kind: uploaded.mimeType.startsWith('image/') ? 'image' : 'file',
        url: uploaded.url,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
      }),
    });

    await refreshShares();
  };

  const handleShareLink = async (url: string, title: string) => {
    if (!me || !selectedUid) return;
    yahooSounds.playFileShare();

    await appendMessage(selectedUid, {
      type: 'share_link',
      text: `A partajat un link: ${title}`,
      shareUrl: url,
      shareName: title,
    });

    await apiFetch('/api/shares', {
      method: 'POST',
      body: JSON.stringify({
        peerUid: selectedUid,
        title: title.slice(0, 200),
        kind: 'link',
        url: url.slice(0, 1000),
        mimeType: 'text/uri-list',
        sizeBytes: 0,
      }),
    });

    await refreshShares();
  };

  const handleDeleteSharedItem = async (shareId: string) => {
    const resp = await apiFetch(`/api/shares/${encodeURIComponent(shareId)}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      setSharedItems((prev) => prev.filter((item) => item.id !== shareId));
    }
  };

  // --- Calling & Screen Share Handlers ---
  const handleStartCall = async (targetUid: string, mode: CallMode) => {
    if (!me || activeCall) return;
    setSelectedUid(targetUid);
    setMobilePanel('chat');

    const contactObj = contacts.find((c) => c.contactUid === targetUid);
    const prof = liveProfiles[targetUid];
    const callId = `${me.uid}_${Date.now()}`;

    try {
      let stream: MediaStream;
      if (mode === 'screen') {
        const display = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        screenStreamRef.current = display;
        try {
          const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream = new MediaStream([
            ...display.getVideoTracks(),
            ...mic.getAudioTracks(),
          ]);
        } catch {
          stream = display;
        }
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: mode === 'video',
        });
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = createPeerConnection(targetUid, callId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const nextCall: ActiveCall = {
        callId,
        peerUid: targetUid,
        peerName: contactObj?.nickname || prof?.displayName || 'Contact',
        peerYahooId: contactObj?.yahooId || prof?.yahooId || 'contact',
        peerAvatar: prof?.avatarId || 'smiley',
        mode,
        status: 'dialing',
        startedAt: null,
        micMuted: false,
        cameraEnabled: mode === 'video',
        screenSharing: mode === 'screen',
        remoteScreenSharing: false,
      };
      setActiveCall(nextCall);
      yahooSounds.startDialTone();

      sendWs({
        type: 'call:invite',
        toUid: targetUid,
        callId,
        mode,
      });

      await appendMessage(targetUid, {
        type: 'call_log',
        text: `Apel ${mode === 'video' ? 'video' : mode === 'screen' ? 'partajare ecran' : 'vocal'} inițiat.`,
      });
    } catch (err) {
      cleanupCallResources();
      console.error('Could not start call:', err);
    }
  };

  const handleAcceptCall = async (asVideo: boolean) => {
    if (!me || !incomingCall) return;
    yahooSounds.stopRingtone();
    const inc = incomingCall;
    setIncomingCall(null);
    setSelectedUid(inc.fromUid);
    setMobilePanel('chat');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: asVideo,
      });
      localStreamRef.current = stream;
      setLocalStream(stream);

      const pc = createPeerConnection(inc.fromUid, inc.callId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      setActiveCall({
        callId: inc.callId,
        peerUid: inc.fromUid,
        peerName: inc.fromName,
        peerYahooId: inc.fromYahooId,
        peerAvatar: inc.fromAvatar,
        mode: asVideo ? 'video' : inc.mode,
        status: 'connected',
        startedAt: Date.now(),
        micMuted: false,
        cameraEnabled: asVideo,
        screenSharing: false,
        remoteScreenSharing: inc.mode === 'screen',
      });

      sendWs({
        type: 'call:accept',
        toUid: inc.fromUid,
        callId: inc.callId,
      });
    } catch (err) {
      console.error('Accept call failed:', err);
      sendWs({ type: 'call:reject', toUid: inc.fromUid, callId: inc.callId, reason: 'media_error' });
      cleanupCallResources();
    }
  };

  const handleRejectCall = () => {
    if (!incomingCall) return;
    yahooSounds.playCallHangup();
    sendWs({
      type: 'call:reject',
      toUid: incomingCall.fromUid,
      callId: incomingCall.callId,
      reason: 'declined',
    });
    setIncomingCall(null);
  };

  const handleHangupCall = async () => {
    const call = activeCall;
    if (call) {
      sendWs({
        type: 'call:hangup',
        toUid: call.peerUid,
        callId: call.callId,
      });
      await appendMessage(call.peerUid, {
        type: 'call_log',
        text: 'Apel încheiat.',
      });
    }
    yahooSounds.playCallHangup();
    cleanupCallResources();
  };

  const handleToggleMic = () => {
    const stream = localStreamRef.current;
    if (!stream || !activeCall) return;
    const nextMuted = !activeCall.micMuted;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setActiveCall((prev) => (prev ? { ...prev, micMuted: nextMuted } : null));
  };

  const handleToggleCamera = () => {
    const stream = localStreamRef.current;
    if (!stream || !activeCall) return;
    const nextCam = !activeCall.cameraEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = nextCam;
    });
    setActiveCall((prev) => (prev ? { ...prev, cameraEnabled: nextCam } : null));
  };

  const handleToggleScreenShare = async () => {
    const call = activeCall;
    const pc = pcRef.current;
    if (!call || !pc) return;

    if (call.screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setActiveCall((prev) => (prev ? { ...prev, screenSharing: false } : null));
      sendWs({
        type: 'call:screen-state',
        toUid: call.peerUid,
        callId: call.callId,
        sharing: false,
      });
      return;
    }

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      screenStreamRef.current = display;
      const screenTrack = display.getVideoTracks()[0];
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (videoSender) {
        await videoSender.replaceTrack(screenTrack);
      } else {
        pc.addTrack(screenTrack, display);
      }

      setLocalStream(display);
      setActiveCall((prev) => (prev ? { ...prev, screenSharing: true } : null));
      sendWs({
        type: 'call:screen-state',
        toUid: call.peerUid,
        callId: call.callId,
        sharing: true,
      });

      screenTrack.onended = () => {
        setActiveCall((prev) => (prev ? { ...prev, screenSharing: false } : null));
        sendWs({
          type: 'call:screen-state',
          toUid: call.peerUid,
          callId: call.callId,
          sharing: false,
        });
      };
    } catch (err) {
      console.error('Screen share failed:', err);
    }
  };

  const handleCaptureScreenSnapshot = async () => {
    if (!screenStreamRef.current || !selectedUid) return;
    const track = screenStreamRef.current.getVideoTracks()[0];
    if (!track) return;

    const video = document.createElement('video');
    video.srcObject = new MediaStream([track]);
    await video.play();

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    video.pause();
    video.srcObject = null;

    if (!blob) return;
    const file = new File([blob], `captura_ecran_${Date.now()}.png`, { type: 'image/png' });
    await handleShareFile(file);
  };

  const handleCopyInviteLink = () => {
    if (!me) return;
    const url = `${window.location.origin}/?invite=${me.uid}`;
    void navigator.clipboard?.writeText(url);
    setInviteCopied(true);
    window.setTimeout(() => setInviteCopied(false), 2500);
  };

  const selectedContact = useMemo<ContactEntry | null>(() => {
    if (!selectedUid) return null;
    const found = contacts.find((c) => c.contactUid === selectedUid);
    if (found) return found;
    const prof = liveProfiles[selectedUid] || directoryUsers.find((u) => u.uid === selectedUid);
    if (!prof) return null;
    return {
      ownerId: me?.uid || '',
      contactUid: prof.uid,
      yahooId: prof.yahooId,
      nickname: prof.displayName,
      group: 'Prieteni',
      favorite: false,
    };
  }, [contacts, selectedUid, liveProfiles, directoryUsers, me?.uid]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#231438] text-white text-sm font-medium">
        Se încarcă Y!Retro Messenger...
      </div>
    );
  }

  if (!sessionToken || !me) {
    return (
      <LoginScreen
        onEnter={handleEnter}
        loading={authLoading}
        error={authError}
        clientOs={clientOs}
      />
    );
  }

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col relative"
      style={{
        backgroundImage: `url(${DESKTOP_WALLPAPER})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="absolute inset-0 bg-[#1a0d2e]/30 pointer-events-none" />

      {/* Always-Visible Native Desktop Download Strip in Browser Mode */}
      {!clientOs.isDesktopClient && (
        <header className="relative z-10 bg-[#2c0d47]/95 border-b border-[#5b2a86] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-white shrink-0">
          <div className="flex items-center gap-2 text-xs">
            <Monitor className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="font-medium">
              Descarcă aplicația nativă (strict Windows 7 / 10 / 11 și Linux):
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void downloadVerifiedDesktopFile(
                  '/api/desktop-exe/win?v=4',
                  'YRetro-Messenger-Setup.exe',
                  'exe',
                );
              }}
              className="px-2.5 py-1 rounded bg-[#7c2cc4] hover:bg-[#8d37da] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descarcă Windows 7/10/11 (.exe)</span>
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
              className="px-2.5 py-1 rounded bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descarcă Linux (.zip)</span>
            </button>
          </div>
        </header>
      )}

      {/* Mobile View Switcher */}
      <nav className="lg:hidden relative z-10 bg-[#471472] border-b border-[#350d57] px-3 py-2 flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMobilePanel('contacts')}
          className={`flex-1 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
            mobilePanel === 'contacts' ? 'bg-white text-[#471472]' : 'text-purple-100'
          }`}
        >
          Contacte
        </button>
        <button
          type="button"
          onClick={() => setMobilePanel('chat')}
          className={`flex-1 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
            mobilePanel === 'chat' ? 'bg-white text-[#471472]' : 'text-purple-100'
          }`}
        >
          Conversație
        </button>
        {!clientOs.isDesktopClient && (
          <button
            type="button"
            onClick={() => setMobilePanel('shares')}
            className={`flex-1 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
              mobilePanel === 'shares' ? 'bg-white text-[#471472]' : 'text-purple-100'
            }`}
          >
            Partajări & Desktop
          </button>
        )}
      </nav>

      {/* Multi-Window Desktop Workspace */}
      <main
        className={`relative z-10 flex-1 min-h-0 p-2 sm:p-4 max-w-[1600px] w-full mx-auto grid grid-cols-1 gap-4 ${
          clientOs.isDesktopClient
            ? 'lg:grid-cols-[320px_minmax(0,1fr)]'
            : 'lg:grid-cols-[320px_minmax(0,1fr)_300px]'
        }`}
      >
        <div className={`min-h-0 ${mobilePanel === 'contacts' ? 'block h-full' : 'hidden lg:block lg:h-full'}`}>
          <ContactListPanel
            me={me}
            contacts={contacts}
            liveProfiles={liveProfiles}
            directoryUsers={directoryUsers}
            selectedUid={selectedUid}
            unreadCounts={unreadCounts}
            soundEnabled={soundEnabled}
            clientOs={clientOs}
            onToggleSound={() => void handleToggleSound()}
            onSelectContact={(uid) => {
              setSelectedUid(uid);
              setUnreadCounts((prev) => ({ ...prev, [uid]: 0 }));
              setMobilePanel('chat');
            }}
            onUpdateMyStatus={handleUpdateMyStatus}
            onAddContactByYahooId={handleAddContactByYahooId}
            onAddContactByProfile={handleAddContactByProfile}
            onRemoveContact={handleRemoveContact}
            onStartCall={(uid, mode) => void handleStartCall(uid, mode)}
            onCopyInviteLink={handleCopyInviteLink}
            inviteCopied={inviteCopied}
            onSignOut={handleSignOut}
          />
        </div>

        <div className={`min-h-0 ${mobilePanel === 'chat' ? 'block h-full' : 'hidden lg:block lg:h-full'}`}>
          <ChatCallWindow
            me={me}
            contact={selectedContact}
            contactProfile={selectedUid ? liveProfiles[selectedUid] || null : null}
            messages={messages}
            peerTyping={selectedUid ? Boolean(peerTypingMap[selectedUid]) : false}
            buzzShaking={buzzShaking}
            incomingCall={incomingCall}
            activeCall={activeCall}
            localStream={localStream}
            remoteStream={remoteStream}
            onSendMessage={handleSendMessage}
            onSendBuzz={handleSendBuzz}
            onTypingChange={handleTypingChange}
            onShareFile={handleShareFile}
            onShareLink={handleShareLink}
            onStartCall={handleStartCall}
            onAcceptCall={handleAcceptCall}
            onRejectCall={handleRejectCall}
            onHangupCall={handleHangupCall}
            onToggleMic={handleToggleMic}
            onToggleCamera={handleToggleCamera}
            onToggleScreenShare={handleToggleScreenShare}
            onCaptureScreenSnapshot={handleCaptureScreenSnapshot}
            onCopyInviteLink={handleCopyInviteLink}
          />
        </div>

        {!clientOs.isDesktopClient && (
          <div className={`min-h-0 ${mobilePanel === 'shares' ? 'block h-full' : 'hidden lg:block lg:h-full'}`}>
            <ShareAndSoundsDrawer
              me={me}
              sharedItems={sharedItems}
              soundEnabled={soundEnabled}
              volume={volume}
              clientOs={clientOs}
              onVolumeChange={setVolume}
              onToggleSound={() => void handleToggleSound()}
              onUpdateProfileIdentity={handleUpdateProfileIdentity}
              onDeleteSharedItem={handleDeleteSharedItem}
              onCopyInviteLink={handleCopyInviteLink}
              inviteCopied={inviteCopied}
            />
          </div>
        )}
      </main>
    </div>
  );
}
