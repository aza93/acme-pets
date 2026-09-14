'use client';

import { useAdminOverlay } from '@/app/admin/_components/useAdminOverlay';

// Admin UI is intentionally French-only — internal back-office, not customer
// facing. Hardcoded FR strings here are by design; do not move to next-intl.

import { useEffect, useRef, useState } from 'react';

// User-filter combobox shared by the admin filter bars (audit journal, bug
// reports…). It stays a PLAIN text input for the parent — `value`/`onChange`
// carry raw text and the server pages keep matching it with `contains` — the
// dropdown only offers real accounts to pick from, so support stops
// hand-typing emails from memory. Picking a row writes the account's email
// into the field: readable in the URL, and matched by every consumer.

type UserSuggestion = {
  id: string;
  email: string;
  name: string | null;
};

type Props = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
};

export function UserSearchSelect({ id, value, onChange, placeholder, className }: Props) {
  const [suggestions, setSuggestions] = useState<UserSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  useAdminOverlay({ open, onClose: () => setOpen(false), contentRef: containerRef });
  // Out-of-order responses: a slow "fil" reply must never overwrite the
  // list for the "filou" already typed. Only the latest request may land.
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!open) {
      return;
    }

    const seq = ++requestSeqRef.current;
    const controller = new AbortController();

    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/admin/users/search?q=${encodeURIComponent(value.trim())}`,
          { signal: controller.signal },
        );
        if (!response.ok) return;
        const data = (await response.json()) as { users?: UserSuggestion[] };
        if (seq !== requestSeqRef.current) return;
        setSuggestions(Array.isArray(data.users) ? data.users : []);
        setHighlighted(-1);
      } catch {
        // Aborted or offline: keep whatever list is already shown.
      }
    }, 200);

    return () => {
      window.clearTimeout(timeoutId);
      controller.abort();
    };
  }, [open, value]);

  // Close on any press outside the component (the input keeps its own blur
  // behaviour: mousedown on an option fires before blur would).
  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [open]);

  function pick(user: UserSuggestion) {
    onChange(user.email);
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) {
      if (event.key === 'ArrowDown') {
        setOpen(true);
      }
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlighted((current) => (current + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlighted((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === 'Enter' && highlighted >= 0) {
      event.preventDefault();
      pick(suggestions[highlighted]);
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-listbox`}
        aria-autocomplete="list"
        autoComplete="off"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className={
          className ??
          'w-full px-3 py-2 bg-zinc-900/50 border border-white/10 rounded-lg text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:ring-2 focus:ring-orange-500/40'
        }
      />
      {open && suggestions.length > 0 && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute z-30 mt-1 w-full max-h-64 overflow-y-auto rounded-lg border border-white/10 bg-zinc-900 shadow-xl shadow-black/40"
        >
          {suggestions.map((user, index) => (
            <li key={user.id} role="option" aria-selected={index === highlighted}>
              <button
                type="button"
                // Keep input focus during a tap; click also supports keyboard activation.
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => pick(user)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setHighlighted(index);
                }}
                className={`block w-full px-3 py-2 text-left ${
                  index === highlighted ? 'bg-white/10' : ''
                }`}
              >
                <span className="block truncate text-sm text-zinc-100">{user.email}</span>
                {user.name ? (
                  <span className="block truncate text-xs text-zinc-500">{user.name}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
