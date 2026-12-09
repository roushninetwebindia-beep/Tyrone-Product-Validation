import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getAdminToken } from './api';
import DailyTaskReferenceCombobox from '../Validation/DailyTaskReferenceCombobox';
import {
  DAILY_TASK_CHECKLIST_RESULTS,
  DAILY_TASK_PRIORITY_LABELS,
  DAILY_TASK_STATUS_LABELS,
  adminDailyTasksApi,
  type DailyTaskChecklist,
  type DailyTask,
  type DailyTaskDraft,
  type DailyTaskDownload,
  type DailyTaskPriority,
  type DailyTaskActivityEntry,
  type DailyTaskWorkLogEntry,
  type DailyTaskValidationCheck,
  type DailyTaskStatus,
} from '../Validation/dailyTasksApi';
import DailyTaskInfoIcon from '../Validation/DailyTaskInfoIcon';
import DailyTaskActivityTimeline from '../Validation/DailyTaskActivityTimeline';
import DailyTaskWorkLogbook from '../Validation/DailyTaskWorkLogbook';
import './AdminValidation.css';

type AdminTaskDraft = DailyTaskDraft & { assignee_ids: number[] };
type ChecklistAddForm = {
  sheetName: 'Master Checklist';
  testItem: string;
  description: string;
};
type TaskActionsMenu = { taskId: number; top: number; left: number };
const normalizedChecklistResult = (result: string) =>
  DAILY_TASK_CHECKLIST_RESULTS.includes(result as typeof DAILY_TASK_CHECKLIST_RESULTS[number]) ? result : 'Pending';
const checklistResultClass = (result: string) => normalizedChecklistResult(result).toLowerCase().replace(/\s+/g, '-');
const autoCorrectText = (value: string) =>
  value
    .replace(/\b(i)\b/g, 'I')
    .replace(/\bi am\b/gi, 'I am')
    .replace(/\bteh\b/gi, 'the')
    .replace(/\breciev(e|ed|ing)\b/gi, (word) => {
      const lower = word.toLowerCase();
      return lower === 'recieve' ? 'receive' : lower === 'recieved' ? 'received' : 'receiving';
    })
    .replace(/([.!?]\s*)([a-z])/g, (_, separator: string, letter: string) => `${separator}${letter.toUpperCase()}`);

const letterCount = (value: string) => value.match(/\p{L}/gu)?.length ?? 0;
const taskDurationDays = (task: DailyTask, endAt: string | null) => {
  if (!endAt) return null;
  const start = new Date(`${task.task_date.slice(0, 10)}T00:00:00`).getTime();
  const end = new Date(endAt).getTime();
  return Number.isFinite(start) && Number.isFinite(end)
    ? Math.max(0, Math.floor((end - start) / 86400000))
    : null;
};
// const delayedTaskLabel = (task: DailyTask, now: number) => {
//   if (task.status === 'closed') return null;
//   const assignedAt = new Date(`${task.task_date}T00:00:00`).getTime();
//   const ageHours = (now - assignedAt) / 36e5;
//   if (!Number.isFinite(assignedAt) || ageHours < 24) return null;
//   return ageHours >= 15 * 24 ? 'Delayed 15+ days' : 'Delayed 24+ hours';
// };
const newTaskDraft = (isCriticalIncident = false): AdminTaskDraft => {
  const now = new Date();
  return {
    task: '',
    sr_id: '',
    validation_check_id: null,
    client_details: '',
    mail_subject: '',
    work_description: '',
    remarks: '',
    status: 'not_started',
    priority: isCriticalIncident ? 'urgent' : 'medium',
    is_critical_incident: isCriticalIncident,
    task_date: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    assignee_ids: [],
  };
};

const AdminValidation: React.FC = () => {
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [users, setUsers] = useState<Array<{ id: number; display_name: string; email: string }>>([]);
  const [validationChecks, setValidationChecks] = useState<DailyTaskValidationCheck[]>([]);
  const [taskChecklist, setTaskChecklist] = useState<DailyTaskChecklist | null>(null);
  const [checklistSheet, setChecklistSheet] = useState('');
  const [downloadFiles, setDownloadFiles] = useState<Record<number, File | null>>({});
  const [downloadUploadingId, setDownloadUploadingId] = useState<number | null>(null);
  const [downloadSavingId, setDownloadSavingId] = useState<number | null>(null);
  const [downloadDeletingId, setDownloadDeletingId] = useState<number | null>(null);
  const [checklistAddForm, setChecklistAddForm] = useState<ChecklistAddForm | null>(null);
  const [savingChecklistAdd, setSavingChecklistAdd] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DailyTaskStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | DailyTaskPriority>('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [escalatedOnly, setEscalatedOnly] = useState(false);
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [taskSection, setTaskSection] = useState<'allotted' | 'daily' | 'critical' | 'escalated'>('allotted');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<AdminTaskDraft | null>(null);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [taskActionsMenu, setTaskActionsMenu] = useState<TaskActionsMenu | null>(null);
  const taskActionsMenuRef = useRef<HTMLDivElement>(null);
  const filterMenuRef = useRef<HTMLDivElement>(null);
  const assigneePickerRef = useRef<HTMLDivElement>(null);
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [assigneePickerOpen, setAssigneePickerOpen] = useState(false);
  const [progressTask, setProgressTask] = useState<DailyTask | null>(null);
  const [statusLogEntries, setStatusLogEntries] = useState<DailyTaskActivityEntry[]>([]);
  const [statusLogLoading, setStatusLogLoading] = useState(false);
  const [statusLogError, setStatusLogError] = useState('');
  const [workLogTask, setWorkLogTask] = useState<DailyTask | null>(null);
  const [workLogEntries, setWorkLogEntries] = useState<DailyTaskWorkLogEntry[]>([]);
  const [workLogLoading, setWorkLogLoading] = useState(false);
  const [workLogError, setWorkLogError] = useState('');
  const [validationWorkbookUploading, setValidationWorkbookUploading] = useState(false);

  useEffect(() => {
    if (!taskActionsMenu) return;
    const closeMenu = () => setTaskActionsMenu(null);
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      const trigger = target instanceof Element
        ? target.closest<HTMLElement>('[data-task-actions-trigger]')
        : null;
      if (
        taskActionsMenuRef.current?.contains(target)
        || trigger?.dataset.taskActionsTrigger === String(taskActionsMenu.taskId)
      ) return;
      closeMenu();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [taskActionsMenu]);

  useLayoutEffect(() => {
    if (!taskActionsMenu || !taskActionsMenuRef.current) return;
    const trigger = document.querySelector<HTMLElement>(
      `[data-task-actions-trigger="${taskActionsMenu.taskId}"]`
    );
    if (!trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = taskActionsMenuRef.current.getBoundingClientRect();
    const gap = 4;
    const fitsBelow = triggerRect.bottom + menuRect.height + gap <= window.innerHeight - 8;
    const top = fitsBelow
      ? triggerRect.bottom + gap
      : Math.max(8, triggerRect.top - menuRect.height - gap);
    const left = Math.max(8, Math.min(
      triggerRect.right - menuRect.width,
      window.innerWidth - menuRect.width - 8
    ));
    if (top !== taskActionsMenu.top || left !== taskActionsMenu.left) {
      setTaskActionsMenu({ ...taskActionsMenu, top, left });
    }
  }, [taskActionsMenu]);

  useEffect(() => {
    if (!filterPanelOpen) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!filterMenuRef.current?.contains(event.target as Node)) setFilterPanelOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFilterPanelOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [filterPanelOpen]);

  useEffect(() => {
    if (!assigneePickerOpen) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!assigneePickerRef.current?.contains(event.target as Node)) setAssigneePickerOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [assigneePickerOpen]);

  const toggleTaskActionsMenu = (taskId: number, button: HTMLButtonElement) => {
    if (taskActionsMenu?.taskId === taskId) {
      setTaskActionsMenu(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    const menuWidth = 190;
    setTaskActionsMenu({
      taskId,
      top: rect.bottom + 4,
      left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
    });
  };

  const loadTasks = useCallback(async () => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to manage daily tasks.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await adminDailyTasksApi.list(token);
      setTasks(data.tasks);
      setUsers(data.users);
      setValidationChecks(data.validation_checks);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load daily tasks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadTasks(); }, [loadTasks]);

  const openTaskProgress = async (task: DailyTask) => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to view task progress.');
      return;
    }
    setProgressTask(task);
    setStatusLogEntries([]);
    setStatusLogError('');
    setStatusLogLoading(true);
    try {
      const result = await adminDailyTasksApi.logbook(token, task.id);
      setStatusLogEntries(result.entries);
    } catch (cause) {
      setStatusLogError(cause instanceof Error ? cause.message : 'Unable to load task activity.');
    } finally {
      setStatusLogLoading(false);
    }
  };

  const openTaskWorkLogbook = async (task: DailyTask) => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to view the task logbook.');
      return;
    }
    setWorkLogTask(task);
    setWorkLogEntries([]);
    setWorkLogError('');
    setWorkLogLoading(true);
    try {
      const result = await adminDailyTasksApi.workLogbook(token, task.id);
      setWorkLogEntries(result.entries);
    } catch (cause) {
      setWorkLogError(cause instanceof Error ? cause.message : 'Unable to load the task logbook.');
    } finally {
      setWorkLogLoading(false);
    }
  };

  const openWorkLogAttachment = async (taskId: number, entryId: number, attachmentId: number, filename: string) => {
    const token = getAdminToken();
    if (!token) {
      setWorkLogError('Admin session expired. Sign in again to download logbook attachments.');
      return;
    }
    try {
      const file = await adminDailyTasksApi.openWorkLogAttachment(token, taskId, entryId, attachmentId);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (cause) {
      setWorkLogError(cause instanceof Error ? cause.message : 'Unable to download the logbook attachment.');
    }
  };

  const sectionTasks = useMemo(() => tasks.filter((task) =>
    taskSection === 'critical'
      ? task.is_critical_incident
      : taskSection === 'escalated'
        ? task.is_escalated
        : task.is_allotted === (taskSection === 'allotted')
  ), [tasks, taskSection]);

  const workYears = useMemo(() => Array.from(new Set(
    tasks.filter((task) => task.is_allotted)
      .map((task) => task.task_date.slice(0, 4))
      .filter((year) => /^\d{4}$/.test(year))
  )).sort((a, b) => b.localeCompare(a)), [tasks]);

  const workScopeTasks = useMemo(() => sectionTasks.filter((task) => {
    const matchesAssignee = assigneeFilter === 'all'
      || task.assigned_users.some((user) => String(user.id) === assigneeFilter);
    const matchesYear = yearFilter === 'all' || task.task_date.slice(0, 4) === yearFilter;
    return matchesAssignee && matchesYear;
  }), [sectionTasks, assigneeFilter, yearFilter]);

  const filteredTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (taskSection === 'allotted' ? workScopeTasks : sectionTasks).filter((task) => {
      const matchesStatus = statusFilter === 'all' || task.status === statusFilter;
      const matchesPriority = priorityFilter === 'all' || task.priority === priorityFilter;
      const matchesEscalation = !escalatedOnly || task.is_escalated;
      const matchesSearch = !query || [
        task.task, task.sr_id || '', String(task.validation_check_id || ''),
        task.validation_check?.test_item || '', task.validation_check?.description || '',
        task.user_name, task.user_email,
        task.mail_subject || task.client_details || '', task.work_description || '', task.remarks, task.task_date,
      ].some((value) => value.toLowerCase().includes(query));
      return matchesStatus && matchesPriority && matchesEscalation && matchesSearch;
    });
  }, [sectionTasks, workScopeTasks, taskSection, statusFilter, priorityFilter, escalatedOnly, search]);

  const totals = useMemo(() => ({
    total: filteredTasks.length,
    notStarted: filteredTasks.filter((task) => task.status === 'not_started').length,
    inProgress: filteredTasks.filter((task) => task.status === 'in_progress').length,
    blocked: filteredTasks.filter((task) => task.status === 'blocked').length,
    closed: filteredTasks.filter((task) => task.status === 'closed').length,
    escalated: filteredTasks.filter((task) => task.is_escalated).length,
  }), [filteredTasks]);

  const averageDaysToClose = useMemo(() => {
    const durations = filteredTasks
      .filter((task) => task.status === 'closed')
      .map((task) => taskDurationDays(task, task.closed_at))
      .filter((days): days is number => days !== null);
    return durations.length
      ? (durations.reduce((total, days) => total + days, 0) / durations.length).toFixed(1)
      : '—';
  }, [filteredTasks]);

  const visibleTasks = filteredTasks;

  const matchingAssignees = useMemo(() => {
    const query = assigneeSearch.trim().toLowerCase();
    return users.filter((user) => !query || `${user.display_name} ${user.email}`.toLowerCase().includes(query));
  }, [users, assigneeSearch]);

  const applySummaryFilter = (status: 'all' | DailyTaskStatus, escalated = false) => {
    setStatusFilter(status);
    setPriorityFilter('all');
    setEscalatedOnly(escalated);
    document.getElementById('admin-daily-task-list-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const openCreate = (isCriticalIncident = false) => {
    setEditingTask(null);
    setDraft(newTaskDraft(isCriticalIncident));
    setAssigneeSearch('');
    setAssigneePickerOpen(false);
    setAttachmentFiles([]);
    setError('');
    setNotice('');
  };

  const openEdit = (task: DailyTask) => {
    setEditingTask(task);
    setAssigneeSearch('');
    setAssigneePickerOpen(false);
    setDraft({
      task: task.task,
      sr_id: task.sr_id,
      validation_check_id: task.validation_check_id,
      client_details: task.client_details,
      mail_subject: task.mail_subject || task.client_details,
      work_description: task.work_description,
      remarks: task.remarks,
      status: task.status,
      priority: task.priority,
      is_critical_incident: task.is_critical_incident,
      task_date: task.task_date,
      assignee_ids: task.assigned_users.map((user) => user.id),
    });
    setAttachmentFiles([]);
    setError('');
    setNotice('');
  };

  const saveTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = getAdminToken();
    if (!token || !draft) {
      setError('Admin session expired. Sign in again to save tasks.');
      return;
    }
    if (!draft.assignee_ids.length) {
      setError('Select at least one engineer.');
      return;
    }
    const requiredDetails = draft.is_critical_incident ? draft.remarks : draft.work_description || '';
    const requiredDetailsLabel = draft.is_critical_incident ? 'Incident Details' : 'Work Description';
    const requiredDetailsLetters = letterCount(requiredDetails);
    if (requiredDetailsLetters < 50) {
      setError(`${requiredDetailsLabel} must contain at least 50 letters. Current count: ${requiredDetailsLetters}.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = {
        ...draft,
        task: draft.task.trim(),
        sr_id: draft.sr_id?.trim() || null,
        client_details: draft.client_details?.trim() || null,
        mail_subject: (draft.mail_subject || draft.client_details)?.trim() || null,
        work_description: draft.work_description?.trim() || null,
        remarks: draft.remarks.trim(),
      };
      const saved = editingTask
        ? await adminDailyTasksApi.update(token, editingTask.id, body)
        : await adminDailyTasksApi.create(token, body);
      let updated = saved;
      const uploaded: DailyTask['attachments'] = [];
      try {
        for (const file of attachmentFiles) {
          uploaded.push(await adminDailyTasksApi.uploadAttachment(token, saved.id, file));
        }
        updated = { ...saved, attachments: [...saved.attachments, ...uploaded] };
      } catch (cause) {
        setTasks((current) => editingTask
          ? current.map((task) => task.id === saved.id ? { ...saved, attachments: [...saved.attachments, ...uploaded] } : task)
          : [{ ...saved, attachments: [...saved.attachments, ...uploaded] }, ...current]);
        setDraft(null);
        setEditingTask(null);
        setAttachmentFiles([]);
        setError(`Task saved, but an attachment could not be uploaded: ${cause instanceof Error ? cause.message : 'Upload failed.'}`);
        return;
      }
      setTasks((current) => editingTask
        ? current.map((task) => task.id === updated.id ? updated : task)
        : [updated, ...current]);
      setDraft(null);
      setEditingTask(null);
      setAttachmentFiles([]);
      setNotice(editingTask ? 'Daily task updated.' : 'Daily task assigned to the selected user.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save daily task.');
    } finally {
      setSaving(false);
    }
  };

  const deleteTask = async (task: DailyTask) => {
    if (!window.confirm(`Delete "${task.task}" for ${task.user_name}?`)) return;
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to delete tasks.');
      return;
    }
    setDeletingId(task.id);
    setError('');
    try {
      await adminDailyTasksApi.delete(token, task.id);
      setTasks((current) => current.filter((entry) => entry.id !== task.id));
      setNotice('Daily task deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete daily task.');
    } finally {
      setDeletingId(null);
    }
  };

  const exportTasks = async () => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to export tasks.');
      return;
    }
    setExporting(true);
    setError('');
    try {
      const blob = await adminDailyTasksApi.export(token, {
        status: statusFilter,
        priority: priorityFilter,
        search,
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'daily-tasks.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
      setNotice('Daily tasks exported.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to export daily tasks.');
    } finally {
      setExporting(false);
    }
  };

  const uploadValidationWorkbook = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to upload the validation workbook.');
      return;
    }
    setValidationWorkbookUploading(true);
    setError('');
    try {
      await adminDailyTasksApi.uploadWorkbook(token, file);
      await loadTasks();
      setNotice(`Validation Excel uploaded: ${file.name}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to upload the validation Excel sheet.');
    } finally {
      setValidationWorkbookUploading(false);
    }
  };

  // const openTaskChecklist = async (task: DailyTask) => {
  //   const token = getAdminToken();
  //   if (!token) {
  //     setError('Admin session expired. Sign in again to view checklist progress.');
  //     return;
  //   }
  //   setTaskChecklist(null);
  //   setError('');
  //   try {
  //     const result = await adminDailyTasksApi.checklist(token, task.id);
  //     setTaskChecklist(result);
  //     setChecklistSheet('Master Checklist');
  //     setDownloadFiles({});
  //   } catch (cause) {
  //     setError(cause instanceof Error ? cause.message : 'Unable to load checklist progress.');
  //   }
  // };

  const openChecklistDocument = async (
    taskId: number,
    itemId: number,
    documentId: number
  ) => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to view checklist documents.');
      return;
    }
    const documentWindow = window.open('', '_blank');
    if (!documentWindow) {
      setError('Allow pop-ups to open checklist documents.');
      return;
    }
    documentWindow.opener = null;
    setError('');
    try {
      const file = await adminDailyTasksApi.openChecklistDocument(
        token, taskId, itemId, documentId
      );
      const url = URL.createObjectURL(file);
      documentWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      documentWindow.close();
      setError(cause instanceof Error ? cause.message : 'Unable to open the document.');
    }
  };

  const openAddChecklistItem = () => {
    setError('');
    setChecklistAddForm({ sheetName: 'Master Checklist', testItem: '', description: '' });
  };

  const updateDownloadDraft = (downloadId: number, updates: Partial<DailyTaskDownload>) => {
    setTaskChecklist((current) => current ? {
      ...current,
      downloads: current.downloads.map((download) =>
        download.id === downloadId ? { ...download, ...updates } : download
      ),
    } : current);
  };

  const addTaskDownload = async () => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    setError('');
    try {
      const { download } = await adminDailyTasksApi.createTaskDownload(token, taskChecklist.task.id, {
        section: '',
        title: '',
        description: '',
        version: '',
      });
      setTaskChecklist((current) => current ? { ...current, downloads: [...current.downloads, download] } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to add a download.');
    }
  };

  const saveTaskDownload = async (download: DailyTaskDownload) => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    setDownloadSavingId(download.id);
    setError('');
    try {
      const saved = await adminDailyTasksApi.updateTaskDownload(token, taskChecklist.task.id, download.id, {
        section: download.section,
        title: download.title,
        description: download.description,
        version: download.version,
      });
      updateDownloadDraft(download.id, saved.download);
      setNotice('Download details saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save download details.');
    } finally {
      setDownloadSavingId(null);
    }
  };

  const uploadTaskDownload = async (download: DailyTaskDownload) => {
    const token = getAdminToken();
    const file = downloadFiles[download.id];
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    if (!download.section.trim() || !download.title.trim()) {
      setError('Enter a section and title before uploading a file.');
      return;
    }
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    setDownloadUploadingId(download.id);
    setError('');
    try {
      const saved = await adminDailyTasksApi.updateTaskDownload(token, taskChecklist.task.id, download.id, {
        section: download.section,
        title: download.title,
        description: download.description,
        version: download.version,
      });
      updateDownloadDraft(download.id, saved.download);
      const uploaded = await adminDailyTasksApi.uploadTaskDownload(token, taskChecklist.task.id, download.id, file);
      updateDownloadDraft(download.id, { ...saved.download, ...uploaded });
      setDownloadFiles((current) => ({ ...current, [download.id]: null }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to upload the download file.');
    } finally {
      setDownloadUploadingId(null);
    }
  };

  const openTaskDownload = async (download: DailyTaskDownload) => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to download files.');
      return;
    }
    setError('');
    try {
      const file = await adminDailyTasksApi.openTaskDownload(token, taskChecklist.task.id, download.id);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = download.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to download the file.');
    }
  };

  const openTaskAttachment = async (taskId: number, attachmentId: number, filename: string) => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to download attachments.');
      return;
    }
    try {
      const file = await adminDailyTasksApi.openAttachment(token, taskId, attachmentId);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to download the attachment.');
    }
  };

  const deleteTaskDownload = async (downloadId: number) => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    setDownloadDeletingId(downloadId);
    setError('');
    try {
      await adminDailyTasksApi.deleteTaskDownload(token, taskChecklist.task.id, downloadId);
      setTaskChecklist((current) => current ? {
        ...current,
        downloads: current.downloads.filter((download) => download.id !== downloadId),
      } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete the download.');
    } finally {
      setDownloadDeletingId(null);
    }
  };

  const saveChecklistAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = getAdminToken();
    if (!token || !taskChecklist || !checklistAddForm) {
      setError('Admin session expired. Sign in again to edit the checklist.');
      return;
    }
    setSavingChecklistAdd(true);
    setError('');
    try {
      const added = await adminDailyTasksApi.addChecklistItem(token, taskChecklist.task.id, {
        sheet_name: checklistAddForm.sheetName,
        category: '',
        subcategory: '',
        test_item: checklistAddForm.testItem.trim(),
        description: checklistAddForm.description.trim(),
      });
      setTaskChecklist((current) => current ? { ...current, items: [...current.items, added.item] } : current);
      setNotice('Checklist row added to the master checklist.');
      setChecklistAddForm(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update the checklist.');
    } finally {
      setSavingChecklistAdd(false);
    }
  };

  const checklistSheets = taskChecklist?.sheets ?? ['Master Checklist', 'Downloads'];

  const checklistView = taskChecklist ? (() => {
    const sheetItems = taskChecklist.items.filter((item) => item.sheet_name === checklistSheet);
    return (
      <div className="admin-validation-checklist-backdrop" role="presentation">
        <section className="admin-validation-checklist-page" role="dialog" aria-modal="true" aria-labelledby="admin-checklist-title">
        <header>
          <div>
            <p className="admin-validation-eyebrow">USER CHECKLIST PROGRESS</p>
            <h2 id="admin-checklist-title">{taskChecklist.task.task}</h2>
            <p>{taskChecklist.workbook.filename} · {taskChecklist.items.filter((item) => item.is_done).length}/{taskChecklist.items.length} items completed</p>
          </div>
          <button type="button" className="admin-validation-checklist-close" aria-label="Close checklist" onClick={() => setTaskChecklist(null)}>×</button>
        </header>
        <nav className="admin-validation-sheet-tabs" aria-label="Checklist worksheets">
          {checklistSheets.map((sheet) => (
            <button type="button" key={sheet} className={checklistSheet === sheet ? 'active' : ''} onClick={() => setChecklistSheet(sheet)}>
              {sheet}
            </button>
          ))}
        </nav>
        {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
        {notice ? <div className="admin-validation-message success" role="status">{notice}</div> : null}
        <div className="admin-validation-checklist-wrap">
          {checklistSheet === 'Downloads' ? (
            <table className="admin-validation-checklist-table admin-validation-download-table">
              <thead><tr><th>Section</th><th>Title</th><th>Description</th><th>Version</th><th>Date</th><th>Size</th><th>File</th><th>Actions</th></tr></thead>
              <tbody>
                {taskChecklist.downloads.length ? taskChecklist.downloads.map((download) => (
                  <tr key={download.id}>
                    <td><input aria-label="Download section" maxLength={100} value={download.section} onChange={(event) => updateDownloadDraft(download.id, { section: event.target.value })} /></td>
                    <td><input aria-label="Download title" maxLength={200} value={download.title} onChange={(event) => updateDownloadDraft(download.id, { title: event.target.value })} /></td>
                    <td><textarea aria-label="Download description" maxLength={10000} rows={2} value={download.description} onChange={(event) => updateDownloadDraft(download.id, { description: event.target.value })} /></td>
                    <td><input aria-label="Download version" maxLength={50} value={download.version} onChange={(event) => updateDownloadDraft(download.id, { version: event.target.value })} /></td>
                    <td>{download.release_date || '—'}</td>
                    <td>{download.size || '—'}</td>
                    <td className="admin-validation-download-file">
                      <input aria-label="Choose download file" type="file" onChange={(event) => setDownloadFiles((current) => ({ ...current, [download.id]: event.target.files?.[0] || null }))} />
                      {download.filename ? <span>{download.filename}</span> : <span>No file uploaded</span>}
                    </td>
                    <td className="admin-validation-download-actions">
                      <button type="button" disabled={downloadSavingId === download.id} onClick={() => void saveTaskDownload(download)}>{downloadSavingId === download.id ? 'Saving...' : 'Save'}</button>
                      <button type="button" disabled={downloadUploadingId === download.id || !downloadFiles[download.id]} onClick={() => void uploadTaskDownload(download)}>{downloadUploadingId === download.id ? 'Uploading...' : 'Upload'}</button>
                      {download.filename ? <button type="button" onClick={() => void openTaskDownload(download)}>Download</button> : null}
                      <button type="button" className="delete" disabled={downloadDeletingId === download.id} onClick={() => void deleteTaskDownload(download.id)}>{downloadDeletingId === download.id ? 'Deleting...' : '×'}</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={8} className="admin-validation-empty">No downloads have been added to this task.</td></tr>}
              </tbody>
              <tfoot><tr><td colSpan={8}><button type="button" className="admin-validation-download-add" onClick={() => void addTaskDownload()}>+ Add Download</button></td></tr></tfoot>
            </table>
          ) : (
          <table className="admin-validation-checklist-table">
            <thead><tr><th>Serial ID</th><th>Test item</th><th>Result</th><th>Remarks</th><th>Documents</th><th>Last updated</th></tr></thead>
            <tbody>
              {sheetItems.length ? sheetItems.map((item) => (
                <tr key={item.id}>
                  <td>{item.id}</td>
                  <td><strong>{item.test_item}</strong>{item.description ? <p>{item.description}</p> : null}</td>
                  <td><span className={`admin-validation-checklist-result admin-validation-checklist-result--${checklistResultClass(item.result)}`}>{normalizedChecklistResult(item.result)}</span></td>
                  <td>{item.remarks || '—'}</td>
                  <td className="admin-validation-checklist-documents">
                    {item.documents.length ? item.documents.map((document) => (
                      <button
                        type="button"
                        key={document.id}
                        onClick={() => void openChecklistDocument(taskChecklist.task.id, item.id, document.id)}
                      >{document.filename}</button>
                    )) : '—'}
                  </td>
                  <td>{item.updated_at ? new Date(item.updated_at).toLocaleString() : '—'}</td>
                </tr>
              )) : (
                <tr><td colSpan={6} className="admin-validation-empty">No checklist items yet. Use + below to add the first row.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr><td colSpan={6}>
                <button type="button" className="admin-validation-icon-add" aria-label="Add checklist row" title="Add checklist row" onClick={openAddChecklistItem}>+</button>
              </td></tr>
            </tfoot>
          </table>
          )}
        </div>
        {checklistAddForm ? (
          <div className="admin-validation-form-backdrop" role="presentation">
            <section className="admin-validation-add-form" role="dialog" aria-modal="true" aria-labelledby="admin-checklist-add-title">
              <header>
                <h3 id="admin-checklist-add-title">Add checklist row</h3>
                <button type="button" aria-label="Close form" onClick={() => setChecklistAddForm(null)}>×</button>
              </header>
              <form onSubmit={(event) => void saveChecklistAdd(event)}>
                <label>Test item<input autoFocus required maxLength={250} value={checklistAddForm.testItem} onChange={(event) => setChecklistAddForm({ ...checklistAddForm, testItem: event.target.value })} placeholder="Enter test item" /></label>
                <label>Description<textarea rows={3} maxLength={10000} value={checklistAddForm.description} onChange={(event) => setChecklistAddForm({ ...checklistAddForm, description: event.target.value })} placeholder="Optional validation details" /></label>
                {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
                <footer><button type="button" disabled={savingChecklistAdd} onClick={() => setChecklistAddForm(null)}>Cancel</button><button type="submit" disabled={savingChecklistAdd}>{savingChecklistAdd ? 'Saving...' : 'Save'}</button></footer>
              </form>
            </section>
          </div>
        ) : null}
        </section>
      </div>
    );
  })() : null;

  const displayDate = (value: string) => {
    const date = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    return date ? new Date(`${date}T00:00:00`).toLocaleDateString() : '—';
  };
  const taskDetailLetters = draft
    ? letterCount(draft.is_critical_incident ? draft.remarks : draft.work_description || '')
    : 0;

  return (
    <section className="admin-validation">
      <header className="admin-validation-hero">
        <div>
          <p className="admin-validation-eyebrow">TEAM ACTIVITY</p>
          <h2>{taskSection === 'allotted' ? 'Work Allotted' : taskSection === 'critical' ? 'Critical Incidents' : taskSection === 'escalated' ? 'Escalated Tasks' : 'Daily Tasks'}</h2>
          <p>{taskSection === 'allotted'
            ? 'Assign work to one or more engineers and monitor progress.'
            : taskSection === 'critical'
              ? 'Review critical incidents reported by engineers and assign responders.'
              : taskSection === 'escalated'
                ? 'Review tasks escalated to additional engineers.'
                : 'Review daily tasks submitted by engineers.'}</p>
        </div>
        <div className="admin-validation-hero-actions">
          {taskSection === 'allotted' ? <button type="button" className="admin-validation-add-task" disabled={!users.length} onClick={() => openCreate()}>
            + Assign Work
          </button> : null}
          {taskSection === 'critical' ? <button type="button" className="admin-validation-add-task" disabled={!users.length} onClick={() => openCreate(true)}>
            + Assign Critical Incident
          </button> : null}
        </div>
      </header>

      <nav className="admin-validation-task-tabs" aria-label="Task categories">
        <button type="button" aria-pressed={taskSection === 'allotted'} className={taskSection === 'allotted' ? 'active' : ''} onClick={() => { setTaskSection('allotted'); setSearch(''); setStatusFilter('all'); setPriorityFilter('all'); setAssigneeFilter('all'); setYearFilter('all'); setEscalatedOnly(false); }}>
          <span aria-hidden="true">▣</span> Work Allotted <span>{tasks.filter((task) => task.is_allotted).length}</span>
        </button>
        <button type="button" aria-pressed={taskSection === 'daily'} className={taskSection === 'daily' ? 'active' : ''} onClick={() => { setTaskSection('daily'); setSearch(''); setStatusFilter('all'); setPriorityFilter('all'); setAssigneeFilter('all'); setYearFilter('all'); setEscalatedOnly(false); }}>
          <span aria-hidden="true">☑</span> Daily Tasks <span>{tasks.filter((task) => !task.is_allotted).length}</span>
        </button>
        <button type="button" aria-pressed={taskSection === 'critical'} className={taskSection === 'critical' ? 'active' : ''} onClick={() => { setTaskSection('critical'); setSearch(''); setStatusFilter('all'); setPriorityFilter('all'); setAssigneeFilter('all'); setYearFilter('all'); setEscalatedOnly(false); }}>
          <span aria-hidden="true">!</span> Critical Incidents <span>{tasks.filter((task) => task.is_critical_incident).length}</span>
        </button>
        <button type="button" aria-pressed={taskSection === 'escalated'} className={taskSection === 'escalated' ? 'active' : ''} onClick={() => { setTaskSection('escalated'); setSearch(''); setStatusFilter('all'); setPriorityFilter('all'); setAssigneeFilter('all'); setYearFilter('all'); setEscalatedOnly(false); }}>
          <span aria-hidden="true">↗</span> Escalated <span>{tasks.filter((task) => task.is_escalated).length}</span>
        </button>
      </nav>

      <div className="admin-validation-summary" aria-label={`${taskSection === 'allotted' ? 'Work allotted' : taskSection === 'critical' ? 'Critical incident' : taskSection === 'escalated' ? 'Escalated task' : 'Daily task'} totals`}>
        {taskSection === 'allotted' ? <>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'all' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'all' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('all')}>
            <span className="admin-validation-summary-icon total" aria-hidden="true">▤</span><div><strong>{totals.total}</strong><span>All work assigned</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'in_progress' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'in_progress' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('in_progress')}>
            <span className="admin-validation-summary-icon progress" aria-hidden="true">◷</span><div><strong>{totals.inProgress}</strong><span>WIP</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'closed' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'closed' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('closed')}>
            <span className="admin-validation-summary-icon closed" aria-hidden="true">✓</span><div><strong>{totals.closed}</strong><span>Closed</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${escalatedOnly ? 'active' : ''}`} aria-pressed={escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('all', true)}>
            <span className="admin-validation-summary-icon blocked" aria-hidden="true">↗</span><div><strong>{totals.escalated}</strong><span>Escalated</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'closed' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'closed' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('closed')}>
            <span className="admin-validation-summary-icon not-started" aria-hidden="true">◷</span><div><strong>{averageDaysToClose}</strong><span>Avg. days to close</span></div>
          </button>
        </> : <>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'all' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'all' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('all')}>
            <span className="admin-validation-summary-icon total" aria-hidden="true">▤</span><div><strong>{totals.total}</strong><span>{taskSection === 'critical' ? 'Incidents' : 'Total Tasks'}</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'not_started' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'not_started' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('not_started')}>
            <span className="admin-validation-summary-icon not-started" aria-hidden="true">◷</span><div><strong>{totals.notStarted}</strong><span>Not Started</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'in_progress' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'in_progress' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('in_progress')}>
            <span className="admin-validation-summary-icon progress" aria-hidden="true">◷</span><div><strong>{totals.inProgress}</strong><span>WIP</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'blocked' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'blocked' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('blocked')}>
            <span className="admin-validation-summary-icon blocked" aria-hidden="true">!</span><div><strong>{totals.blocked}</strong><span>Blocker</span></div>
          </button>
          <button type="button" className={`admin-validation-summary-card ${statusFilter === 'closed' && !escalatedOnly ? 'active' : ''}`} aria-pressed={statusFilter === 'closed' && !escalatedOnly} aria-controls="admin-daily-task-list-title" onClick={() => applySummaryFilter('closed')}>
            <span className="admin-validation-summary-icon closed" aria-hidden="true">✓</span><div><strong>{totals.closed}</strong><span>Completed</span></div>
          </button>
        </>}
      </div>

      {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
      {notice ? <div className="admin-validation-message success" role="status">{notice}</div> : null}

      {!loading && !users.length ? (
        <div className="admin-validation-no-assignments" role="status">
          <div><strong>No active engineer accounts are available.</strong><span>Create or activate an engineer in User Management before assigning tasks.</span></div>
        </div>
      ) : null}

      <div className={`admin-validation-task-toolbar ${taskSection === 'allotted' ? 'admin-validation-task-toolbar--allotted' : ''}`}>
        <label className="admin-validation-activity-search">
          <span className="sr-only">Search daily tasks</span>
          <input type="search" placeholder="Search by user, V-ID, task, Mail Subject, or remarks..." value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        {taskSection === 'allotted' ? <>
          <label className="admin-validation-work-filter">
            <span className="sr-only">Filter work by engineer</span>
            <select aria-label="Filter work by engineer" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}>
              <option value="all">All engineers</option>
              {users.map((user) => <option key={user.id} value={user.id}>{user.display_name}</option>)}
            </select>
          </label>
          <label className="admin-validation-work-filter">
            <span className="sr-only">Filter work by year</span>
            <select aria-label="Filter work by year" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)}>
              <option value="all">All years</option>
              {workYears.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </label>
        </> : null}
        <div className="admin-validation-filter-menu" ref={filterMenuRef}>
          <button
            type="button"
            className="admin-validation-filter-trigger"
            aria-label="Open task filters"
            aria-expanded={filterPanelOpen}
            title="Filter tasks"
            onClick={() => setFilterPanelOpen((open) => !open)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M5 6h14M8 12h8m-5 6h2" />
            </svg>
          </button>
          {filterPanelOpen ? (
            <div className="admin-validation-filter-panel">
              <button type="button" className={statusFilter === 'all' && priorityFilter === 'all' && !escalatedOnly ? 'active' : ''} onClick={() => { setStatusFilter('all'); setPriorityFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>{taskSection === 'allotted' ? 'All work assigned' : 'All'}</button>
              <button type="button" className={statusFilter === 'not_started' && !escalatedOnly ? 'active' : ''} onClick={() => { setStatusFilter('not_started'); setPriorityFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>Not Started</button>
              <button type="button" className={statusFilter === 'in_progress' && !escalatedOnly ? 'active' : ''} onClick={() => { setStatusFilter('in_progress'); setPriorityFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>WIP</button>
              <button type="button" className={statusFilter === 'blocked' && !escalatedOnly ? 'active' : ''} onClick={() => { setStatusFilter('blocked'); setPriorityFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>Blocker</button>
              <button type="button" className={statusFilter === 'closed' && !escalatedOnly ? 'active' : ''} onClick={() => { setStatusFilter('closed'); setPriorityFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>{taskSection === 'allotted' ? 'Closed' : 'Completed'}</button>
              <button type="button" className={priorityFilter === 'low' ? 'active' : ''} onClick={() => { setPriorityFilter('low'); setStatusFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>Low</button>
              <button type="button" className={priorityFilter === 'medium' ? 'active' : ''} onClick={() => { setPriorityFilter('medium'); setStatusFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>Medium</button>
              <button type="button" className={priorityFilter === 'high' ? 'active' : ''} onClick={() => { setPriorityFilter('high'); setStatusFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>High</button>
              <button type="button" className={priorityFilter === 'urgent' ? 'active' : ''} onClick={() => { setPriorityFilter('urgent'); setStatusFilter('all'); setEscalatedOnly(false); setFilterPanelOpen(false); }}>Urgent</button>
            </div>
          ) : null}
        </div>
        {taskSection !== 'daily' ? <label className="admin-validation-export">
          {validationWorkbookUploading ? 'Uploading Excel...' : 'Upload Excel'}
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            disabled={validationWorkbookUploading}
            onChange={(event) => void uploadValidationWorkbook(event)}
            hidden
          />
        </label> : null}
        <button type="button" className="admin-validation-export" disabled={exporting || loading} onClick={() => void exportTasks()}>
          {exporting ? 'Exporting...' : 'Export'}
        </button>
      </div>

      <section className="admin-validation-activity-list" aria-labelledby="admin-daily-task-list-title">
        <header>
          <div><h3 id="admin-daily-task-list-title">{taskSection === 'allotted' ? 'Work Allotted' : taskSection === 'critical' ? 'Critical Incidents' : taskSection === 'escalated' ? 'Escalated Tasks' : 'Daily Tasks'}</h3><p>{taskSection === 'allotted' ? 'Tasks assigned by administrators to engineers.' : taskSection === 'critical' ? 'Critical reports from both users and administrators.' : taskSection === 'escalated' ? 'Tasks escalated to additional engineers.' : 'Tasks submitted by engineers.'}</p></div>
          <span>{visibleTasks.length} {visibleTasks.length === 1 ? 'task' : 'tasks'}</span>
        </header>
        <div className="admin-validation-activity-table-wrap">
          <table className="admin-validation-activity-table admin-daily-task-table">
            <thead><tr>
              <th scope="col">SR-ID / Validation ID</th><th scope="col">Task Name</th><th scope="col">Engineer</th><th scope="col">Priority</th><th scope="col">Critical Incident</th><th scope="col">Escalation</th>
              <th scope="col">Mail Subject</th><th scope="col">Work Description</th><th scope="col">Remarks</th><th scope="col">Checklist</th><th scope="col">Status</th>{taskSection === 'allotted' ? <th scope="col">Days to close / elapsed</th> : null}<th scope="col">Assigned Date</th><th scope="col">Actions</th>
            </tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={taskSection === 'allotted' ? 14 : 13} className="admin-validation-empty">Loading daily tasks...</td></tr>
                : visibleTasks.length ? visibleTasks.map((task) => (
                  <tr key={task.id}>
                    <td>{task.sr_id || task.validation_check?.validation_id || '—'}</td>
                    <td className="admin-validation-activity-details">
                      <strong>{task.task}</strong>
                      {task.attachments.map((attachment) => <button
                        key={attachment.id}
                        type="button"
                        className="admin-validation-attachment"
                        onClick={() => void openTaskAttachment(task.id, attachment.id, attachment.filename)}
                      >{attachment.filename}</button>)}
                    </td>
                    <td><strong>{task.user_name}</strong><span className="admin-validation-user-email">{task.user_email}</span></td>
                    <td><span className={`admin-validation-task-priority ${task.priority}`}>{DAILY_TASK_PRIORITY_LABELS[task.priority]}</span></td>
                    <td>{task.is_critical_incident ? <span className="admin-validation-critical-badge">Critical</span> : '—'}</td>
                    <td>{task.is_escalated ? <span className="admin-validation-escalation-badge">Escalated</span> : '—'}</td>
                    <td><span className="admin-validation-task-preview" title={task.mail_subject || task.client_details || undefined}>{task.mail_subject || task.client_details || '—'}</span></td>
                    <td><span className="admin-validation-task-preview" title={task.work_description || undefined}>{task.work_description || '—'}</span></td>
                    <td className="admin-validation-activity-remarks"><span className="admin-validation-task-preview" title={task.remarks || undefined}>{task.remarks || '—'}</span></td>
                    <td>{task.total_checklist_items ? `${task.completed_checklist_items}/${task.total_checklist_items} done` : '—'}</td>
                    <td>
                      <span className={`admin-validation-activity-status ${task.status === 'closed' ? 'closed' : task.status === 'blocked' ? 'blocked' : task.status === 'not_started' ? 'not-started' : 'progress'}`}>{taskSection === 'allotted' && task.status === 'closed' ? 'Closed' : DAILY_TASK_STATUS_LABELS[task.status]}</span>
                      {/* {delayedTaskLabel(task, Date.now()) ? <span className="admin-validation-escalation-badge">! {delayedTaskLabel(task, Date.now())}</span> : null} */}
                    </td>
                    {taskSection === 'allotted' ? <td>{task.status === 'closed'
                      ? taskDurationDays(task, task.closed_at) === null ? '—' : `${taskDurationDays(task, task.closed_at)} days`
                      : `${taskDurationDays(task, new Date().toISOString()) ?? 0} days elapsed`}</td> : null}
                    <td>{displayDate(task.task_date)}</td>
                    <td className="admin-validation-activity-actions">
                      <button
                        type="button"
                        className="admin-validation-actions-trigger"
                        aria-label={`Actions for ${task.task}`}
                        aria-haspopup="menu"
                        aria-expanded={taskActionsMenu?.taskId === task.id}
                        data-task-actions-trigger={task.id}
                        title="Actions"
                        onClick={(event) => toggleTaskActionsMenu(task.id, event.currentTarget)}
                      >⋮</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={taskSection === 'allotted' ? 14 : 13} className="admin-validation-empty">
                  {search || statusFilter !== 'all' || assigneeFilter !== 'all' || yearFilter !== 'all' ? 'No tasks match your filters.' : taskSection === 'allotted' ? 'No work has been allotted yet. Assign a task to an engineer to get started.' : taskSection === 'critical' ? 'No critical incidents have been reported.' : 'No daily tasks have been submitted yet.'}
                </td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {taskActionsMenu ? (() => {
        const task = tasks.find((entry) => entry.id === taskActionsMenu.taskId);
        if (!task) return null;
        return createPortal(
          <div
            ref={taskActionsMenuRef}
            className="admin-validation-actions-menu"
            role="menu"
            aria-label={`Actions for ${task.task}`}
            style={{ top: taskActionsMenu.top, left: taskActionsMenu.left }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => { setTaskActionsMenu(null); openEdit(task); }}
            >Edit task</button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setTaskActionsMenu(null); void openTaskProgress(task); }}
            >Review progress</button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setTaskActionsMenu(null); void openTaskWorkLogbook(task); }}
            >Work history</button>
            <button
              type="button"
              role="menuitem"
              className="delete"
              disabled={deletingId === task.id}
              onClick={() => { setTaskActionsMenu(null); void deleteTask(task); }}
            >{deletingId === task.id ? 'Deleting...' : 'Delete'}</button>
          </div>,
          document.body
        );
      })() : null}

      {draft ? (
        <div className="admin-validation-modal-backdrop" role="presentation">
          <section className="admin-validation-modal" role="dialog" aria-modal="true" aria-labelledby="admin-daily-task-modal-title">
            <header>
              <div><p className="admin-validation-eyebrow">{draft.is_critical_incident
                ? editingTask ? 'EDIT CRITICAL INCIDENT' : 'ASSIGN CRITICAL INCIDENT'
                : editingTask ? 'EDIT DAILY TASK' : 'ASSIGN DAILY TASK'}</p>
                <h3 id="admin-daily-task-modal-title">{draft.is_critical_incident
                  ? editingTask ? 'Edit Critical Incident' : 'Assign Critical Incident'
                  : editingTask ? 'Edit Assigned Work' : 'Assign Work'}</h3>
                <p>{draft.is_critical_incident
                  ? 'Assign responders and include the incident details and attachments.'
                  : editingTask ? 'Update task details or change its assignees.' : 'Assign a task to one or more engineers.'}</p></div>
              <button type="button" aria-label="Close daily task form" onClick={() => { setDraft(null); setEditingTask(null); }}>×</button>
            </header>
            <form onSubmit={(event) => void saveTask(event)}>
              <fieldset className="admin-validation-assignees">
                <legend>Assigned Users *</legend>
                <div className="admin-validation-assignee-picker" ref={assigneePickerRef}>
                  <div className={`admin-validation-assignee-control ${assigneePickerOpen ? 'is-open' : ''}`}>
                    <div className="admin-validation-assignee-selected">
                      {users.filter((user) => draft.assignee_ids.includes(user.id)).map((user) => <button
                        key={user.id}
                        type="button"
                        aria-label={`Remove ${user.display_name}`}
                        onClick={() => setDraft({
                          ...draft,
                          assignee_ids: draft.assignee_ids.filter((id) => id !== user.id),
                        })}
                      >{user.display_name}<span aria-hidden="true">×</span></button>)}
                      <input
                        type="search"
                        role="combobox"
                        aria-label="Search assigned users"
                        aria-autocomplete="list"
                        aria-expanded={assigneePickerOpen}
                        aria-controls="admin-validation-assignee-options"
                        autoComplete="off"
                        value={assigneeSearch}
                        placeholder={draft.assignee_ids.length ? 'Search users...' : 'Search or select users'}
                        onFocus={() => setAssigneePickerOpen(true)}
                        onChange={(event) => { setAssigneeSearch(event.target.value); setAssigneePickerOpen(true); }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') setAssigneePickerOpen(false);
                          if (event.key === 'Enter' && assigneePickerOpen) event.preventDefault();
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="admin-validation-assignee-toggle"
                      aria-label={assigneePickerOpen ? 'Close user options' : 'Show user options'}
                      aria-expanded={assigneePickerOpen}
                      onClick={() => setAssigneePickerOpen((open) => !open)}
                    >⌄</button>
                  </div>
                  {assigneePickerOpen ? (
                    <div className="admin-validation-assignee-options" id="admin-validation-assignee-options" role="listbox" aria-label="Assigned users" aria-multiselectable="true">
                      {matchingAssignees.length ? matchingAssignees.map((user) => {
                        const selected = draft.assignee_ids.includes(user.id);
                        return <label key={user.id} role="option" aria-selected={selected}>
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={(event) => setDraft({
                              ...draft,
                              assignee_ids: event.currentTarget.checked
                                ? [...draft.assignee_ids, user.id]
                                : draft.assignee_ids.filter((id) => id !== user.id),
                            })}
                          />
                          <span><strong>{user.display_name}</strong><small>{user.email}</small></span>
                        </label>;
                      }) : <p>{users.length ? 'No users match your search.' : 'No active engineers are available.'}</p>}
                    </div>
                  ) : null}
                </div>
                <small>Select one or more engineers to assign this work.</small>
              </fieldset>
              <label className="admin-validation-critical-toggle">
                <input
                  type="checkbox"
                  checked={draft.is_critical_incident}
                  onChange={(event) => setDraft({ ...draft, is_critical_incident: event.currentTarget.checked })}
                />
                <span>Mark as Critical Incident</span>
              </label>
              <label>Task Name *<span className="admin-validation-required"></span><input required maxLength={5000} value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} placeholder="Enter task name" /></label>
              <label>Priority<select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value as DailyTaskPriority })}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
              </select></label>
              <label>SR-ID / Validation ID
                <DailyTaskReferenceCombobox
                  id="admin-daily-task-reference"
                  srId={draft.sr_id}
                  validationCheckId={draft.validation_check_id}
                  checks={validationChecks}
                  onChange={({ srId, validationCheckId }) => setDraft({
                    ...draft,
                    sr_id: srId,
                    validation_check_id: validationCheckId,
                  })}
                />
              </label>
              {validationChecks.find((check) => check.id === draft.validation_check_id) ? (() => {
                const check = validationChecks.find((item) => item.id === draft.validation_check_id)!;
                return <div className="admin-validation-linked-check">
                  <strong>{check.test_item}</strong>
                  <span>{[check.sheet_name, check.category, check.subcategory, check.platform_model].filter(Boolean).join(' · ')}</span>
                  {check.description ? <p>{check.description}</p> : null}
                </div>;
              })() : null}
              <label>Mail Subject<input maxLength={5000} value={draft.mail_subject || draft.client_details || ''} onChange={(event) => setDraft({ ...draft, mail_subject: event.target.value, client_details: event.target.value })} onBlur={(event) => setDraft({ ...draft, mail_subject: autoCorrectText(event.target.value), client_details: autoCorrectText(event.target.value) })} placeholder="Enter email subject line" /></label>
              <label>Attachments (optional)<input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.bmp"
                multiple
                onChange={(event) => setAttachmentFiles(Array.from(event.currentTarget.files || []))}
              /></label>
              {attachmentFiles.length ? <span className="admin-validation-linked-check">{attachmentFiles.map((file) => file.name).join(', ')}</span> : null}
              <label>{draft.is_critical_incident ? 'Work Description (optional)' : 'Work Description (minimum 50 letters) *'}
                <textarea
                  rows={3}
                  maxLength={10000}
                  required={!draft.is_critical_incident}
                  value={draft.work_description || ''}
                  onChange={(event) => setDraft({ ...draft, work_description: event.target.value })}
                  onBlur={(event) => setDraft({ ...draft, work_description: autoCorrectText(event.target.value) })}
                  placeholder="Describe the work performed..."
                  aria-invalid={!draft.is_critical_incident && letterCount(draft.work_description || '') < 50}
                />
                <small className={!draft.is_critical_incident && letterCount(draft.work_description || '') < 50 ? 'admin-validation-letter-count is-under-minimum' : 'admin-validation-letter-count'}>
                  {letterCount(draft.work_description || '')}{draft.is_critical_incident ? ' letters' : ' / 50 letters minimum'}
                </small>
              </label>
              <label>{draft.is_critical_incident ? 'Incident Details (minimum 50 letters) *' : 'Remarks *'}<span className="admin-validation-required"></span>
                <textarea required rows={4} maxLength={10000} value={draft.remarks} onChange={(event) => setDraft({ ...draft, remarks: event.target.value })} onBlur={(event) => setDraft({ ...draft, remarks: autoCorrectText(event.target.value) })} placeholder={draft.is_critical_incident ? 'Describe the impact and actions taken...' : 'Enter remarks; spelling and grammar are corrected automatically.'} aria-invalid={draft.is_critical_incident && letterCount(draft.remarks) < 50} />
                {draft.is_critical_incident ? <small className={letterCount(draft.remarks) < 50 ? 'admin-validation-letter-count is-under-minimum' : 'admin-validation-letter-count'}>
                  {letterCount(draft.remarks)} / 50 letters minimum
                </small> : null}
              </label>
              <label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as DailyTaskStatus })}><option value="not_started">Not Started</option><option value="in_progress">WIP</option><option value="blocked">Blocker</option><option value="closed">Completed</option></select></label>
              <label>Assigned Date<input required type="date" value={draft.task_date} onChange={(event) => setDraft({ ...draft, task_date: event.target.value })} /></label>
              {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
              <footer>
                <button type="button" className="cancel" onClick={() => { setDraft(null); setEditingTask(null); }}>Cancel</button>
                <button type="submit" disabled={saving || !users.length || !draft.assignee_ids.length || taskDetailLetters < 50}>{saving ? 'Saving...' : editingTask ? 'Save Task' : 'Assign Task'}</button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
      {progressTask ? (
        <div className="admin-validation-modal-backdrop admin-validation-logbook-backdrop" role="presentation">
          <section className="admin-validation-modal admin-validation-logbook" role="dialog" aria-modal="true" aria-labelledby="admin-task-progress-title">
            <header>
              <div>
                <p className="admin-validation-eyebrow">TASK PROGRESS</p>
                <h3 id="admin-task-progress-title"><DailyTaskInfoIcon />Progress</h3>
                <p>{progressTask.task}</p>
              </div>
              <button type="button" aria-label="Close task progress" onClick={() => setProgressTask(null)}>×</button>
            </header>
            <DailyTaskActivityTimeline
              entries={statusLogEntries}
              loading={statusLogLoading}
              error={statusLogError}
            />
            <footer><button type="button" className="cancel" onClick={() => setProgressTask(null)}>Close</button></footer>
          </section>
        </div>
      ) : null}
      {workLogTask ? (
        <div className="admin-validation-modal-backdrop admin-validation-logbook-backdrop" role="presentation">
          <section className="admin-validation-modal admin-validation-logbook" role="dialog" aria-modal="true" aria-labelledby="admin-task-logbook-title">
            <header>
              <div>
                <p className="admin-validation-eyebrow">DAILY WORK NOTES</p>
                <h3 id="admin-task-logbook-title">Logs</h3>
                <p>{workLogTask.task}</p>
              </div>
              <button type="button" aria-label="Close task logbook" onClick={() => setWorkLogTask(null)}>×</button>
            </header>
            <DailyTaskWorkLogbook
              entries={workLogEntries}
              loading={workLogLoading}
              error={workLogError}
              canAdd={false}
              onAdd={async () => undefined}
              onUpdate={async () => undefined}
              onOpenAttachment={(entryId, attachmentId, filename) =>
                void openWorkLogAttachment(workLogTask.id, entryId, attachmentId, filename)}
            />
            <footer><button type="button" className="cancel" onClick={() => setWorkLogTask(null)}>Close</button></footer>
          </section>
        </div>
      ) : null}
      {checklistView}
    </section>
  );
};

export default AdminValidation;
