import { useEffect, useId, useRef, useState } from "react";
import { matchOptions } from "./pickerOptions";

function Icon({ name, className = "" }) {
  const paths = {
    chevron: "m7 10 5 5 5-5", search: "m20 20-4-4m2-5A7 7 0 1 1 4 11a7 7 0 0 1 14 0Z", check: "m5 12 4 4L19 6",
    team: "M4 20v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z",
  };
  return <svg aria-hidden="true" className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}


function Marker({ option }) {
  return <span aria-hidden="true" className={`picker-marker ${option.badge === "Coach" ? "picker-marker-coach" : ""}`}>{option.initials || <Icon name="team" />}</span>;
}

// A button opens a non-modal searchable combobox. Focus remains in the input
// while aria-activedescendant identifies the keyboard-highlighted option.
export default function SmartPicker({ label, options, value, onChange, placeholder = "Select an option", className = "", align = "right" }) {
  const id = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const search = useRef(null);
  const optionNodes = useRef(new Map());
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [placement, setPlacement] = useState({ left: 0, up: false, maxHeight: 320 });
  const selected = options.find(option => option.value === value);
  const visible = matchOptions(options, query);
  const current = Math.min(active, Math.max(0, visible.length - 1));
  const activeOption = visible[current];
  const optionId = index => `${id}-option-${index}`;

  function close(restoreFocus = false) {
    setOpen(false);
    setQuery("");
    if (restoreFocus) trigger.current?.focus();
  }

  function show() {
    if (!options.length) return;
    const rect = root.current.getBoundingClientRect();
    const width = Math.min(368, window.innerWidth - 32);
    const preferred = align === "left" || window.innerWidth < 640 ? rect.left : rect.right - width;
    const left = Math.max(12, Math.min(preferred, window.innerWidth - width - 12)) - rect.left;
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const up = below < 250 && above > below;
    setPlacement({ left, up, maxHeight: Math.max(96, Math.min(320, (up ? above : below) - 90)) });
    setQuery("");
    setActive(Math.max(0, options.findIndex(option => option.value === value)));
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    search.current?.focus({ preventScroll: true });
    const outside = event => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const resize = () => setOpen(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("resize", resize);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("resize", resize); };
  }, [open]);

  useEffect(() => {
    if (open && activeOption) optionNodes.current.get(activeOption.value)?.scrollIntoView({ block: "nearest" });
  }, [open, activeOption]);

  function choose(option) {
    if (!option) return;
    close(true);
    if (value !== option.value) onChange(option.value);
  }

  return <div ref={root} className={`smart-picker ${className}`} onBlur={event => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
  }}>
    <span className="picker-label" id={`${id}-label`}>{label}</span>
    <button type="button" ref={trigger} className="picker-trigger" aria-labelledby={`${id}-label ${id}-selected`}
      aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? `${id}-dialog` : undefined}
      disabled={!options.length} onClick={() => open ? close() : show()} onKeyDown={event => {
        if (["ArrowDown", "ArrowUp"].includes(event.key)) { event.preventDefault(); show(); }
      }}>
      {selected && <Marker option={selected} />}
      <span id={`${id}-selected`} className="picker-copy"><span className="picker-primary">{selected?.label || placeholder}</span>
        {selected?.detail && <span className="picker-secondary">{selected.detail}</span>}</span>
      {selected?.badge && <span className="picker-pill picker-pill-trigger">{selected.badge}</span>}
      <Icon name="chevron" className={`picker-chevron ${open ? "is-open" : ""}`} />
    </button>
    {open && <div className={`picker-popover ${placement.up ? "picker-up" : ""}`} style={{ left: placement.left, right: "auto", "--picker-results-max": `${placement.maxHeight}px` }} role="dialog" aria-label={`Choose ${label.toLowerCase()}`} id={`${id}-dialog`}>
      <div className="picker-search-wrap"><Icon name="search" />
        <input ref={search} role="combobox" aria-label={`Search ${label.toLowerCase()}`} aria-autocomplete="list" aria-expanded="true"
          aria-controls={`${id}-list`} aria-activedescendant={activeOption ? optionId(current) : undefined} autoComplete="off"
          value={query} placeholder={`Search ${label.toLowerCase()}…`} onChange={event => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={event => {
            if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault(); const delta = event.key === "ArrowDown" ? 1 : -1;
              setActive(Math.max(0, Math.min(current + delta, visible.length - 1)));
            }
            if (event.key === "Enter") { event.preventDefault(); choose(activeOption); }
          }} />
      </div>
      <div className="picker-results" role="listbox" aria-labelledby={`${id}-label`} id={`${id}-list`}>
        {visible.map((option, index) => <div key={option.value} id={optionId(index)} role="option" aria-selected={value === option.value}
          ref={node => { if (node) optionNodes.current.set(option.value, node); else optionNodes.current.delete(option.value); }}
          className={`picker-option ${index === current ? "picker-active" : ""}`} onPointerMove={() => setActive(index)}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)}>
          <Marker option={option} /><span className="picker-copy"><span className="picker-primary">{option.label}</span>
            {option.detail && <span className="picker-secondary">{option.detail}</span>}</span>
          {option.badge && <span className="picker-pill">{option.badge}</span>}
          {value === option.value && <Icon name="check" className="picker-check" />}
        </div>)}
      </div>
      {!visible.length && <p role="status" className="picker-empty">No matching results. Try a different search.</p>}
      <div className="picker-footer"><span>{visible.length} {visible.length === 1 ? "option" : "options"}</span><span>↑ ↓ Navigate · Enter select</span></div>
    </div>}
  </div>;
}
