'use client';

import { useEffect, useState } from 'react';
import { UserRow } from '@/entities/user';
import { api, unwrap, type UserSummary } from '@/shared/api';
import { Field } from '@/shared/ui';
import { createSuggester, type Suggester } from '../model/suggest';

const DELAY_MS = 200;

export const PeopleSearch = () => {
  const [found, setFound] = useState<{ query: string; items: readonly UserSummary[] }>();
  const [suggester, setSuggester] = useState<Suggester>();
  useEffect(() => {
    const created = createSuggester({
      search: (q) => unwrap(api.GET('/api/search/users', { params: { query: { q } } })),
      delayMs: DELAY_MS,
      show: (query, result) => {
        setFound(result && { query, items: result.items });
      },
    });
    setSuggester(created);
    return created.stop;
  }, []);
  return (
    <div className="flex flex-col gap-3">
      <Field
        label="Search people"
        type="search"
        placeholder="Name or username"
        maxLength={50}
        autoComplete="off"
        onChange={(event) => suggester?.type(event.target.value)}
      />
      <ul aria-live="polite">
        {found?.items.map((user) => (
          <li key={user.id} data-testid="search-result">
            <UserRow user={user} />
          </li>
        ))}
      </ul>
      {found?.items.length === 0 && <p className="text-neutral-600">Nobody found</p>}
    </div>
  );
};
