import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { DailyTaskValidationCheck } from './dailyTasksApi';
import './DailyTaskReferenceCombobox.css';

type Props = {
  id: string;
  srId: string | null;
  validationCheckId: number | null;
  checks: DailyTaskValidationCheck[];
  onChange: (value: { srId: string; validationCheckId: number | null }) => void;
};

const optionLabel = (check: DailyTaskValidationCheck) =>
  check.validation_id ? `${check.validation_id} · ${check.test_item}` : check.test_item;

const DailyTaskReferenceCombobox: React.FC<Props> = ({
  id,
  srId,
  validationCheckId,
  checks,
  onChange,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState(srId || '');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const selectedCheck = checks.find((check) => check.id === validationCheckId);
  const selectedLabel = selectedCheck ? optionLabel(selectedCheck) : '';
  const listId = `${id}-options`;

  useEffect(() => {
    setQuery(selectedLabel || srId || '');
  }, [selectedLabel, srId]);

  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick);
  }, [open]);

  const matchingChecks = useMemo(() => {
    const normalizedQuery = query.trim().replace(/^#/, '').replace(/[·]/g, ' ').replace(/\s+/g, ' ').toLowerCase();
    const matches = normalizedQuery
      ? checks.filter((check) => [
        check.validation_id || '',
        check.test_item,
        check.sheet_name,
        check.category,
        check.subcategory,
        check.platform_model || '',
      ].join(' ').toLowerCase().includes(normalizedQuery))
      : checks;
    return matches.slice(0, 60);
  }, [checks, query]);

  const selectCheck = (check: DailyTaskValidationCheck) => {
    setQuery(optionLabel(check));
    setOpen(false);
    onChange({ srId: check.validation_id || '', validationCheckId: check.id });
  };

  const handleInputChange = (value: string) => {
    setQuery(value);
    setActiveIndex(0);
    setOpen(true);
    const normalizedValue = value.trim().replace(/^#/, '').toLowerCase();
    const exactCheck = checks.find((check) =>
      check.validation_id?.toLowerCase() === normalizedValue
    );
    onChange({
      srId: exactCheck ? exactCheck.validation_id || '' : value,
      validationCheckId: exactCheck?.id ?? null,
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, Math.max(matchingChecks.length - 1, 0)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open && matchingChecks[activeIndex]) {
      event.preventDefault();
      selectCheck(matchingChecks[activeIndex]);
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
          aria-activedescendant={open && matchingChecks[activeIndex]
            ? `${listId}-${matchingChecks[activeIndex].id}`
            : undefined}
          autoComplete="off"
          maxLength={150}
          placeholder="Search or enter an SR-ID"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => handleInputChange(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="daily-task-reference-toggle"
          aria-label={open ? 'Close validation ID options' : 'Show validation ID options'}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >⌄</button>
      </div>
      {open ? (
        <div className="daily-task-reference-options" id={listId} role="listbox" aria-label="Validation IDs">
          {matchingChecks.length ? matchingChecks.map((check, index) => (
            <button
              type="button"
              id={`${listId}-${check.id}`}
              key={check.id}
              role="option"
              aria-selected={check.id === validationCheckId}
              className={index === activeIndex ? 'active' : ''}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => selectCheck(check)}
            >
              <span className="daily-task-reference-option-id">{check.validation_id || 'No V-ID'}</span>
              <span className="daily-task-reference-option-copy">
                <strong>{check.test_item}</strong>
                <small>{[check.sheet_name, check.category, check.subcategory].filter(Boolean).join(' · ')}</small>
              </span>
            </button>
          )) : (
            <p className="daily-task-reference-empty">
              {checks.length ? 'No validation IDs match your search.' : 'No validation IDs are available.'}
            </p>
          )}
          {matchingChecks.length === 60 && checks.length > 60 ? (
            <p className="daily-task-reference-hint">Showing 60 results. Type to narrow the list.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default DailyTaskReferenceCombobox;
