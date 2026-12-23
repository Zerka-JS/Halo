import { useMemo, useState } from "react";
import { ArrowRight, BookmarkPlus, Columns3, LayoutGrid, Moon, PanelBottomClose, Trash2, Volume2 } from "lucide-react";
import { AMBIANCES, currentAmbiance } from "../../lib/ambiances";
import { applyLook, saveProfile, updateSettings, useSettings, type Profile, type Settings } from "../../lib/settings";
import { useActive } from "../../lib/active";
import { useNav } from "../../lib/nav";
import DesktopPreview from "../../components/DesktopPreview";
import { Btn, Choice, KeyCombo, Row, Section, TextInput } from "../../components/ui";

function Quick({ icon, label, on, onClick }: { icon: React.ReactNode; label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="halo-press flex min-w-0 flex-1 items-center gap-2.5 rounded-[12px] px-3.5 py-2.5 text-left text-[12.5px] font-semibold"
      style={on ? { background: "var(--accent)", color: "var(--accent-fg)" } : { background: "var(--surface-3)" }}>
      {icon}<span className="truncate">{label}</span>
    </button>
  );
}

function ProfileCard({ p, s }: { p: Profile; s: Settings }) {
  const look = useMemo(() => ({ ...s, ...p.data }) as Settings, [p, s]);
  const [armed, setArmed] = useState(false);
  return (
    <div className="relative" onMouseLeave={() => setArmed(false)}>
      <Choice on={false} onClick={() => applyLook(p.data)} title={p.name} desc={p.at ? new Date(p.at).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : undefined}>
        <DesktopPreview s={look} />
      </Choice>
      <button type="button" aria-label={armed ? `Confirmer la suppression de ${p.name}` : `Supprimer ${p.name}`} title={armed ? "Cliquer encore pour supprimer" : "Supprimer"}
        onClick={() => { if (armed) updateSettings((x) => ({ ...x, profiles: x.profiles.filter((y) => y.id !== p.id) })); else setArmed(true); }}
        className="absolute right-2 top-2 flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-semibold text-white" style={{ background: armed ? "#d02828" : "rgb(0 0 0 / .55)" }}>
        <Trash2 size={13} />{armed && "Supprimer ?"}
      </button>
    </div>
  );
}

export default function HomePage() {
  const s = useSettings();
  const active = useActive();
  const nav = useNav();
  const [name, setName] = useState("");
  const cur = currentAmbiance(s);
  const cards = useMemo(() => AMBIANCES.map((a) => ({ a, look: { ...s, ...a.look(s) } as Settings })), [s]);
  const save = () => { saveProfile(name || `Mon ambiance ${s.profiles.length + 1}`); setName(""); };

  return (
    <>
      <div className="st-card mb-7">
        <DesktopPreview s={s} animated={active && s.wallpaper.animated} h={760} />
        <div className="flex flex-wrap gap-2 p-3">
          <Quick icon={<Columns3 size={16} />} label="Pavage" on={s.tiling.on} onClick={() => updateSettings((x) => ({ ...x, tiling: { ...x.tiling, on: !x.tiling.on } }))} />
          <Quick icon={<Moon size={16} />} label="Thème sombre" on={s.theme !== "light"} onClick={() => updateSettings((x) => ({ ...x, theme: x.theme === "light" ? "dark" : "light" }))} />
          <Quick icon={<PanelBottomClose size={16} />} label="Dock discret" on={s.dock.autohide} onClick={() => updateSettings((x) => ({ ...x, dock: { ...x.dock, autohide: !x.dock.autohide } }))} />
          <Quick icon={<LayoutGrid size={16} />} label="Widgets" on={s.desktop.widgets} onClick={() => updateSettings((x) => ({ ...x, desktop: { ...x.desktop, widgets: !x.desktop.widgets } }))} />
        </div>
      </div>

      <Section plain title="Ambiances" desc="Un clic change tout le bureau : couleurs, barre, dock, fenêtres et fond. Tes épingles et tes widgets restent en place, et Ctrl Z revient en arrière.">
        <div role="radiogroup" aria-label="Ambiance" className="st-two">
          {cards.map(({ a, look }) => (
            <Choice key={a.id} on={cur === a.id} onClick={() => applyLook(a.look(s))} title={a.name} desc={a.desc}><DesktopPreview s={look} /></Choice>
          ))}
        </div>
      </Section>

      <Section plain title="Mes ambiances" desc="Enregistre l'allure actuelle pour la retrouver plus tard, jusqu'à douze.">
        {s.profiles.length > 0 && <div className="st-two mb-3">{s.profiles.map((p) => <ProfileCard key={p.id} p={p} s={s} />)}</div>}
        <div className="flex gap-2">
          <TextInput label="Nom de l'ambiance" value={name} onChange={setName} placeholder="Nom de l'ambiance" width={240} />
          <Btn onClick={save} disabled={s.profiles.length >= 12}><BookmarkPlus size={14} />Enregistrer l'allure actuelle</Btn>
        </div>
      </Section>

      <Section title="Les bons réflexes" action={<button type="button" onClick={() => nav("shortcuts")} className="st-ghost flex items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium">Tous les raccourcis<ArrowRight size={13} /></button>}>
        <Row label="Vue d'ensemble" hint="Tous les espaces et leurs fenêtres ; tape pour chercher une application."><KeyCombo accel="Mod+O" mod={s.keys.mod} /></Row>
        <Row label="Changer de colonne" off={!s.tiling.on}><KeyCombo accel="Mod+Left" mod={s.keys.mod} /></Row>
        <Row label="Changer d'espace de travail" off={!s.tiling.on}><KeyCombo accel="Mod+PageDown" mod={s.keys.mod} /></Row>
        <Row label="Recherche"><KeyCombo accel={s.shortcuts.search} /></Row>
      </Section>

      <p className="flex items-center gap-2 px-1 text-[12px] mono-dim"><Volume2 size={13} />Chaque changement s'applique tout de suite et s'enregistre seul.</p>
    </>
  );
}
