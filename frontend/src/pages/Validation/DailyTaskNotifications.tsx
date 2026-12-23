import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  adminDailyTasksApi,
  userDailyTasksApi,
  type DailyTask,
} from './dailyTasksApi';
import './DailyTaskNotifications.css';

type Props = {
  audience: 'admin' | 'user';
  token: string | null;
  viewerKey: string;
  onSelectTask?: (task: DailyTask) => void;
};

const DailyTaskNotifications: React.FC<Props> = ({ audience, token, viewerKey, onSelectTask }) => {
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [readKeys, setReadKeys] = useState<string[]>([]);
  const [readError, setReadError] = useState('');
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const rootRef = useRef<HTMLDivElement>(null);
  const readStorageKey = `tyrone_daily_task_notifications_read_${audience}_${viewerKey}`;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(readStorageKey);
      if (!stored) {
        setReadKeys([]);
        setReadError('');
        return;
      }
      const parsed: unknown = JSON.parse(stored);
      if (!Array.isArray(parsed) || !parsed.every((key) => typeof key === 'string')) {
        setReadKeys([]);
        setReadError('Saved notification read status is invalid.');
        return;
      }
      setReadKeys(parsed);
      setReadError('');
    } catch {
      setReadKeys([]);
      setReadError('Unable to load saved notification read status.');
    }
  }, [readStorageKey]);

  const loadTasks = useCallback(async () => {
    if (!token) {
      setTasks([]);
      setLoadError('Your session has expired. Sign in again to view notifications.');
      setLoading(false);
      return;
    }
    try {
      const result = audience === 'admin'
        ? await adminDailyTasksApi.list(token)
        : await userDailyTasksApi.list(token);
      setTasks(result.tasks);
      setLoadError('');
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'Unable to load task notifications.');
    } finally {
      setLoading(false);
    }
  }, [audience, token]);

  useEffect(() => {
    void loadTasks();
    const refresh = window.setInterval(() => void loadTasks(), 5 * 60 * 1000);
    const clock = window.setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => {
      window.clearInterval(refresh);
      window.clearInterval(clock);
    };
  }, [loadTasks]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const notifications = useMemo(() => tasks
    .filter((task) => audience === 'admin' || task.can_edit)
    .flatMap((task) => {
    if (task.status === 'closed') return [];
    const assignedAt = new Date(`${task.task_date}T00:00:00`).getTime();
    if (!Number.isFinite(assignedAt)) return [];
    const ageHours = (now - assignedAt) / 36e5;
    if (ageHours < 24) return [];
    const alerts = [{
      key: `${task.id}-${task.task_date}-24h`,
      task,
      title: 'Task delayed over 24 hours',
    }];
    if (ageHours >= 15 * 24) {
      alerts.push({
        key: `${task.id}-${task.task_date}-15d`,
        task,
        title: 'Task delayed over 15 days',
      });
    }
    return alerts;
    }), [tasks, audience, now]);

  const unreadNotifications = notifications.filter(({ key }) => !readKeys.includes(key));

  const markAsRead = (key: string) => {
    if (readKeys.includes(key)) return;
    const updated = [...readKeys, key];
    setReadKeys(updated);
    try {
      window.localStorage.setItem(readStorageKey, JSON.stringify(updated));
      setReadError('');
    } catch {
      setReadError('Unable to save notification read status. The count may return after refresh.');
    }
  };

  const formatDate = (value: string) => {
    const date = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    return date ? new Date(`${date}T00:00:00`).toLocaleDateString() : '—';
  };

  return (
    <div className="daily-task-notifications" ref={rootRef}>
      <button
        type="button"
        className="daily-task-notifications-trigger"
        aria-label={`Notifications: ${unreadNotifications.length} unread delayed task alerts`}
        aria-expanded={open}
        title="Delayed task notifications"
        onClick={() => setOpen((current) => !current)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
        </svg>
        {unreadNotifications.length ? <span className="daily-task-notifications-count">{unreadNotifications.length > 99 ? '99+' : unreadNotifications.length}</span> : null}
      </button>
      {open ? (
        <section className="daily-task-notifications-panel" aria-label="Delayed task notifications">
          <header>
            <strong>Notifications</strong>
            <span>{unreadNotifications.length} unread</span>
          </header>
          {loadError ? <p className="daily-task-notifications-error" role="alert">{loadError}</p> : null}
          {readError ? <p className="daily-task-notifications-error" role="alert">{readError}</p> : null}
          {notifications.length ? (
            <ul>
              {notifications.map(({ key, task, title }) => (
                <li key={key}>
                  <button
                    type="button"
                    onClick={() => {
                      markAsRead(key);
                      onSelectTask?.(task);
                      setOpen(false);
                    }}
                  >
                    <strong>{title}</strong>
                    <span>{task.task}</span>
                    <small>
                      {task.sr_id || task.validation_check?.validation_id ? `V-ID ${task.sr_id || task.validation_check?.validation_id} · ` : ''}
                      {`Assigned ${formatDate(task.task_date)} · ${readKeys.includes(key) ? 'Read' : 'Unread'}`}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          ) : loading ? (
            <p className="daily-task-notifications-empty">Loading notifications...</p>
          ) : !loadError ? (
            <p className="daily-task-notifications-empty">No delayed task notifications.</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
};

export default DailyTaskNotifications;
