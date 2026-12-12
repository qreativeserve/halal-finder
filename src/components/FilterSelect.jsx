import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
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
  const [desktopPos, setDesktopPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef(null);

  useEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      setDesktopPos({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 228)),
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, [open]);

  const isFiltered = Boolean(value && value !== allValue);
  const currentLabel = isFiltered ? value : allLabel;

  const handleSelect = (val) => {
    onChange(val);
    setOpen(false);
  };

  const dropdownLayer = open
    ? createPortal(
        <div className="fixed inset-0 z-[1200]">
          {/* Backdrop gelap */}
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-slate-900/45 sm:bg-transparent backdrop-blur-[1px] sm:backdrop-blur-none"
          />

          {/* Bottom sheet di HP, Popover mengambang di Desktop */}
          <div
            style={
              typeof window !== 'undefined' && window.innerWidth >= 640
                ? { top: `${desktopPos.top}px`, left: `${desktopPos.left}px` }
                : undefined
            }
            className="fixed inset-x-0 bottom-0 sm:inset-auto z-[1210] bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 sm:w-[220px] max-h-[70dvh] sm:max-h-72 flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
          >
            {/* Header Bottom Sheet Mobile */}
            <div className="sm:hidden px-5 py-3.5 border-b border-slate-100 flex items-center justify-between shrink-0">
              <span className="font-bold text-sm text-slate-900">
                {allLabel}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-2 space-y-0.5">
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
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`h-8 px-3 rounded-full text-xs font-semibold border flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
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
      {dropdownLayer}
    </>
  );
}
