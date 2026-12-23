import { Battery, ChevronUp, Hexagon, Power, Search, SlidersHorizontal, Volume2, Wifi } from "lucide-react";
import { DEFAULTS, isModified, RESET_GROUPS, resetKeys, updateSettings, useSettings, type DateStyle, type PanelBg, type Settings, type TopBarCfg, type WsStyle } from "../../lib/settings";
import { fmtDate, fmtTime, LOCALES, useNow } from "../../lib/clock";
import { panelStyle } from "../../lib/panel";
import { useActive } from "../../lib/active";
import { WallpaperArt } from "../../lib/wallpapers";
import { PageHeader, Row, Section, Segmented, Select, Slider, Toggle } from "../../components/ui";

type BoolKey = { [K in keyof TopBarCfg]: TopBarCfg[K] extends boolean ? K : never }[keyof TopBarCfg];

/** Réplique fidèle de la barre : suit les réglages en direct */
function BarPreview() {
  const t = useSettings((s) => s.topbar);
  const c = useSettings((s) => s.clock);
  const wp = useSettings((s) => s.wallpaper);
  const accent = useSettings((s) => s.accent);
  const tiling = useSettings((s) => s.tiling.on);
  const active = useActive();
  const now = useNow(c.seconds, active);
  const ico = Math.round(t.size * 1.15);
  const date = c.date ? fmtDate(now, c) : "";
  const clock = t.clock && <span className="whitespace-nowrap font-medium tabular-nums">{date ? date + " " : ""}{fmtTime(now, c)}</span>;
  return (
    <div className="st-card relative mb-7" aria-hidden>
      <WallpaperArt id={wp.id} accent={accent} color={wp.color} seed={wp.seed} animated={false} preview />
      <div className="relative h-24">
        <div className="glass flex h-8 w-full items-center justify-between rounded-none border-x-0 border-t-0 px-3" style={{ fontSize: t.size, ...panelStyle(t.bg) }}>
          <span className="flex items-center" style={{ gap: t.gap }}>
            {t.menu && <span className="flex items-center gap-2 font-semibold"><Hexagon size={ico} strokeWidth={2.2} />{t.label && "Halo"}</span>}
            {t.activities && <span className="font-semibold">Activités</span>}
            {tiling && t.workspaces === "dots" && <span className="flex items-center gap-1.5"><i className="h-2 w-6 rounded-full" style={{ background: "var(--accent)" }} /><i className="h-2 w-2 rounded-full bg-current opacity-50" /><i className="h-2 w-2 rounded-full bg-current opacity-50" /></span>}
            {tiling && t.workspaces === "numbers" && <span className="flex items-center gap-1 tabular-nums"><b className="rounded-md px-1.5" style={{ background: "var(--accent)", color: "var(--accent-fg)" }}>1</b><span className="px-1 opacity-60">2</span><span className="px-1 opacity-60">3</span></span>}
            {t.title && <span className="opacity-70">Terminal</span>}
          </span>
          {t.clockPos === "center" && <span className="absolute left-1/2 -translate-x-1/2">{clock}</span>}
          <span className="flex items-center" style={{ gap: t.gap }}>
            {t.search && <Search size={ico} />}
            {t.background && <ChevronUp size={ico} />}
            {t.network && <Wifi size={ico} />}
            {t.volume && <Volume2 size={ico} />}
            {t.battery && <span className="flex items-center gap-1 tabular-nums"><Battery size={ico + 2} />{t.batteryPercent && "82%"}</span>}
            {t.control && <SlidersHorizontal size={ico} />}
            {t.clockPos === "right" && clock}
            {t.power && <Power size={ico} />}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function TopBarPage() {
  const t = useSettings((s) => s.topbar);
  const c = useSettings((s) => s.clock);
  const tiling = useSettings((s) => s.tiling.on);
  const modified = useSettings((s) => isModified(s, RESET_GROUPS.topbar.keys));
  const setTb = (p: Partial<TopBarCfg>) => updateSettings((s) => ({ ...s, topbar: { ...s.topbar, ...p } }));
  const setClock = (p: Partial<Settings["clock"]>) => updateSettings((s) => ({ ...s, clock: { ...s.clock, ...p } }));
  const flag = (k: BoolKey, label: string, hint?: string, off?: boolean) => (
    <Row label={label} hint={hint} off={off}>
      <Toggle label={label} value={t[k]} onChange={(v) => updateSettings((s) => ({ ...s, topbar: { ...s.topbar, [k]: v } }))} />
    </Row>
  );

  const sample = new Date();
  const ex = (st: DateStyle) => fmtDate(sample, c, st);
  const locales = LOCALES.some((l) => l.value === c.locale) ? LOCALES : [...LOCALES, { value: c.locale, label: c.locale }];

  return (
    <>
      <PageHeader title="Barre du haut" desc="Son aspect, ce qu'elle montre, et le contenu des réglages rapides." onReset={() => resetKeys(RESET_GROUPS.topbar.keys)} modified={modified} />
      <BarPreview />

      <Section title="Aspect">
        <Row label="Fond de la barre" hint="Transparent : seuls les icônes et le texte restent visibles sur le fond d'écran." stack>
          <Segmented<PanelBg> label="Fond de la barre" value={t.bg} onChange={(v) => setTb({ bg: v })} options={[
            { value: "glass", label: "Verre" }, { value: "solid", label: "Opaque" }, { value: "none", label: "Transparent" }]} />
        </Row>
        <Row label="Taille du texte et des icônes">
          <Slider label="Taille du texte et des icônes" def={DEFAULTS.topbar.size} value={t.size} min={11} max={16} onChange={(v) => setTb({ size: v })} format={(v) => v + " px"} />
        </Row>
        <Row label="Espacement des éléments" hint="Distance entre les icônes, à droite de la barre.">
          <Slider label="Espacement des éléments" def={DEFAULTS.topbar.gap} value={t.gap} min={4} max={32} onChange={(v) => setTb({ gap: v })} format={(v) => v + " px"} />
        </Row>
      </Section>

      <Section title="À gauche">
        {flag("activities", "Bouton Activités", "Ouvre la vue d'ensemble, comme dans GNOME.")}
        <Row label="Espaces de travail" off={!tiling} hint={tiling ? "Un clic change d'espace, la molette aussi." : "Demande le pavage (page Pavage)."}>
          <Segmented<WsStyle> label="Espaces de travail" value={t.workspaces} onChange={(v) => setTb({ workspaces: v })} options={[{ value: "dots", label: "Points" }, { value: "numbers", label: "Numéros" }, { value: "none", label: "Aucun" }]} />
        </Row>
        {flag("title", "Titre de la fenêtre active", "Sous Windows.")}
        {flag("menu", "Menu Halo", "L'hexagone. Sans lui, le même menu s'ouvre d'un clic droit sur la barre.")}
        {flag("label", "Mot « Halo » à côté de l'hexagone", undefined, !t.menu)}
      </Section>

      <Section title="Au centre et à droite">
        {flag("clock", "Heure et date")}
        <Row label="Place de l'heure" off={!t.clock}>
          <Segmented<"center" | "right"> label="Place de l'heure" value={t.clockPos} onChange={(v) => setTb({ clockPos: v })} options={[{ value: "center", label: "Au centre" }, { value: "right", label: "À droite" }]} />
        </Row>
        {flag("search", "Recherche", "Loupe qui ouvre la recherche d'applications.")}
        {flag("background", "Applications en arrière-plan", "Flèche qui liste les applications actives sans fenêtre (Windows).")}
        {flag("network", "Réseau", "Indique si le PC est connecté à Internet.")}
        {flag("volume", "Volume", "Icône de son : un clic ouvre les réglages rapides.")}
        {flag("battery", "Batterie", "Visible seulement sur un portable.")}
        {flag("batteryPercent", "Pourcentage de batterie", "Affiche le niveau à côté de l'icône.", !t.battery)}
        {flag("control", "Réglages rapides", "Bouton à curseurs : volume, luminosité, musique, thème…")}
        {flag("power", "Alimentation", "Verrouiller, mettre en veille, se déconnecter, arrêter, redémarrer.")}
      </Section>

      <Section title="Comportement">
        {flag("wheelVolume", "Molette sur le volume", "Tourne la molette de la souris sur l'icône de volume pour le régler.", !t.volume)}
        {flag("confirmPower", "Confirmer avant d'éteindre", "Arrêter, redémarrer et se déconnecter demandent un second clic.", !t.power)}
      </Section>

      <Section title="Réglages rapides" desc="Ce que contient leur panneau.">
        {flag("ccVolume", "Curseur de volume")}
        {flag("ccBrightness", "Curseur de luminosité", "Apparaît seulement si l'écran le permet (portable, écran intégré).")}
        {flag("ccMedia", "Lecteur de musique", "Affiché quand un morceau est en cours de lecture.")}
        {flag("ccTheme", "Bouton thème clair / sombre")}
        {flag("ccTiling", "Bouton du pavage")}
        {flag("ccTaskbar", "Bouton « Masquer la barre Windows »")}
        {flag("ccSettings", "Raccourci vers les réglages")}
        {flag("ccQuit", "Bouton « Quitter Halo »")}
      </Section>

      <Section title="Format de l'heure et de la date" desc="Les widgets Horloge ont leurs propres options.">
        <Row label="Format de l'heure" stack>
          <Segmented<"24" | "12"> label="Format de l'heure" value={c.hour12 ? "12" : "24"} onChange={(v) => setClock({ hour12: v === "12" })} options={[
            { value: "24", label: "24 heures" }, { value: "12", label: "12 heures" }]} />
        </Row>
        <Row label="Afficher les secondes"><Toggle label="Afficher les secondes" value={c.seconds} onChange={(v) => setClock({ seconds: v })} /></Row>
        <Row label="Afficher la date dans la barre du haut"><Toggle label="Afficher la date" value={c.date} onChange={(v) => setClock({ date: v })} /></Row>
        <Row label="Style de la date" off={!c.date} hint={`Court : « ${ex("short")} » · Long : « ${ex("long")} » · Numérique : « ${ex("numeric")} ».`}>
          <Select<DateStyle> label="Style de la date" value={c.dateStyle} onChange={(v) => setClock({ dateStyle: v })} options={[
            { value: "short", label: "Court" }, { value: "long", label: "Long" }, { value: "numeric", label: "Numérique" }, { value: "none", label: "Aucune" }]} />
        </Row>
        <Row label="Afficher le jour de la semaine" off={!c.date}><Toggle label="Afficher le jour de la semaine" value={c.weekday} onChange={(v) => setClock({ weekday: v })} /></Row>
        <Row label="Langue de la date et de l'heure" hint="Noms des jours et des mois, ordre jour/mois. S'applique aussi aux widgets Horloge et Calendrier.">
          <Select label="Langue de la date et de l'heure" value={c.locale} onChange={(v) => setClock({ locale: v })} options={locales} />
        </Row>
      </Section>
    </>
  );
}
