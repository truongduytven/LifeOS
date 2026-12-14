'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Mail,
  RefreshCw,
  ExternalLink,
  CheckCircle2,
  Circle,
  Plus,
  Trash2,
  ListTodo,
  Search,
  Settings,
  Shield,
  Filter,
  Calendar,
  AlertTriangle,
  Sparkles,
  Loader2,
  Power,
} from 'lucide-react';
import GlassCard from '@/components/ui/GlassCard';
import Icon3D from '@/components/ui/Icon3D';
import type {
  EmailAccount,
  EmailImportance,
  EmailItem,
  EmailProvider,
  EmailRule,
  EmailRuleType,
} from '@/types/lifeos';

interface DailySummaryItem {
  date: string;
  total: number;
  urgentCount: number;
  importantCount: number;
  unhandledImportantCount: number;
}

type ActiveTab = 'daily' | 'accounts' | 'rules';

function getTodayVN(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function getYesterdayVN(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

function formatDayHeading(dateStr: string): string {
  const today = getTodayVN();
  const yesterday = getYesterdayVN();
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  const formatted = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dateObj);

  if (dateStr === today) return `Hôm nay — ${formatted}`;
  if (dateStr === yesterday) return `Hôm qua — ${formatted}`;
  return formatted;
}

function formatTimeVN(iso: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatDateTimeVN(iso: string | null): string {
  if (!iso) return 'Chưa đồng bộ';
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

const IMPORTANCE_META: Record<
  EmailImportance,
  { label: string; badgeClass: string; borderClass: string }
> = {
  urgent: {
    label: 'Khẩn cấp',
    badgeClass:
      'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800',
    borderClass: 'border-l-4 border-l-rose-500',
  },
  important: {
    label: 'Quan trọng',
    badgeClass:
      'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800',
    borderClass: 'border-l-4 border-l-[#F58220]',
  },
  normal: {
    label: 'Bình thường',
    badgeClass:
      'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
    borderClass: 'border-l-4 border-l-[#1E5AA8]/40',
  },
  low: {
    label: 'Thấp',
    badgeClass:
      'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700',
    borderClass: 'border-l-4 border-l-slate-300 dark:border-l-slate-700',
  },
};

const CATEGORY_LABELS: Record<string, string> = {
  work: 'Công việc',
  finance: 'Tài chính',
  security: 'Bảo mật',
  schedule: 'Lịch hẹn',
  personal: 'Cá nhân',
  newsletter: 'Bản tin',
  other: 'Khác',
};

const RULE_TYPE_LABELS: Record<EmailRuleType, string> = {
  vip_sender: 'Người gửi ưu tiên (email)',
  vip_domain: 'Tên miền ưu tiên',
  keyword: 'Từ khóa ưu tiên',
  ignore_sender: 'Bỏ qua người gửi (email)',
  ignore_domain: 'Bỏ qua tên miền',
};

export default function EmailsView() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('daily');
  const [emails, setEmails] = useState<EmailItem[]>([]);
  const [dailySummary, setDailySummary] = useState<DailySummaryItem[]>([]);
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [rules, setRules] = useState<EmailRule[]>([]);

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters
  const [selectedDate, setSelectedDate] = useState<string>(''); // '' = all recent days
  const [importanceFilter, setImportanceFilter] = useState<string>('important_only');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [handledFilter, setHandledFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Add account form
  const [accLabel, setAccLabel] = useState('');
  const [accEmail, setAccEmail] = useState('');
  const [accProvider, setAccProvider] = useState<EmailProvider>('gmail');
  const [accHost, setAccHost] = useState('imap.gmail.com');
  const [accPort, setAccPort] = useState('993');
  const [accPassword, setAccPassword] = useState('');
  const [savingAccount, setSavingAccount] = useState(false);

  // Add rule form
  const [ruleType, setRuleType] = useState<EmailRuleType>('vip_sender');
  const [rulePattern, setRulePattern] = useState('');
  const [ruleImportance, setRuleImportance] = useState<'urgent' | 'important'>('important');
  const [ruleNote, setRuleNote] = useState('');
  const [savingRule, setSavingRule] = useState(false);

  const [busyEmailId, setBusyEmailId] = useState<number | null>(null);
  const autoSyncedRef = useRef(false);

  const loadEmails = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedDate) params.set('date', selectedDate);
    params.set('importance', importanceFilter);
    if (accountFilter !== 'all') params.set('accountId', accountFilter);
    params.set('handled', handledFilter);
    if (searchQuery.trim()) params.set('search', searchQuery.trim());

    const res = await fetch(`/api/emails?${params.toString()}`);
    if (!res.ok) throw new Error('Không thể tải danh sách email');
    const data = await res.json();
    setEmails(data.emails || []);
    setDailySummary(data.dailySummary || []);
  }, [selectedDate, importanceFilter, accountFilter, handledFilter, searchQuery]);

  const loadAccounts = useCallback(async () => {
    const res = await fetch('/api/emails/accounts');
    if (!res.ok) throw new Error('Không thể tải danh sách tài khoản email');
    const data: EmailAccount[] = await res.json();
    setAccounts(data);
    return data;
  }, []);

  const loadRules = useCallback(async () => {
    const res = await fetch('/api/emails/rules');
    if (!res.ok) throw new Error('Không thể tải quy tắc lọc');
    const data: EmailRule[] = await res.json();
    setRules(data);
  }, []);

  const triggerSync = useCallback(
    async (opts?: { minIntervalMinutes?: number; accountId?: number; silent?: boolean }) => {
      if (syncing) return;
      setSyncing(true);
      if (!opts?.silent) {
        setErrorMessage(null);
        setStatusMessage('Đang kiểm tra email mới và phân loại bằng Gemini...');
      }
      try {
        const res = await fetch('/api/emails/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            minIntervalMinutes: opts?.minIntervalMinutes,
            accountId: opts?.accountId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'Đồng bộ email thất bại');
        }

        const errorAccs = (data.accounts || []).filter((a: any) => a.status === 'error');
        if (errorAccs.length > 0) {
          setErrorMessage(
            `Một số tài khoản lỗi đồng bộ: ${errorAccs
              .map((a: any) => `${a.label} (${a.error})`)
              .join('; ')}`
          );
        }

        if (data.warning) {
          setStatusMessage(
            `Đã quét xong: ${data.totalInserted} email mới (${data.totalImportant} quan trọng). Lưu ý: ${data.warning}`
          );
        } else if (!opts?.silent || data.totalInserted > 0) {
          setStatusMessage(
            `Đã quét xong: ${data.totalInserted} email mới, phát hiện ${data.totalImportant} email quan trọng.`
          );
        }

        await Promise.all([loadEmails(), loadAccounts()]);
      } catch (err: any) {
        if (!opts?.silent) {
          setErrorMessage(err?.message || 'Lỗi đồng bộ email');
        }
      } finally {
        setSyncing(false);
      }
    },
    [syncing, loadEmails, loadAccounts]
  );

  // Initial load + auto-scan when opening the page (if last sync > 10 mins ago)
  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const [loadedAccounts] = await Promise.all([loadAccounts(), loadEmails(), loadRules()]);
        if (
          mounted &&
          !autoSyncedRef.current &&
          loadedAccounts.some((a) => a.isActive)
        ) {
          autoSyncedRef.current = true;
          triggerSync({ minIntervalMinutes: 10, silent: true });
        }
      } catch (err: any) {
        if (mounted) setErrorMessage(err?.message || 'Không thể tải dữ liệu email');
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload emails when filters change
  useEffect(() => {
    loadEmails().catch((err) => console.error(err));
  }, [loadEmails]);

  const groupedByDate = useMemo(() => {
    const groups: { date: string; items: EmailItem[] }[] = [];
    const map = new Map<string, EmailItem[]>();
    for (const email of emails) {
      const key = email.receivedDate || 'unknown';
      if (!map.has(key)) {
        const arr: EmailItem[] = [];
        map.set(key, arr);
        groups.push({ date: key, items: arr });
      }
      map.get(key)!.push(email);
    }
    return groups;
  }, [emails]);

  const handleToggleHandled = async (email: EmailItem) => {
    setBusyEmailId(email.id);
    try {
      const res = await fetch(`/api/emails/${email.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isHandled: !email.isHandled }),
      });
      if (!res.ok) throw new Error('Không thể cập nhật trạng thái');
      setEmails((prev) =>
        prev.map((e) => (e.id === email.id ? { ...e, isHandled: !e.isHandled } : e))
      );
    } catch (err: any) {
      setErrorMessage(err?.message || 'Cập nhật thất bại');
    } finally {
      setBusyEmailId(null);
    }
  };

  const handleCreateTask = async (email: EmailItem) => {
    setBusyEmailId(email.id);
    setErrorMessage(null);
    try {
      const res = await fetch(`/api/emails/${email.id}/create-task`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Không thể tạo công việc');
      setEmails((prev) =>
        prev.map((e) => (e.id === email.id ? { ...e, linkedTaskId: data.task.id } : e))
      );
      setStatusMessage(`Đã tạo công việc "${data.task.title}" trong mục Công việc & Checklist.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Tạo công việc thất bại');
    } finally {
      setBusyEmailId(null);
    }
  };

  const handleDeleteEmail = async (emailId: number) => {
    setBusyEmailId(emailId);
    try {
      const res = await fetch(`/api/emails/${emailId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Xóa thất bại');
      setEmails((prev) => prev.filter((e) => e.id !== emailId));
    } catch (err: any) {
      setErrorMessage(err?.message || 'Xóa email thất bại');
    } finally {
      setBusyEmailId(null);
    }
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAccount(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/emails/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: accLabel,
          emailAddress: accEmail,
          provider: accProvider,
          imapHost: accHost,
          imapPort: Number(accPort) || 993,
          imapSecure: true,
          appPassword: accPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Không thể lưu tài khoản');
      }
      setAccLabel('');
      setAccEmail('');
      setAccPassword('');
      setStatusMessage(
        `Đã kết nối thành công tài khoản ${data.emailAddress}. Bạn có thể bấm "Quét ngay" để tải email mới.`
      );
      await loadAccounts();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lỗi kết nối tài khoản');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleToggleAccountActive = async (acc: EmailAccount) => {
    try {
      const res = await fetch(`/api/emails/accounts/${acc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !acc.isActive }),
      });
      if (!res.ok) throw new Error('Cập nhật thất bại');
      await loadAccounts();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lỗi cập nhật tài khoản');
    }
  };

  const handleDeleteAccount = async (acc: EmailAccount) => {
    if (!window.confirm(`Xóa tài khoản "${acc.label}" (${acc.emailAddress}) và các email đã đồng bộ từ tài khoản này?`)) {
      return;
    }
    try {
      const res = await fetch(`/api/emails/accounts/${acc.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Xóa thất bại');
      await Promise.all([loadAccounts(), loadEmails()]);
      setStatusMessage(`Đã xóa tài khoản ${acc.emailAddress}.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lỗi xóa tài khoản');
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingRule(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/emails/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ruleType,
          pattern: rulePattern,
          targetImportance: ruleImportance,
          note: ruleNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Không thể thêm quy tắc');
      setRulePattern('');
      setRuleNote('');
      await loadRules();
      setStatusMessage('Đã thêm quy tắc lọc mới (áp dụng cho các lần quét tiếp theo).');
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lỗi thêm quy tắc');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id: number) => {
    try {
      const res = await fetch(`/api/emails/rules/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Không thể xóa quy tắc');
      setRules((prev) => prev.filter((r) => r.id !== id));
    } catch (err: any) {
      setErrorMessage(err?.message || 'Lỗi xóa quy tắc');
    }
  };

  const todayStr = getTodayVN();
  const todayStats = dailySummary.find((d) => d.date === todayStr);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <GlassCard tilt={false} glowColor="sapphire" padding="p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <Icon3D name="flag" size={40} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Email quan trọng theo ngày
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Tự động quét lúc 5h00 sáng mỗi ngày và khi bạn mở trang này. Gemini lọc và tóm tắt các thư cần chú ý từ {accounts.length} tài khoản.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => triggerSync()}
              disabled={syncing || accounts.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E5AA8] hover:bg-[#164584] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Đang quét...' : 'Quét ngay'}</span>
            </button>

            <button
              onClick={() => setActiveTab(activeTab === 'accounts' ? 'daily' : 'accounts')}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/80 dark:bg-[#172A4A] hover:bg-white dark:hover:bg-[#1E355B] text-slate-700 dark:text-slate-200 border border-[#1E5AA8]/20 dark:border-white/10 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
              <span>Tài khoản ({accounts.length})</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[#1E5AA8]/12 dark:border-white/10">
          <div className="p-3 rounded-xl bg-[#FAF3E3]/70 dark:bg-[#172A4A]/70 border border-[#1E5AA8]/10 dark:border-white/5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Quan trọng hôm nay
            </div>
            <div className="text-xl font-bold text-[#1E5AA8] dark:text-sky-300 mt-0.5">
              {(todayStats?.urgentCount || 0) + (todayStats?.importantCount || 0)}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40">
            <div className="text-[11px] font-medium text-rose-600 dark:text-rose-300">
              Khẩn cấp hôm nay
            </div>
            <div className="text-xl font-bold text-rose-700 dark:text-rose-300 mt-0.5">
              {todayStats?.urgentCount || 0}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/40">
            <div className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
              Chưa xử lý hôm nay
            </div>
            <div className="text-xl font-bold text-amber-800 dark:text-amber-300 mt-0.5">
              {todayStats?.unhandledImportantCount || 0}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-white/70 dark:bg-[#172A4A]/70 border border-[#1E5AA8]/10 dark:border-white/5">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Tài khoản đang bật
            </div>
            <div className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
              {accounts.filter((a) => a.isActive).length} / {accounts.length}
            </div>
          </div>
        </div>
      </GlassCard>

      {/* Alerts */}
      {statusMessage && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs sm:text-sm flex items-center justify-between gap-3">
          <span>{statusMessage}</span>
          <button
            onClick={() => setStatusMessage(null)}
            className="text-emerald-600 dark:text-emerald-300 hover:underline text-xs shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      {errorMessage && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs sm:text-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
          <button
            onClick={() => setErrorMessage(null)}
            className="text-rose-600 dark:text-rose-300 hover:underline text-xs shrink-0"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'daily' as const, label: 'Email theo ngày', icon: Calendar },
          { id: 'accounts' as const, label: `Tài khoản kết nối (${accounts.length})`, icon: Mail },
          { id: 'rules' as const, label: `Quy tắc lọc (${rules.length})`, icon: Filter },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                active
                  ? 'bg-[#1E5AA8] text-white border-[#1E5AA8] shadow-sm'
                  : 'bg-white/75 dark:bg-[#172A4A]/70 text-slate-700 dark:text-slate-300 border-[#1E5AA8]/15 dark:border-white/10 hover:bg-white dark:hover:bg-[#172A4A]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAILY IMPORTANT EMAILS */}
      {activeTab === 'daily' && (
        <div className="space-y-5">
          {/* Prompt to connect first account */}
          {!loading && accounts.length === 0 && (
            <GlassCard tilt={false} glowColor="sunset" padding="p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    Chưa có tài khoản email nào được kết nối
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Thêm 2 tài khoản Gmail cá nhân và 1 tài khoản Google Workspace của công ty bằng App Password để bắt đầu lọc tự động.
                  </p>
                </div>
                <button
                  onClick={() => setActiveTab('accounts')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F58220] hover:bg-[#d96f13] text-white text-xs sm:text-sm font-semibold shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm tài khoản email</span>
                </button>
              </div>
            </GlassCard>
          )}

          {/* Day Selector Bar */}
          {dailySummary.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
              <button
                onClick={() => setSelectedDate('')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                  selectedDate === ''
                    ? 'bg-[#1E5AA8] text-white border-[#1E5AA8]'
                    : 'bg-white/80 dark:bg-[#172A4A]/70 text-slate-700 dark:text-slate-300 border-[#1E5AA8]/15 dark:border-white/10'
                }`}
              >
                Tất cả các ngày
              </button>

              {dailySummary.slice(0, 14).map((day) => {
                const impCount = day.urgentCount + day.importantCount;
                const isSelected = selectedDate === day.date;
                const shortLabel =
                  day.date === todayStr
                    ? 'Hôm nay'
                    : day.date === getYesterdayVN()
                    ? 'Hôm qua'
                    : day.date.slice(5).split('-').reverse().join('/');
                return (
                  <button
                    key={day.date}
                    onClick={() => setSelectedDate(day.date)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#1E5AA8] text-white border-[#1E5AA8]'
                        : 'bg-white/80 dark:bg-[#172A4A]/70 text-slate-700 dark:text-slate-300 border-[#1E5AA8]/15 dark:border-white/10 hover:bg-white'
                    }`}
                  >
                    <span>{shortLabel}</span>
                    {impCount > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          isSelected
                            ? 'bg-white/25 text-white'
                            : day.urgentCount > 0
                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {impCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Filter Bar */}
          <GlassCard tilt={false} padding="p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative lg:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm theo tiêu đề, người gửi, tóm tắt..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E5AA8]/40"
                />
              </div>

              <select
                value={importanceFilter}
                onChange={(e) => setImportanceFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100"
              >
                <option value="important_only">Chỉ mail quan trọng</option>
                <option value="all">Tất cả mức độ</option>
                <option value="urgent">Chỉ khẩn cấp</option>
                <option value="important">Chỉ quan trọng</option>
                <option value="normal">Bình thường</option>
                <option value="low">Mức thấp / Bản tin</option>
              </select>

              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100"
              >
                <option value="all">Tất cả tài khoản</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={String(acc.id)}>
                    {acc.label}
                  </option>
                ))}
              </select>

              <div className="flex gap-2">
                <select
                  value={handledFilter}
                  onChange={(e) => setHandledFilter(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100"
                >
                  <option value="all">Mọi trạng thái</option>
                  <option value="unhandled">Chưa xử lý</option>
                  <option value="handled">Đã xử lý</option>
                </select>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  title="Chọn ngày cụ thể"
                  className="px-2 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100"
                />
              </div>
            </div>
          </GlassCard>

          {/* Grouped Email List */}
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#1E5AA8]" />
              <span className="text-sm">Đang tải danh sách email...</span>
            </div>
          ) : groupedByDate.length === 0 ? (
            <GlassCard tilt={false} padding="p-10">
              <div className="text-center">
                <Mail className="w-10 h-10 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                  Không có email nào khớp bộ lọc hiện tại
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Thử đổi bộ lọc sang "Tất cả mức độ" hoặc bấm "Quét ngay" để kiểm tra hộp thư mới.
                </p>
              </div>
            </GlassCard>
          ) : (
            <div className="space-y-6">
              {groupedByDate.map((group) => (
                <div key={group.date} className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 capitalize">
                      {formatDayHeading(group.date)}
                    </h2>
                    <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {group.items.length} email
                    </span>
                  </div>

                  <div className="space-y-3">
                    {group.items.map((email) => {
                      const meta = IMPORTANCE_META[email.importance] || IMPORTANCE_META.normal;
                      const isBusy = busyEmailId === email.id;

                      return (
                        <GlassCard
                          key={email.id}
                          tilt={false}
                          padding="p-4 sm:p-5"
                          className={`${meta.borderClass} ${
                            email.isHandled ? 'opacity-65' : ''
                          }`}
                        >
                          <div className="flex flex-col gap-2.5">
                            {/* Top meta row */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                                >
                                  {meta.label}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                  {CATEGORY_LABELS[email.category] || email.category}
                                </span>
                                {email.accountLabel && (
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#1E5AA8]/10 dark:bg-sky-900/40 text-[#1E5AA8] dark:text-sky-300">
                                    {email.accountLabel}
                                  </span>
                                )}
                              </div>
                              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                                {formatTimeVN(email.receivedAt)}
                              </span>
                            </div>

                            {/* Subject & Sender */}
                            <div>
                              <h3
                                className={`text-sm sm:text-base font-bold text-slate-900 dark:text-white ${
                                  email.isHandled ? 'line-through' : ''
                                }`}
                              >
                                {email.subject}
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                Từ:{' '}
                                <span className="font-medium text-slate-700 dark:text-slate-300">
                                  {email.senderName || email.senderEmail}
                                </span>
                                {email.senderName && email.senderEmail && (
                                  <span> &lt;{email.senderEmail}&gt;</span>
                                )}
                              </p>
                            </div>

                            {/* AI Summary & Reason */}
                            {email.summary && (
                              <div className="p-3 rounded-xl bg-[#FAF3E3]/65 dark:bg-[#172A4A]/70 border border-[#1E5AA8]/10 dark:border-white/5 text-xs sm:text-sm text-slate-700 dark:text-slate-200 space-y-1">
                                <p>{email.summary}</p>
                                {email.importanceReason && (
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-[#F58220] shrink-0" />
                                    <span>Lý do: {email.importanceReason}</span>
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Action Row */}
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {email.originalUrl && (
                                <a
                                  href={email.originalUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1E5AA8]/10 hover:bg-[#1E5AA8]/20 text-[#1E5AA8] dark:text-sky-300 text-xs font-semibold transition-colors"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Mở mail gốc</span>
                                </a>
                              )}

                              <button
                                onClick={() => handleToggleHandled(email)}
                                disabled={isBusy}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
                              >
                                {email.isHandled ? (
                                  <>
                                    <Circle className="w-3.5 h-3.5" />
                                    <span>Đánh dấu chưa xử lý</span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Đã xử lý</span>
                                  </>
                                )}
                              </button>

                              {email.linkedTaskId ? (
                                <Link
                                  href="/tasks"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
                                >
                                  <ListTodo className="w-3.5 h-3.5" />
                                  <span>Đã tạo Task</span>
                                </Link>
                              ) : (
                                <button
                                  onClick={() => handleCreateTask(email)}
                                  disabled={isBusy}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-100/80 hover:bg-amber-200/80 dark:bg-amber-950/50 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  <ListTodo className="w-3.5 h-3.5" />
                                  <span>Tạo Task</span>
                                </button>
                              )}

                              <button
                                onClick={() => handleDeleteEmail(email.id)}
                                disabled={isBusy}
                                className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs transition-colors cursor-pointer"
                                title="Xóa khỏi danh sách LifeOS"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </GlassCard>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ACCOUNTS MANAGEMENT */}
      {activeTab === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Add Account Form */}
          <GlassCard tilt={false} glowColor="sapphire" padding="p-5 sm:p-6" className="lg:col-span-2">
            <div className="flex items-center gap-2.5 mb-4">
              <Shield className="w-5 h-5 text-[#1E5AA8] dark:text-sky-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Thêm tài khoản Gmail / Google Workspace
              </h2>
            </div>

            <div className="mb-4 p-3 rounded-xl bg-[#FAF3E3]/80 dark:bg-[#172A4A]/80 border border-[#1E5AA8]/15 dark:border-white/10 text-xs text-slate-700 dark:text-slate-300 space-y-1">
              <p className="font-semibold text-slate-900 dark:text-white">
                Cách lấy App Password (16 ký tự):
              </p>
              <p>1. Bật Xác minh 2 bước (2-Step Verification) trong tài khoản Google.</p>
              <p>
                2. Mở{' '}
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1E5AA8] dark:text-sky-400 underline font-medium"
                >
                  myaccount.google.com/apppasswords
                </a>{' '}
                và tạo mật khẩu cho tên "LifeOS".
              </p>
              <p>3. Dán 16 ký tự vào ô bên dưới. Mật khẩu được mã hóa AES-256-GCM trước khi lưu.</p>
            </div>

            <form onSubmit={handleAddAccount} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Loại tài khoản
                </label>
                <select
                  value={accProvider}
                  onChange={(e) => {
                    const val = e.target.value as EmailProvider;
                    setAccProvider(val);
                    if (val === 'gmail' || val === 'google_workspace') {
                      setAccHost('imap.gmail.com');
                      setAccPort('993');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                >
                  <option value="gmail">Gmail cá nhân</option>
                  <option value="google_workspace">Google Workspace (Công ty)</option>
                  <option value="imap">IMAP máy chủ khác</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Tên gợi nhớ
                </label>
                <input
                  type="text"
                  required
                  value={accLabel}
                  onChange={(e) => setAccLabel(e.target.value)}
                  placeholder="Ví dụ: Gmail cá nhân 1, Mail công ty"
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Địa chỉ email
                </label>
                <input
                  type="email"
                  required
                  value={accEmail}
                  onChange={(e) => setAccEmail(e.target.value)}
                  placeholder="ban@gmail.com hoặc ten@congty.com"
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  App Password (16 ký tự)
                </label>
                <input
                  type="password"
                  required
                  value={accPassword}
                  onChange={(e) => setAccPassword(e.target.value)}
                  placeholder="xxxx xxxx xxxx xxxx"
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                />
              </div>

              {accProvider === 'imap' && (
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      IMAP Host
                    </label>
                    <input
                      type="text"
                      required
                      value={accHost}
                      onChange={(e) => setAccHost(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Port
                    </label>
                    <input
                      type="number"
                      required
                      value={accPort}
                      onChange={(e) => setAccPort(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={savingAccount}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E5AA8] hover:bg-[#164584] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {savingAccount ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang kiểm tra kết nối IMAP...</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-4 h-4" />
                    <span>Kiểm tra & Lưu tài khoản</span>
                  </>
                )}
              </button>
            </form>
          </GlassCard>

          {/* Connected Accounts List */}
          <GlassCard tilt={false} padding="p-5 sm:p-6" className="lg:col-span-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
              Danh sách tài khoản đã kết nối ({accounts.length})
            </h2>

            {accounts.length === 0 ? (
              <div className="py-10 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Chưa có tài khoản nào. Hãy thêm tài khoản đầu tiên ở biểu mẫu bên trái.
              </div>
            ) : (
              <div className="space-y-3">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="p-4 rounded-xl bg-white/75 dark:bg-[#172A4A]/70 border border-[#1E5AA8]/15 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">
                          {acc.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#1E5AA8]/10 text-[#1E5AA8] dark:text-sky-300">
                          {acc.provider === 'google_workspace'
                            ? 'Google Workspace'
                            : acc.provider === 'gmail'
                            ? 'Gmail'
                            : 'IMAP'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            !acc.isActive
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                              : acc.lastSyncStatus === 'error'
                              ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                              : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          {!acc.isActive
                            ? 'Tạm dừng'
                            : acc.lastSyncStatus === 'error'
                            ? 'Lỗi đồng bộ'
                            : 'Đang hoạt động'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
                        {acc.emailAddress} ({acc.imapHost}:{acc.imapPort})
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Đồng bộ gần nhất: {formatDateTimeVN(acc.lastSyncedAt)}
                      </p>
                      {acc.lastSyncError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">
                          Lỗi: {acc.lastSyncError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => triggerSync({ accountId: acc.id })}
                        disabled={syncing || !acc.isActive}
                        className="px-2.5 py-1.5 rounded-lg bg-[#1E5AA8]/10 hover:bg-[#1E5AA8]/20 text-[#1E5AA8] dark:text-sky-300 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                        title="Quét riêng tài khoản này"
                      >
                        Quét
                      </button>
                      <button
                        onClick={() => handleToggleAccountActive(acc)}
                        className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 cursor-pointer"
                        title={acc.isActive ? 'Tạm dừng quét' : 'Bật lại'}
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteAccount(acc)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Xóa tài khoản"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}

      {/* TAB 3: FILTER RULES */}
      {activeTab === 'rules' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <GlassCard tilt={false} padding="p-5 sm:p-6" className="lg:col-span-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              Thêm quy tắc lọc ưu tiên
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Quy tắc tĩnh luôn được ưu tiên trước kết quả phân loại của Gemini.
            </p>

            <form onSubmit={handleAddRule} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Loại quy tắc
                </label>
                <select
                  value={ruleType}
                  onChange={(e) => setRuleType(e.target.value as EmailRuleType)}
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                >
                  {(Object.keys(RULE_TYPE_LABELS) as EmailRuleType[]).map((key) => (
                    <option key={key} value={key}>
                      {RULE_TYPE_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Giá trị khớp
                </label>
                <input
                  type="text"
                  required
                  value={rulePattern}
                  onChange={(e) => setRulePattern(e.target.value)}
                  placeholder={
                    ruleType.includes('domain')
                      ? 'Ví dụ: congty.com'
                      : ruleType === 'keyword'
                      ? 'Ví dụ: hóa đơn, hợp đồng, deadline'
                      : 'Ví dụ: sep@congty.com'
                  }
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                />
              </div>

              {!ruleType.startsWith('ignore_') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Gắn mức độ
                  </label>
                  <select
                    value={ruleImportance}
                    onChange={(e) =>
                      setRuleImportance(e.target.value as 'urgent' | 'important')
                    }
                    className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                  >
                    <option value="important">Quan trọng</option>
                    <option value="urgent">Khẩn cấp</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ghi chú (tùy chọn)
                </label>
                <input
                  type="text"
                  value={ruleNote}
                  onChange={(e) => setRuleNote(e.target.value)}
                  placeholder="Ví dụ: Email từ quản lý trực tiếp"
                  className="w-full px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={savingRule}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E5AA8] hover:bg-[#164584] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Thêm quy tắc</span>
              </button>
            </form>
          </GlassCard>

          <GlassCard tilt={false} padding="p-5 sm:p-6" className="lg:col-span-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
              Quy tắc đang áp dụng ({rules.length})
            </h2>
            {rules.length === 0 ? (
              <div className="py-10 text-center text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                Chưa có quy tắc tùy chỉnh. Hệ thống đang phân loại hoàn toàn bằng Gemini AI.
              </div>
            ) : (
              <div className="space-y-2.5">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-3.5 rounded-xl bg-white/75 dark:bg-[#172A4A]/70 border border-[#1E5AA8]/15 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {RULE_TYPE_LABELS[rule.ruleType]}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {rule.pattern}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                            IMPORTANCE_META[rule.targetImportance].badgeClass
                          }`}
                        >
                          {IMPORTANCE_META[rule.targetImportance].label}
                        </span>
                      </div>
                      {rule.note && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {rule.note}
                        </p>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteRule(rule.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      )}
    </div>
  );
}
