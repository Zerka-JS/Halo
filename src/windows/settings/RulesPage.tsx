import { useState } from "react";
import { AppWindow, Plus, Trash2 } from "lucide-react";
import { newId, updateSettings, useSettings, type TileRule } from "../../lib/settings";
import { useExeIcons, useRunningApps } from "../../hooks/useRunningApps";
import { Btn, Notice, PageHeader, Row, Section, Select, TextInput } from "../../components/ui";

const MODES: { value: TileRule["mode"]; label: string }[] = [
  { value: "float", label: "Laisser flotter" }, { value: "tile", label: "Toujours ranger" }, { value: "ignore", label: "Ne jamais toucher" },
];
const WIDTHS = [{ value: "0", label: "Largeur habituelle" }, { value: "0.3333", label: "⅓ de l'écran" }, { value: "0.5", label: "½" }, { value: "0.6667", label: "⅔" }, { value: "1", label: "Pleine largeur" }];
const SPACES = [{ value: "0", label: "Espace affiché" }, ...Array.from({ length: 9 }, (_, i) => ({ value: String(i + 1), label: `Espace ${i + 1}` }))];

export default function RulesPage({ active }: { active: boolean }) {
  const rules = useSettings((s) => s.tiling.rules);
  const on = useSettings((s) => s.tiling.on);
  const apps = useRunningApps(active ? 3000 : 60_000);
  const icons = useExeIcons(apps.map((a) => a.path));
  const [exe, setExe] = useState("");
  const setRules = (fn: (r: TileRule[]) => TileRule[]) => updateSettings((s) => ({ ...s, tiling: { ...s.tiling, rules: fn(s.tiling.rules) } }));
  const patch = (id: string, p: Partial<TileRule>) => setRules((r) => r.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const add = (name: string) => { const n = name.trim().replace(/\.exe$/i, ""); if (n) setRules((r) => [...r, { id: newId("r"), exe: n, title: "", mode: "float", width: 0, ws: 0 }]); };
  const known = new Set(rules.map((r) => r.exe.toLowerCase()));
  const open = apps.filter((a, i) => !known.has(a.name.toLowerCase()) && apps.findIndex((b) => b.name === a.name) === i);

  return (
    <>
      <PageHeader title="Règles d'applications" desc="Ce que le pavage fait de chaque application. Sans règle, les vraies fenêtres sont rangées et les boîtes de dialogue flottent." />
      {!on && <Notice>Le pavage est éteint : ces règles s'appliqueront quand tu l'activeras.</Notice>}

      <Section title="Mes règles" desc="La première règle qui correspond l'emporte.">
        {rules.length === 0 && <p className="px-4 py-5 text-[12.5px] mono-dim">Aucune règle. Ajoute une application ci-dessous si elle supporte mal d'être rangée.</p>}
        {rules.map((r) => (
          <div key={r.id} className="st-block grid gap-2.5" data-setting={`Règle ${r.exe || r.title}`}>
            <div className="flex items-center gap-2">
              <TextInput label="Programme" value={r.exe} onChange={(v) => patch(r.id, { exe: v.replace(/\.exe$/i, "") })} placeholder="Programme (tous)" width="100%" />
              <TextInput label="Titre de la fenêtre" value={r.title} onChange={(v) => patch(r.id, { title: v })} placeholder="Titre contient… (tous)" width="100%" />
              <Btn label={`Supprimer la règle ${r.exe}`} variant="danger" onClick={() => setRules((x) => x.filter((y) => y.id !== r.id))}><Trash2 size={14} /></Btn>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select<TileRule["mode"]> label="Comportement" value={r.mode} options={MODES} onChange={(v) => patch(r.id, { mode: v })} />
              {r.mode === "tile" && <Select label="Largeur à l'ouverture" value={WIDTHS.reduce((a, b) => (Math.abs(+b.value - r.width) < Math.abs(+a.value - r.width) ? b : a)).value} options={WIDTHS} onChange={(v) => patch(r.id, { width: v === "0.3333" ? 1 / 3 : v === "0.6667" ? 2 / 3 : +v })} />}
              {r.mode !== "ignore" && <Select label="Espace à l'ouverture" value={String(r.ws)} options={SPACES} onChange={(v) => patch(r.id, { ws: +v })} />}
            </div>
          </div>
        ))}
      </Section>

      <Section title="Ajouter une règle">
        {open.length > 0 && (
          <Row label="Applications ouvertes" stack>
            <div className="flex flex-wrap gap-2">
              {open.map((a) => (
                <button key={a.pid} type="button" onClick={() => add(a.name)} title={a.title} className="halo-press flex items-center gap-2 rounded-[9px] px-2.5 py-1.5 text-[12.5px]" style={{ background: "var(--surface-3)" }}>
                  {icons[a.path] ? <img src={icons[a.path]} alt="" className="h-5 w-5" /> : <AppWindow size={16} />}{a.name}<Plus size={12} />
                </button>
              ))}
            </div>
          </Row>
        )}
        <Row label="Nom du programme" hint="Sans « .exe ». Il est visible dans le Gestionnaire des tâches, onglet Détails.">
          <div className="flex gap-2">
            <TextInput label="Nom du programme" value={exe} onChange={setExe} placeholder="ex. obs64" width={170} />
            <Btn variant="accent" disabled={!exe.trim()} onClick={() => { add(exe); setExe(""); }}><Plus size={13} />Ajouter</Btn>
          </div>
        </Row>
      </Section>
    </>
  );
}
