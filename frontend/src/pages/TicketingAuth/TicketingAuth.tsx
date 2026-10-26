import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getApiUrl } from '../../config';
import {
  TICKETING_TOKEN_KEY,
  userDailyTasksApi,
  type DailyTask,
  type DailyTaskChecklist,
  type DailyTaskChecklistItem,
  type DailyTaskDraft,
  type DailyTaskStatus,
} from '../Validation/dailyTasksApi';
import './TicketingAuth.css';

type TicketingIdentity = { id: number; display_name: string; email: string; role: 'engineer' | 'ticket_admin' };
type AuthMode = 'forgot' | 'reset';

const ticketingRequest = async <T,>(path: string, body?: object, token?: string): Promise<T> => {
  const response = await fetch(`${getApiUrl()}${path}`, {
    method: body ? 'POST' : 'GET',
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
  const [checklistError, setChecklistError] = useState('');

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
      .then(setIdentity)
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
      setNotice(status === 'closed' ? 'Task marked closed.' : 'Task reopened.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update task status.');
    }
  };

  const openChecklist = async (task: DailyTask) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token) return navigate('/login', { replace: true });
    setChecklist(null);
    setChecklistError('');
    setChecklistLoading(true);
    try {
      const result = await userDailyTasksApi.checklist(token, task.id);
      setChecklist(result);
      setSelectedSheet(result.items[0]?.sheet_name || '');
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to open the checklist.');
    } finally {
      setChecklistLoading(false);
    }
  };

  const editChecklistItem = (itemId: number, updates: Partial<DailyTaskChecklistItem>) => {
    setChecklist((current) => current ? {
      ...current,
      items: current.items.map((item) => item.id === itemId ? { ...item, ...updates } : item),
    } : current);
  };

  const saveChecklistItem = async (item: DailyTaskChecklistItem) => {
    const token = window.localStorage.getItem(TICKETING_TOKEN_KEY);
    if (!token || !checklist) return navigate('/login', { replace: true });
    setChecklistSavingId(item.id);
    setChecklistError('');
    try {
      const saved = await userDailyTasksApi.updateChecklistItem(token, checklist.task.id, item.id, {
        is_done: item.is_done,
        result: item.result,
        remarks: item.remarks,
      });
      setChecklist((current) => current ? {
        ...current,
        task: { ...current.task, status: saved.task.status },
        items: current.items.map((entry) => entry.id === saved.item.id ? saved.item : entry),
      } : current);
      setTasks((current) => current.map((entry) => entry.id === saved.task.id ? saved.task : entry));
      setNotice('Checklist progress saved.');
    } catch (cause) {
      setChecklistError(cause instanceof Error ? cause.message : 'Unable to save checklist progress.');
    } finally {
      setChecklistSavingId(null);
    }
  };

  const visibleTasks = tasks.filter((task) => {
    const query = search.trim().toLowerCase();
    const statusMatches = statusFilter === 'all' || task.status === statusFilter;
    const searchMatches = !query || [
      task.task, task.sr_id || '', task.client_details || '', task.remarks,
    ].some((value) => value.toLowerCase().includes(query));
    return statusMatches && searchMatches;
  });
  const inProgressCount = tasks.filter((task) => task.status === 'in_progress').length;
  const closedCount = tasks.length - inProgressCount;
  const sheetNames = checklist ? [...new Set(checklist.items.map((item) => item.sheet_name))] : [];
  const visibleChecklistItems = checklist?.items.filter((item) => item.sheet_name === selectedSheet) || [];

  if (loading || !identity) {
    return <main className="ticket-portal-loading">Checking your ticketing account...</main>;
  }

  return (
    <main className="ticket-portal-shell">
      <header className="ticket-portal-header">
        <Link className="ticket-auth-brand" to="/">
          <span className="ticket-auth-logo">TV</span>
          <span>Tyrone Daily Tasks</span>
        </Link>
        <details className="ticket-portal-profile">
          <summary className="ticket-portal-profile-trigger" aria-label="Open user profile">
            <span className="ticket-portal-profile-avatar">{identity.display_name.trim().slice(0, 1).toUpperCase() || 'U'}</span>
            <span>{identity.display_name}</span>
            <span className="ticket-portal-profile-chevron" aria-hidden="true">⌄</span>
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
      <section className="ticket-portal-content">
        <p className="ticket-auth-kicker">TICKETING ACCOUNT</p>
        <h1>My Daily Tasks</h1>
        <p className="ticket-portal-email">Signed in as {identity.email}</p>
        <section className="daily-tasks-dashboard" aria-label="My daily tasks">
          <header className="daily-tasks-hero">
            <div><h2>My Daily Tasks</h2><p>Track support tickets and update your daily progress.</p></div>
            <strong>{tasks.length} <span>Total Tasks</span></strong>
          </header>
          <div className="daily-tasks-summary">
            <article><strong>{tasks.length}</strong><span>Total Tasks</span></article>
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
            )) : <p className="daily-task-empty">{tasks.length ? 'No tasks match your search or status.' : 'No daily tasks yet. Add a task using the SR-ID and details from your manager’s email.'}</p>}
          </div>
        </section>
      </section>
      {draft ? (
        <div className="daily-task-modal-backdrop" role="presentation">
          <section className="daily-task-modal" role="dialog" aria-modal="true" aria-labelledby="daily-task-modal-title">
            <header><div><h2 id="daily-task-modal-title">Daily Task Input</h2><p>Log a ticket from your manager and track its progress.</p></div>
              <button type="button" aria-label="Close" onClick={() => { setDraft(null); setEditingTask(null); }}>×</button></header>
            <form onSubmit={(event) => void saveTask(event)}>
              <label>Task <span>*</span><input required maxLength={5000} placeholder="Enter task description" value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} /></label>
              <label>SR-ID<input maxLength={150} placeholder="Enter Service Request ID" value={draft.sr_id || ''} onChange={(event) => setDraft({ ...draft, sr_id: event.target.value })} /></label>
              <label>Client Details<input maxLength={5000} placeholder="Enter client details" value={draft.client_details || ''} onChange={(event) => setDraft({ ...draft, client_details: event.target.value })} /></label>
              <label>Remarks <span>*</span><textarea required rows={4} maxLength={10000} placeholder="Enter remarks..." value={draft.remarks} onChange={(event) => setDraft({ ...draft, remarks: event.target.value })} /></label>
              <label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as DailyTaskStatus })}><option value="in_progress">In Progress</option><option value="closed">Closed</option></select></label>
              <label>Date<input type="date" required value={draft.task_date} onChange={(event) => setDraft({ ...draft, task_date: event.target.value })} /></label>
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
                <p>{checklist ? `${checklist.workbook.filename} · ${checklist.task.sr_id || 'No SR-ID'}` : 'Loading checklist...'}</p>
              </div>
              <button type="button" aria-label="Close checklist" onClick={() => { setChecklist(null); setChecklistError(''); }}>×</button>
            </header>
            {checklistError ? <div className="ticket-auth-message error" role="alert">{checklistError}</div> : null}
            {checklist ? (
              <>
                <div className="daily-task-checklist-summary">
                  <span className={`daily-task-status ${checklist.task.status}`}>{checklist.task.status === 'closed' ? 'Closed' : 'In Progress'}</span>
                  <span>{checklist.items.filter((item) => item.is_done).length} of {checklist.items.length} rows completed</span>
                </div>
                <nav className="daily-task-sheet-tabs" aria-label="Checklist worksheets">
                  {sheetNames.map((sheetName) => (
                    <button key={sheetName} type="button" className={selectedSheet === sheetName ? 'active' : ''} onClick={() => setSelectedSheet(sheetName)}>
                      {sheetName}
                    </button>
                  ))}
                </nav>
                <div className="daily-task-checklist-table-wrap">
                  <table className="daily-task-checklist-table">
                    <thead><tr><th>Test item</th><th>Result</th><th>Done</th><th>Remarks</th><th>Save</th></tr></thead>
                    <tbody>
                      {visibleChecklistItems.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <strong>{item.test_item}</strong>
                            {item.category || item.subcategory ? <span>{[item.category, item.subcategory].filter(Boolean).join(' · ')}</span> : null}
                            {item.description ? <p>{item.description}</p> : null}
                          </td>
                          <td><select aria-label={`Result for ${item.test_item}`} value={item.result} onChange={(event) => editChecklistItem(item.id, { result: event.target.value as DailyTaskChecklistItem['result'] })}>
                            <option>Pending</option><option>Pass</option><option>Fail</option>
                          </select></td>
                          <td><input aria-label={`Mark ${item.test_item} complete`} type="checkbox" checked={item.is_done} onChange={(event) => editChecklistItem(item.id, { is_done: event.target.checked })} /></td>
                          <td><textarea aria-label={`Remarks for ${item.test_item}`} rows={2} value={item.remarks} onChange={(event) => editChecklistItem(item.id, { remarks: event.target.value })} /></td>
                          <td><button type="button" disabled={checklistSavingId === item.id} onClick={() => void saveChecklistItem(item)}>{checklistSavingId === item.id ? 'Saving...' : 'Save'}</button></td>
                        </tr>
                      ))}
                      {!visibleChecklistItems.length ? <tr><td colSpan={5}>No checklist items in this worksheet.</td></tr> : null}
                    </tbody>
                  </table>
                </div>
                <footer><button type="button" onClick={() => { setChecklist(null); setChecklistError(''); }}>Done</button></footer>
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </main>
  );
};