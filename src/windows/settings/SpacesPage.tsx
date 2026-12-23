import { DEFAULTS, isModified, resetKeys, updateSettings, useSettings, type Settings, type TapAction, type WsStyle } from "../../lib/settings";
import { call } from "../../lib/tauri";
import { Btn, KeyCombo, PageHeader, Row, Section, Segmented, Select, Slider, SwitchRow } from "../../components/ui";
import { Eye } from "lucide-react";

const TAPS: { value: TapAction; label: string }[] = [
  { value: "overview", label: "Vue d'ensemble" }, { value: "apps", label: "Grille d'applications" }, { value: "search", label: "Recherche" },
  { value: "start", label: "Menu Démarrer de Windows" }, { value: "none", label: "Rien" },
];

/** Choix de l'action d'un appui bref sur la touche Windows (aussi proposé dans Raccourcis) */
export function TapRow() {
  const tap = useSettings((s) => s.keys.tap);
  return (
    <Row label="Appui bref sur la touche Windows" hint="La touche « Super » de GNOME. Les combinaisons de Windows (Win + E, Win + Maj + S…) continuent de marcher quand Halo ne les utilise pas.">
      <Select<TapAction> label="Appui bref sur la touche Windows" value={tap} options={TAPS} onChange={(v) => updateSettings((s) => ({ ...s, keys: { ...s.keys, tap: v } }))} />
    </Row>
  );
}

export default function SpacesPage() {
  const o = useSettings((s) => s.overview);
  const tb = useSettings((s) => s.topbar);
  const t = useSettings((s) => s.tiling);
  const mod = useSettings((s) => s.keys.mod);
  const modified = useSettings((s) => isModified(s, ["overview"]));
  const set = (p: Partial<Settings["overview"]>) => updateSettings((s) => ({ ...s, overview: { ...s.overview, ...p } }));

  return (
    <>
      <PageHeader title="Espaces de travail" desc="Ils s'empilent de haut en bas et se créent tout seuls : il y en a toujours un vide à la fin."
        onReset={() => resetKeys(["overview"])} modified={modified} />

      <Section title="Vue d'ensemble" action={<Btn onClick={() => { call("open_overview", {}); }}><Eye size={13} />Ouvrir</Btn>}>
        <TapRow />
        <SwitchRow label="Coin actif" hint="Pousser la souris dans le coin en haut à gauche ouvre la vue d'ensemble." value={o.hotCorner} onChange={(v) => set({ hotCorner: v })} />
        <SwitchRow label="Miniatures en direct" hint="Montre le contenu réel des fenêtres (Windows). Éteint : l'icône et le titre." value={o.thumbs} onChange={(v) => set({ thumbs: v })} />
        <Row label="Assombrir le fond"><Slider label="Assombrir le fond" def={DEFAULTS.overview.dim * 100} value={Math.round(o.dim * 100)} min={0} max={90} step={5} onChange={(v) => set({ dim: v / 100 })} format={(v) => v + " %"} /></Row>
      </Section>

      <Section title="Espaces de travail" desc={t.on ? undefined : "Les espaces demandent le pavage (page Pavage)."}>
        <Row label="Indicateur dans la barre du haut" stack off={!t.on} hint="Un clic change d'espace, la molette aussi.">
          <Segmented<WsStyle> label="Indicateur d'espaces" value={tb.workspaces} onChange={(v) => updateSettings((s) => ({ ...s, topbar: { ...s.topbar, workspaces: v } }))} options={[
            { value: "dots", label: "Points" }, { value: "numbers", label: "Numéros" }, { value: "none", label: "Aucun" }]} />
        </Row>
        <SwitchRow label="Haut et bas changent d'espace" hint={<>Au bout d'une colonne, <KeyCombo accel="Mod+Down" mod={mod} /> passe à l'espace suivant.</>} off={!t.on} value={t.verticalWs} onChange={(v) => updateSettings((s) => ({ ...s, tiling: { ...s.tiling, verticalWs: v } }))} />
        <Row label="Passer à l'espace suivant" off={!t.on}><KeyCombo accel="Mod+PageDown" mod={mod} /></Row>
        <Row label="Y envoyer la fenêtre" off={!t.on}><KeyCombo accel="Mod+Ctrl+PageDown" mod={mod} /></Row>
        <Row label="Aller droit à un espace" off={!t.on}><KeyCombo accel="Mod+1" mod={mod} /></Row>
      </Section>
    </>
  );
}
