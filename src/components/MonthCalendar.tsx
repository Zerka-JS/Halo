import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSettings } from "../lib/settings";

/** Calendrier du mois, avec navigation (clic sur l'heure de la barre du haut) */
export default function MonthCalendar({ now }: { now: Date }) {
  const locale = useSettings((s) => s.clock.locale) || undefined;
  const [off, setOff] = useState(0);
  const y = now.getFullYear(), m = now.getMonth();
  const first = useMemo(() => new Date(y, m + off, 1), [y, m, off]);
  const cells = useMemo(() => {
    const lead = (first.getDay() + 6) % 7; // lundi en premier
    return Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - lead + i));
  }, [first]);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: "narrow" })), [locale]);
  const today = now.toDateString();
  return (
    <div className="w-[272px] p-2" onWheel={(e) => setOff((o) => o + Math.sign(e.deltaY))}>
      <div className="px-2 pb-3 pt-1">
        <div className="text-[12px] capitalize mono-dim">{now.toLocaleDateString(locale, { weekday: "long" })}</div>
        <div className="text-[19px] font-semibold leading-tight">{now.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}</div>
      </div>
      <div className="mb-1 flex items-center justify-between">
        <button type="button" aria-label="Mois précédent" onClick={() => setOff((o) => o - 1)} className="rounded-full p-1.5 hover:bg-white/10"><ChevronLeft size={15} /></button>
        <button type="button" title="Revenir à aujourd'hui" onClick={() => setOff(0)} className="rounded-md px-2 py-0.5 text-[13px] font-semibold capitalize hover:bg-white/10">
          {first.toLocaleDateString(locale, { month: "long", ...(first.getFullYear() !== y ? { year: "numeric" as const } : {}) })}</button>
        <button type="button" aria-label="Mois suivant" onClick={() => setOff((o) => o + 1)} className="rounded-full p-1.5 hover:bg-white/10"><ChevronRight size={15} /></button>
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center text-[12px]">
        {days.map((d, i) => <span key={i} className="py-1 text-[11px] mono-dim">{d}</span>)}
        {cells.map((d) => {
          const on = d.toDateString() === today, other = d.getMonth() !== first.getMonth();
          return (
            <span key={d.getTime()} aria-current={on ? "date" : undefined} className="mx-auto flex h-8 w-8 items-center justify-center rounded-full tabular-nums"
              style={on ? { background: "var(--accent)", color: "var(--accent-fg)", fontWeight: 600 } : other ? { opacity: 0.35 } : undefined}>{d.getDate()}</span>
          );
        })}
      </div>
    </div>
  );
}
