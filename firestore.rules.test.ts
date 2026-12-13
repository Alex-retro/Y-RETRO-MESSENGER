/**
 * Dirty Dozen Security Specification Cases for firestore.rules
 * Covers Identity Integrity, PII Isolation, Master Gate, Bounded Lists, and Temporal Integrity.
 */
export const dirtyDozenCases = [
  { name: 'Shadow field injection on /users', collection: 'users/userA', extraField: 'isAdmin' },
  { name: 'Identity spoofing on /users/userB', collection: 'users/userB', actor: 'userA' },
  { name: 'PII cross-read on /users_private/userB', collection: 'users_private/userB', actor: 'userA' },
  { name: 'Directory hijack on /directory/bob', collection: 'directory/bob', actor: 'userA' },
  { name: 'Path ID poisoning > 128 chars', collection: `users/${'a'.repeat(130)}` },
  { name: 'Sender spoofing in messages', collection: 'conversations/userA__userB/messages/m1', senderId: 'userB' },
  { name: 'Non-participant message snooping', collection: 'conversations/userA__userB/messages', actor: 'userC' },
  { name: 'Blanket conversation list query', collection: 'conversations', actor: 'userC' },
  { name: 'Client timestamp forgery', collection: 'conversations/userA__userB/messages/m2', createdAt: '2020-01-01' },
  { name: 'Immutable ownerId mutation on contact', collection: 'users/userA/contacts/userB', ownerId: 'userB' },
  { name: 'Oversized message text (>2000 chars)', collection: 'conversations/userA__userB/messages/m3', size: 5000 },
  { name: 'Unverified email access', emailVerified: false },
];
