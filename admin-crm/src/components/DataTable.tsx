import { useEffect, useState, type ReactNode } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import type { ListParams, Page } from '../data/types';
import { ErrorBox, Skeleton } from './ui';

export interface Column<T> { key: string; header: string; sortable?: boolean; className?: string; render(row: T): ReactNode }
/** `labels` replaces what an option shows (key is the option value; key '' is the "all" entry), e.g. to add a count. The value sent stays the same. */
export interface FilterDef { key: string; label: string; options: string[]; labels?: Record<string, string> }

export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

/** Server-style table: the parent supplies fetch(params); search, filters, sort and paging are all params. */
export function DataTable<T extends { id: string | number }>(props: {
  name: string; columns: Column<T>[]; filters?: FilterDef[]; searchPlaceholder?: string; pageSize?: number;
  fetch(p: ListParams): Promise<Page<T>>; onRow?(row: T): void; initialFilters?: Record<string, string>;
  empty?: string; refreshKey?: unknown;
  /** Adds From and To date boxes. They are sent as filters `from` and `to` (yyyy-mm-dd). */
  dateRange?: boolean;
  /** Filters the page holds itself (for example a picked vendor), sent with every request. The Clear button also calls `onClear`. */
  pinned?: Record<string, string>; onClear?(): void;
  /** Extra controls at the right end of the toolbar. Gets the current search, filters and sort, e.g. for an export button. */
  toolbarExtra?(params: ListParams): ReactNode;
}) {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Record<string, string>>(props.initialFilters ?? {});
  const [sort, setSort] = useState<ListParams['sort']>();
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const pageSize = props.pageSize ?? 15;
  const pinnedKey = JSON.stringify(props.pinned ?? {});
  useEffect(() => setPage(1), [dq, filters, sort, pinnedKey]);

  const params: ListParams = { q: dq, filters: { ...filters, ...props.pinned }, sort, page, pageSize };
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: [props.name, params, props.refreshKey], queryFn: () => props.fetch(params), placeholderData: keepPreviousData,
  });
  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;

  function toggleSort(key: string) {
    if (sort?.key !== key) setSort({ key, dir: 'asc' });
    else setSort(sort.dir === 'asc' ? { key, dir: 'desc' } : undefined);
  }

  return (
    <div className="tablewrap">
      <div className="toolbar">
        <input className="input" style={{ width: 240 }} placeholder={props.searchPlaceholder ?? 'Search'} aria-label="Search"
          value={q} onChange={(e) => setQ(e.target.value)} />
        {props.filters?.map((f) => (
          <select key={f.key} className="input" aria-label={f.label} value={filters[f.key] ?? ''}
            onChange={(e) => setFilters({ ...filters, [f.key]: e.target.value })}>
            <option value="">{f.labels?.[''] ?? `${f.label}: all`}</option>
            {f.options.map((o) => <option key={o} value={o}>{f.labels?.[o] ?? o}</option>)}
          </select>
        ))}
        {props.dateRange && (['from', 'to'] as const).map((k) => (
          <label key={k} className="row small muted" style={{ gap: 4 }}>{k === 'from' ? 'From' : 'To'}
            <input type="date" className="input" value={filters[k] ?? ''} min={k === 'to' ? filters.from || undefined : undefined} max={k === 'from' ? filters.to || undefined : undefined}
              onChange={(e) => setFilters({ ...filters, [k]: e.target.value })} />
          </label>
        ))}
        {(q || Object.values(params.filters ?? {}).some(Boolean)) && (
          <button className="btn sm ghost" onClick={() => { setQ(''); setFilters({}); props.onClear?.(); }}>Clear</button>
        )}
        <span className="grow" />{isFetching && <span className="muted small">Updating...</span>}
        {props.toolbarExtra?.(params)}
      </div>
      {error ? <div style={{ padding: 12 }}><ErrorBox error={error} retry={() => refetch()} /></div> : isLoading ? <Skeleton n={6} /> : (
        <>
          <table>
            <thead>
              <tr>
                {props.columns.map((c) => (
                  <th key={c.key} className={c.sortable ? 'sortable' : ''}
                    aria-sort={sort?.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    onClick={() => c.sortable && toggleSort(c.key)}>
                    {c.header}{sort?.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data?.rows.map((r) => (
                <tr key={r.id} className={props.onRow ? 'click' : ''} onClick={() => props.onRow?.(r)}>
                  {props.columns.map((c) => <td key={c.key} className={c.className}>{c.render(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {data?.rows.length === 0 && <div className="empty">{props.empty ?? 'Nothing matches. Clear the filters to see everything.'}</div>}
          <div className="pager">
            <span>{data?.total ?? 0} total</span>
            <span className="row">
              <button className="btn sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {pages}</span>
              <button className="btn sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
