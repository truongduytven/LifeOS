'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Trash2,
  Edit3,
  Calendar,
  Tag as TagIcon,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Kanban as KanbanIcon,
  FolderKanban,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  X,
  Flame,
  Check,
  RefreshCw,
  Layers,
  ListChecks,
  Loader2,
} from 'lucide-react';
import type { Task, TaskGroup, SubTask } from '@/types/lifeos';
import GlassCard from '@/components/ui/GlassCard';
import Icon3D from '@/components/ui/Icon3D';
import ResponsiveModal from '@/components/ui/ResponsiveModal';

const GROUP_COLORS = [
  { name: 'Xanh Sapphire', value: '#1E5AA8' },
  { name: 'Cam Sunset', value: '#F58220' },
  { name: 'Xanh lá', value: '#10B981' },
  { name: 'Tím Indigo', value: '#6366F1' },
  { name: 'Đỏ Rose', value: '#F43F5E' },
  { name: 'Xanh Cyan', value: '#06B6D4' },
  { name: 'Vàng Amber', value: '#D97706' },
  { name: 'Xám Slate', value: '#64748B' },
];

const SUGGESTED_GROUPS = [
  { name: 'Công việc', description: 'Nhiệm vụ hàng ngày và dự án công ty', color: '#1E5AA8' },
  { name: 'Cá nhân', description: 'Việc cá nhân, sức khỏe và tài chính', color: '#F58220' },
  { name: 'Học tập & Phát triển', description: 'Kỹ năng, sách và khóa học', color: '#10B981' },
];

const PRIORITY_CONFIG = {
  urgent: {
    label: 'Khẩn cấp',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60',
    icon: Flame,
  },
  high: {
    label: 'Cao',
    badgeClass:
      'bg-[#FFF7ED] text-[#F58220] border-[#F58220]/30 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/50',
    icon: AlertTriangle,
  },
  medium: {
    label: 'Trung bình',
    badgeClass:
      'bg-[#EFF6FF] text-[#1E5AA8] border-[#1E5AA8]/30 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/50',
    icon: Clock,
  },
  low: {
    label: 'Thấp',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/50',
    icon: CheckCircle2,
  },
};

const STATUS_CONFIG = {
  todo: {
    label: 'Cần làm',
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  in_progress: {
    label: 'Đang làm',
    badgeClass:
      'bg-sky-50 text-[#1E5AA8] border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  },
  done: {
    label: 'Hoàn thành',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
};

function formatRelativeDueDate(dueDateStr: string | null): {
  text: string;
  isOverdue: boolean;
  isToday: boolean;
} {
  if (!dueDateStr) return { text: '', isOverdue: false, isToday: false };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = new Date(dueDateStr);
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const diffDays = Math.round((dueDay.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  const formatted = `${due.getDate().toString().padStart(2, '0')}/${(due.getMonth() + 1)
    .toString()
    .padStart(2, '0')}/${due.getFullYear()}`;

  if (diffDays < 0) {
    return { text: `Quá hạn ${Math.abs(diffDays)} ngày (${formatted})`, isOverdue: true, isToday: false };
  }
  if (diffDays === 0) return { text: `Hôm nay (${formatted})`, isOverdue: false, isToday: true };
  if (diffDays === 1) return { text: `Ngày mai (${formatted})`, isOverdue: false, isToday: false };
  return { text: formatted, isOverdue: false, isToday: false };
}

export default function TaskManager() {
  const [groups, setGroups] = useState<TaskGroup[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // View & Filters
  const [viewMode, setViewMode] = useState<'grouped' | 'kanban'>('grouped');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<'all' | 'none' | number>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'todo' | 'in_progress' | 'done'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'low' | 'medium' | 'high' | 'urgent'>('all');
  const [hideDone, setHideDone] = useState(false);

  // Collapsed state per group key ('none' or String(groupId))
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  // Expanded subtasks per taskId
  const [expandedSubtasks, setExpandedSubtasks] = useState<Record<number, boolean>>({});
  // Inline quick-add inputs per group key
  const [inlineTitles, setInlineTitles] = useState<Record<string, string>>({});
  const [inlinePriorities, setInlinePriorities] = useState<
    Record<string, 'low' | 'medium' | 'high' | 'urgent'>
  >({});
  const [inlineAddingKey, setInlineAddingKey] = useState<string | null>(null);

  // Group Modal State
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupColor, setGroupColor] = useState('#1E5AA8');
  const [groupSaving, setGroupSaving] = useState(false);

  // Task Modal State
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const [modalGroupId, setModalGroupId] = useState<string>('');
  const [modalTitle, setModalTitle] = useState('');
  const [modalDescription, setModalDescription] = useState('');
  const [modalStatus, setModalStatus] = useState<'todo' | 'in_progress' | 'done'>('todo');
  const [modalPriority, setModalPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [modalDueDate, setModalDueDate] = useState('');
  const [modalTags, setModalTags] = useState<string[]>([]);
  const [modalTagInput, setModalTagInput] = useState('');
  const [modalSubtasks, setModalSubtasks] = useState<SubTask[]>([]);
  const [modalSubtaskInput, setModalSubtaskInput] = useState('');
  const [modalSaving, setModalSaving] = useState(false);

  const fetchAll = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    setRefreshing(true);
    setError(null);
    try {
      const [groupsRes, tasksRes] = await Promise.all([
        fetch('/api/tasks/groups'),
        fetch('/api/tasks'),
      ]);
      if (!groupsRes.ok || !tasksRes.ok) {
        throw new Error('Không thể tải dữ liệu công việc và nhóm');
      }
      const [groupsData, tasksData] = await Promise.all([
        groupsRes.json(),
        tasksRes.json(),
      ]);
      setGroups(Array.isArray(groupsData) ? groupsData : []);
      setTasks(Array.isArray(tasksData) ? tasksData : tasksData.tasks || []);
    } catch (err: any) {
      setError(err?.message || 'Lỗi kết nối máy chủ');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const groupMap = useMemo(() => {
    const map = new Map<number, TaskGroup>();
    for (const g of groups) map.set(g.id, g);
    return map;
  }, [groups]);

  // Overall metrics
  const metrics = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => t.status === 'done').length;
    const inProgress = tasks.filter((t) => t.status === 'in_progress').length;
    const todo = tasks.filter((t) => t.status === 'todo').length;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const overdue = tasks.filter((t) => {
      if (t.status === 'done' || !t.dueDate) return false;
      const d = new Date(t.dueDate);
      return new Date(d.getFullYear(), d.getMonth(), d.getDate()) < today;
    }).length;
    const rate = total > 0 ? Math.round((done / total) * 100) : 0;
    return { total, done, inProgress, todo, overdue, rate };
  }, [tasks]);

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (selectedGroupFilter === 'none' && t.groupId !== null) return false;
      if (typeof selectedGroupFilter === 'number' && t.groupId !== selectedGroupFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (hideDone && t.status === 'done') return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (q) {
        const inTitle = t.title.toLowerCase().includes(q);
        const inDesc = t.description.toLowerCase().includes(q);
        const inTags = (t.tags || []).some((tag) => tag.toLowerCase().includes(q));
        if (!inTitle && !inDesc && !inTags) return false;
      }
      return true;
    });
  }, [tasks, selectedGroupFilter, statusFilter, hideDone, priorityFilter, searchQuery]);

  // Counts per group (unfiltered so pills always show accurate totals)
  const groupCounts = useMemo(() => {
    const map = new Map<string, { total: number; done: number }>();
    for (const t of tasks) {
      const key = t.groupId !== null && groupMap.has(t.groupId) ? String(t.groupId) : 'none';
      const cur = map.get(key) || { total: 0, done: 0 };
      cur.total += 1;
      if (t.status === 'done') cur.done += 1;
      map.set(key, cur);
    }
    return map;
  }, [tasks, groupMap]);

  // Visible group sections for grouped view
  const visibleSections = useMemo(() => {
    const sections: {
      key: string;
      groupId: number | null;
      name: string;
      description: string;
      color: string;
      isUngrouped: boolean;
      items: Task[];
      totalInGroup: number;
      doneInGroup: number;
    }[] = [];

    const addGroupSection = (g: TaskGroup) => {
      const items = filteredTasks.filter((t) => t.groupId === g.id);
      const counts = groupCounts.get(String(g.id)) || { total: 0, done: 0 };
      sections.push({
        key: String(g.id),
        groupId: g.id,
        name: g.name,
        description: g.description,
        color: g.color || '#1E5AA8',
        isUngrouped: false,
        items,
        totalInGroup: counts.total,
        doneInGroup: counts.done,
      });
    };

    if (selectedGroupFilter === 'all') {
      groups.forEach(addGroupSection);
      const ungroupedItems = filteredTasks.filter(
        (t) => t.groupId === null || !groupMap.has(t.groupId)
      );
      const ungroupedCounts = groupCounts.get('none') || { total: 0, done: 0 };
      if (ungroupedCounts.total > 0 || groups.length === 0) {
        sections.push({
          key: 'none',
          groupId: null,
          name: 'Chưa phân nhóm',
          description: 'Các công việc chưa được gán vào nhóm cụ thể',
          color: '#64748B',
          isUngrouped: true,
          items: ungroupedItems,
          totalInGroup: ungroupedCounts.total,
          doneInGroup: ungroupedCounts.done,
        });
      }
    } else if (selectedGroupFilter === 'none') {
      const ungroupedItems = filteredTasks.filter(
        (t) => t.groupId === null || !groupMap.has(t.groupId)
      );
      const ungroupedCounts = groupCounts.get('none') || { total: 0, done: 0 };
      sections.push({
        key: 'none',
        groupId: null,
        name: 'Chưa phân nhóm',
        description: 'Các công việc chưa được gán vào nhóm cụ thể',
        color: '#64748B',
        isUngrouped: true,
        items: ungroupedItems,
        totalInGroup: ungroupedCounts.total,
        doneInGroup: ungroupedCounts.done,
      });
    } else {
      const g = groupMap.get(selectedGroupFilter);
      if (g) addGroupSection(g);
    }

    return sections;
  }, [groups, filteredTasks, selectedGroupFilter, groupCounts, groupMap]);

  // --- Group CRUD ---
  const openCreateGroupModal = () => {
    setEditingGroupId(null);
    setGroupName('');
    setGroupDescription('');
    setGroupColor('#1E5AA8');
    setIsGroupModalOpen(true);
  };

  const openEditGroupModal = (g: TaskGroup) => {
    setEditingGroupId(g.id);
    setGroupName(g.name);
    setGroupDescription(g.description || '');
    setGroupColor(g.color || '#1E5AA8');
    setIsGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setGroupSaving(true);
    setError(null);
    try {
      const isEdit = editingGroupId !== null;
      const res = await fetch(
        isEdit ? `/api/tasks/groups/${editingGroupId}` : '/api/tasks/groups',
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: groupName.trim(),
            description: groupDescription.trim(),
            color: groupColor,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Không thể lưu nhóm');

      if (isEdit) {
        setGroups((prev) => prev.map((g) => (g.id === data.id ? data : g)));
      } else {
        setGroups((prev) => [...prev, data]);
      }
      setIsGroupModalOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Lỗi lưu nhóm');
    } finally {
      setGroupSaving(false);
    }
  };

  const handleQuickCreateSuggestedGroups = async () => {
    setGroupSaving(true);
    setError(null);
    try {
      const created: TaskGroup[] = [];
      for (const preset of SUGGESTED_GROUPS) {
        const res = await fetch('/api/tasks/groups', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(preset),
        });
        if (res.ok) {
          created.push(await res.json());
        }
      }
      if (created.length > 0) {
        setGroups((prev) => [...prev, ...created]);
      }
    } catch (err: any) {
      setError(err?.message || 'Không thể tạo nhóm gợi ý');
    } finally {
      setGroupSaving(false);
    }
  };

  const handleDeleteGroup = async (g: TaskGroup) => {
    if (
      !window.confirm(
        `Xóa nhóm "${g.name}"? Các công việc trong nhóm sẽ không bị mất mà chuyển về mục "Chưa phân nhóm".`
      )
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/tasks/groups/${g.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Không thể xóa nhóm');
      setGroups((prev) => prev.filter((item) => item.id !== g.id));
      setTasks((prev) =>
        prev.map((t) => (t.groupId === g.id ? { ...t, groupId: null } : t))
      );
      if (selectedGroupFilter === g.id) setSelectedGroupFilter('all');
    } catch (err: any) {
      setError(err?.message || 'Lỗi xóa nhóm');
    }
  };

  // --- Task CRUD ---
  const handleInlineAddTask = async (
    e: React.FormEvent,
    groupKey: string,
    groupId: number | null
  ) => {
    e.preventDefault();
    const title = (inlineTitles[groupKey] || '').trim();
    if (!title) return;
    const priority = inlinePriorities[groupKey] || 'medium';

    setInlineAddingKey(groupKey);
    setError(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          priority,
          status: 'todo',
          groupId,
        }),
      });
      const created = await res.json();
      if (!res.ok) throw new Error(created?.error || 'Không thể thêm công việc');
      setTasks((prev) => [created, ...prev]);
      setInlineTitles((prev) => ({ ...prev, [groupKey]: '' }));
    } catch (err: any) {
      setError(err?.message || 'Lỗi thêm công việc');
    } finally {
      setInlineAddingKey(null);
    }
  };

  const openCreateTaskModal = (defaultGroupId: number | null = null) => {
    setEditingTaskId(null);
    setModalGroupId(
      defaultGroupId !== null
        ? String(defaultGroupId)
        : typeof selectedGroupFilter === 'number'
        ? String(selectedGroupFilter)
        : ''
    );
    setModalTitle('');
    setModalDescription('');
    setModalStatus('todo');
    setModalPriority('medium');
    setModalDueDate('');
    setModalTags([]);
    setModalTagInput('');
    setModalSubtasks([]);
    setModalSubtaskInput('');
    setIsTaskModalOpen(true);
  };

  const openEditTaskModal = (task: Task) => {
    setEditingTaskId(task.id);
    setModalGroupId(task.groupId !== null ? String(task.groupId) : '');
    setModalTitle(task.title);
    setModalDescription(task.description || '');
    setModalStatus(task.status);
    setModalPriority(task.priority);
    setModalDueDate(task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : '');
    setModalTags(Array.isArray(task.tags) ? task.tags : []);
    setModalTagInput('');
    setModalSubtasks(Array.isArray(task.subtasks) ? task.subtasks : []);
    setModalSubtaskInput('');
    setIsTaskModalOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalTitle.trim()) return;
    setModalSaving(true);
    setError(null);
    try {
      const payload = {
        groupId: modalGroupId ? Number(modalGroupId) : null,
        title: modalTitle.trim(),
        description: modalDescription.trim(),
        status: modalStatus,
        priority: modalPriority,
        dueDate: modalDueDate ? new Date(`${modalDueDate}T23:59:59`).toISOString() : null,
        tags: modalTags,
        subtasks: modalSubtasks,
      };
      const isEdit = editingTaskId !== null;
      const res = await fetch(isEdit ? `/api/tasks/${editingTaskId}` : '/api/tasks', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const saved = await res.json();
      if (!res.ok) throw new Error(saved?.error || 'Không thể lưu công việc');

      if (isEdit) {
        setTasks((prev) => prev.map((t) => (t.id === saved.id ? saved : t)));
      } else {
        setTasks((prev) => [saved, ...prev]);
      }
      setIsTaskModalOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Lỗi lưu công việc');
    } finally {
      setModalSaving(false);
    }
  };

  const handleUpdateTaskField = async (
    task: Task,
    patch: Partial<Pick<Task, 'status' | 'groupId' | 'subtasks'>>
  ) => {
    const prevTasks = tasks;
    setTasks((cur) => cur.map((t) => (t.id === task.id ? { ...t, ...patch } : t)));
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) throw new Error('Cập nhật công việc thất bại');
      const updated = await res.json();
      setTasks((cur) => cur.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err: any) {
      setTasks(prevTasks);
      setError(err?.message || 'Lỗi cập nhật công việc');
    }
  };

  const handleToggleTaskDone = (task: Task) => {
    handleUpdateTaskField(task, { status: task.status === 'done' ? 'todo' : 'done' });
  };

  const handleCycleTaskStatus = (task: Task) => {
    const next: Record<Task['status'], Task['status']> = {
      todo: 'in_progress',
      in_progress: 'done',
      done: 'todo',
    };
    handleUpdateTaskField(task, { status: next[task.status] });
  };

  const handleToggleSubtask = (task: Task, subId: string) => {
    const nextSubtasks = (task.subtasks || []).map((s) =>
      s.id === subId ? { ...s, completed: !s.completed } : s
    );
    handleUpdateTaskField(task, { subtasks: nextSubtasks });
  };

  const handleDeleteTask = async (taskId: number) => {
    const prev = tasks;
    setTasks((cur) => cur.filter((t) => t.id !== taskId));
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Không thể xóa công việc');
    } catch (err: any) {
      setTasks(prev);
      setError(err?.message || 'Lỗi xóa công việc');
    }
  };

  // Modal helpers for tags & subtasks
  const addModalTag = () => {
    const cleaned = modalTagInput.trim().replace(/^#/, '');
    if (cleaned && !modalTags.includes(cleaned)) {
      setModalTags((prev) => [...prev, cleaned]);
    }
    setModalTagInput('');
  };

  const addModalSubtask = () => {
    const cleaned = modalSubtaskInput.trim();
    if (cleaned) {
      setModalSubtasks((prev) => [
        ...prev,
        { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: cleaned, completed: false },
      ]);
      setModalSubtaskInput('');
    }
  };

  const renderTaskRow = (task: Task, showGroupBadge = false) => {
    const pConfig = PRIORITY_CONFIG[task.priority] || PRIORITY_CONFIG.medium;
    const sConfig = STATUS_CONFIG[task.status] || STATUS_CONFIG.todo;
    const dueInfo = formatRelativeDueDate(task.dueDate);
    const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
    const doneSubtasks = subtasks.filter((s) => s.completed).length;
    const isSubExpanded = Boolean(expandedSubtasks[task.id]);
    const taskGroup = task.groupId !== null ? groupMap.get(task.groupId) : undefined;

    return (
      <div
        key={task.id}
        className={`group rounded-xl border transition-all p-3.5 ${
          task.status === 'done'
            ? 'bg-slate-50/70 dark:bg-[#0D1A30]/50 border-slate-200/70 dark:border-slate-800/70 opacity-75'
            : 'bg-white/85 dark:bg-[#142442]/80 border-[#1E5AA8]/12 dark:border-white/10 hover:border-[#1E5AA8]/30 dark:hover:border-sky-500/30'
        }`}
      >
        <div className="flex items-start gap-3">
          {/* Checkbox */}
          <button
            type="button"
            onClick={() => handleToggleTaskDone(task)}
            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              task.status === 'done'
                ? 'bg-emerald-500 border-emerald-500 text-white'
                : 'border-slate-300 dark:border-slate-600 hover:border-[#1E5AA8] dark:hover:border-sky-400'
            }`}
            title={task.status === 'done' ? 'Đánh dấu chưa xong' : 'Đánh dấu hoàn thành'}
          >
            {task.status === 'done' && <Check className="w-3.5 h-3.5 stroke-[3]" />}
          </button>

          {/* Main content */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`text-sm font-semibold break-words ${
                  task.status === 'done'
                    ? 'line-through text-slate-400 dark:text-slate-500'
                    : 'text-slate-900 dark:text-white'
                }`}
              >
                {task.title}
              </span>

              <button
                type="button"
                onClick={() => handleCycleTaskStatus(task)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-opacity hover:opacity-80 ${sConfig.badgeClass}`}
                title="Bấm để đổi trạng thái (Cần làm -> Đang làm -> Hoàn thành)"
              >
                {sConfig.label}
              </button>

              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${pConfig.badgeClass}`}
              >
                {pConfig.label}
              </span>

              {showGroupBadge && taskGroup && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-current/20"
                  style={{ color: taskGroup.color, backgroundColor: `${taskGroup.color}14` }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: taskGroup.color }}
                  />
                  {taskGroup.name}
                </span>
              )}
            </div>

            {task.description && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 whitespace-pre-line">
                {task.description}
              </p>
            )}

            {/* Meta row: due date, subtasks, tags */}
            <div className="flex flex-wrap items-center gap-2 mt-2">
              {dueInfo.text && (
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md ${
                    dueInfo.isOverdue && task.status !== 'done'
                      ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300'
                      : dueInfo.isToday
                      ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Calendar className="w-3 h-3" />
                  {dueInfo.text}
                </span>
              )}

              {subtasks.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setExpandedSubtasks((prev) => ({ ...prev, [task.id]: !prev[task.id] }))
                  }
                  className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-[#FAF3E3] dark:bg-slate-800 text-[#1E5AA8] dark:text-sky-300 hover:opacity-80 cursor-pointer"
                >
                  <ListChecks className="w-3 h-3" />
                  <span>
                    {doneSubtasks}/{subtasks.length} mục con
                  </span>
                  {isSubExpanded ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                </button>
              )}

              {(task.tags || []).map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300"
                >
                  #{tag}
                </span>
              ))}
            </div>

            {/* Inline Subtasks */}
            {isSubExpanded && subtasks.length > 0 && (
              <div className="mt-2.5 pl-2 border-l-2 border-[#1E5AA8]/20 dark:border-slate-700 space-y-1.5">
                {subtasks.map((sub) => (
                  <label
                    key={sub.id}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={sub.completed}
                      onChange={() => handleToggleSubtask(task, sub.id)}
                      className="rounded border-slate-300 text-[#1E5AA8] focus:ring-[#1E5AA8]"
                    />
                    <span className={sub.completed ? 'line-through text-slate-400' : ''}>
                      {sub.title}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Actions: Move group, Edit, Delete */}
          <div className="flex items-center gap-1 shrink-0">
            {groups.length > 0 && (
              <select
                value={task.groupId !== null ? String(task.groupId) : ''}
                onChange={(e) =>
                  handleUpdateTaskField(task, {
                    groupId: e.target.value ? Number(e.target.value) : null,
                  })
                }
                title="Chuyển nhóm"
                className="hidden sm:block max-w-[120px] text-[11px] px-2 py-1 rounded-lg bg-slate-100/90 dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <option value="">Chưa phân nhóm</option>
                {groups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => openEditTaskModal(task)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-[#1E5AA8] dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              title="Chỉnh sửa"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => handleDeleteTask(task.id)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              title="Xóa công việc"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Progress Overview */}
      <GlassCard tilt={false} glowColor="sapphire" padding="p-5 sm:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <Icon3D name="tick" size={40} className="shrink-0 mt-0.5" />
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                Công việc theo nhóm
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Tổ chức công việc thành từng nhóm riêng biệt để dễ theo dõi tiến độ và thao tác nhanh.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openCreateGroupModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/85 dark:bg-[#172A4A] hover:bg-white dark:hover:bg-[#1E355B] text-[#1E5AA8] dark:text-sky-300 border border-[#1E5AA8]/25 dark:border-white/10 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" />
              <span>Tạo nhóm</span>
            </button>

            <button
              type="button"
              onClick={() => openCreateTaskModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1E5AA8] hover:bg-[#164584] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm công việc</span>
            </button>

            <button
              type="button"
              onClick={() => fetchAll(true)}
              disabled={refreshing}
              className="p-2.5 rounded-xl bg-white/75 dark:bg-[#172A4A]/80 border border-slate-200 dark:border-white/10 text-slate-500 hover:text-[#1E5AA8] dark:hover:text-sky-300 transition-colors cursor-pointer"
              title="Làm mới"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Compact Progress + KPIs */}
        <div className="mt-5 pt-5 border-t border-[#1E5AA8]/12 dark:border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-5">
            <div className="flex justify-between items-center text-xs mb-1.5">
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                Tiến độ tổng thể ({metrics.done}/{metrics.total})
              </span>
              <span className="font-mono font-bold text-[#1E5AA8] dark:text-sky-300">
                {metrics.rate}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#F5E6C8]/80 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-[#1E5AA8] to-[#F58220] transition-all duration-500"
                style={{ width: `${metrics.rate}%` }}
              />
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="px-3 py-2 rounded-xl bg-[#FAF3E3]/70 dark:bg-[#172A4A]/70 border border-[#1E5AA8]/10 dark:border-white/5">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">Số nhóm</div>
              <div className="text-lg font-bold text-slate-900 dark:text-white">{groups.length}</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200/60 dark:border-sky-900/40">
              <div className="text-[11px] text-[#1E5AA8] dark:text-sky-300">Đang làm</div>
              <div className="text-lg font-bold text-[#1E5AA8] dark:text-sky-300">{metrics.inProgress}</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-900/40">
              <div className="text-[11px] text-emerald-700 dark:text-emerald-300">Hoàn thành</div>
              <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{metrics.done}</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/40">
              <div className="text-[11px] text-rose-600 dark:text-rose-300">Quá hạn</div>
              <div className="text-lg font-bold text-rose-700 dark:text-rose-300">{metrics.overdue}</div>
            </div>
          </div>
        </div>
      </GlassCard>

      {error && (
        <div className="px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs sm:text-sm flex items-center justify-between gap-3">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-xs underline">
            Đóng
          </button>
        </div>
      )}

      {/* Group Selector Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
        <button
          type="button"
          onClick={() => setSelectedGroupFilter('all')}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-all cursor-pointer ${
            selectedGroupFilter === 'all'
              ? 'bg-[#1E5AA8] text-white border-[#1E5AA8] shadow-sm'
              : 'bg-white/80 dark:bg-[#172A4A]/75 text-slate-700 dark:text-slate-300 border-[#1E5AA8]/15 dark:border-white/10 hover:bg-white'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Tất cả nhóm</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/10 dark:bg-white/10">
            {tasks.length}
          </span>
        </button>

        {groups.map((g) => {
          const counts = groupCounts.get(String(g.id)) || { total: 0, done: 0 };
          const active = selectedGroupFilter === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => setSelectedGroupFilter(g.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'text-white shadow-sm'
                  : 'bg-white/80 dark:bg-[#172A4A]/75 text-slate-700 dark:text-slate-200 border-[#1E5AA8]/15 dark:border-white/10 hover:bg-white'
              }`}
              style={
                active
                  ? { backgroundColor: g.color, borderColor: g.color }
                  : undefined
              }
            >
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: active ? '#FFFFFF' : g.color }}
              />
              <span>{g.name}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono ${
                  active ? 'bg-white/20 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {counts.done}/{counts.total}
              </span>
            </button>
          );
        })}

        {(groupCounts.get('none')?.total ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => setSelectedGroupFilter('none')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap transition-all cursor-pointer ${
              selectedGroupFilter === 'none'
                ? 'bg-slate-700 text-white border-slate-700'
                : 'bg-white/80 dark:bg-[#172A4A]/75 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10'
            }`}
          >
            <span>Chưa phân nhóm</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/10 dark:bg-white/10">
              {groupCounts.get('none')?.total}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={openCreateGroupModal}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border border-dashed border-[#1E5AA8]/40 dark:border-sky-500/40 text-[#1E5AA8] dark:text-sky-300 hover:bg-[#1E5AA8]/10 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nhóm mới</span>
        </button>
      </div>

      {/* Filter & View Switch Bar */}
      <GlassCard tilt={false} padding="p-3.5 sm:p-4">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên task, mô tả, #tag..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E5AA8]/40"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100"
            >
              <option value="all">Mọi trạng thái</option>
              <option value="todo">Cần làm</option>
              <option value="in_progress">Đang làm</option>
              <option value="done">Đã hoàn thành</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as any)}
              className="px-3 py-2 rounded-xl bg-white/90 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100"
            >
              <option value="all">Mọi độ ưu tiên</option>
              <option value="urgent">Khẩn cấp</option>
              <option value="high">Cao</option>
              <option value="medium">Trung bình</option>
              <option value="low">Thấp</option>
            </select>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideDone}
                onChange={(e) => setHideDone(e.target.checked)}
                className="rounded border-slate-300 text-[#1E5AA8] focus:ring-[#1E5AA8]"
              />
              <span>Ẩn đã xong</span>
            </label>

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setViewMode('grouped')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'grouped'
                    ? 'bg-[#1E5AA8] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FolderKanban className="w-3.5 h-3.5" />
                <span>Theo nhóm</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-[#1E5AA8] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <KanbanIcon className="w-3.5 h-3.5" />
                <span>Kanban</span>
              </button>
            </div>
          </div>
        </div>
      </GlassCard>

      {/* First-time suggestion banner when no groups created yet */}
      {!loading && groups.length === 0 && (
        <GlassCard tilt={false} glowColor="sunset" padding="p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Bắt đầu bằng việc tạo các nhóm công việc
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
                Bạn có thể tự tạo nhóm riêng hoặc tạo nhanh 3 nhóm gợi ý (Công việc, Cá nhân, Học tập & Phát triển).
              </p>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={handleQuickCreateSuggestedGroups}
                disabled={groupSaving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F58220] hover:bg-[#d96f13] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <FolderPlus className="w-4 h-4" />
                <span>Tạo 3 nhóm mẫu</span>
              </button>
              <button
                type="button"
                onClick={openCreateGroupModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#172A4A] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
              >
                <span>Tự đặt tên nhóm</span>
              </button>
            </div>
          </div>
        </GlassCard>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="py-16 flex items-center justify-center gap-2 text-slate-500">
          <Loader2 className="w-5 h-5 animate-spin text-[#1E5AA8]" />
          <span className="text-sm">Đang tải danh sách nhóm và công việc...</span>
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-5">
          {visibleSections.map((section) => {
            const isCollapsed = Boolean(collapsedGroups[section.key]);
            const pct =
              section.totalInGroup > 0
                ? Math.round((section.doneInGroup / section.totalInGroup) * 100)
                : 0;
            const groupObj =
              section.groupId !== null ? groupMap.get(section.groupId) : undefined;

            return (
              <GlassCard
                key={section.key}
                tilt={false}
                padding="p-0"
                className="overflow-hidden border-l-4"
                style={{ borderLeftColor: section.color }}
              >
                {/* Group Header */}
                <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#1E5AA8]/10 dark:border-white/10 bg-white/50 dark:bg-[#111F38]/50">
                  <div
                    onClick={() =>
                      setCollapsedGroups((prev) => ({
                        ...prev,
                        [section.key]: !prev[section.key],
                      }))
                    }
                    className="flex items-start gap-3 min-w-0 cursor-pointer select-none flex-1"
                  >
                    <button
                      type="button"
                      className="mt-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white"
                      aria-label={isCollapsed ? 'Mở rộng nhóm' : 'Thu gọn nhóm'}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </button>

                    <span
                      className="w-3 h-3 rounded-full mt-1 shrink-0"
                      style={{ backgroundColor: section.color }}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base font-bold text-slate-900 dark:text-white">
                          {section.name}
                        </h2>
                        <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                          {section.doneInGroup}/{section.totalInGroup} hoàn thành
                        </span>
                      </div>
                      {section.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {section.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Group Progress + Actions */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="hidden sm:flex items-center gap-2 w-28">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${pct}%`, backgroundColor: section.color }}
                        />
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 w-8 text-right">
                        {pct}%
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openCreateTaskModal(section.groupId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-[#1E5AA8]/10 hover:bg-[#1E5AA8]/20 text-[#1E5AA8] dark:text-sky-300 transition-colors cursor-pointer"
                      title="Thêm công việc chi tiết vào nhóm này"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Chi tiết</span>
                    </button>

                    {groupObj && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditGroupModal(groupObj)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-[#1E5AA8] dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Sửa nhóm"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGroup(groupObj)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          title="Xóa nhóm"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Group Body */}
                {!isCollapsed && (
                  <div className="p-4 sm:p-5 space-y-3">
                    {/* Inline Quick Add inside this group */}
                    <form
                      onSubmit={(e) => handleInlineAddTask(e, section.key, section.groupId)}
                      className="flex flex-col sm:flex-row gap-2"
                    >
                      <input
                        type="text"
                        value={inlineTitles[section.key] || ''}
                        onChange={(e) =>
                          setInlineTitles((prev) => ({
                            ...prev,
                            [section.key]: e.target.value,
                          }))
                        }
                        placeholder={`Thêm nhanh công việc vào "${section.name}"...`}
                        className="flex-1 px-3.5 py-2 rounded-xl bg-[#FAF3E3]/50 dark:bg-[#0D1A30]/80 border border-slate-200 dark:border-slate-700/80 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#1E5AA8]/40"
                      />
                      <div className="flex gap-2">
                        <select
                          value={inlinePriorities[section.key] || 'medium'}
                          onChange={(e) =>
                            setInlinePriorities((prev) => ({
                              ...prev,
                              [section.key]: e.target.value as any,
                            }))
                          }
                          className="px-2.5 py-2 rounded-xl bg-white/90 dark:bg-[#0D1A30] border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200"
                        >
                          <option value="low">Thấp</option>
                          <option value="medium">Trung bình</option>
                          <option value="high">Cao</option>
                          <option value="urgent">Khẩn cấp</option>
                        </select>
                        <button
                          type="submit"
                          disabled={
                            inlineAddingKey === section.key ||
                            !(inlineTitles[section.key] || '').trim()
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-white text-xs font-semibold disabled:opacity-40 transition-opacity cursor-pointer"
                          style={{ backgroundColor: section.color }}
                        >
                          {inlineAddingKey === section.key ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Thêm</span>
                        </button>
                      </div>
                    </form>

                    {/* Task List inside this group */}
                    {section.items.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-400 dark:text-slate-500 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                        {section.totalInGroup === 0
                          ? 'Chưa có công việc nào trong nhóm này.'
                          : 'Không có công việc nào khớp bộ lọc hiện tại.'}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {section.items.map((task) => renderTaskRow(task, false))}
                      </div>
                    )}
                  </div>
                )}
              </GlassCard>
            );
          })}
        </div>
      ) : (
        /* Kanban View */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {(['todo', 'in_progress', 'done'] as const).map((colStatus) => {
            const colTasks = filteredTasks.filter((t) => t.status === colStatus);
            const colMeta = STATUS_CONFIG[colStatus];
            return (
              <GlassCard key={colStatus} tilt={false} padding="p-4">
                <div className="flex items-center justify-between mb-3 pb-3 border-b border-slate-200/70 dark:border-slate-800">
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-bold border ${colMeta.badgeClass}`}
                  >
                    {colMeta.label}
                  </span>
                  <span className="text-xs font-mono font-semibold text-slate-500">
                    {colTasks.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {colTasks.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      Trống
                    </div>
                  ) : (
                    colTasks.map((task) => renderTaskRow(task, true))
                  )}
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}

      {/* Modal: Create / Edit Group */}
      <ResponsiveModal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        title={editingGroupId ? 'Chỉnh sửa nhóm công việc' : 'Tạo nhóm công việc mới'}
        subtitle="Phân loại các công việc liên quan vào cùng một nhóm."
        maxWidth="md"
      >
        <form onSubmit={handleSaveGroup} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Tên nhóm *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Ví dụ: Công việc, Dự án LifeOS, Cá nhân..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Mô tả ngắn (tùy chọn)
            </label>
            <input
              type="text"
              value={groupDescription}
              onChange={(e) => setGroupDescription(e.target.value)}
              placeholder="Mục tiêu hoặc phạm vi của nhóm này"
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              Màu nhận diện
            </label>
            <div className="flex flex-wrap gap-2.5">
              {GROUP_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setGroupColor(c.value)}
                  className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                    groupColor === c.value ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c.value }}
                  title={c.name}
                >
                  {groupColor === c.value && <Check className="w-4 h-4 text-white stroke-[3]" />}
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsGroupModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={groupSaving || !groupName.trim()}
              className="px-4 py-2 rounded-xl bg-[#1E5AA8] hover:bg-[#164584] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {groupSaving ? 'Đang lưu...' : editingGroupId ? 'Lưu thay đổi' : 'Tạo nhóm'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      {/* Modal: Create / Edit Task */}
      <ResponsiveModal
        isOpen={isTaskModalOpen}
        onClose={() => setIsTaskModalOpen(false)}
        title={editingTaskId ? 'Chỉnh sửa công việc' : 'Thêm công việc mới'}
        subtitle="Gán vào nhóm, đặt độ ưu tiên, hạn chót và các mục con."
        maxWidth="lg"
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nhóm công việc
              </label>
              <select
                value={modalGroupId}
                onChange={(e) => setModalGroupId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              >
                <option value="">Chưa phân nhóm</option>
                {groups.map((g) => (
                  <option key={g.id} value={String(g.id)}>
                    {g.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Hạn hoàn thành
              </label>
              <input
                type="date"
                value={modalDueDate}
                onChange={(e) => setModalDueDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Tiêu đề công việc *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={modalTitle}
              onChange={(e) => setModalTitle(e.target.value)}
              placeholder="Nhập tên công việc cần thực hiện..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Mô tả chi tiết
            </label>
            <textarea
              rows={3}
              value={modalDescription}
              onChange={(e) => setModalDescription(e.target.value)}
              placeholder="Ghi chú, đường dẫn hoặc yêu cầu cụ thể..."
              className="w-full px-3.5 py-2 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Trạng thái
              </label>
              <select
                value={modalStatus}
                onChange={(e) => setModalStatus(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              >
                <option value="todo">Cần làm</option>
                <option value="in_progress">Đang làm</option>
                <option value="done">Hoàn thành</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Độ ưu tiên
              </label>
              <select
                value={modalPriority}
                onChange={(e) => setModalPriority(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              >
                <option value="low">Thấp</option>
                <option value="medium">Trung bình</option>
                <option value="high">Cao</option>
                <option value="urgent">Khẩn cấp</option>
              </select>
            </div>
          </div>

          {/* Tags */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Thẻ (Tags)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={modalTagInput}
                onChange={(e) => setModalTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addModalTag();
                  }
                }}
                placeholder="Nhập tag rồi bấm Enter..."
                className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={addModalTag}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <TagIcon className="w-3.5 h-3.5" />
              </button>
            </div>
            {modalTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {modalTags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-[#FAF3E3] dark:bg-slate-800 text-[#1E5AA8] dark:text-sky-300"
                  >
                    #{tag}
                    <button
                      type="button"
                      onClick={() => setModalTags((prev) => prev.filter((t) => t !== tag))}
                      className="hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Subtasks */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Danh sách mục con (Checklist)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={modalSubtaskInput}
                onChange={(e) => setModalSubtaskInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addModalSubtask();
                  }
                }}
                placeholder="Thêm mục con rồi bấm Enter..."
                className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#0F1B30] border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={addModalSubtask}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {modalSubtasks.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {modalSubtasks.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F1B30] text-xs"
                  >
                    <label className="flex items-center gap-2 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={sub.completed}
                        onChange={() =>
                          setModalSubtasks((prev) =>
                            prev.map((s) =>
                              s.id === sub.id ? { ...s, completed: !s.completed } : s
                            )
                          )
                        }
                      />
                      <span className={sub.completed ? 'line-through text-slate-400' : ''}>
                        {sub.title}
                      </span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setModalSubtasks((prev) => prev.filter((s) => s.id !== sub.id))
                      }
                      className="text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIsTaskModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={modalSaving || !modalTitle.trim()}
              className="px-4 py-2 rounded-xl bg-[#1E5AA8] hover:bg-[#164584] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer"
            >
              {modalSaving ? 'Đang lưu...' : editingTaskId ? 'Lưu thay đổi' : 'Thêm công việc'}
            </button>
          </div>
        </form>
      </ResponsiveModal>
    </div>
  );
}
