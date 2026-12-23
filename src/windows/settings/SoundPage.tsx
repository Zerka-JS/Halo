import { isModified, resetKeys, updateSettings, useSettings } from "../../lib/settings";
import { BUILD } from "../../lib/about";
import { setVolume, toggleMute, useAudioDevices, useVolume } from "../../lib/sys";
import { Notice, PageHeader, Row, Section, Select, Slider, SwitchRow } from "../../components/ui";

export default function SoundPage() {
  const audioDevice = useSettings((s) => s.audio.device);
  const modified = useSettings((s) => isModified(s, ["audio"]));
  const wheel = useSettings((s) => s.topbar.wheelVolume);
  const vol = useVolume();
  const dev = useAudioDevices();
  // Ce que Halo voit côté son, dit en clair (Wave Link compris)
  const wave = dev.names.filter((n) => /wave link/i.test(n));
  const real = dev.names.filter((n) => !/wave link/i.test(n));
  const audioNotice: { tone: "info" | "warn"; text: string } = dev.legacy
    ? { tone: "warn", text: `Le démon audio a dû démarrer en version d'origine (le choix de sortie n'a pas pu être chargé). Cause : ${dev.legacy}. Copie ce message pour le dépannage (page À propos).` }
    : !dev.known
      ? { tone: "warn", text: `Halo n'a pas reçu la liste des sorties audio. Ferme complètement Halo puis relance-le : cette fonction demande l'application installée (${BUILD}), pas un simple navigateur.` }
      : wave.length === 0
        ? { tone: "info", text: `Wave Link non détecté (lance Wave Link pour qu'il apparaisse). Sorties vues : ${dev.names.join(", ") || "aucune"}. Volume piloté sur : ${dev.selected || "sortie par défaut"}.` }
        : /wave link/i.test(dev.selected)
          ? { tone: "warn", text: `Wave Link détecté, mais le volume est piloté sur une sortie virtuelle (${dev.selected}) : son niveau ne change pas le vrai son. Choisis ta vraie sortie dans la liste${real.length ? ` (${real.join(", ")})` : ""}.` }
          : { tone: "info", text: `Wave Link détecté (${wave.length} sortie${wave.length > 1 ? "s" : ""} virtuelle${wave.length > 1 ? "s" : ""}). Le volume est piloté sur « ${dev.selected} ».` };

  return (
    <>
      <PageHeader title="Son" desc="La sortie dont Halo règle le volume, et le comportement de l'icône de son." onReset={() => resetKeys(["audio"])} modified={modified} />
      <Notice tone={audioNotice.tone}>{audioNotice.text}</Notice>

      <Section title="Volume">
        <Row label="Volume" off={!dev.known}><Slider label="Volume" value={Math.round(vol.vol * 100)} min={0} max={100} onChange={(v) => setVolume(v / 100)} format={(v) => v + " %"} /></Row>
        <SwitchRow label="Couper le son" off={!dev.known} value={vol.mute} onChange={() => toggleMute()} />
        <SwitchRow label="Molette sur l'icône de volume" hint="Tourne la molette sur l'icône de la barre du haut pour régler le son." value={wheel} onChange={(v) => updateSettings((s) => ({ ...s, topbar: { ...s.topbar, wheelVolume: v } }))} />
      </Section>

      <Section title="Sortie">
        <Row label="Sortie du volume (Wave Link…)" off={!dev.known} stack
          hint="Avec Elgato Wave Link, la sortie par défaut de Windows est une carte virtuelle dont le volume ne change pas le vrai son : « Automatique » (recommandé) ou ta vraie sortie (casque, enceintes) font suivre le vrai volume à l'icône de volume, au curseur et à la molette.">
          <Select<string> label="Sortie du volume" value={audioDevice} onChange={(v) => updateSettings((x) => ({ ...x, audio: { device: v } }))} options={[
            { value: "@auto", label: "Automatique (recommandé, compatible Wave Link)" },
            { value: "", label: "Sortie par défaut de Windows" },
            ...dev.names.map((n) => ({ value: n, label: n })),
            ...(audioDevice && audioDevice !== "@auto" && !dev.names.includes(audioDevice) ? [{ value: audioDevice, label: `${audioDevice} (non connectée)` }] : []),
          ]} />
        </Row>
        <div className="st-block text-[12px] leading-relaxed mono-dim">
          L'indicateur de son suit le niveau de la sortie audio par défaut. Le widget Spotify fonctionne avec l'application Spotify de Windows
          (et le Spotify Web dans un navigateur) : titre, pochette, progression, pause, précédent et suivant, sans compte ni clé API.
        </div>
      </Section>

    </>
  );
}
