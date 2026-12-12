import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useUiTranslation } from '../i18n/instance';
import { MaterialSymbol } from '../icons';
import { searchScaffoldPages, type SearchItem } from '../lib/scaffoldSearch';
import { useAppShell } from '../shell/appShell';

export function SearchBar() {
  const { searchPlaceholder, paths } = useAppShell();
  const { t } = useUiTranslation();
  const navigate = useNavigate();
  const resultsId = 'appbase-search-results';
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchItem[]>([]);
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  function runSearch(value: string) {
    const next = searchScaffoldPages(value, paths);
    setResults(next);
    setOpen(value.trim().length > 0);
  }

  function goTo(item: SearchItem) {
    navigate(item.path);
    setQuery('');
    setResults([]);
    setOpen(false);
  }

  function submitFirstMatch() {
    const first = results[0] ?? searchScaffoldPages(query, paths)[0];
    if (first) goTo(first);
  }

  return (
    <div ref={wrapperRef} className="relative">
      <form
        className="search-wrapper relative"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submitFirstMatch();
        }}
      >
        <input
          id="appbase-header-search"
          name="search"
          type="search"
          autoComplete="off"
          className="search-box w-52"
          placeholder={searchPlaceholder}
          aria-label={t('search.label')}
          aria-controls={resultsId}
          value={query}
          onChange={(event) => {
            const value = event.target.value;
            setQuery(value);
            runSearch(value);
          }}
          onFocus={() => {
            if (query.trim()) setOpen(true);
          }}
        />
        {query ? (
          <button
            type="button"
            className="text-muted hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2 text-lg"
            onClick={() => {
              setQuery('');
              setResults([]);
              setOpen(false);
            }}
            aria-label={t('search.clear')}
          >
            <MaterialSymbol name="close" style={{ fontSize: 20 }} />
          </button>
        ) : null}
      </form>

      {open ? (
        <div
          id={resultsId}
          role="region"
          aria-label={t('search.results')}
          className="search-results absolute top-full right-0 z-50 mt-1 w-72"
        >
          {results.length === 0 ? (
            <div className="search-results__empty text-muted text-sm">{t('search.noMatches')}</div>
          ) : (
            <ul className="custom-scroll max-h-80 overflow-y-auto">
              {results.map((item) => (
                <li key={item.id}>
                  <button type="button" className="search-result-item" onClick={() => goTo(item)}>
                    <span className="text-foreground text-sm">{item.title}</span>
                    <span className="text-muted text-xs">{item.hint}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
