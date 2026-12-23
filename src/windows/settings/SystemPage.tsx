import { useEffect, useState } from "react";
import { disable, enable, isEnabled } from "@tauri-apps/plugin-autostart";
import { call, inTauri } from "../../lib/tauri";
import { DEFAULTS, isModified, resetKeys, updateSettings, useSettings } from "../../lib/settings";
import { PageHeader, Row, Section, Slider, SwitchRow } from "../../components/ui";

export default function SystemPage() {
  const hideTaskbar = useSettings((s) => s.hideTaskbar);
  const hideFull = useSettings((s) => s.autoHideFullscreen);
  const hideMax = useSettings((s) => s.autoHideMaximized);
  const tiling = useSettings((s) => s.tiling.on);
  const r = useSettings((s) => s.refresh);
  const modified = useSettings((s) => isModified(s, ["hideTaskbar", "autoHideFullscreen", "autoHideMaximized", "refresh"]));
  const [auto, setAuto] = useState(false);
  useEffect(() => { if (inTauri) isEnabled().then(setAuto).catch(() => {}); }, []);
  const setR = (p: Partial<typeof r>) => updateSettings((x) => ({ ...x, refresh: { ...x.refresh, ...p } }));

  const toggleAuto = (v: boolean) => {
    setAuto(v);
    if (inTauri) (v ? enable() : disable()).catch(() => setAuto(!v));
  };
  const toggleTaskbar = (v: boolean) => {
    updateSettings((x) => ({ ...x, hideTaskbar: v }));
    call("set_shell_mode", { enabled: v });
  };

  return (
    <>
      <PageHeader title="Système" desc="La cohabitation de Halo avec Windows." modified={modified}
        onReset={() => { toggleTaskbar(DEFAULTS.hideTaskbar); resetKeys(["hideTaskbar", "autoHideFullscreen", "autoHideMaximized", "refresh"]); }} />

      <Section title="Démarrage et barre Windows">
        <SwitchRow label="Lancer Halo au démarrage de Windows" value={auto} onChange={toggleAuto} off={!inTauri} />
        <SwitchRow label="Masquer la barre des tâches Windows" hint="Halo la remplace. Elle revient toute seule en quittant Halo." value={hideTaskbar} onChange={toggleTaskbar} />
      </Section>

      <Section title="Plein écran">
        <SwitchRow label="Masquer la barre et le dock en plein écran" hint="Jeu, vidéo ou navigateur en F11 : ils s'effacent sur cet écran et reviennent ensuite." value={hideFull} onChange={(v) => updateSettings((x) => ({ ...x, autoHideFullscreen: v }))} />
        <SwitchRow label="Masquer aussi quand une fenêtre est agrandie" off={!hideFull || tiling}
          hint={tiling ? "Sans objet avec le pavage : le bouton Agrandir y met la colonne en pleine largeur." : "Pour rappeler les barres, pousse la souris contre le bord du bas, ou reste une demi-seconde contre le bord du haut."}
          value={hideMax} onChange={(v) => updateSettings((x) => ({ ...x, autoHideMaximized: v }))} />
      </Section>

      <Section title="Fréquence d'actualisation" desc="Plus c'est rare, moins Halo consomme.">
        <Row label="Applications ouvertes" hint="Contrôle de secours : sous Windows, le dock réagit déjà dès qu'une fenêtre s'ouvre ou se ferme."><Slider label="Actualisation des applications" def={DEFAULTS.refresh.apps} value={r.apps} min={1} max={15} step={0.5} onChange={(v) => setR({ apps: v })} format={(v) => v + " s"} /></Row>
        <Row label="Réseau et batterie"><Slider label="Actualisation réseau et batterie" def={DEFAULTS.refresh.status} value={r.status} min={5} max={120} step={5} onChange={(v) => setR({ status: v })} format={(v) => v + " s"} /></Row>
      </Section>
    </>
  );
}
