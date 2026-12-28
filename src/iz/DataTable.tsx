import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import * as React from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, MoreVertical } from 'lucide-react'
import { useApp } from './components'
import { isAppMode } from './appmode'

export interface DataColumn<T> {
  key?: string
  label: string
  sortValue?: (row: T) => string | number | null | undefined
  render: (row: T) => ReactNode
}

export interface TableSelection<T> {
  isSelected: (row: T) => boolean
  toggle: (row: T) => void
  toggleAll: (rows: T[]) => void
  allSelected: boolean
  label?: (count: number) => string
}

interface DataTableProps<T> {
  rows: T[]
  columns: DataColumn<T>[]
  rowKey: (row: T) => string | number
  rowLabel?: (row: T) => string
  searchText?: (row: T) => string
  searchPlaceholder?: string
  actions?: (row: T) => ReactNode
  actionsPosition?: 'inline' | 'dropdown'
  selection?: TableSelection<T>
  toolbar?: ReactNode
  pageSize?: number
  initialSort?: string
  empty?: ReactNode
  busy?: boolean
  showSearch?: boolean
  /** Regroupement facultatif, ex. les bus par ligne. */
  groupBy?: (row: T) => string
  groupLabel?: (key: string, rows: T[]) => ReactNode
}

const PAGE_SIZE = 60

function fallbackText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value)
    } catch {
      return ''
    }
  }
  return String(value)
}

function compareValues(a: unknown, b: unknown): number {
  const left = a == null ? '' : a
  const right = b == null ? '' : b
  if (typeof left === 'number' && typeof right === 'number') return left - right
  return String(left).localeCompare(String(right), 'fr', { numeric: true, sensitivity: 'base' })
}

/**
 * Liste de donnees commune : recherche, tri, bascule liste/mosaique,
 * pagination par 60 et selection facultative.
 */
function ActionDropdown({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const clickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', clickOutside)
    return () => document.removeEventListener('mousedown', clickOutside)
  }, [])
  return (
    <div className="iz-actions-dropdown" style={{ position: 'relative' }}>
      <button type="button" className="iz-actions-dropdown-btn" onClick={() => setOpen(!open)} aria-haspopup="true" aria-expanded={open} aria-label="Actions">
        <MoreVertical size={18} />
      </button>
      <ul ref={menuRef} className={`iz-actions-dropdown-menu ${open ? 'open' : ''}`} role="menu">
        {React.Children.toArray(children).map((child, i) => (
          <li key={i} role="menuitem">
            {child}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DataTable<T>({
  rows, columns, rowKey, rowLabel, searchText, searchPlaceholder, actions, selection,
  toolbar, pageSize = PAGE_SIZE, initialSort = '', empty, busy, showSearch = true,
  actionsPosition = 'inline',
  onView,
  groupBy, groupLabel,
}: DataTableProps<T> & { onView?: (row: T) => void }) {
  const { t } = useApp()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState(initialSort)
  const [ascending, setAscending] = useState(true)
  // Application Android : la mosaique est le mode par defaut (moins de defilement).
  // Choix de vue retenu pendant la session ; en app Android, la mosaique par defaut.
  const [view, setView] = useState<'list' | 'grid' | 'group'>(() => {
    try {
      const memo = window.sessionStorage.getItem('izotra-table-view')
      if (memo === 'grid' || memo === 'list' || memo === 'group') return memo as 'list' | 'grid' | 'group'
    } catch { /* stockage indisponible */ }
    return isAppMode() ? 'grid' : 'list'
  })
  useEffect(() => {
    try { window.sessionStorage.setItem('izotra-table-view', view) } catch { /* stockage indisponible */ }
  }, [view])
  const [page, setPage] = useState(1)

  const sortable = useMemo(() => columns.filter((column) => column.sortValue), [columns])
  const sortColumn = useMemo(() => sortable.find((column) => (column.key ?? column.label) === sort), [sortable, sort])

  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase()
    const list = needle
      ? rows.filter((row) => {
          const text = searchText
            ? searchText(row)
            : Object.values(row as Record<string, unknown>).map(fallbackText).join(' ')
          return text.toLocaleLowerCase().includes(needle)
        })
      : rows
    if (!sortColumn?.sortValue) return list
    const direction = ascending ? 1 : -1
    return [...list].sort((a, b) => direction * compareValues(sortColumn.sortValue!(a), sortColumn.sortValue!(b)))
  }, [rows, query, sortColumn, ascending, searchText])

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const current = Math.min(page, pages)
  const start = (current - 1) * pageSize
  const visible = filtered.slice(start, start + pageSize)

  // oxlint-disable-next-line react/set-state-in-effect -- reinitalise la pagination quand les filtres changent
  useEffect(() => { setPage(1) }, [query, sort, ascending, rows])

  const groups = useMemo(() => {
    if (!groupBy) return []
    const map = new Map<string, T[]>()
    for (const row of filtered) {
      const key = groupBy(row)
      const list = map.get(key)
      if (list) list.push(row)
      else map.set(key, [row])
    }
    return [...map.entries()].sort(([a], [b]) => compareValues(a, b))
  }, [filtered, groupBy])

  const pageRowsSelectable = selection && visible.length > 0

  const listTable = (list: T[], scoped = false) => (
    <div className="iz-table-wrap iz-stacked-wrap" aria-busy={busy}>
      <table className="iz-table iz-table-stacked">
        <thead>
          <tr>
            {selection && (
              <th className="iz-select-cell">
                <input
                  type="checkbox"
                  checked={scoped ? list.length > 0 && list.every(selection.isSelected) : selection.allSelected}
                  disabled={!pageRowsSelectable}
                  onChange={() => selection.toggleAll(list)}
                  aria-label={scoped ? t('common.selectAllGroup') : t('common.selectAll')}
                />
              </th>
            )}
            {columns.map((column) => <th key={column.key ?? column.label}>{column.label}</th>)}
            {actions && <th>{t('common.actions')}</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((row) => {
            const key = rowKey(row)
            return (
              <tr key={key} className={selection?.isSelected(row) ? 'iz-row-selected' : undefined}>
                {selection && (
                  <td className="iz-select-cell" data-label={t('table.selection')}>
                    <input
                      type="checkbox"
                      checked={selection.isSelected(row)}
                      onChange={() => selection.toggle(row)}
                      aria-label={t('common.selectRow', { name: rowLabel?.(row) ?? key })}
                    />
                  </td>
                )}
                {columns.map((column) => (
                  <td key={column.key ?? column.label} data-label={column.label}>{column.render(row)}</td>
                ))}
                {actions && (
                  <td className="iz-actions-cell" data-label={t('common.actions')}>
                    <div className="iz-actions-group">
                      {actionsPosition === 'dropdown' ? (
                        <ActionDropdown>{actions(row)}</ActionDropdown>
                      ) : (
                        actions(row)
                      )}
                    </div>
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )

  const gridCards = (list: T[]) => (
    <div className="iz-mosaic" aria-busy={busy}>
      {list.map((row) => {
        const key = rowKey(row)
        const handleClick = () => onView?.(row)
        return (
          <article
            key={key}
            className={`iz-mosaic-card ${selection?.isSelected(row) ? 'iz-row-selected' : ''} ${onView ? 'clickable' : ''}`}
            onClick={onView ? handleClick : undefined}
            tabIndex={onView ? 0 : undefined}
            onKeyDown={onView ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick() } } : undefined}
          >
            {selection && (
              <label className="iz-mosaic-select">
                <input type="checkbox" checked={selection.isSelected(row)} onChange={(e) => { e.stopPropagation(); selection.toggle(row) }} aria-label={t('common.selectRow', { name: rowLabel?.(row) ?? key })} />
                {t('common.select')}
              </label>
            )}
            <dl>
              {columns.map((column) => (
                <div key={column.key ?? column.label}>
                  <dt>{column.label}</dt>
                  <dd>{column.render(row)}</dd>
                </div>
              ))}
            </dl>
            {actions && <div className="iz-mosaic-actions">{actions(row)}</div>}
          </article>
        )
      })}
    </div>
  )

  return (
    <>
      <div className="iz-list-tools">
        {showSearch && (
          <span className="iz-list-search-wrap">
            <input
              className="iz-input iz-list-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={searchPlaceholder ?? t('common.search')}
              aria-label={t('common.search')}
            />
            {query && (
              <button type="button" className="iz-list-search-clear" onClick={() => setQuery('')} aria-label={t('common.clear')} title={t('common.clear')}>×</button>
            )}
          </span>
        )}
        {sortable.length > 0 && (
          <div className="iz-flex iz-list-sort">
            <select className="iz-select" value={sort} onChange={(event) => setSort(event.target.value)} aria-label={t('common.sortAria')}>
              <option value="">{t('common.sort')}</option>
              {sortable.map((column) => (
                <option key={column.key ?? column.label} value={column.key ?? column.label}>{column.label}</option>
              ))}
            </select>
            <button
              type="button"
              className="iz-btn iz-btn-outline iz-btn-sm"
              disabled={!sort}
              onClick={() => setAscending((value) => !value)}
              aria-label={ascending ? t('common.asc') : t('common.desc')}
              title={ascending ? t('common.ascShort') : t('common.descShort')}
            >
              {ascending ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
            </button>
          </div>
        )}
        <div className="iz-view-toggle" role="group" aria-label={t('common.viewMode')}>
          <button type="button" className={`iz-btn iz-btn-sm ${view === 'list' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setView('list')} aria-pressed={view === 'list'}>{t('common.list')}</button>
          <button type="button" className={`iz-btn iz-btn-sm ${view === 'grid' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setView('grid')} aria-pressed={view === 'grid'}>{t('common.grid')}</button>
          {groupBy && <button type="button" className={`iz-btn iz-btn-sm ${view === 'group' ? 'iz-btn-primary' : 'iz-btn-outline'}`} onClick={() => setView('group')} aria-pressed={view === 'group'}>{t('table.groupBy')}</button>}
        </div>
        {toolbar}
      </div>

      {!filtered.length ? (empty ?? <div className="iz-list-empty">{query ? t('common.noResult') : t('common.noData')}</div>) : view === 'list' ? (
        listTable(visible)
      ) : view === 'grid' ? (
        gridCards(visible)
      ) : (
        <div className="iz-groups">
          {groups.map(([group, list]) => (
            <section className="iz-group" key={group}>
              <h3 className="iz-group-title">{groupLabel ? groupLabel(group, list) : `${group} · ${list.length}`}</h3>
              {listTable(list, true)}
            </section>
          ))}
        </div>
      )}

      {filtered.length > 0 && view !== 'group' && (
        <div className="iz-pagination">
          <span className="iz-small iz-muted">
            {t('common.rangeOf', { from: start + 1, to: Math.min(start + pageSize, filtered.length), total: filtered.length })}
            {selection?.label && ` · ${selection.label(visible.filter(selection.isSelected).length)}`}
          </span>
          <div className="iz-flex">
            <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={current <= 1} onClick={() => setPage(1)} aria-label={t('common.first')}><ChevronsLeft size={15} /></button>
            <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label={t('common.previous')}><ChevronLeft size={15} /></button>
            <span className="iz-small">{current} / {pages}</span>
            <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={current >= pages} onClick={() => setPage(current + 1)} aria-label={t('common.next')}><ChevronRight size={15} /></button>
            <button type="button" className="iz-btn iz-btn-outline iz-btn-sm" disabled={current >= pages} onClick={() => setPage(pages)} aria-label={t('common.last')}><ChevronsRight size={15} /></button>
          </div>
        </div>
      )}
    </>
  )
}
