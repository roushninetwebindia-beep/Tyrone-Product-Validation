import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DailyTask } from './dailyTasksApi';
import './DailyTaskReferenceCombobox.css';

type Props = {
  id: string;
  srId: string | null;
  required?: boolean;
  selectedTaskId: number | null;
  tasks: DailyTask[];
  onChange: (value: { srId: string; taskId: number | null }) => void;
};

const taskReference = (task: DailyTask) => task.sr_id || task.validation_check?.validation_id || '';

const DailyTaskAllottedWorkCombobox: React.FC<Props> = ({
  id,
  srId,
  required = false,
  selectedTaskId,
  tasks,
  onChange,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(srId || '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedTask = tasks.find((task) => task.id === selectedTaskId);
  const listId = `${id}-options`;

  useEffect(() => {
    setQuery(srId || '');
  }, [srId]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [open]);

  const matchingTasks = useMemo(() => {
    const normalizedQuery = query.trim().replace(/^#/, '').replace(/\s+/g, ' ').toLowerCase();
    const matches = normalizedQuery
      ? tasks.filter((task) => [
        taskReference(task),
        task.task,
        task.mail_subject || '',
        task.work_description || '',
        task.remarks,
      ].join(' ').toLowerCase().includes(normalizedQuery))
      : tasks;
    return matches.slice(0, 60);
  }, [tasks, query]);

  const selectTask = (task: DailyTask) => {
    const reference = taskReference(task);
    setQuery(reference);
    setOpen(false);
    onChange({ srId: reference, taskId: task.id });
  };

  const handleInputChange = (value: string) => {
    setQuery(value);
    setActiveIndex(0);
    setOpen(true);
    const normalizedValue = value.trim().replace(/^#/, '').toLowerCase();
    const exactTask = tasks.find((task) =>
      taskReference(task).toLowerCase() === normalizedValue
    );
    onChange({ srId: value, taskId: exactTask?.id ?? null });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, Math.max(matchingTasks.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && matchingTasks[activeIndex]) {
      event.preventDefault();
      selectTask(matchingTasks[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="daily-task-reference-combobox" ref={rootRef}>
      <div className="daily-task-reference-control">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && matchingTasks[activeIndex]
            ? `${listId}-${matchingTasks[activeIndex].id}`
            : undefined}
          autoComplete="off"
          maxLength={150}
          placeholder="Search or enter a Validation ID"
          value={query}
          required={required}
          onFocus={() => setOpen(true)}
          onChange={(event) => handleInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="daily-task-reference-toggle"
          aria-label={open ? 'Close Work Allotted options' : 'Show Work Allotted options'}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >⌄</button>
      </div>
      {open ? (
        <div className="daily-task-reference-options" id={listId} role="listbox" aria-label="Work Allotted tasks">
          {matchingTasks.length ? matchingTasks.map((task, index) => (
            <button
              type="button"
              id={`${listId}-${task.id}`}
              key={task.id}
              role="option"
              aria-selected={task.id === selectedTask?.id}
              className={index === activeIndex ? 'active' : ''}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectTask(task)}
            >
              <span className="daily-task-reference-option-id">{taskReference(task) || 'No V-ID'}</span>
              <span className="daily-task-reference-option-copy">
                <strong>{task.task}</strong>
                <small>{[task.mail_subject, task.work_description].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          )) : (
            <p className="daily-task-reference-empty">
              {tasks.length
                ? 'No assigned work matches your search. You can enter this Validation ID manually.'
                : 'No work has been allotted. You can enter a Validation ID manually.'}
            </p>
          )}
          {matchingTasks.length === 60 && tasks.length > 60 ? (
            <p className="daily-task-reference-hint">Showing 60 results. Type to narrow the list.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default DailyTaskAllottedWorkCombobox;
