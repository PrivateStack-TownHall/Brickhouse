import { FilterX } from 'lucide-react';
import SearchInput from './SearchInput';

/** Search + filter row above a table, with a Clear filters action and optional right toolbar. */
export default function FilterBar({ search, onSearch, placeholder, searchSize, active, onClear, clearLabel = 'Clear filters', right, children }) {
  const clear = active && (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClear} title={clearLabel} aria-label={clearLabel}>
      <FilterX size={15} /><span>{clearLabel}</span>
    </button>
  );
  return (
    <div className="bh-filterbar">
      {onSearch && (
        <div className="bh-filter-search">
          <SearchInput className="bh-search" size={searchSize} value={search} onChange={onSearch} placeholder={placeholder} />
          {clear}
        </div>
      )}
      {children}
      {!onSearch && clear}
      {right && <div className="bh-toolbar-right">{right}</div>}
    </div>
  );
}
