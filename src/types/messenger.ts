export type PresenceStatus =
  | 'available'
  | 'brb'
  | 'busy'
  | 'phone'
  | 'invisible'
  | 'offline';

export type ContactGroup = 'Favoriți' | 'Prieteni' | 'Familie' | 'Colegi';

export interface UserProfile {
  uid: string;
  yahooId: string;
  displayName: string;
  avatarId: string;
  presence: PresenceStatus;
  customStatus: string;
  customStatusEmoji: string;
  listeningTo: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContactEntry {
  ownerId: string;
  contactUid: string;
  yahooId: string;
  nickname: string;
  group: ContactGroup;
  favorite: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MessageType = 'text' | 'buzz' | 'share_file' | 'share_link' | 'call_log';

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  text: string;
  shareUrl?: string;
  shareName?: string;
  shareMime?: string;
  shareSize?: number;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export interface SharedItem {
  id: string;
  ownerId: string;
  participants: string[];
  title: string;
  kind: 'file' | 'image' | 'link' | 'screen_snapshot';
  url: string;
  mimeType: string;
  sizeBytes: number;
  createdAt?: { seconds: number; nanoseconds: number } | null;
}

export type CallMode = 'audio' | 'video' | 'screen';

export interface IncomingCall {
  callId: string;
  fromUid: string;
  fromYahooId: string;
  fromName: string;
  fromAvatar: string;
  mode: CallMode;
}

export interface ActiveCall {
  callId: string;
  peerUid: string;
  peerName: string;
  peerYahooId: string;
  peerAvatar: string;
  mode: CallMode;
  status: 'dialing' | 'ringing' | 'connected';
  startedAt: number | null;
  micMuted: boolean;
  cameraEnabled: boolean;
  screenSharing: boolean;
  remoteScreenSharing: boolean;
}
