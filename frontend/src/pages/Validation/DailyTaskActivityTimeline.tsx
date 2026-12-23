import React from 'react';
import {
  dailyTaskActivityLabel,
  dailyTaskActivityValue,
  type DailyTaskActivityEntry,
} from './dailyTasksApi';
import './DailyTaskActivityTimeline.css';

type Props = {
  entries: DailyTaskActivityEntry[];
  loading: boolean;
  error: string;
};

const getTone = (entry: DailyTaskActivityEntry) => {
  if (entry.event_type === 'operation_failed') return 'error';
  if (entry.event_type.startsWith('blocker_') || (entry.event_type === 'status_changed' && entry.new_value === 'blocked')) return 'warning';
  if (entry.event_type === 'task_escalated') return 'escalation';
  if (entry.event_type === 'task_created' || (entry.event_type === 'status_changed' && entry.new_value === 'closed')) return 'success';
  if (entry.event_type.includes('document') || entry.event_type.includes('download') || entry.event_type.includes('report') || entry.event_type === 'work_log_added') return 'info';
  return 'neutral';
};

const getChangeLabel = (entry: DailyTaskActivityEntry) => {
  if (entry.event_type === 'operation_failed') return 'Details';
  if (entry.event_type.endsWith('_viewed')) return 'Opened';
  if (entry.new_value === null) return 'Removed';
  if (entry.old_value === null) return 'Added';
  return null;
};

const ActivityIcon: React.FC<{ tone: string }> = ({ tone }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {tone === 'error' || tone === 'warning' ? (
      <>
        <path d="M12 3.5 2.8 20h18.4L12 3.5Z" />
        <path d="M12 9v4m0 3h.01" />
      </>
    ) : tone === 'success' ? (
      <path d="m5 12 4.5 4.5L19 7" />
    ) : tone === 'info' ? (
      <>
        <path d="M7 3.5h7l4 4V20H7z" />
        <path d="M14 3.5V8h4M10 12h5m-5 3h5" />
      </>
    ) : tone === 'escalation' ? (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3.5 19c.5-3 2.3-4.5 5.5-4.5 1.2 0 2.2.2 3 .7M17 11v7m-3.5-3.5h7" />
      </>
    ) : (
      <>
        <path d="M5 7h14M5 12h14M5 17h9" />
        <circle cx="3.5" cy="7" r=".5" />
        <circle cx="3.5" cy="12" r=".5" />
        <circle cx="3.5" cy="17" r=".5" />
      </>
    )}
  </svg>
);

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

const DailyTaskActivityTimeline: React.FC<Props> = ({ entries, loading, error }) => (
  <section className="daily-task-activity" aria-label="Task activity history">
    <header className="daily-task-activity-summary">
      <div>
        <strong>Task timeline</strong>
        <span>Status, assignment, escalation, validation, and work-log updates - newest first</span>
      </div>
      <span className="daily-task-activity-count">{entries.length} {entries.length === 1 ? 'event' : 'events'}</span>
    </header>

    {error ? <div className="daily-task-activity-error" role="alert">{error}</div> : null}
    {loading ? (
      <div className="daily-task-activity-empty" role="status">
        <span className="daily-task-activity-spinner" aria-hidden="true" />
        <strong>Loading activity</strong>
        <span>Gathering task updates and validation events...</span>
      </div>
    ) : !error && !entries.length ? (
      <div className="daily-task-activity-empty">
        <span className="daily-task-activity-empty-icon" aria-hidden="true">i</span>
        <strong>No activity recorded yet</strong>
        <span>Task updates and validation events will appear here.</span>
      </div>
    ) : null}

    {!loading && entries.length ? (
      <ol className="daily-task-activity-list">
        {entries.map((entry) => {
          const tone = getTone(entry);
          const label = getChangeLabel(entry);
          return (
            <li className={`daily-task-activity-entry is-${tone}`} key={entry.id}>
              <span className="daily-task-activity-icon"><ActivityIcon tone={tone} /></span>
              <article className="daily-task-activity-card">
                <header>
                  <div className="daily-task-activity-heading">
                    <strong>{dailyTaskActivityLabel(entry)}</strong>
                    {entry.field_name ? <span>{entry.field_name}</span> : null}
                  </div>
                  <time dateTime={entry.changed_at}>{formatDate(entry.changed_at)}</time>
                </header>
                {entry.old_value !== null || entry.new_value !== null ? (
                  <div className="daily-task-activity-change">
                    {label ? <span className="daily-task-activity-change-label">{label}</span> : null}
                    {entry.old_value !== null ? (
                      <span className="daily-task-activity-value is-old">
                        {dailyTaskActivityValue(entry.old_value, entry.field_name)}
                      </span>
                    ) : null}
                    {entry.old_value !== null && entry.new_value !== null ? (
                      <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h13m-5-5 5 5-5 5" /></svg>
                    ) : null}
                    {entry.new_value !== null ? (
                      <span className="daily-task-activity-value is-new">
                        {dailyTaskActivityValue(entry.new_value, entry.field_name)}
                      </span>
                    ) : null}
                  </div>
                ) : null}
                <footer>
                  <span><i aria-hidden="true">By</i> {entry.actor_name}</span>
                  <span className="daily-task-activity-category">{tone === 'error' ? 'Needs attention' : tone === 'warning' ? 'Blocker' : tone === 'escalation' ? 'Escalation' : tone === 'success' ? 'Progress' : tone === 'info' ? 'Validation' : 'Activity'}</span>
                </footer>
              </article>
            </li>
          );
        })}
      </ol>
    ) : null}
  </section>
);

export default DailyTaskActivityTimeline;
