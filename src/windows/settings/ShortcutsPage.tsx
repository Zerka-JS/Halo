import { useState } from "react";
import { Plus, RotateCcw, Trash2, X } from "lucide-react";
import { DEFAULTS, isModified, newId, resetKeys, updateSettings, useSettings, type KeysCfg, type ModKey, type ShortcutsCfg } from "../../lib/settings";
import { comboConflicts, keysOf, MOD_LABEL, validFor, WM_GROUPS, type WmAction } from "../../lib/actions";
import { duplicateShortcuts, SHORTCUTS, useShortcutStatus } from "../../lib/shortcuts";
import { Btn, Kbd, KeyCombo, Notice, PageHeader, Row, Section, Segmented, ShortcutInput, SwitchRow, TextInput, useComboRecorder } from "../../components/ui";
import { TapRow } from "./SpacesPage";

const GLOBAL: (keyof ShortcutsCfg)[] = ["search", "settings", "widgets", "nextWallpaper", "prevWallpaper", "theme", "mute"];

/** Raccourcis qui ne se changent pas : actifs seulement quand la fenêtre concernée est au premier plan */
const FIXED: { title: string; rows: [string[], string][] }[] = [
  { title: "Dans les réglages", rows: [
    [["Ctrl", "K"], "Rechercher un réglage"], [["Ctrl", "Z"], "Annuler une modification"], [["Ctrl", "Maj", "Z"], "Rétablir"], [["Ctrl", "Page ↑ / ↓"], "Page précédente / suivante"], [["Échap"], "Fermer les réglages"]] },
  { title: "Dans la vue d'ensemble", rows: [
    [["←", "→", "↑", "↓"], "Choisir une fenêtre ou un espace"], [["Entrée"], "Y aller"], [["Échap"], "Fermer"]] },
  { title: "Dans la recherche d'applications", rows: [
    [["↑", "↓"], "Choisir un résultat"], [["Entrée"], "Ouvrir le résultat"], [["Échap"], "Fermer la recherche"]] },
  { title: "Sur le bureau", rows: [[["Échap"], "Quitter le mode édition des widgets"]] },
];

const setKeys = (fn: (k: KeysCfg) => KeysCfg) => updateSettings((s) => ({ ...s, keys: fn(s.keys) }));

/** Pastille d'enregistrement d'une combinaison avec la touche Mod */
function Recorder({ mod, label, onCombo, children }: { mod: ModKey; label: string; onCombo: (c: string) => void; children: React.ReactNode }) {
  const { rec, start, stop } = useComboRecorder(mod, onCombo);
  return (
    <button type="button" aria-label={label} title={label} onClick={() => (rec ? stop() : start())}
      className="halo-press st-ghost flex min-h-7 items-center rounded-[8px] px-2 text-[12px]"
      style={rec ? { boxShadow: "0 0 0 2px var(--accent)", color: "var(--text)" } : undefined}>
      {rec ? `${MOD_LABEL[mod]} + …` : children}
    </button>
  );
}

function ActionRow({ a, k, dup, off }: { a: WmAction; k: KeysCfg; dup: Set<string>; off: boolean }) {
  const keys = keysOf(k, a), own = a.id in k.binds;
  const [bad, setBad] = useState(false);
  const put = (list: string[] | null) => setKeys((x) => {
    const binds = { ...x.binds };
    if (list) binds[a.id] = list; else delete binds[a.id];
    return { ...x, binds };
  });
  const clash = keys.filter((c) => dup.has(c));
  return (
    <Row label={a.label} off={off} hint={bad ? "Cette action a besoin d'une combinaison qui se termine par un chiffre de 1 à 9." : clash.length ? "Combinaison déjà donnée à une autre action : seule la première de la liste réagit." : a.hint}>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {keys.map((c) => (
          <span key={c} className="group flex items-center gap-0.5 rounded-[8px] py-0.5 pl-1" style={clash.includes(c) ? { background: "color-mix(in srgb, var(--accent) 16%, transparent)" } : undefined}>
            <KeyCombo accel={c} mod={k.mod} />
            <button type="button" aria-label={`Retirer cette combinaison de ${a.label}`} title="Retirer" onClick={() => put(keys.filter((x) => x !== c))} className="st-ghost flex h-5 w-5 items-center justify-center rounded opacity-0 focus-visible:opacity-100 group-hover:opacity-100"><X size={11} /></button>
          </span>
        ))}
        {keys.length < 3 && (
          <Recorder mod={k.mod} label={`Ajouter une combinaison à ${a.label}`} onCombo={(c) => { const ok = validFor(a.id, c); setBad(!ok); if (ok && !keys.includes(c)) put([...keys, a.id.endsWith("-n") ? c.replace(/\d$/, "1") : c]); }}>
            {keys.length ? <Plus size={13} /> : "Définir"}
          </Recorder>
        )}
        {own && <button type="button" aria-label={`Rétablir ${a.label}`} title="Rétablir la combinaison d'origine" onClick={() => { put(null); setBad(false); }} className="st-ghost flex h-7 w-7 items-center justify-center rounded-[8px]"><RotateCcw size={12} /></button>}
      </div>
    </Row>
  );
}

export default function ShortcutsPage() {
  const sc = useSettings((s) => s.shortcuts);
  const k = useSettings((s) => s.keys);
  const on = useSettings((s) => s.tiling.on);
  const modified = useSettings((s) => isModified(s, ["shortcuts", "keys"]));
  const status = useShortcutStatus();
  const dup = duplicateShortcuts(sc), clash = comboConflicts(k);
  const set = (key: keyof ShortcutsCfg, v: string) => updateSettings((s) => ({ ...s, shortcuts: { ...s.shortcuts, [key]: v } }));

  return (
    <>
      <PageHeader title="Raccourcis" desc="Les combinaisons d'origine sont celles de niri. Clique sur + pour en ajouter une, puis appuie sur les touches ; Échap annule."
        onReset={() => resetKeys(["shortcuts", "keys"])} modified={modified} />

      <Section title="Touche de commande">
        <TapRow />
        <Row label="Touche Mod" hint={k.mod === "win" ? "Halo prend les combinaisons listées ci-dessous ; Windows garde toutes les autres (Win + E, Win + L, Win + Maj + S…)." : k.mod === "alt" ? "Attention : Alt sert aussi aux menus des applications." : "Ctrl et Alt de gauche ensemble : aucune combinaison de Windows n'est remplacée."} stack>
          <Segmented<ModKey> label="Touche Mod" value={k.mod} onChange={(v) => setKeys((x) => ({ ...x, mod: v }))} options={[{ value: "win", label: "Windows" }, { value: "alt", label: "Alt" }, { value: "ctrlalt", label: "Ctrl + Alt" }]} />
        </Row>
        <SwitchRow label="Molette avec Mod" off={!on} hint="Mod + molette change d'espace ; avec Maj en plus, de colonne." value={k.wheel} onChange={(v) => setKeys((x) => ({ ...x, wheel: v }))} />
      </Section>

      {!on && <Notice>Les raccourcis en gris se réveillent quand le pavage est actif (page Pavage).</Notice>}

      {WM_GROUPS.map((g) => (
        <Section key={g.id} title={g.title}>
          {g.actions.map((a) => <ActionRow key={a.id} a={a} k={k} dup={clash} off={!on && g.id !== "apps" && a.id !== "toggle"} />)}
        </Section>
      ))}

      <Section title="Lancer une application" desc="Un programme, un dossier ou un lien au bout de tes doigts."
        action={<Btn onClick={() => setKeys((x) => ({ ...x, launch: [...x.launch, { id: newId("k"), keys: "", target: "" }] }))}><Plus size={13} />Ajouter</Btn>}>
        {k.launch.length === 0 && <p className="px-4 py-5 text-[12.5px] mono-dim">Rien pour l'instant. Exemple : Win + B pour ouvrir ton navigateur.</p>}
        {k.launch.map((l) => (
          <div key={l.id} className="st-block flex items-center gap-2.5">
            <Recorder mod={k.mod} label="Choisir la combinaison" onCombo={(c) => setKeys((x) => ({ ...x, launch: x.launch.map((y) => (y.id === l.id ? { ...y, keys: c } : y)) }))}>
              {l.keys ? <KeyCombo accel={l.keys} mod={k.mod} /> : "Choisir les touches"}
            </Recorder>
            <TextInput label="Programme, dossier ou lien" value={l.target} placeholder="msedge, C:\Outils\app.exe, https://…" width="100%" onChange={(v) => setKeys((x) => ({ ...x, launch: x.launch.map((y) => (y.id === l.id ? { ...y, target: v } : y)) }))} />
            <Btn label="Supprimer ce lancement" variant="danger" onClick={() => setKeys((x) => ({ ...x, launch: x.launch.filter((y) => y.id !== l.id) }))}><Trash2 size={14} /></Btn>
          </div>
        ))}
      </Section>

      <Section title="Raccourcis de Halo" desc="Ils marchent partout, même sans pavage. Avec Ctrl, Alt ou Maj ; une touche F1 à F24 peut être seule. Retour arrière désactive.">
        {GLOBAL.map((key) => {
          const d = SHORTCUTS.find((x) => x.key === key)!;
          const hint = sc[key] && dup.has(sc[key]) ? "Combinaison utilisée plusieurs fois : seule la première action réagit."
            : sc[key] && status?.[key] === "fail" ? "Indisponible : cette combinaison est déjà prise par Windows ou par une autre application." : d.hint;
          return <Row key={key} label={d.label} hint={hint}><ShortcutInput label={d.label} value={sc[key]} def={DEFAULTS.shortcuts[key]} onChange={(v) => set(key, v)} /></Row>;
        })}
      </Section>

      <Section title="Touches fixes" desc="Actives quand la fenêtre concernée est au premier plan.">
        {FIXED.map((g) => (
          <div key={g.title} className="st-block">
            <div className="mb-2 text-[13px] font-medium">{g.title}</div>
            <div className="grid gap-1.5">
              {g.rows.map(([keys, what]) => (
                <div key={what} className="flex items-center justify-between gap-3 text-[12.5px]">
                  <span className="mono-dim">{what}</span>
                  <span className="flex gap-1">{keys.map((x) => <Kbd key={x}>{x}</Kbd>)}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </Section>
    </>
  );
}
