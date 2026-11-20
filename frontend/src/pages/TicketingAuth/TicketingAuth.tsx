import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getApiUrl } from '../../config';
import CommandReference from '../Validation/CommandReference';
import {
  DAILY_TASK_CHECKLIST_RESULTS,
  DAILY_TASK_STATUS_LABELS,
  TICKETING_TOKEN_KEY,
  userDailyTasksApi,
  type DailyTask,
  type DailyTaskChecklist,
  type DailyTaskChecklistItem,
  type DailyTaskDownload,
  type DailyTaskDraft,
  type DailyTaskStatus,
} from '../Validation/dailyTasksApi';
import './TicketingAuth.css';

type TicketingIdentity = { id: number; display_name: string; email: string; role: 'engineer' | 'ticket_admin' };
type AuthMode = 'forgot' | 'reset';
type ChecklistAddForm = {
  sheetName: 'Master Checklist';
  testItem: string;
  description: string;
};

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
  const [activeSection, setActiveSection] = useState<'tasks' | 'allotted' | 'commands' | 'settings'>('tasks');
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 768);
  const [profileForm, setProfileForm] = useState({ displayName: '', email: '', currentPassword: '', newPassword: '', confirmPassword: '' });
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileNotice, setProfileNotice] = useState('');
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DailyTaskStatus>('all');
  const [tasksLoading, setTasksLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null);
  const [draft, setDraft] = useState<DailyTaskDraft | null>(null);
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

  const handleLogout = () => {
    window.localStorage.removeItem(TICKETING_TOKEN_KEY);
    navigate('/login', { replace: true });
  };

  const selectSection = (section: 'tasks' | 'allotted' | 'commands' | 'settings') => {
    setActiveSection(section);
    setSearch('');
    setStatusFilter('all');
    if (window.matchMedia('(max-width: 768px)').matches) setSidebarOpen(false);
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

  const openTaskForm = (task?: DailyTask) => {
    setEditingTask(task || null);
    setDraft(task ? {
      task: task.task,
      sr_id: task.sr_id,
      client_details: task.client_details,
      remarks: task.remarks,
      status: task.status,
      task_date: task.task_date,
    } : {
      task: '',
      sr_id: '',
      client_details: '',
      remarks: '',
      status: 'in_progress',
      task_date: today(),
    });
    setError('');
    setNotice('');
  };

  const saveTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !draft) return;
    setSaving(true);
    setError('');
    try {
      const saved = editingTask
        ? await userDailyTasksApi.update(token, editingTask.id, draft)
        : await userDailyTasksApi.create(token, draft);
      setTasks((current) => editingTask
        ? current.map((task) => task.id === saved.id ? saved : task)
        : [saved, ...current]);
      setEditingTask(null);
      setDraft(null);
      setNotice(editingTask ? 'Daily task updated.' : 'Daily task added.');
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
    const searchMatches = !query || [
      task.task, task.sr_id || '', task.client_details || '', task.remarks,
    ].some((value) => value.toLowerCase().includes(query));
    return statusMatches && searchMatches;
  };
  const dailyTasks = tasks.filter((task) => !task.is_allotted);
  const allottedTasks = tasks.filter((task) => task.is_allotted);
  const visibleTasks = dailyTasks.filter(matchesTaskFilters);
  const visibleAllottedTasks = allottedTasks.filter(matchesTaskFilters);
  const inProgressCount = dailyTasks.filter((task) => task.status === 'in_progress').length;
  const closedCount = dailyTasks.filter((task) => task.status === 'closed').length;
  const sheetNames = ['Master Checklist', 'Downloads'];
  const visibleChecklistItems = checklist?.items.filter((item) => item.sheet_name === selectedSheet) || [];

  if (loading || !identity) {
    return <main className="ticket-portal-loading">Checking your ticketing account...</main>;
  }

  return (
    <main className="ticket-portal-shell">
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
              <div className="daily-tasks-controls">
                <input type="search" aria-label="Search work allotted" placeholder="Search by Validation ID, task, client, or remarks..." value={search} onChange={(event) => setSearch(event.target.value)} />
                <select aria-label="Filter allotted work by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | DailyTaskStatus)}>
                  <option value="all">All Status</option><option value="not_started">Not Started</option><option value="in_progress">WIP</option><option value="closed">Completed</option>
                </select>
              </div>
              <div className="work-allotted-table-wrap">
                <table className="work-allotted-table">
                  <thead><tr>
                    <th scope="col">Validation ID</th><th scope="col">Task Name</th><th scope="col">Client Details</th>
                    <th scope="col">Status</th><th scope="col">Remarks</th><th scope="col">Assigned Date</th><th scope="col">Actions</th>
                  </tr></thead>
                  <tbody>
                    {tasksLoading ? <tr><td colSpan={7} className="work-allotted-empty">Loading assigned work...</td></tr>
                      : visibleAllottedTasks.length ? visibleAllottedTasks.map((task) => (
                        <tr key={task.id}>
                          <td>{task.sr_id || '—'}</td>
                          <td>{task.task}</td>
                          <td>{task.client_details || '—'}</td>
                          <td>
                            <select
                              className={`daily-task-status ${task.status}`}
                              aria-label={`Status for ${task.task}`}
                              value={task.status}
                              onChange={(event) => void changeTaskStatus(task, event.target.value as DailyTaskStatus)}
                            >
                              <option value="closed">Completed</option>
                              <option value="in_progress">WIP</option>
                              <option value="not_started">Not Started</option>
                            </select>
                          </td>
                          <td>{task.remarks}</td>
                          <td>{new Date(`${task.task_date}T00:00:00`).toLocaleDateString()}</td>
                          <td><button type="button" onClick={() => openTaskForm(task)}>Edit</button></td>
                        </tr>
                      )) : <tr><td colSpan={7} className="work-allotted-empty">
                        {allottedTasks.length ? 'No assigned work matches your filters.' : 'No work has been allotted to you yet.'}
                      </td></tr>}
                  </tbody>
                </table>
              </div>
            </section>
          ) : activeSection === 'tasks' ? (
            <>
        <p className="ticket-auth-kicker">TICKETING ACCOUNT</p>
        <h1>My Daily Tasks</h1>
        <p className="ticket-portal-email">Signed in as {identity.email}</p>
        <section className="daily-tasks-dashboard" aria-label="My daily tasks">
          <header className="daily-tasks-hero">
            <div><h2>My Daily Tasks</h2><p>Track support tickets and update your daily progress.</p></div>
            <strong>{dailyTasks.length} <span>Total Tasks</span></strong>
          </header>
          <div className="daily-tasks-summary">
            <article><strong>{dailyTasks.length}</strong><span>Total Tasks</span></article>
            <article><strong>{inProgressCount}</strong><span>In Progress</span></article>
            <article><strong>{closedCount}</strong><span>Closed</span></article>
          </div>
          {error ? <div className="ticket-auth-message error" role="alert">{error}</div> : null}
          {notice ? <div className="ticket-auth-message success" role="status">{notice}</div> : null}
          <div className="daily-tasks-controls">
            <input type="search" aria-label="Search daily tasks" placeholder="Search by SR-ID or remarks..." value={search} onChange={(event) => setSearch(event.target.value)} />
            <select aria-label="Filter tasks by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | DailyTaskStatus)}>
              <option value="all">All Status</option><option value="in_progress">In Progress</option><option value="closed">Closed</option>
            </select>
            <button type="button" onClick={() => openTaskForm()}>+ Add Daily Task</button>
          </div>
          <div className="daily-task-list">
            {tasksLoading ? <p className="daily-task-empty">Loading your daily tasks...</p> : visibleTasks.length ? visibleTasks.map((task) => (
              <article className="daily-task-card" key={task.id}>
                <div className="daily-task-icon" aria-hidden="true">▤</div>
                <div className="daily-task-body">
                  <h3>{task.task}</h3>
                  <div className="daily-task-badges">
                    <span className={`daily-task-status ${task.status}`}>{task.status === 'closed' ? 'Closed' : 'In Progress'}</span>
                    {task.sr_id ? <span className="daily-task-sr">{task.sr_id}</span> : null}
                    {task.total_checklist_items ? <span className="daily-task-checklist-progress">{task.completed_checklist_items}/{task.total_checklist_items} checklist items</span> : null}
                  </div>
                  {task.client_details ? <p>{task.client_details}</p> : null}
                  <p className="daily-task-remarks">{task.remarks}</p>
                </div>
                <aside><span>Date</span><strong>{new Date(`${task.task_date}T00:00:00`).toLocaleDateString()}</strong></aside>
                <div className="daily-task-actions">
                  <button type="button" onClick={() => void openChecklist(task)}>View</button>
                  <button type="button" onClick={() => openTaskForm(task)}>Edit</button>
                  <button type="button" onClick={() => void changeTaskStatus(task, task.status === 'closed' ? 'in_progress' : 'closed')}>
                    {task.status === 'closed' ? 'Reopen' : 'Close'}
                  </button>
                </div>
              </article>
            )) : <p className="daily-task-empty">{dailyTasks.length ? 'No tasks match your search or status.' : 'No daily tasks yet. Add a task using the SR-ID and details from your manager’s email.'}</p>}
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
      {draft ? (
        <div className="daily-task-modal-backdrop" role="presentation">
          <section className="daily-task-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-modal-title">
            <header><div><h2 id="daily-task-modal-title">{editingTask?.is_allotted ? 'Edit Assigned Work' : editingTask ? 'Edit Daily Task' : 'Daily Task Input'}</h2><p>{editingTask?.is_allotted ? 'Update your assigned task details.' : 'Log a ticket from your manager and track its progress.'}</p></div>
              <button type="button" aria-label="Close" onClick={() => { setDraft(null); setEditingTask(null); }}>×</button></header>
            <form onSubmit={(event) => void saveTask(event)}>
              <label>{editingTask?.is_allotted ? 'Task Name' : 'Task'} *<span></span><input required maxLength={5000} placeholder={editingTask?.is_allotted ? 'Enter task name' : 'Enter task description'} value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} /></label>
              <label>{editingTask?.is_allotted ? 'Validation ID' : 'SR-ID'}<input maxLength={150} placeholder={editingTask?.is_allotted ? 'Enter validation ID' : 'Enter Service Request ID'} value={draft.sr_id || ''} onChange={(event) => setDraft({ ...draft, sr_id: event.target.value })} /></label>
              <label>Client Details<input maxLength={5000} placeholder="Enter client details" value={draft.client_details || ''} onChange={(event) => setDraft({ ...draft, client_details: event.target.value })} /></label>
              <label>Remarks *<span></span><textarea required rows={4} maxLength={10000} placeholder="Enter remarks..." value={draft.remarks} onChange={(event) => setDraft({ ...draft, remarks: event.target.value })} /></label>
              <label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as DailyTaskStatus })}>
                {editingTask?.is_allotted ? (
                  <><option value="closed">Completed</option><option value="in_progress">WIP</option><option value="not_started">Not Started</option></>
                ) : (
                  <><option value="in_progress">In Progress</option><option value="closed">Closed</option></>
                )}
              </select></label>
              <label>{editingTask?.is_allotted ? 'Assigned Date' : 'Date'}<input type="date" required value={draft.task_date} onChange={(event) => setDraft({ ...draft, task_date: event.target.value })} /></label>
              {error ? <div className="ticket-auth-message error" role="alert">{error}</div> : null}
              <footer><button type="button" onClick={() => { setDraft(null); setEditingTask(null); }}>Cancel</button><button type="submit" disabled={saving}>{saving ? 'Saving...' : editingTask ? 'Save Task' : 'Submit Task'}</button></footer>
            </form>
          </section>
        </div>
      ) : null}
      {checklistLoading || checklist || checklistError ? (
        <div className="daily-task-modal-backdrop daily-task-checklist-backdrop" role="presentation">
          <section className="daily-task-modal daily-task-checklist-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-checklist-title">
            <header>
              <div>
                <h2 id="daily-task-checklist-title">{checklist?.task.task || 'Opening checklist...'}</h2>
                <p>{checklist ? `${checklist.workbook.filename} · ${checklist.task.sr_id || 'No Validation ID'}` : 'Loading checklist...'}</p>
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
                            onChange={(event) => {
                              const result = event.target.value as DailyTaskChecklistItem['result'];
                              editChecklistItem(item.id, { result, is_done: result === 'Completed' });
                            }}
                          >
                            {DAILY_TASK_CHECKLIST_RESULTS.map((result) => <option key={result} value={result}>{result}</option>)}
                          </select></td>
                          <td><textarea aria-label={`Remarks for ${item.test_item}`} rows={2} value={item.remarks} onChange={(event) => editChecklistItem(item.id, { remarks: event.target.value })} /></td>
                          <td className="daily-task-checklist-documents">
                            <input
                              aria-label={`Attach documents for ${item.test_item}`}
                              type="file"
                              accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.bmp"
                              multiple
                              disabled={checklistDocumentUploadingId === item.id}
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
                                      disabled={checklistDocumentDeletingId === document.id}
                                      onClick={() => void deleteChecklistDocument(item, document.id)}
                                    >×</button>
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={checklistSavedId === item.id ? 'saved' : ''}
                              aria-live="polite"
                              disabled={checklistSavingId === item.id}
                              onClick={() => void saveChecklistItem(item)}
                            >
                              {checklistSavingId === item.id ? 'Saving...' : checklistSavedId === item.id ? '✓ Saved' : 'Save'}
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!visibleChecklistItems.length ? <tr><td colSpan={6}>No checklist items yet. Use + below to add the first row.</td></tr> : null}
                    </tbody>
                    <tfoot>
                      <tr><td colSpan={6}>
                        <button type="button" className="daily-task-icon-add" aria-label="Add checklist row" title="Add checklist row" onClick={openAddChecklistItem}>+</button>
                      </td></tr>
                    </tfoot>
                  </table>
                </div>
                )}
                {checklistAddForm ? (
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