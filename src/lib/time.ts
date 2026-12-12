import { Timestamp } from 'firebase/firestore';

export function toDate(ts: Timestamp | null | undefined): Date | null {
  if (!ts || typeof ts.toDate !== 'function') return null;
  return ts.toDate();
}

export function formatConversationTime(ts: Timestamp | null | undefined): string {
  const date = toDate(ts);
  if (!date) return '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }

  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function formatMessageTime(ts: Timestamp | null | undefined): string {
  const date = toDate(ts);
  if (!date) return 'Sending';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function isSameDay(a: Timestamp | null | undefined, b: Timestamp | null | undefined): boolean {
  const da = toDate(a);
  const db = toDate(b);
  if (!da || !db) return true;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function formatDayDivider(ts: Timestamp | null | undefined): string {
  const date = toDate(ts);
  if (!date) return 'Today';
  const now = new Date();
  if (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  ) {
    return 'Today';
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate()
  ) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatLastSeen(ts: Timestamp | null | undefined): string {
  const date = toDate(ts);
  if (!date) return 'Offline';
  const now = new Date();
  const diffMins = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (diffMins < 1) return 'Active just now';
  if (diffMins < 60) return `Last seen ${diffMins}m ago`;
  return `Last seen ${formatConversationTime(ts)}`;
}
