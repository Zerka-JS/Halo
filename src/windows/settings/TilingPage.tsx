import { Plus, X } from "lucide-react";
import { useState } from "react";
import { ACCENTS, DEFAULTS, isModified, resetKeys, updateSettings, useSettings, type TileCenter, type TileCorners, type TilingCfg } from "../../lib/settings";
import { useWm } from "../../lib/wm";
import { useNav } from "../../lib/nav";
import TilingDemo from "../../components/TilingDemo";
import { Btn, KeyCombo, Notice, PageHeader, Row, Section, Segmented, Slider, Swatches, SwitchRow, Toggle } from "../../components/ui";

const pct = (v: number) => `${Math.round(v * 100)} %`;
const frac = (v: number) => ([[1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"]] as const).find(([x]) => Math.abs(x - v) < 0.004)?.[1] ?? pct(v);
const CENTER_HINT: Record<TileCenter, string> = {
  never: "La vue défile juste assez pour montrer la colonne active.",
  overflow: "La colonne active se centre seulement si elle ne tient pas à côté de la précédente.",
  always: "La colonne active est toujours au milieu de l'écran.",
};

export default function TilingPage() {
  const t = useSettings((s) => s.tiling);
  const accent = useSettings((s) => s.accent);
  const mod = useSettings((s) => s.keys.mod);
  const modified = useSettings((s) => isModified(s, ["tiling"]));
  const wm = useWm();
  const nav = useNav();
  const [add, setAdd] = useState(40);
  const set = (p: Partial<TilingCfg>) => updateSettings((s) => ({ ...s, tiling: { ...s.tiling, ...p } }));

  return (
    <>
      <PageHeader title="Pavage" desc="Les fenêtres se rangent en colonnes sur une bande qui défile, comme dans niri. Ouvrir une fenêtre ne redimensionne jamais les autres."
        onReset={() => resetKeys(["tiling"])} modified={modified} />

      <div className="st-card mb-4">
        <Row label="Ranger les fenêtres en colonnes" hint={t.on ? "Actif. Les fenêtres reprennent leur place d'avant si tu l'éteins ou si tu quittes Halo." : "Éteint : les fenêtres restent libres, comme d'habitude sous Windows."}>
          <Toggle label="Ranger les fenêtres en colonnes" value={t.on} onChange={(v) => set({ on: v })} />
        </Row>
      </div>
      {wm && !wm.supported && t.on && <Notice>Le pavage pilote les fenêtres de Windows : il ne fait rien sur ce système. Sous Linux, utilise niri directement.</Notice>}
      {wm && wm.elevated.length > 0 && <Notice tone="warn">Halo ne peut pas déplacer {wm.elevated.join(", ")} : ce programme tourne en administrateur. Lance Halo en administrateur pour le ranger aussi.</Notice>}

      <TilingDemo />

      <Section title="Colonnes">
        <Row label="Largeur d'une nouvelle fenêtre"><Slider label="Largeur d'une nouvelle fenêtre" def={DEFAULTS.tiling.width * 100} value={Math.round(t.width * 100)} min={20} max={100} step={1} onChange={(v) => set({ width: Math.abs(v - 33) < 1 ? 1 / 3 : Math.abs(v - 67) < 1 ? 2 / 3 : v / 100 })} format={(v) => v + " %"} /></Row>
        <Row label="Largeurs prédéfinies" hint={<>Parcourues par <KeyCombo accel="Mod+R" mod={mod} /></>} stack>
          <div className="flex flex-wrap items-center gap-2">
            {t.presets.map((p) => (
              <span key={p} className="flex items-center gap-1 rounded-full py-1 pl-3 pr-1 text-[13px] font-semibold tabular-nums" style={{ background: "var(--surface-3)" }}>
                {frac(p)}
                <button type="button" aria-label={`Retirer ${pct(p)}`} disabled={t.presets.length < 2} onClick={() => set({ presets: t.presets.filter((x) => x !== p) })} className="st-ghost flex h-5 w-5 items-center justify-center rounded-full disabled:opacity-30"><X size={12} /></button>
              </span>
            ))}
            {t.presets.length < 8 && (
              <span className="flex items-center gap-1.5">
                <input type="number" aria-label="Nouvelle largeur en pour cent" min={10} max={100} value={add} onChange={(e) => setAdd(+e.target.value)} className="st-input w-[74px] tabular-nums" />
                <Btn label="Ajouter cette largeur" disabled={!(add >= 10 && add <= 100) || t.presets.some((p) => Math.abs(p - add / 100) < 0.005)} onClick={() => set({ presets: [...t.presets, add / 100].sort((a, b) => a - b) })}><Plus size={13} />Ajouter</Btn>
              </span>
            )}
          </div>
        </Row>
        <Row label="Espacement" hint="Entre les fenêtres et avec les bords de l'écran."><Slider label="Espacement" def={DEFAULTS.tiling.gap} value={t.gap} min={0} max={48} onChange={(v) => set({ gap: v })} format={(v) => v + " px"} /></Row>
        <Row label="Laisser dépasser les voisines" hint="Une bande de la colonne suivante reste visible sur les côtés."><Slider label="Laisser dépasser les voisines" def={DEFAULTS.tiling.peek} value={t.peek} min={0} max={120} step={4} onChange={(v) => set({ peek: v })} format={(v) => v + " px"} /></Row>
      </Section>

      <Section title="Défilement">
        <Row label="Centrer la colonne active" hint={CENTER_HINT[t.center]} stack>
          <Segmented<TileCenter> label="Centrer la colonne active" value={t.center} onChange={(v) => set({ center: v })} options={[
            { value: "never", label: "Jamais" }, { value: "overflow", label: "Si ça déborde" }, { value: "always", label: "Toujours" }]} />
        </Row>
        <SwitchRow label="Centrer une colonne seule" value={t.centerSingle} onChange={(v) => set({ centerSingle: v })} />
        <SwitchRow label="Glissement animé" hint="Les fenêtres glissent vers leur place. Suit aussi le niveau choisi dans Animations." value={t.anim} onChange={(v) => set({ anim: v })} />
      </Section>

      <Section title="Fenêtre active" desc="Contour et coins demandent Windows 11.">
        <SwitchRow label="Contour coloré" value={t.ring} onChange={(v) => set({ ring: v })} />
        <Row label="Couleur du contour" off={!t.ring} stack>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented<"accent" | "own"> label="Couleur du contour" value={t.ringColor ? "own" : "accent"} onChange={(v) => set({ ringColor: v === "accent" ? "" : accent })} options={[{ value: "accent", label: "Accent" }, { value: "own", label: "Personnelle" }]} />
            {t.ringColor && <Swatches label="Contour" value={t.ringColor} colors={ACCENTS.slice(0, 8)} onChange={(c) => set({ ringColor: c })} />}
          </div>
        </Row>
        <Row label="Coins des fenêtres" stack>
          <Segmented<TileCorners> label="Coins des fenêtres" value={t.corners} onChange={(v) => set({ corners: v })} options={[
            { value: "system", label: "Windows" }, { value: "round", label: "Ronds" }, { value: "small", label: "Peu arrondis" }, { value: "square", label: "Carrés" }]} />
        </Row>
      </Section>

      <Section title="Souris">
        <SwitchRow label="Le focus suit la souris" hint="La fenêtre sous le pointeur devient active sans clic." value={t.followMouse} onChange={(v) => set({ followMouse: v })} />
        <SwitchRow label="Amener la souris sur la fenêtre active" hint="Quand tu changes de fenêtre au clavier." value={t.cursor} onChange={(v) => set({ cursor: v })} />
        <Row label="À la souris, sans réglage" hint="Glisse une fenêtre par sa barre de titre pour la changer de colonne. Tire son bord pour changer la largeur de la colonne." />
      </Section>

      <Section title="Aller plus loin">
        <Row label="Applications à laisser flotter ou à ignorer"><Btn onClick={() => nav("rules")}>Règles d'applications</Btn></Row>
        <Row label="Toutes les combinaisons de touches"><Btn onClick={() => nav("shortcuts")}>Raccourcis</Btn></Row>
      </Section>
    </>
  );
}
