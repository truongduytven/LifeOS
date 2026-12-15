export interface User {
  id: number;
  username: string;
  displayName: string;
  hasVaultPin: boolean;
  createdAt: string;
}

export interface SubTask {
  id: string;
  title: string;
  completed: boolean;
}

export interface TaskGroup {
  id: number;
  name: string;
  description: string;
  color: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: number;
  groupId: number | null;
  title: string;
  description: string;
  status: 'todo' | 'in_progress' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  dueDate: string | null;
  tags: string[];
  subtasks: SubTask[];
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TimelineEvent {
  id: number;
  title: string;
  description: string;
  eventDate: string;
  category: 'milestone' | 'work' | 'personal' | 'idea' | 'achievement';
  color: string;
  completed: boolean;
  createdAt: string;
}

export interface Note {
  id: number;
  title: string;
  content: string;
  color: string;
  tags: string[];
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Article {
  id: number;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  coverImage: string;
  readingTime: number;
  isPublic: boolean;
  isFavorite: boolean;
  readStatus: 'unread' | 'reading' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface DocumentItem {
  id: number;
  title: string;
  description: string;
  category: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  fileData: string;
  externalUrl: string;
  tags: string[];
  isStarred: boolean;
  createdAt: string;
}

export interface VaultItem {
  id: number;
  title: string;
  category: 'credential' | 'api_key' | 'secure_note' | 'card' | 'document';
  username: string;
  secretValue: string;
  url: string;
  notes: string;
  tags: string[];
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export type EmailProvider = 'gmail' | 'google_workspace' | 'imap';
export type EmailImportance = 'urgent' | 'important' | 'normal' | 'low';
export type EmailRuleType =
  | 'vip_sender'
  | 'vip_domain'
  | 'keyword'
  | 'ignore_sender'
  | 'ignore_domain';

export interface EmailAccount {
  id: number;
  label: string;
  emailAddress: string;
  provider: EmailProvider;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  isActive: boolean;
  lastSyncedAt: string | null;
  lastSyncStatus: 'idle' | 'ok' | 'error';
  lastSyncError: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmailItem {
  id: number;
  accountId: number;
  accountLabel?: string;
  accountEmail?: string;
  accountProvider?: EmailProvider;
  messageId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  summary: string;
  importance: EmailImportance;
  importanceReason: string;
  category: string;
  originalUrl: string;
  receivedAt: string;
  receivedDate: string;
  isHandled: boolean;
  linkedTaskId: number | null;
  createdAt: string;
}

export interface EmailRule {
  id: number;
  ruleType: EmailRuleType;
  pattern: string;
  targetImportance: 'urgent' | 'important' | 'low';
  note: string;
  createdAt: string;
}

export interface DashboardStats {
  tasksTotal: number;
  tasksDone: number;
  tasksPending: number;
  notesCount: number;
  articlesCount: number;
  unreadArticlesCount: number;
  documentsCount: number;
  vaultCount: number;
  timelineCount: number;
  importantEmailsTodayCount: number;
  importantEmailsToday: EmailItem[];
  recentTasks: Task[];
  recentNotes: Note[];
  upcomingTimeline: TimelineEvent[];
}
