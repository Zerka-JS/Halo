import { useState } from "react";
import { ClipboardCopy, Power } from "lucide-react";
import { call, inTauri } from "../../lib/tauri";
import { exportSettings, useSettings } from "../../lib/settings";
import { BUILD } from "../../lib/about";
import { useAudioDevices } from "../../lib/sys";
import { useWm } from "../../lib/wm";
import { Btn, PageHeader, Row, Section } from "../../components/ui";

export default function AboutPage() {
  const rev = useSettings((s) => s.rev);
  const audioDevice = useSettings((s) => s.audio.device);
  const dev = useAudioDevices();
  const wm = useWm();
  const [copied, setCopied] = useState(false);

  const diag = () => {
    const nav = navigator as Navigator & { getBattery?: unknown };
    return [
      `Halo ${BUILD}`,
      `Application Tauri : ${inTauri ? "oui" : "non (navigateur)"}`,
      `Système : ${navigator.platform || "?"} · ${navigator.language}`,
      `Navigateur : ${navigator.userAgent}`,
      `Écran : ${screen.width}×${screen.height} · échelle ${devicePixelRatio}`,
      `API batterie : ${nav.getBattery ? "oui" : "non"}`,
      `Sorties audio : ${dev.known ? dev.names.join(" ; ") || "aucune" : dev.legacy ? "démon en version d'origine : " + dev.legacy : "pas de réponse du démon"} · pilotée : ${dev.selected || "-"} · choix : ${audioDevice || "(défaut)"}`,
      `Pavage : ${!wm ? "pas de réponse" : !wm.supported ? "non pris en charge" : wm.on ? `actif · ${wm.outs.length} écran(s) · ${wm.outs.reduce((n, o) => n + o.spaces.reduce((m, w) => m + w.wins.length, 0), 0)} fenêtre(s)` : "éteint"}${wm?.elevated.length ? " · administrateur : " + wm.elevated.join(", ") : ""}`,
      `Réglages : ${(exportSettings().length / 1024).toFixed(1)} Ko · dernière modification ${rev ? new Date(rev).toLocaleString() : "jamais"}`,
    ].join("\n");
  };

  return (
    <>
      <PageHeader title="À propos" desc="Halo remplace la barre des tâches et le bureau de Windows. Son pavage s'inspire de niri, son habillage d'Ubuntu et de GNOME." />
      <Section title="Cette version">
        <Row label="Version"><span className="text-[13px] font-semibold tabular-nums">Halo {BUILD}</span></Row>
        <Row label="Informations pour le dépannage" hint="À coller si tu décris un problème. Aucun nom de fichier personnel n'y figure.">
          <Btn onClick={() => navigator.clipboard?.writeText(diag()).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2200); }, () => {})}><ClipboardCopy size={13} />{copied ? "Copié" : "Copier le diagnostic"}</Btn>
        </Row>
        <Row label="Quitter Halo" hint="Ferme la barre, le dock et le bureau ; la barre Windows revient et les fenêtres reprennent leur place."><Btn variant="danger" onClick={() => call("quit")}><Power size={13} />Quitter</Btn></Row>
      </Section>
      <Section title="Remerciements" desc="Polices Inter (OFL) et Ubuntu Sans (UFL 1.0), icônes Lucide (ISC), palettes Catppuccin, Nord, Gruvbox, Tokyo Night et Rosé Pine (MIT)." plain>{null}</Section>
    </>
  );
}
