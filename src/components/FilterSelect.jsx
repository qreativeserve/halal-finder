import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, X } from 'lucide-react';

export default function FilterSelect({
  value,
  onChange,
  options = [],
  allLabel = 'All',
  allValue = 'all',
  icon: Icon,
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const isFiltered = Boolean(value && value !== allValue);
  const currentLabel = isFiltered ? value : allLabel;

  const handleSelect = (val) => {
    onChange(val);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`h-8 px-3 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
          isFiltered
            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
        }`}
      >
        {Icon && <Icon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />}
        <span>{currentLabel}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <>
          {/* Backdrop khusus layar HP */}
          <div
            onClick={() => setOpen(false)}
            className="sm:hidden fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-[900]"
          />

          {/* Bottom sheet di HP, Popover di Desktop */}
          <div className="fixed sm:absolute inset-x-0 bottom-0 sm:inset-auto sm:left-0 sm:top-full sm:mt-1.5 z-[950] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 sm:min-w-[210px] max-h-[65dvh] sm:max-h-72 flex flex-col overflow-hidden">
            {/* Header Bottom Sheet Mobile */}
            <div className="sm:hidden px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <span className="font-bold text-sm text-slate-900">
                {allLabel}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto p-1.5 divide-y divide-slate-50">
              <button
                type="button"
                onClick={() => handleSelect(allValue)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                  !isFiltered
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{allLabel}</span>
                {!isFiltered && (
                  <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
              </button>

              {options.map((opt) => {
                const active = value === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelect(opt)}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-left text-xs font-semibold flex items-center justify-between transition cursor-pointer ${
                      active
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span>{opt}</span>
                    {active && (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
