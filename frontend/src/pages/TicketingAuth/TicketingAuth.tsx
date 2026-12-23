import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { getApiUrl } from '../../config';
import CommandReference from '../Validation/CommandReference';
import DailyTaskAllottedWorkCombobox from '../Validation/DailyTaskAllottedWorkCombobox';
import DailyTaskNotifications from '../Validation/DailyTaskNotifications';
import {
  DAILY_TASK_CHECKLIST_RESULTS,
  DAILY_TASK_ATTACHMENT_ACCEPT,
  DAILY_TASK_PRIORITY_LABELS,
  DAILY_TASK_STATUS_LABELS,
  TICKETING_TOKEN_KEY,
  userDailyTasksApi,
  type DailyTask,
  type DailyTaskChecklist,
  type DailyTaskChecklistItem,
  type DailyTaskDownload,
  type DailyTaskDraft,
  type DailyTaskPriority,
  type DailyTaskActivityEntry,
  type DailyTaskWorkLogEntry,
  type DailyTaskStatus,
} from '../Validation/dailyTasksApi';
import DailyTaskInfoIcon from '../Validation/DailyTaskInfoIcon';
import DailyTaskActivityTimeline from '../Validation/DailyTaskActivityTimeline';
import DailyTaskWorkLogbook from '../Validation/DailyTaskWorkLogbook';
import './TicketingAuth.css';

type TicketingIdentity = { id: number; display_name: string; email: string; role: 'engineer' | 'ticket_admin' };
type AuthMode = 'forgot' | 'reset';
type ChecklistAddForm = {
  sheetName: 'Master Checklist';
  testItem: string;
  description: string;
};
type WorkAllottedActionsMenu = { taskId: number; top: number; left: number };

const letterCount = (value: string) => value.match(/\p{L}/gu)?.length ?? 0;

const ticketingRequest = async <T,>(
  path: string,
  body?: object,
  token?: string,
  method?: 'GET' | 'POST' | 'PATCH'
): Promise<T> => {
  const response = await fetch(`${getApiUrl()}${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : 'The request could not be completed.');
  }
  return data as T;
};

const TicketingAuthPage: React.FC<{ mode: AuthMode }> = ({ mode }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const resetToken = new URLSearchParams(window.location.search).get('token') || '';

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');

    if (mode === 'reset' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      if (mode === 'forgot') {
        const result = await ticketingRequest<{ message: string }>(
          '/auth/users/forgot-password',
          { email: email.trim() }
        );
        setNotice(result.message);
      } else {
        await ticketingRequest('/auth/users/reset-password', { token: resetToken, password });
        setNotice('Password reset. You can now sign in with your new password.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The request could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'forgot' ? 'Reset your password' : 'Choose a new password';

  return (
    <main className="ticket-auth-shell">
      <aside className="ticket-auth-brand-panel">
        <Link className="ticket-auth-brand" to="/">
          <span className="ticket-auth-logo">TV</span>
          <span>Tyrone Validation</span>
        </Link>
        <div className="ticket-auth-brand-copy">
          <span className="ticket-auth-kicker">TICKETING</span>
          <h1>Support, in one place.</h1>
          <p>Sign in to access your ticketing account.</p>
        </div>
      </aside>

      <section className="ticket-auth-content">
        <div className="ticket-auth-form-wrap">
          <Link className="ticket-auth-back" to="/">← Back to site</Link>
          <p className="ticket-auth-kicker">TYRONE TICKETING</p>
          <h2>{title}</h2>

          {mode === 'reset' && !resetToken ? (
            <div className="ticket-auth-message error" role="alert">This reset link is missing or invalid. Request another link.</div>
          ) : null}
          {error ? <div className="ticket-auth-message error" role="alert">{error}</div> : null}
          {notice ? <div className="ticket-auth-message success" role="status">{notice}</div> : null}

          {!(mode === 'reset' && !resetToken) && !(mode === 'reset' && notice) ? (
            <form className="ticket-auth-form" onSubmit={handleSubmit}>
              {mode === 'forgot' ? (
                <label>
                  Email address
                  <input
                    autoComplete="email"
                    autoFocus
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
              ) : null}
              {mode !== 'forgot' ? (
                <label>
                  New password
                  <input
                    autoComplete="new-password"
                    type="password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </label>
              ) : null}
              {mode === 'reset' ? (
                <label>
                  Confirm new password
                  <input
                    autoComplete="new-password"
                    type="password"
                    minLength={8}
                    maxLength={128}
                    required
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>
              ) : null}
              <button className="ticket-auth-submit" type="submit" disabled={busy}>
                {busy ? 'Please wait...' : mode === 'forgot' ? 'Send reset link' : 'Reset password'}
              </button>
            </form>
          ) : null}

          <div className="ticket-auth-links">
            {!(mode === 'reset' && notice) ? <Link to="/login">Return to sign in</Link> : null}
            {mode === 'reset' && notice ? <Link className="ticket-auth-primary-link" to="/login">Go to sign in</Link> : null}
          </div>
        </div>
      </section>
    </main>
  );
};

export const TicketingForgotPasswordPage: React.FC = () => <TicketingAuthPage mode="forgot" />;
export const TicketingResetPasswordPage: React.FC = () => <TicketingAuthPage mode="reset" />;

export const TicketingPortalPage: React.FC = () => {
  const navigate = useNavigate();
  const [identity, setIdentity] = useState<TicketingIdentity | null>(null);
  const [activeSection, setActiveSection] = useState<'tasks' | 'allotted' | 'critical' | 'commands' | 'settings'>('tasks');
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 768);
  const [profileForm, setProfileForm] = useState({ displayName: '', email: '', currentPassword: '', newPassword: '', confirmPassword: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [selectedAllottedTaskId, setSelectedAllottedTaskId] = useState<number | null>(null);
  const [workAllottedActionsMenu, setWorkAllottedActionsMenu] = useState<WorkAllottedActionsMenu | null>(null);
  const workAllottedActionsMenuRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DailyTaskStatus>('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [escalatedOnly, setEscalatedOnly] = useState(false);
  const [assigneeFilterOpen, setAssigneeFilterOpen] = useState(false);
  const assigneeFilterRef = useRef<HTMLDivElement>(null);
  const [escalationTask, setEscalationTask] = useState<DailyTask | null>(null);
  const [escalationUsers, setEscalationUsers] = useState<Array<{ id: number; display_name: string; email: string }>>([]);
  const [escalationAssigneeIds, setEscalationAssigneeIds] = useState<number[]>([]);
  const [escalationSearch, setEscalationSearch] = useState('');
  const [escalationPickerOpen, setEscalationPickerOpen] = useState(false);
  const escalationPickerRef = useRef<HTMLDivElement>(null);
  const [escalationLoading, setEscalationLoading] = useState(false);
  const [escalationSaving, setEscalationSaving] = useState(false);
  const [escalationError, setEscalationError] = useState('');
  const [tasksLoading, setTasksLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null);
  const [draft, setDraft] = useState<DailyTaskDraft | null>(null);
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [checklist, setChecklist] = useState<DailyTaskChecklist | null>(null);
  const [selectedSheet, setSelectedSheet] = useState('');
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [checklistSavingId, setChecklistSavingId] = useState<number | null>(null);
  const [checklistSavedId, setChecklistSavedId] = useState<number | null>(null);
  const [checklistDocumentUploadingId, setChecklistDocumentUploadingId] = useState<number | null>(null);
  const [checklistDocumentDeletingId, setChecklistDocumentDeletingId] = useState<number | null>(null);
  const [checklistError, setChecklistError] = useState('');
  const [checklistAddForm, setChecklistAddForm] = useState<ChecklistAddForm | null>(null);
  const [savingChecklistAdd, setSavingChecklistAdd] = useState(false);
  const [progressTask, setProgressTask] = useState<DailyTask | null>(null);
  const [statusLogEntries, setStatusLogEntries] = useState<DailyTaskActivityEntry[]>([]);
  const [statusLogLoading, setStatusLogLoading] = useState(false);
  const [statusLogError, setStatusLogError] = useState('');
  const [workLogTask, setWorkLogTask] = useState<DailyTask | null>(null);
  const [workLogEntries, setWorkLogEntries] = useState<DailyTaskWorkLogEntry[]>([]);
  const [workLogLoading, setWorkLogLoading] = useState(false);
  const [workLogError, setWorkLogError] = useState('');

  const loadTasks = useCallback(async () => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }
    setTasksLoading(true);
    try {
      const result = await userDailyTasksApi.list(token);
      setTasks(result.tasks);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load daily tasks.');
    } finally {
      setTasksLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }

    ticketingRequest<TicketingIdentity>('/auth/users/me', undefined, token)
      .then((currentIdentity) => {
        setIdentity(currentIdentity);
        setProfileForm({
          displayName: currentIdentity.display_name,
          email: currentIdentity.email,
          currentPassword: '',
          newPassword: '',
          confirmPassword: '',
        });
      })
      .catch(() => {
        window.localStorage.removeItem(TICKETING_TOKEN_KEY);
        navigate('/login', { replace: true });
      })
      .finally(() => setLoading(false));
  }, [navigate]);

  useEffect(() => {
    if (!identity) return;
    void loadTasks();
  }, [identity, loadTasks]);

  useEffect(() => {
    if (!assigneeFilterOpen) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!assigneeFilterRef.current?.contains(event.target as Node)) setAssigneeFilterOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAssigneeFilterOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [assigneeFilterOpen]);

  useEffect(() => {
    if (!workAllottedActionsMenu) return;
    const closeMenu = () => setWorkAllottedActionsMenu(null);
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node;
      const trigger = target instanceof Element
        ? target.closest<HTMLElement>('[data-work-allotted-actions-trigger]')
        : null;
      if (
        workAllottedActionsMenuRef.current?.contains(target)
        || trigger?.dataset.workAllottedActionsTrigger === String(workAllottedActionsMenu.taskId)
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
  }, [workAllottedActionsMenu]);

  useLayoutEffect(() => {
    if (!workAllottedActionsMenu || !workAllottedActionsMenuRef.current) return;
    const trigger = document.querySelector<HTMLElement>(
      `[data-work-allotted-actions-trigger="${workAllottedActionsMenu.taskId}"]`
    );
    if (!trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = workAllottedActionsMenuRef.current.getBoundingClientRect();
    const gap = 4;
    const fitsBelow = triggerRect.bottom + menuRect.height + gap <= window.innerHeight - 8;
    const top = fitsBelow
      ? triggerRect.bottom + gap
      : Math.max(8, triggerRect.top - menuRect.height - gap);
    const left = Math.max(8, Math.min(
      triggerRect.right - menuRect.width,
      window.innerWidth - menuRect.width - 8
    ));
    if (top !== workAllottedActionsMenu.top || left !== workAllottedActionsMenu.left) {
      setWorkAllottedActionsMenu({ ...workAllottedActionsMenu, top, left });
    }
  }, [workAllottedActionsMenu]);

  useEffect(() => {
    if (!escalationPickerOpen) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!escalationPickerRef.current?.contains(event.target as Node)) setEscalationPickerOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setEscalationPickerOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [escalationPickerOpen]);

  const handleLogout = () => {
    window.localStorage.removeItem(TICKETING_TOKEN_KEY);
    navigate('/login', { replace: true });
  };

  const selectSection = (section: 'tasks' | 'allotted' | 'critical' | 'commands' | 'settings') => {
    setActiveSection(section);
    setWorkAllottedActionsMenu(null);
    setSearch('');
    setStatusFilter('all');
    setAssigneeFilter('all');
    setEscalatedOnly(false);
    if (window.matchMedia('(max-width: 768px)').matches) setSidebarOpen(false);
  };

  const toggleWorkAllottedActionsMenu = (taskId: number, button: HTMLButtonElement) => {
    if (workAllottedActionsMenu?.taskId === taskId) {
      setWorkAllottedActionsMenu(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    const menuWidth = 160;
    setWorkAllottedActionsMenu({
      taskId,
      top: rect.bottom + 4,
      left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
    });
  };

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    setProfileError('');
    setProfileNotice('');
    if (profileForm.newPassword !== profileForm.confirmPassword) {
      setProfileError('New passwords do not match.');
      return;
    }

    setProfileSaving(true);
    try {
      const updated = await ticketingRequest<TicketingIdentity>(
        '/auth/users/me',
        {
          display_name: profileForm.displayName.trim(),
          email: profileForm.email.trim(),
          ...(profileForm.newPassword ? {
            current_password: profileForm.currentPassword,
            new_password: profileForm.newPassword,
          } : {}),
        },
        token,
        'PATCH'
      );
      setIdentity(updated);
      setProfileForm({
        displayName: updated.display_name,
        email: updated.email,
        currentPassword: '',
        newPassword: '',
        confirmPassword: '',
      });
      setProfileNotice('Your profile has been updated.');
    } catch (cause) {
      setProfileError(cause instanceof Error ? cause.message : 'Unable to update your profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const today = () => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  const openTaskForm = (task?: DailyTask, isCriticalIncident = false) => {
    setEditingTask(task || null);
    setSelectedAllottedTaskId(task?.is_allotted ? task.id : null);
    setDraft(task ? {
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
    } : {
      task: '',
      sr_id: '',
      validation_check_id: null,
      client_details: '',
      mail_subject: '',
      work_description: '',
      remarks: '',
      status: 'in_progress',
      priority: isCriticalIncident ? 'urgent' : 'medium',
      is_critical_incident: isCriticalIncident,
      task_date: today(),
    });
    setAttachmentFiles([]);
    setError('');
    setNotice('');
  };

  const selectAllottedTask = (taskId: number | null, srId: string) => {
    const hadSelectedTask = selectedAllottedTaskId !== null;
    const allottedTask = taskId === null
      ? undefined
      : availableAllottedTasks.find((task) => task.id === taskId);
    setSelectedAllottedTaskId(allottedTask?.id ?? null);
    setDraft((current) => {
      if (!current) return current;
      if (!allottedTask) {
        return {
          ...current,
          ...(hadSelectedTask ? {
            task: '',
            client_details: '',
            mail_subject: '',
            work_description: '',
            remarks: '',
          } : {}),
          sr_id: srId,
          validation_check_id: null,
        };
      }
      const mailSubject = allottedTask.mail_subject || allottedTask.client_details || '';
      return {
        ...current,
        task: allottedTask.task,
        sr_id: allottedTask.sr_id || allottedTask.validation_check?.validation_id || '',
        validation_check_id: allottedTask.validation_check_id,
        client_details: mailSubject,
        mail_subject: mailSubject,
        work_description: allottedTask.work_description || '',
        remarks: allottedTask.remarks,
        priority: allottedTask.priority,
        status: allottedTask.status,
        task_date: allottedTask.task_date,
      };
    });
  };

  const saveTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !draft) return;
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
      const requestDraft = {
        ...draft,
        mail_subject: draft.mail_subject || draft.client_details,
        client_details: draft.mail_subject || draft.client_details,
        work_description: draft.work_description?.trim() || null,
      };
      const saved = editingTask
        ? await userDailyTasksApi.update(token, editingTask.id, requestDraft)
        : await userDailyTasksApi.create(token, requestDraft);
      let updated = saved;
      const uploaded: DailyTask['attachments'] = [];
      try {
        for (const file of attachmentFiles) {
          uploaded.push(await userDailyTasksApi.uploadAttachment(token, saved.id, file));
        }
        updated = { ...saved, attachments: [...saved.attachments, ...uploaded] };
      } catch (cause) {
        setTasks((current) => editingTask
          ? current.map((task) => task.id === saved.id ? { ...saved, attachments: [...saved.attachments, ...uploaded] } : task)
          : [{ ...saved, attachments: [...saved.attachments, ...uploaded] }, ...current]);
        setEditingTask(null);
        setDraft(null);
        setAttachmentFiles([]);
        setError(`Task saved, but an attachment could not be uploaded: ${cause instanceof Error ? cause.message : 'Upload failed.'}`);
        return;
      }
      setTasks((current) => editingTask
        ? current.map((task) => task.id === updated.id ? updated : task)
        : [updated, ...current]);
      setEditingTask(null);
      setDraft(null);
      setAttachmentFiles([]);
      setNotice(editingTask
        ? 'Daily task updated.'
        : draft.is_critical_incident ? 'Critical incident submitted.' : 'Daily task added.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save daily task.');
    } finally {
      setSaving(false);
    }
  };

  const changeTaskStatus = async (task: DailyTask, status: DailyTaskStatus) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    try {
      const updated = await userDailyTasksApi.update(token, task.id, { status });
      setTasks((current) => current.map((entry) => entry.id === updated.id ? updated : entry));
      setNotice(`Task status updated to ${DAILY_TASK_STATUS_LABELS[status]}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update task status.');
    }
  };

  const openTaskProgress = async (task: DailyTask) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    setProgressTask(task);
    setStatusLogEntries([]);
    setStatusLogError('');
    setStatusLogLoading(true);
    try {
      const result = await userDailyTasksApi.logbook(token, task.id);
      setStatusLogEntries(result.entries);
    } catch (cause) {
      setStatusLogError(cause instanceof Error ? cause.message : 'Unable to load task activity.');
    } finally {
      setStatusLogLoading(false);
    }
  };

  const openTaskWorkLogbook = async (task: DailyTask) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    setWorkLogTask(task);
    setWorkLogEntries([]);
    setWorkLogError('');
    setWorkLogLoading(true);
    try {
      const result = await userDailyTasksApi.workLogbook(token, task.id);
      setWorkLogEntries(result.entries);
    } catch (cause) {
      setWorkLogError(cause instanceof Error ? cause.message : 'Unable to load the task logbook.');
    } finally {
      setWorkLogLoading(false);
    }
  };

  const addTaskWorkLog = async (workDate: string, note: string, files: File[]) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) {
      navigate('/login', { replace: true });
      throw new Error('Your session expired. Sign in again to add a work log.');
    }
    if (!workLogTask) return;
    const entry = await userDailyTasksApi.addWorkLog(token, workLogTask.id, workDate, note, files);
    setWorkLogEntries((current) =>
      [entry, ...current].sort((a, b) =>
        b.work_date.localeCompare(a.work_date) || b.created_at.localeCompare(a.created_at)
      )
    );
  };

  const updateTaskWorkLog = async (
    entryId: number,
    workDate: string,
    note: string,
    files: File[],
    removeAttachmentIds: number[]
  ) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) {
      navigate('/login', { replace: true });
      throw new Error('Your session expired. Sign in again to update a work log.');
    }
    if (!workLogTask) throw new Error('The task logbook is no longer open.');
    const updated = await userDailyTasksApi.updateWorkLog(
      token,
      workLogTask.id,
      entryId,
      workDate,
      note,
      files,
      removeAttachmentIds
    );
    setWorkLogEntries((current) =>
      current.map((entry) => entry.id === updated.id ? updated : entry).sort((a, b) =>
        b.work_date.localeCompare(a.work_date) || b.created_at.localeCompare(a.created_at)
      )
    );
    setNotice('Work log updated.');
  };

  const openWorkLogAttachment = async (taskId: number, entryId: number, attachmentId: number, filename: string) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }
    try {
      const file = await userDailyTasksApi.openWorkLogAttachment(token, taskId, entryId, attachmentId);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setWorkLogError(cause instanceof Error ? cause.message : 'Unable to download the logbook attachment.');
    }
  };

  const openEscalationForm = async (task: DailyTask) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    setEscalationTask(task);
    setEscalationAssigneeIds([]);
    setEscalationSearch('');
    setEscalationPickerOpen(false);
    setEscalationError('');
    setEscalationLoading(true);
    try {
      const result = await userDailyTasksApi.assignees(token);
      setEscalationUsers(result.users);
    } catch (cause) {
      setEscalationError(cause instanceof Error ? cause.message : 'Unable to load engineers for escalation.');
    } finally {
      setEscalationLoading(false);
    }
  };

  const saveEscalation = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    if (!escalationTask || !escalationAssigneeIds.length) {
      setEscalationError('Select one or more engineers to assign this task to.');
      return;
    }
    setEscalationSaving(true);
    setEscalationError('');
    try {
      const updated = await userDailyTasksApi.escalate(
        token,
        escalationTask.id,
        escalationAssigneeIds
      );
      setTasks((current) => current.map((task) => task.id === updated.id ? updated : task));
      const assignedNames = updated.assigned_users
        .filter((user) => escalationAssigneeIds.includes(user.id))
        .map((user) => user.display_name);
      setNotice(`Task assigned to ${assignedNames.join(', ') || 'the selected engineers'}. Your write access is unchanged.`);
      setEscalationTask(null);
      setEscalationPickerOpen(false);
    } catch (cause) {
      setEscalationError(cause instanceof Error ? cause.message : 'Unable to escalate the task.');
    } finally {
      setEscalationSaving(false);
    }
  };

  const openTaskAttachment = async (taskId: number, attachmentId: number, filename: string) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    try {
      const file = await userDailyTasksApi.openAttachment(token, taskId, attachmentId);
      const url = window.URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to download the attachment.');
    }
  };

  const deleteTaskAttachment = async (task: DailyTask, attachmentId: number) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    try {
      await userDailyTasksApi.deleteAttachment(token, task.id, attachmentId);
      setTasks((current) => current.map((entry) => entry.id === task.id
        ? { ...entry, attachments: entry.attachments.filter((attachment) => attachment.id !== attachmentId) }
        : entry));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to remove the attachment.');
    }
  };

  const openChecklist = async (task: DailyTask) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    setChecklist(null);
    setChecklistSavedId(null);
    setChecklistError('');
    setChecklistLoading(true);
    try {
      const result = await userDailyTasksApi.checklist(token, task.id);
      setChecklist(result);
      setSelectedSheet('Master Checklist');
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to open the checklist.');
    } finally {
      setChecklistLoading(false);
    }
  };

  const editChecklistItem = (itemId: number, updates: Partial<DailyTaskChecklistItem>) => {
    setChecklistSavedId((current) => current === itemId ? null : current);
    setChecklist((current) => current ? {
      ...current,
      items: current.items.map((item) => item.id === itemId ? { ...item, ...updates } : item),
    } : current);
  };

  const saveChecklistItem = async (item: DailyTaskChecklistItem) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist) return navigate('/login', { replace: true });
    setChecklistSavingId(item.id);
    setChecklistSavedId(null);
    setChecklistError('');
    try {
      const saved = await userDailyTasksApi.updateChecklistItem(token, checklist.task.id, item.id, {
        result: item.result,
        remarks: item.remarks,
      });
      setChecklist((current) => current ? {
        ...current,
        task: { ...current.task, status: saved.task.status },
        items: current.items.map((entry) => entry.id === saved.item.id ? saved.item : entry),
      } : current);
      setTasks((current) => current.map((entry) => entry.id === saved.task.id ? saved.task : entry));
      setChecklistSavedId(item.id);
      window.setTimeout(() => {
        setChecklistSavedId((current) => current === item.id ? null : current);
      }, 2500);
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to save checklist progress.');
    } finally {
      setChecklistSavingId(null);
    }
  };

  const uploadChecklistDocuments = async (item: DailyTaskChecklistItem, files: File[]) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist) return navigate('/login', { replace: true });
    setChecklistDocumentUploadingId(item.id);
    setChecklistError('');
    try {
      for (const file of files) {
        const document = await userDailyTasksApi.uploadChecklistDocument(
          token, checklist.task.id, item.id, file
        );
        setChecklist((current) => current ? {
          ...current,
          items: current.items.map((entry) => entry.id === item.id
            ? { ...entry, documents: [...entry.documents, document] }
            : entry),
        } : current);
      }
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to attach the document.');
    } finally {
      setChecklistDocumentUploadingId(null);
    }
  };

  const openChecklistDocument = async (item: DailyTaskChecklistItem, documentId: number) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist) return navigate('/login', { replace: true });
    const documentWindow = window.open('', '_blank');
    if (!documentWindow) {
      setChecklistError('Allow pop-ups to open checklist documents.');
      return;
    }
    documentWindow.opener = null;
    setChecklistError('');
    try {
      const file = await userDailyTasksApi.openChecklistDocument(
        token, checklist.task.id, item.id, documentId
      );
      const url = URL.createObjectURL(file);
      documentWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      documentWindow.close();
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to open the document.');
    }
  };

  const downloadTaskFile = async (download: DailyTaskDownload) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist) return navigate('/login', { replace: true });
    setChecklistError('');
    try {
      const file = await userDailyTasksApi.openTaskDownload(token, checklist.task.id, download.id);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = download.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to download the file.');
    }
  };

  const deleteChecklistDocument = async (item: DailyTaskChecklistItem, documentId: number) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist) return navigate('/login', { replace: true });
    setChecklistDocumentDeletingId(documentId);
    setChecklistError('');
    try {
      await userDailyTasksApi.deleteChecklistDocument(
        token, checklist.task.id, item.id, documentId
      );
      setChecklist((current) => current ? {
        ...current,
        items: current.items.map((entry) => entry.id === item.id
          ? { ...entry, documents: entry.documents.filter((document) => document.id !== documentId) }
          : entry),
      } : current);
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to remove the document.');
    } finally {
      setChecklistDocumentDeletingId(null);
    }
  };

  const openAddChecklistItem = () => {
    setChecklistError('');
    setChecklistAddForm({ sheetName: 'Master Checklist', testItem: '', description: '' });
  };

  const saveChecklistAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist || !checklistAddForm) return navigate('/login', { replace: true });
    setSavingChecklistAdd(true);
    setChecklistError('');
    try {
      const added = await userDailyTasksApi.addChecklistItem(token, checklist.task.id, {
        sheet_name: checklistAddForm.sheetName,
        category: '',
        subcategory: '',
        test_item: checklistAddForm.testItem.trim(),
        description: checklistAddForm.description.trim(),
      });
      setChecklist((current) => current ? { ...current, items: [...current.items, added.item] } : current);
      setChecklistAddForm(null);
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to update the checklist.');
    } finally {
      setSavingChecklistAdd(false);
    }
  };

  const matchesTaskFilters = (task: DailyTask) => {
    const query = search.trim().toLowerCase();
    const statusMatches = statusFilter === 'all' || task.status === statusFilter;
    const escalationMatches = !escalatedOnly || task.is_escalated;
    const assigneeMatches = assigneeFilter === 'all'
      || (assigneeFilter === 'mine'
        ? task.assigned_users.some((assignee) => assignee.id === identity?.id)
        : task.assigned_users.some((assignee) => assignee.id === Number(assigneeFilter)));
    const searchMatches = !query || [
      task.task, task.sr_id || '', String(task.validation_check_id || ''),
      task.validation_check?.test_item || '', task.validation_check?.description || '',
      task.client_details || '', task.remarks, task.user_name,
    ].some((value) => value.toLowerCase().includes(query));
    return statusMatches && escalationMatches && assigneeMatches && searchMatches;
  };
  const assigneeOptions = useMemo(() => {
    const users = new Map<number, { id: number; display_name: string; email: string }>();
    tasks.forEach((task) => task.assigned_users.forEach((assignee) => {
      if (assignee.id !== identity?.id) users.set(assignee.id, assignee);
    }));
    return Array.from(users.values()).sort((left, right) => left.display_name.localeCompare(right.display_name));
  }, [tasks, identity?.id]);
  const renderAssigneeFilter = () => {
    const options = [
      { value: 'all', label: 'All Assignees' },
      { value: 'mine', label: 'Assigned to Me' },
      ...assigneeOptions.map((assignee) => ({ value: String(assignee.id), label: assignee.display_name })),
    ];
    const activeOption = options.find((option) => option.value === assigneeFilter);
    return (
      <div className="daily-task-assignee-filter" ref={assigneeFilterRef}>
        <button
          type="button"
          className={`daily-task-assignee-filter-trigger ${assigneeFilter !== 'all' ? 'has-filter' : ''}`}
          aria-label={`Filter by assignee${activeOption && assigneeFilter !== 'all' ? `: ${activeOption.label}` : ''}`}
          aria-haspopup="menu"
          aria-expanded={assigneeFilterOpen}
          title="Filter by assignee"
          onClick={() => setAssigneeFilterOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
        </button>
        {assigneeFilterOpen ? (
          <div className="daily-task-assignee-filter-menu" role="menu" aria-label="Filter tasks by assignee">
            {options.map((option) => <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={assigneeFilter === option.value}
              onClick={() => {
                setAssigneeFilter(option.value);
                setAssigneeFilterOpen(false);
              }}
            >
              <span>{option.label}</span>
              {assigneeFilter === option.value ? <span aria-hidden="true">✓</span> : null}
            </button>)}
          </div>
        ) : null}
      </div>
    );
  };
  const dailyTasks = tasks.filter((task) => !task.is_allotted);
  const allottedTasks = tasks.filter((task) => task.is_allotted);
  const availableAllottedTasks = allottedTasks.filter((task) => task.can_edit && !task.is_critical_incident);
  const criticalTasks = tasks.filter((task) => task.is_critical_incident);
  const visibleTasks = dailyTasks.filter(matchesTaskFilters);
  const visibleAllottedTasks = allottedTasks.filter(matchesTaskFilters);
  const visibleCriticalTasks = criticalTasks.filter(matchesTaskFilters);
  const dashboardTasks = activeSection === 'critical' ? criticalTasks : dailyTasks;
  const visibleDashboardTasks = activeSection === 'critical' ? visibleCriticalTasks : visibleTasks;
  const workDescriptionLetters = letterCount(draft?.work_description || '');
  const remarksLetters = letterCount(draft?.remarks || '');
  const availableEscalationUsers = escalationTask
    ? escalationUsers.filter((user) => !escalationTask.assigned_users.some((assigned) => assigned.id === user.id))
    : [];
  const matchingEscalationUsers = availableEscalationUsers.filter((user) => {
    const query = escalationSearch.trim().toLowerCase();
    return !query || `${user.display_name} ${user.email}`.toLowerCase().includes(query);
  });
  const inProgressCount = visibleDashboardTasks.filter((task) => task.status === 'in_progress').length;
  const blockedCount = visibleDashboardTasks.filter((task) => task.status === 'blocked').length;
  const closedCount = visibleDashboardTasks.filter((task) => task.status === 'closed').length;
  const applySummaryFilter = (status: 'all' | DailyTaskStatus, escalated = false) => {
    setStatusFilter(status);
    setEscalatedOnly(escalated);
    const targetId = activeSection === 'allotted' ? 'work-allotted-task-list' : 'daily-task-list';
    document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const sheetNames = checklist?.sheets ?? ['Master Checklist', 'Downloads'];
  const visibleChecklistItems = checklist?.items.filter((item) => item.sheet_name === selectedSheet) || [];

  if (loading || !identity) {
    return <main className="ticket-portal-loading">Checking your ticketing account...</main>;
  }

  return (
    <main className={`ticket-portal-shell ${activeSection === 'commands' ? 'ticket-portal-shell--commands' : ''}`}>
      <header className="ticket-portal-header">
        <button
          type="button"
          className="ticket-portal-sidebar-toggle"
          aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={sidebarOpen}
          aria-controls="ticket-user-navigation"
          onClick={() => setSidebarOpen((open) => !open)}
        >
          <span></span><span></span><span></span>
        </button>
        <Link className="ticket-auth-brand" to="/">
          <span className="ticket-auth-logo">TV</span>
          <span>Tyrone Daily Tasks</span>
        </Link>
        <DailyTaskNotifications
          audience="user"
          token={window.localStorage.getItem(TICKETING_TOKEN_KEY)}
          viewerKey={String(identity.id)}
          onSelectTask={(task) => {
            selectSection(task.is_critical_incident ? 'critical' : task.is_allotted ? 'allotted' : 'tasks');
            setSearch(task.task);
          }}
        />
        <details className="ticket-portal-profile">
          <summary className="ticket-portal-profile-trigger" aria-label="Open user profile">
            <span className="ticket-portal-profile-avatar">{identity.display_name.trim().slice(0, 1).toUpperCase() || 'U'}</span>
            <span>{identity.display_name}</span>
            <span className="ticket-portal-profile-chevron" aria-hidden="true"></span>
          </summary>
          <div className="ticket-portal-profile-panel">
            <p className="ticket-portal-profile-eyebrow">PROFILE</p>
            <strong>{identity.display_name}</strong>
            <dl>
              <div><dt>Email</dt><dd>{identity.email}</dd></div>
              <div><dt>Role</dt><dd>{identity.role === 'ticket_admin' ? 'Ticket admin' : 'Engineer'}</dd></div>
            </dl>
            <button type="button" onClick={handleLogout}>Log out</button>
          </div>
        </details>
      </header>
      <div className="ticket-portal-layout">
        <aside className={`ticket-portal-sidebar ${sidebarOpen ? 'is-open' : 'is-closed'}`} id="ticket-user-navigation" aria-hidden={!sidebarOpen}>
          <p>WORKSPACE</p>
          <nav aria-label="User navigation">
            <button type="button" tabIndex={sidebarOpen ? 0 : -1} className={activeSection === 'tasks' ? 'active' : ''} aria-current={activeSection === 'tasks' ? 'page' : undefined} onClick={() => selectSection('tasks')}>
              <span aria-hidden="true">▤</span> My Daily Tasks
            </button>
            <button type="button" tabIndex={sidebarOpen ? 0 : -1} className={activeSection === 'allotted' ? 'active' : ''} aria-current={activeSection === 'allotted' ? 'page' : undefined} onClick={() => selectSection('allotted')}>
              <span aria-hidden="true">◷</span> Work Allotted
            </button>
            <button type="button" tabIndex={sidebarOpen ? 0 : -1} className={activeSection === 'critical' ? 'active' : ''} aria-current={activeSection === 'critical' ? 'page' : undefined} onClick={() => selectSection('critical')}>
              <span aria-hidden="true">!</span> Critical Incidents
            </button>
            <button type="button" tabIndex={sidebarOpen ? 0 : -1} className={activeSection === 'commands' ? 'active' : ''} aria-current={activeSection === 'commands' ? 'page' : undefined} onClick={() => selectSection('commands')}>
              <span aria-hidden="true">⌘</span> Command Reference
            </button>
            <button type="button" tabIndex={sidebarOpen ? 0 : -1} className={activeSection === 'settings' ? 'active' : ''} aria-current={activeSection === 'settings' ? 'page' : undefined} onClick={() => selectSection('settings')}>
              <span aria-hidden="true">⚙</span> Settings
            </button>
          </nav>
          <div className="ticket-portal-sidebar-account">
            <span className="ticket-portal-profile-avatar">{identity.display_name.trim().slice(0, 1).toUpperCase() || 'U'}</span>
            <span><strong>{identity.display_name}</strong><small>{identity.role === 'ticket_admin' ? 'Ticket admin' : 'Engineer'}</small></span>
          </div>
        </aside>
        <section className="ticket-portal-content">
          {activeSection === 'allotted' ? (
            <section className="work-allotted-panel" aria-labelledby="work-allotted-title">
              <p className="ticket-auth-kicker">ENGINEER WORKSPACE</p>
              <h1 id="work-allotted-title">Work Allotted</h1>
              <p className="ticket-portal-email">Tasks assigned to you by your administrator.</p>
              {error ? <div className="ticket-auth-message error" role="alert">{error}</div> : null}
              {notice ? <div className="ticket-auth-message success" role="status">{notice}</div> : null}
              <div className="daily-tasks-summary work-allotted-summary" aria-label="Filtered work allotted totals">
                <button type="button" className={statusFilter === 'all' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'all' && !escalatedOnly} aria-controls="work-allotted-task-list" onClick={() => applySummaryFilter('all')}>
                  <strong>{visibleAllottedTasks.length}</strong><span>All work assigned</span>
                </button>
                <button type="button" className={statusFilter === 'not_started' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'not_started' && !escalatedOnly} aria-controls="work-allotted-task-list" onClick={() => applySummaryFilter('not_started')}>
                  <strong>{visibleAllottedTasks.filter((task) => task.status === 'not_started').length}</strong><span>Not started</span>
                </button>
                <button type="button" className={statusFilter === 'in_progress' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'in_progress' && !escalatedOnly} aria-controls="work-allotted-task-list" onClick={() => applySummaryFilter('in_progress')}>
                  <strong>{visibleAllottedTasks.filter((task) => task.status === 'in_progress').length}</strong><span>WIP</span>
                </button>
                <button type="button" className={statusFilter === 'closed' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'closed' && !escalatedOnly} aria-controls="work-allotted-task-list" onClick={() => applySummaryFilter('closed')}>
                  <strong>{visibleAllottedTasks.filter((task) => task.status === 'closed').length}</strong><span>Closed</span>
                </button>
                <button type="button" className={escalatedOnly ? 'active' : ''} aria-pressed={escalatedOnly} aria-controls="work-allotted-task-list" onClick={() => applySummaryFilter('all', true)}>
                  <strong>{visibleAllottedTasks.filter((task) => task.is_escalated).length}</strong><span>Escalated</span>
                </button>
              </div>
              <div className="daily-tasks-controls">
                <input type="search" aria-label="Search work allotted" placeholder="Search by Validation ID, task, client, or remarks..." value={search} onChange={(event) => setSearch(event.target.value)} />
                <select aria-label="Filter allotted work by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as 'all' | DailyTaskStatus); setEscalatedOnly(false); }}>
                  <option value="all">All Status</option><option value="not_started">Not Started</option><option value="in_progress">WIP</option><option value="blocked">Blocker</option><option value="closed">Completed</option>
                </select>
                {renderAssigneeFilter()}
              </div>
              <div className="work-allotted-table-wrap" id="work-allotted-task-list">
                <table className="work-allotted-table">
                  <thead><tr>
                    <th scope="col">SR-ID / Validation ID</th><th scope="col">Task Name</th><th scope="col">Mail Subject</th><th scope="col">Work Description</th>
                      <th scope="col">Priority</th><th scope="col">Critical Incident</th><th scope="col">Escalation</th><th scope="col">Status</th><th scope="col">Remarks</th><th scope="col">Assigned Date</th><th scope="col">Actions</th>
                  </tr></thead>
                  <tbody>
                    {tasksLoading ? <tr><td colSpan={11} className="work-allotted-empty">Loading assigned work...</td></tr>
                      : visibleAllottedTasks.length ? visibleAllottedTasks.map((task) => (
                        <tr key={task.id}>
                          <td>{task.sr_id || task.validation_check?.validation_id || '—'}</td>
                          <td>{task.task}</td>
                          <td>
                            <span className="work-allotted-task-preview" title={task.mail_subject || task.client_details || undefined}>{task.mail_subject || task.client_details || '—'}</span>
                            {task.attachments.map((attachment) => <button
                              key={attachment.id}
                              type="button"
                              className="daily-task-attachment-link"
                              title={attachment.filename}
                              onClick={() => void openTaskAttachment(task.id, attachment.id, attachment.filename)}
                            >{attachment.filename}</button>)}
                          </td>
                          <td><span className="work-allotted-task-preview" title={task.work_description || undefined}>{task.work_description || '—'}</span></td>
                          <td><span className={`daily-task-priority ${task.priority}`}>{DAILY_TASK_PRIORITY_LABELS[task.priority]}</span></td>
                          <td>{task.is_critical_incident ? <span className="daily-task-critical-badge">Critical</span> : '—'}</td>
                          <td>{task.is_escalated ? <span className="daily-task-escalation-badge">Escalated</span> : '—'}</td>
                          <td>
                            {task.can_edit ? <select
                              className={`daily-task-status ${task.status}`}
                              aria-label={`Status for ${task.task}`}
                              value={task.status}
                              onChange={(event) => void changeTaskStatus(task, event.target.value as DailyTaskStatus)}
                            >
                              <option value="closed">Completed</option>
                              <option value="in_progress">WIP</option>
                              <option value="blocked">Blocker</option>
                              <option value="not_started">Not Started</option>
                            </select> : <span className={`daily-task-status ${task.status}`}>{DAILY_TASK_STATUS_LABELS[task.status]}</span>}
                          </td>
                          <td><span className="work-allotted-task-preview" title={task.remarks || undefined}>{task.remarks || '—'}</span></td>
                          <td>{new Date(`${task.task_date}T00:00:00`).toLocaleDateString()}</td>
                          <td><div className="work-allotted-actions">
                            <button
                              type="button"
                              className="work-allotted-actions-trigger"
                              aria-label={`Actions for ${task.task}`}
                              aria-haspopup="menu"
                              aria-expanded={workAllottedActionsMenu?.taskId === task.id}
                              aria-controls={`work-allotted-actions-${task.id}`}
                              data-work-allotted-actions-trigger={task.id}
                              title="Actions"
                              onClick={(event) => toggleWorkAllottedActionsMenu(task.id, event.currentTarget)}
                            >⋮</button>
                          </div></td>
                        </tr>
                      )) : <tr><td colSpan={11} className="work-allotted-empty">
                        {allottedTasks.length ? 'No assigned work matches your filters.' : 'No work has been allotted to you yet.'}
                      </td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          ) : activeSection === 'tasks' || activeSection === 'critical' ? (
            <>
        {/* <p className="ticket-auth-kicker">{activeSection === 'critical' ? 'INCIDENT MANAGEMENT' : 'TICKETING ACCOUNT'}</p> */}
        {/* <h1>{activeSection === 'critical' ? 'Critical Incidents' : 'My Daily Tasks'}</h1> */}
        {/* <p className="ticket-portal-email">{activeSection === 'critical' ? 'Report and track critical issues.' : `Signed in as ${identity.email}`}</p> */}
        <section className="daily-tasks-dashboard" aria-label={activeSection === 'critical' ? 'Critical incidents' : 'My daily tasks'}>
          <header className="daily-tasks-hero">
            <div><h2>{activeSection === 'critical' ? 'Critical Incidents' : 'My Daily Tasks'}</h2><p>{activeSection === 'critical' ? 'Capture urgent problems and attach supporting files.' : 'Track support tickets and update your daily progress.'}</p></div>
            <strong>{visibleDashboardTasks.length} <span>{activeSection === 'critical' ? 'Incidents' : 'Total Tasks'}</span></strong>
          </header>
          <div className="daily-tasks-summary">
            <button type="button" className={statusFilter === 'all' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'all' && !escalatedOnly} aria-controls="daily-task-list" onClick={() => applySummaryFilter('all')}>
              <strong>{visibleDashboardTasks.length}</strong><span>{activeSection === 'critical' ? 'Incidents' : 'Total Tasks'}</span>
            </button>
            <button type="button" className={statusFilter === 'in_progress' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'in_progress' && !escalatedOnly} aria-controls="daily-task-list" onClick={() => applySummaryFilter('in_progress')}>
              <strong>{inProgressCount}</strong><span>In Progress</span>
            </button>
            <button type="button" className={statusFilter === 'blocked' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'blocked' && !escalatedOnly} aria-controls="daily-task-list" onClick={() => applySummaryFilter('blocked')}>
              <strong>{blockedCount}</strong><span>Blocker</span>
            </button>
            <button type="button" className={statusFilter === 'closed' && !escalatedOnly ? 'active' : ''} aria-pressed={statusFilter === 'closed' && !escalatedOnly} aria-controls="daily-task-list" onClick={() => applySummaryFilter('closed')}>
              <strong>{closedCount}</strong><span>Closed</span>
            </button>
          </div>
          {error ? <div className="ticket-auth-message error" role="alert">{error}</div> : null}
          {notice ? <div className="ticket-auth-message success" role="status">{notice}</div> : null}
          <div className="daily-tasks-controls">
            <input type="search" aria-label="Search daily tasks" placeholder="Search by SR-ID or remarks..." value={search} onChange={(event) => setSearch(event.target.value)} />
            <select aria-label="Filter tasks by status" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as 'all' | DailyTaskStatus); setEscalatedOnly(false); }}>
              <option value="all">All Status</option><option value="not_started">Not Started</option><option value="in_progress">In Progress</option><option value="blocked">Blocker</option><option value="closed">Closed</option>
            </select>
            {renderAssigneeFilter()}
            <button type="button" onClick={() => openTaskForm(undefined, activeSection === 'critical')}>
              {activeSection === 'critical' ? '+ Report Critical Incident' : '+ Add Daily Task'}
            </button>
          </div>
          <div className="daily-task-list" id="daily-task-list">
            {tasksLoading ? <p className="daily-task-empty">{activeSection === 'critical' ? 'Loading critical incidents...' : 'Loading your daily tasks...'}</p> : visibleDashboardTasks.length ? visibleDashboardTasks.map((task) => (
              <article className="daily-task-card" key={task.id}>
                <div className="daily-task-icon" aria-hidden="true">▤</div>
                <div className="daily-task-body">
                  <h3>{task.task}</h3>
                  <div className="daily-task-badges">
                    <span className={`daily-task-status ${task.status}`}>{DAILY_TASK_STATUS_LABELS[task.status]}</span>
                    <span className={`daily-task-priority ${task.priority}`}>{DAILY_TASK_PRIORITY_LABELS[task.priority]}</span>
                    {task.is_critical_incident ? <span className="daily-task-critical-badge">Critical Incident</span> : null}
                    {task.is_escalated ? <span className="daily-task-escalation-badge">Escalated</span> : null}
                    {task.sr_id || task.validation_check?.validation_id ? <span className="daily-task-sr">
                      Validation ID {task.sr_id || task.validation_check?.validation_id}
                    </span> : null}
                    {task.total_checklist_items ? <span className="daily-task-checklist-progress">{task.completed_checklist_items}/{task.total_checklist_items} checklist items</span> : null}
                  </div>
                  <p className="daily-task-assignees">Assigned to: {task.assigned_users.map((assignedUser) => assignedUser.display_name).join(', ')}</p>
                  {task.client_details ? <p title={task.client_details}>{task.client_details}</p> : null}
                  <p className="daily-task-remarks" title={task.remarks || undefined}><strong>Remarks</strong>{task.remarks || '—'}</p>
                </div>
                <aside><span>Date</span><strong>{new Date(`${task.task_date}T00:00:00`).toLocaleDateString()}</strong></aside>
                <div className="daily-task-actions">
                  <button
                    type="button"
                    className="daily-task-progress-trigger"
                    aria-label={`Review progress for ${task.task}`}
                    title="Review task progress"
                    onClick={() => void openTaskProgress(task)}
                  ><DailyTaskInfoIcon /></button>
                  <button type="button" className="daily-task-logbook-trigger" onClick={() => void openTaskWorkLogbook(task)}>Logs</button>
                  {/* <button type="button" onClick={() => void openChecklist(task)}>View</button> */}
                  {task.can_edit ? <>
                    <button type="button" onClick={() => openTaskForm(task)}>Edit</button>
                    <button type="button" onClick={() => void openEscalationForm(task)}>Escalate</button>
                    <button type="button" onClick={() => void changeTaskStatus(task, task.status === 'closed' ? 'in_progress' : 'closed')}>
                      {task.status === 'closed' ? 'Reopen' : 'Close'}
                    </button>
                  </> : null}
                </div>
                {task.attachments.length ? <ul className="daily-task-attachments">
                  {task.attachments.map((attachment) => <li key={attachment.id}>
                    <button type="button" onClick={() => void openTaskAttachment(task.id, attachment.id, attachment.filename)}>{attachment.filename}</button>
                    {task.can_edit ? <button type="button" aria-label={`Remove ${attachment.filename}`} onClick={() => void deleteTaskAttachment(task, attachment.id)}>×</button> : null}
                  </li>)}
                </ul> : null}
              </article>
            )) : <p className="daily-task-empty">{dashboardTasks.length
              ? 'No tasks match your filters.'
              : activeSection === 'critical'
                ? 'No critical incidents have been reported.'
                : 'No daily tasks yet. Add a task using the SR-ID and details from your manager’s email.'}</p>}
          </div>
        </section>
            </>
          ) : activeSection === 'commands' ? (
            <CommandReference mode="user" />
          ) : (
            <section className="ticket-settings">
              <p className="ticket-auth-kicker">ACCOUNT</p>
              <h1>Settings</h1>
              <p className="ticket-settings-description">Update your profile details or change your password.</p>
              {profileError ? <div className="ticket-auth-message error" role="alert">{profileError}</div> : null}
              {profileNotice ? <div className="ticket-auth-message success" role="status">{profileNotice}</div> : null}
              <form className="ticket-auth-form ticket-settings-form" onSubmit={(event) => void saveProfile(event)}>
                <label>
                  Display name
                  <input autoComplete="name" required maxLength={150} value={profileForm.displayName} onChange={(event) => setProfileForm({ ...profileForm, displayName: event.target.value })} />
                </label>
                <label>
                  Email address
                  <input autoComplete="email" type="email" required value={profileForm.email} onChange={(event) => setProfileForm({ ...profileForm, email: event.target.value })} />
                </label>
                <div className="ticket-settings-password-heading">
                  <strong>Change password</strong>
                  <span>Leave these fields blank to keep your current password.</span>
                </div>
                <label>
                  Current password
                  <input autoComplete="current-password" type="password" minLength={8} maxLength={128} value={profileForm.currentPassword} onChange={(event) => setProfileForm({ ...profileForm, currentPassword: event.target.value })} />
                </label>
                <label>
                  New password
                  <input autoComplete="new-password" type="password" minLength={8} maxLength={128} value={profileForm.newPassword} onChange={(event) => setProfileForm({ ...profileForm, newPassword: event.target.value })} />
                </label>
                <label>
                  Confirm new password
                  <input autoComplete="new-password" type="password" minLength={8} maxLength={128} value={profileForm.confirmPassword} onChange={(event) => setProfileForm({ ...profileForm, confirmPassword: event.target.value })} />
                </label>
                <button className="ticket-auth-submit" type="submit" disabled={profileSaving}>
                  {profileSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            </section>
          )}
        </section>
      </div>
      {workAllottedActionsMenu ? (() => {
        const task = tasks.find((entry) => entry.id === workAllottedActionsMenu.taskId);
        if (!task) return null;
        return createPortal(
          <div
            ref={workAllottedActionsMenuRef}
            id={`work-allotted-actions-${task.id}`}
            className="work-allotted-actions-menu"
            role="menu"
            aria-label={`Actions for ${task.task}`}
            style={{ top: workAllottedActionsMenu.top, left: workAllottedActionsMenu.left }}
          >
            <button type="button" role="menuitem" className="daily-task-progress-trigger" aria-label={`Review progress for ${task.task}`} title="Review task progress" onClick={() => { setWorkAllottedActionsMenu(null); void openTaskProgress(task); }}><DailyTaskInfoIcon /></button>
            <button type="button" role="menuitem" className="daily-task-logbook-trigger" onClick={() => { setWorkAllottedActionsMenu(null); void openTaskWorkLogbook(task); }}>Logs</button>
            <button type="button" role="menuitem" onClick={() => { setWorkAllottedActionsMenu(null); void openChecklist(task); }}>View</button>
            {task.can_edit ? <>
              <button type="button" role="menuitem" onClick={() => { setWorkAllottedActionsMenu(null); openTaskForm(task); }}>Edit</button>
              <button type="button" role="menuitem" onClick={() => { setWorkAllottedActionsMenu(null); void openEscalationForm(task); }}>Escalate</button>
            </> : null}
          </div>,
          document.body
        );
      })() : null}
      {draft ? (
        <div className="daily-task-modal-backdrop" role="presentation">
          <section className="daily-task-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-modal-title">
            <header><div><h2 id="daily-task-modal-title">{draft.is_critical_incident
              ? editingTask ? 'Edit Critical Incident' : 'Report Critical Incident'
              : editingTask?.is_allotted ? 'Edit Assigned Work' : editingTask ? 'Edit Daily Task' : 'Daily Task Input'}</h2><p>{draft.is_critical_incident
                ? 'Describe the incident and attach supporting images or files.'
                : editingTask?.is_allotted ? 'Update your assigned task details.' : 'Log a ticket from your manager and track its progress.'}</p></div>
              <button type="button" aria-label="Close" onClick={() => { setDraft(null); setEditingTask(null); }}>×</button></header>
            <form onSubmit={(event) => void saveTask(event)}>
              {!draft.is_critical_incident ? <label>Work Allotted / Validation ID
                <DailyTaskAllottedWorkCombobox
                  id="user-daily-task-reference"
                  srId={draft.sr_id}
                  required={!editingTask && availableAllottedTasks.length > 0}
                  selectedTaskId={selectedAllottedTaskId}
                  tasks={availableAllottedTasks}
                  onChange={({ srId, taskId }) => selectAllottedTask(taskId, srId)}
                />
                <small>Search assigned work or enter a Validation ID. Selecting assigned work fills its task details.</small>
              </label> : null}
              <label>{draft.is_critical_incident ? 'Incident Title' : editingTask?.is_allotted ? 'Task Name' : 'Task'} *<span></span><input required maxLength={5000} placeholder={draft.is_critical_incident ? 'Enter incident title' : editingTask?.is_allotted ? 'Enter task name' : 'Enter task description'} value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} /></label>
              <label>Priority<select value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value as DailyTaskPriority })}>
                <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="urgent">Urgent</option>
              </select></label>
              <label>Mail Subject<input maxLength={5000} placeholder="Enter email subject line" value={draft.mail_subject || draft.client_details || ''} onChange={(event) => setDraft({ ...draft, mail_subject: event.target.value, client_details: event.target.value })} /></label>
              <label>Attachments (optional)<input
                type="file"
                accept={DAILY_TASK_ATTACHMENT_ACCEPT}
                multiple
                onChange={(event) => setAttachmentFiles(Array.from(event.currentTarget.files || []))}
              /></label>
              {attachmentFiles.length ? <span className="daily-task-selected-files">{attachmentFiles.map((file) => file.name).join(', ')}</span> : null}
              <label>
                {draft.is_critical_incident ? 'Work Description (optional)' : 'Work Description (minimum 50 letters) *'}
                <textarea
                  rows={3}
                  maxLength={10000}
                  required={!draft.is_critical_incident}
                  placeholder="Describe the work performed..."
                  value={draft.work_description || ''}
                  onChange={(event) => setDraft({ ...draft, work_description: event.target.value })}
                  aria-invalid={!draft.is_critical_incident && workDescriptionLetters < 50}
                />
                <small className={!draft.is_critical_incident && workDescriptionLetters < 50 ? 'daily-task-letter-count is-under-minimum' : 'daily-task-letter-count'}>
                  {workDescriptionLetters}{draft.is_critical_incident ? ' letters' : ' / 50 letters minimum'}
                </small>
              </label>
              <label>
                {draft.is_critical_incident ? 'Incident Details (minimum 50 letters) *' : 'Remarks *'}<span></span>
                <textarea
                  required
                  rows={4}
                  maxLength={10000}
                  placeholder={draft.is_critical_incident ? 'Describe the impact and actions taken...' : 'Enter remarks...'}
                  value={draft.remarks}
                  onChange={(event) => setDraft({ ...draft, remarks: event.target.value })}
                  aria-invalid={draft.is_critical_incident && remarksLetters < 50}
                />
                {draft.is_critical_incident ? <small className={remarksLetters < 50 ? 'daily-task-letter-count is-under-minimum' : 'daily-task-letter-count'}>
                  {remarksLetters} / 50 letters minimum
                </small> : null}
              </label>
              <label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as DailyTaskStatus })}>
                {editingTask?.is_allotted ? (
                  <><option value="closed">Completed</option><option value="in_progress">WIP</option><option value="blocked">Blocker</option><option value="not_started">Not Started</option></>
                ) : (
                  <><option value="in_progress">In Progress</option><option value="blocked">Blocker</option><option value="closed">Closed</option><option value="not_started">Not Started</option></>
                )}
              </select></label>
              <label>{editingTask?.is_allotted ? 'Assigned Date' : 'Date'}<input type="date" required value={draft.task_date} onChange={(event) => setDraft({ ...draft, task_date: event.target.value })} /></label>
              {error ? <div className="ticket-auth-message error" role="alert">{error}</div> : null}
              <footer><button type="button" onClick={() => { setDraft(null); setEditingTask(null); }}>Cancel</button><button type="submit" disabled={saving || (draft.is_critical_incident ? remarksLetters < 50 : workDescriptionLetters < 50)}>{saving ? 'Saving...' : editingTask ? 'Save Task' : 'Submit Task'}</button></footer>
            </form>
          </section>
        </div>
      ) : null}
      {escalationTask ? (
        <div className="daily-task-modal-backdrop" role="presentation">
          <section className="daily-task-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-escalation-title">
            <header>
              <div>
                <h2 id="daily-task-escalation-title">Escalate Task</h2>
                <p>Assign this task to one or more engineers. You will keep write access.</p>
              </div>
              <button type="button" aria-label="Close escalation form" onClick={() => setEscalationTask(null)}>×</button>
            </header>
            <form onSubmit={(event) => void saveEscalation(event)}>
              <div className="daily-task-escalation-field">
                <span id="daily-task-escalation-users-label">Assigned Users *</span>
                <div className="daily-task-escalation-picker" ref={escalationPickerRef}>
                  <div className={`daily-task-escalation-control ${escalationPickerOpen ? 'is-open' : ''}`}>
                    <div className="daily-task-escalation-selected">
                      {escalationUsers.filter((user) => escalationAssigneeIds.includes(user.id)).map((user) => (
                        <button
                          key={user.id}
                          type="button"
                          aria-label={`Remove ${user.display_name}`}
                          disabled={escalationSaving}
                          onClick={() => setEscalationAssigneeIds((current) => current.filter((id) => id !== user.id))}
                        >{user.display_name}<span aria-hidden="true">×</span></button>
                      ))}
                      <input
                        type="search"
                        role="combobox"
                        aria-label="Search assigned users"
                        aria-autocomplete="list"
                        aria-expanded={escalationPickerOpen}
                        aria-controls="daily-task-escalation-options"
                        autoComplete="off"
                        disabled={escalationLoading || escalationSaving}
                        value={escalationSearch}
                        placeholder={escalationAssigneeIds.length ? 'Search users...' : 'Search or select users'}
                        onFocus={() => setEscalationPickerOpen(true)}
                        onChange={(event) => {
                          setEscalationSearch(event.target.value);
                          setEscalationPickerOpen(true);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') setEscalationPickerOpen(false);
                          if (event.key === 'Enter' && escalationPickerOpen) event.preventDefault();
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="daily-task-escalation-toggle"
                      aria-label={escalationPickerOpen ? 'Close user options' : 'Show user options'}
                      aria-expanded={escalationPickerOpen}
                      disabled={escalationLoading || escalationSaving}
                      onClick={() => setEscalationPickerOpen((open) => !open)}
                    >⌄</button>
                  </div>
                  {escalationPickerOpen ? (
                    <div
                      className="daily-task-escalation-options"
                      id="daily-task-escalation-options"
                      role="listbox"
                      aria-label="Assigned users"
                      aria-multiselectable="true"
                    >
                      {escalationLoading ? <p>Loading engineers...</p> : matchingEscalationUsers.length ? matchingEscalationUsers.map((user) => {
                        const selected = escalationAssigneeIds.includes(user.id);
                        return <label key={user.id} role="option" aria-selected={selected}>
                          <input
                            type="checkbox"
                            checked={selected}
                            disabled={escalationSaving}
                            onChange={(event) => {
                              const checked = event.currentTarget.checked;
                              setEscalationAssigneeIds((current) =>
                                checked
                                  ? [...current, user.id]
                                  : current.filter((id) => id !== user.id)
                              );
                            }}
                          />
                          <span><strong>{user.display_name}</strong><small>{user.email}</small></span>
                        </label>;
                      }) : <p>{availableEscalationUsers.length ? 'No users match your search.' : 'No additional engineers are available.'}</p>}
                    </div>
                  ) : null}
                </div>
              </div>
              {escalationError ? <div className="ticket-auth-message error" role="alert">{escalationError}</div> : null}
              <footer>
                <button type="button" disabled={escalationSaving} onClick={() => setEscalationTask(null)}>Cancel</button>
                <button type="submit" disabled={escalationSaving || escalationLoading || !escalationAssigneeIds.length}>
                  {escalationSaving ? 'Assigning...' : 'Assign Engineers'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
      {progressTask ? (
        <div className="daily-task-modal-backdrop" role="presentation">
          <section className="daily-task-modal daily-task-logbook-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-progress-title">
            <header>
              <div>
                <h2 id="daily-task-progress-title"><DailyTaskInfoIcon />Task Progress</h2>
                <p>{progressTask.task}</p>
              </div>
              <button type="button" aria-label="Close task progress" onClick={() => setProgressTask(null)}>×</button>
            </header>
            <DailyTaskActivityTimeline
              entries={statusLogEntries}
              loading={statusLogLoading}
              error={statusLogError}
            />
            <footer><button type="button" onClick={() => setProgressTask(null)}>Close</button></footer>
          </section>
        </div>
      ) : null}
      {workLogTask ? (
        <div className="daily-task-modal-backdrop daily-task-work-log-backdrop" role="presentation">
          <section className="daily-task-modal daily-task-logbook-modal daily-task-work-log-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-logbook-title">
            <header>
              <div>
                <h2 id="daily-task-logbook-title">Task Logbook</h2>
                <p>{workLogTask.task}</p>
              </div>
              <button type="button" aria-label="Close task logbook" onClick={() => setWorkLogTask(null)}>×</button>
            </header>
            <DailyTaskWorkLogbook
              entries={workLogEntries}
              loading={workLogLoading}
              error={workLogError}
              canAdd={workLogTask.can_edit}
              onAdd={addTaskWorkLog}
              onUpdate={updateTaskWorkLog}
              onOpenAttachment={(entryId, attachmentId, filename) =>
                void openWorkLogAttachment(workLogTask.id, entryId, attachmentId, filename)}
            />
            <footer><button type="button" onClick={() => setWorkLogTask(null)}>Close</button></footer>
          </section>
        </div>
      ) : null}
      {checklistLoading || checklist || checklistError ? (
        <div className="daily-task-modal-backdrop daily-task-checklist-backdrop" role="presentation">
          <section className="daily-task-modal daily-task-checklist-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-checklist-title">
            <header>
              <div>
                <h2 id="daily-task-checklist-title">{checklist?.task.task || 'Opening checklist...'}</h2>
                <p>{checklist
                  ? checklist.task.sr_id
                    ? `SR-ID / Validation ID: ${checklist.task.sr_id}`
                    : 'Task checklist'
                  : 'Loading checklist...'}</p>
              </div>
              <button type="button" aria-label="Close checklist" onClick={() => { setChecklist(null); setChecklistError(''); }}>×</button>
            </header>
            {checklistError ? <div className="ticket-auth-message error" role="alert">{checklistError}</div> : null}
            {checklist ? (
              <>
                <div className="daily-task-checklist-summary">
                  <span className={`daily-task-status ${checklist.task.status}`}>{DAILY_TASK_STATUS_LABELS[checklist.task.status]}</span>
                  <span>{checklist.items.filter((item) => item.is_done).length} of {checklist.items.length} rows completed</span>
                </div>
                <nav className="daily-task-sheet-tabs" aria-label="Checklist worksheets">
                  {sheetNames.map((sheetName) => (
                    <button type="button" key={sheetName} className={selectedSheet === sheetName ? 'active' : ''} onClick={() => setSelectedSheet(sheetName)}>
                      {sheetName}
                    </button>
                  ))}
                </nav>
                {selectedSheet === 'Downloads' ? (
                  <div className="daily-task-checklist-table-wrap">
                    <table className="daily-task-checklist-table daily-task-download-table">
                      <thead><tr><th>Section</th><th>Title</th><th>Description</th><th>Version</th><th>Date</th><th>Size</th><th>File</th></tr></thead>
                      <tbody>
                        {checklist.downloads.filter((download) => download.filename).map((download) => (
                          <tr key={download.id}>
                            <td>{download.section}</td>
                            <td><strong>{download.title}</strong></td>
                            <td>{download.description || '—'}</td>
                            <td>{download.version || '—'}</td>
                            <td>{download.release_date || '—'}</td>
                            <td>{download.size || '—'}</td>
                            <td><button type="button" onClick={() => void downloadTaskFile(download)}>{download.filename}</button></td>
                          </tr>
                        ))}
                        {!checklist.downloads.some((download) => download.filename) ? <tr><td colSpan={7}>No downloads are available for this task.</td></tr> : null}
                      </tbody>
                    </table>
                  </div>
                ) : (
                <div className="daily-task-checklist-table-wrap">
                  <table className="daily-task-checklist-table">
                    <thead><tr><th>Validation ID</th><th>Test item</th><th>Result</th><th>Remarks</th><th>Documents</th><th>Save</th></tr></thead>
                    <tbody>
                      {visibleChecklistItems.map((item) => (
                        <tr key={item.id}>
                          <td>{item.id}</td>
                          <td>
                            <strong>{item.test_item}</strong>
                            {item.category || item.subcategory ? <span>{[item.category, item.subcategory].filter(Boolean).join(' · ')}</span> : null}
                            {item.description ? <p>{item.description}</p> : null}
                          </td>
                          <td><select
                            aria-label={`Result for ${item.test_item}`}
                            className={`daily-task-checklist-result daily-task-checklist-result--${item.result.toLowerCase().replace(/\s+/g, '-')}`}
                            value={item.result}
                            disabled={!checklist.task.can_edit}
                            onChange={(event) => {
                              const result = event.target.value as DailyTaskChecklistItem['result'];
                              editChecklistItem(item.id, { result, is_done: result === 'Completed' });
                            }}
                          >
                            {DAILY_TASK_CHECKLIST_RESULTS.map((result) => <option key={result} value={result}>{result}</option>)}
                          </select></td>
                          <td><textarea aria-label={`Remarks for ${item.test_item}`} rows={2} value={item.remarks} readOnly={!checklist.task.can_edit} onChange={(event) => editChecklistItem(item.id, { remarks: event.target.value })} /></td>
                          <td className="daily-task-checklist-documents">
                            <input
                              aria-label={`Attach documents for ${item.test_item}`}
                              type="file"
                              accept={DAILY_TASK_ATTACHMENT_ACCEPT}
                              multiple
                              disabled={!checklist.task.can_edit || checklistDocumentUploadingId === item.id}
                              onChange={(event) => {
                                const input = event.currentTarget;
                                const files = Array.from(input.files || []);
                                input.value = '';
                                if (files.length) void uploadChecklistDocuments(item, files);
                              }}
                            />
                            {checklistDocumentUploadingId === item.id ? <span>Uploading...</span> : null}
                            {item.documents.length ? (
                              <ul>
                                {item.documents.map((document) => (
                                  <li key={document.id}>
                                    <button
                                      type="button"
                                      className="daily-task-document-name"
                                      onClick={() => void openChecklistDocument(item, document.id)}
                                    >{document.filename}</button>
                                    <button
                                      type="button"
                                      className="daily-task-document-remove"
                                      aria-label={`Remove ${document.filename}`}
                                      disabled={!checklist.task.can_edit || checklistDocumentDeletingId === document.id}
                                      onClick={() => void deleteChecklistDocument(item, document.id)}
                                    >×</button>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </td>
                          <td>
                            {checklist.task.can_edit ? <button
                              type="button"
                              className={checklistSavedId === item.id ? 'saved' : ''}
                              aria-live="polite"
                              disabled={checklistSavingId === item.id}
                              onClick={() => void saveChecklistItem(item)}
                            >
                              {checklistSavingId === item.id ? 'Saving...' : checklistSavedId === item.id ? '✓ Saved' : 'Save'}
                            </button> : null}
                          </td>
                        </tr>
                      ))}
                      {!visibleChecklistItems.length ? <tr><td colSpan={6}>No checklist items yet. Use + below to add the first row.</td></tr> : null}
                    </tbody>
                    <tfoot>
                      <tr><td colSpan={6}>
                        {checklist.task.can_edit ? <button type="button" className="daily-task-icon-add" aria-label="Add checklist row" title="Add checklist row" onClick={openAddChecklistItem}>+</button> : null}
                      </td></tr>
                    </tfoot>
                  </table>
                </div>
                )}
                {checklistAddForm && checklist.task.can_edit ? (
                  <div className="daily-task-form-backdrop" role="presentation">
                    <section className="daily-task-checklist-add-form" role="dialog" aria-modal="true" aria-labelledby="daily-task-checklist-add-title">
                      <header>
                        <h3 id="daily-task-checklist-add-title">Add checklist row</h3>
                        <button type="button" aria-label="Close form" onClick={() => setChecklistAddForm(null)}>×</button>
                      </header>
                      <form onSubmit={(event) => void saveChecklistAdd(event)}>
                        <label>Test item<input autoFocus required maxLength={250} value={checklistAddForm.testItem} onChange={(event) => setChecklistAddForm({ ...checklistAddForm, testItem: event.target.value })} placeholder="Enter test item" /></label>
                        <label>Description<textarea rows={3} maxLength={10000} value={checklistAddForm.description} onChange={(event) => setChecklistAddForm({ ...checklistAddForm, description: event.target.value })} placeholder="Optional validation details" /></label>
                        {checklistError ? <div className="ticket-auth-message error" role="alert">{checklistError}</div> : null}
                        <footer><button type="button" disabled={savingChecklistAdd} onClick={() => setChecklistAddForm(null)}>Cancel</button><button type="submit" disabled={savingChecklistAdd}>{savingChecklistAdd ? 'Saving...' : 'Save'}</button></footer>
                      </form>
                    </section>
                  </div>
                ) : null}
                <footer><button type="button" onClick={() => { setChecklist(null); setChecklistError(''); }}>Done</button></footer>
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </main>
  );
};