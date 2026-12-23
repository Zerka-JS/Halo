import { useEffect, useRef, useState } from "react";
import { ClipboardCopy, Download, FolderOpen, RotateCcw, Upload } from "lucide-react";
import { call, inTauri } from "../../lib/tauri";
import { exportSettings, importSettings, RESET_GROUPS, resetKeys, resetSettings } from "../../lib/settings";
import { Btn, Notice, PageHeader, Row, Section } from "../../components/ui";

/** Bouton à deux temps : un premier clic arme, le second confirme (se désarme seul après quelques secondes) */
function ConfirmBtn({ label, onConfirm, variant = "default" }: { label: string; onConfirm: () => void; variant?: "default" | "danger" }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <Btn variant={armed ? "accent" : variant} onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      <RotateCcw size={13} />{armed ? "Confirmer ?" : label}
    </Btn>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function BackupPage() {
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(t);
  }, [msg]);

  const doImport = (text: string) => {
    const r = importSettings(text);
    setMsg(r.ok ? { ok: true, text: "Réglages importés. Les fonds d'écran importés depuis un autre PC (images, vidéos, sons) ne sont pas repris." } : { ok: false, text: r.error });
    if (r.ok) setPaste("");
  };
  const stamp = () => new Date().toISOString().slice(0, 10);
  const copyExport = () => navigator.clipboard?.writeText(exportSettings()).then(
    () => setMsg({ ok: true, text: "Réglages copiés dans le presse-papiers." }),
    () => setMsg({ ok: false, text: "Le presse-papiers n'est pas accessible : utilise « Enregistrer dans un fichier »." }));
  const openFolder = async () => {
    try {
      const { appConfigDir } = await import("@tauri-apps/api/path");
      await call("launch", { target: await appConfigDir() });
    } catch { setMsg({ ok: false, text: "Impossible d'ouvrir le dossier ici." }); }
  };

  return (
    <>
      <PageHeader title="Sauvegarde" desc="Copie tes réglages dans un fichier, retrouve-les sur un autre PC, ou repars de zéro." />
      {msg && <Notice tone={msg.ok ? "info" : "warn"}>{msg.text}</Notice>}

      <Section title="Exporter et importer">
        <Row label="Exporter les réglages" hint="Fichier JSON : thème, fond choisi, barre, dock, widgets, pavage, ambiances et raccourcis.">
          <div className="flex gap-2">
            <Btn onClick={() => download(`halo-reglages-${stamp()}.json`, exportSettings())}><Download size={13} />Enregistrer dans un fichier</Btn>
            <Btn onClick={copyExport}><ClipboardCopy size={13} />Copier</Btn>
          </div>
        </Row>
        <Row label="Importer depuis un fichier" hint="Remplace tes réglages actuels par ceux du fichier. Les fonds d'écran importés (images, vidéos, sons) ne voyagent pas avec le fichier.">
          <>
            <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Fichier de réglages"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) f.text().then(doImport).catch(() => setMsg({ ok: false, text: "Fichier illisible." })); }} />
            <Btn onClick={() => file.current?.click()}><Upload size={13} />Choisir un fichier…</Btn>
          </>
        </Row>
        <Row label="Importer en collant le contenu" stack>
          <div className="flex gap-2">
            <textarea aria-label="Contenu d'un fichier de réglages" value={paste} onChange={(e) => setPaste(e.target.value)} rows={3} spellCheck={false} placeholder='{ "halo": "settings", … }'
              className="st-input min-w-0 flex-1 select-text resize-none" style={{ fontFamily: "monospace", fontSize: 11.5 }} />
            <div className="self-end"><Btn variant="accent" onClick={() => doImport(paste)} disabled={!paste.trim()}><Upload size={13} />Importer</Btn></div>
          </div>
        </Row>
        <Row label="Dossier de configuration" hint="Contient settings.json et les fonds d'écran importés.">
          <Btn onClick={openFolder} disabled={!inTauri}><FolderOpen size={13} />Ouvrir</Btn>
        </Row>
      </Section>

      <Section title="Réinitialisation" desc="Rétablis une seule catégorie, ou tout. Il faut confirmer par un second clic.">
        {Object.entries(RESET_GROUPS).map(([id, g]) => (
          <Row key={id} label={`Rétablir : ${g.label}`}>
            <ConfirmBtn label="Rétablir" onConfirm={() => resetKeys(g.keys)} />
          </Row>
        ))}
        <Row label="Rétablir tous les réglages" hint="Thème, fond d'écran, barre, dock, widgets, pavage, recherche et raccourcis reviennent aux valeurs d'origine (tes fonds importés et tes ambiances sont conservés).">
          <ConfirmBtn label="Tout rétablir" variant="danger" onConfirm={resetSettings} />
        </Row>
      </Section>

    </>
  );
}
