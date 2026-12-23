import { Moon, Sun, Monitor } from "lucide-react";
import { ACCENTS, DEFAULTS, isModified, RESET_GROUPS, resetKeys, updateSettings, useSettings, type FontChoice, type Settings, type ThemeMode } from "../../lib/settings";
import { FONT_STACKS, themeVars } from "../../lib/theme";
import { SCHEMES } from "../../lib/schemes";
import { Choice, PageHeader, Row, Section, Segmented, Slider, Swatches, SwitchRow } from "../../components/ui";

/** Styles prêts à l'emploi : règlent d'un coup l'opacité, le flou, l'arrondi et les détails du verre */
interface Preset { id: string; name: string; desc: string; v: { glass: number; blur: number; radius: number; glassFx: Settings["glassFx"] } }
const PRESETS: Preset[] = [
  { id: "glass", name: "Verre", desc: "Équilibré (par défaut)", v: { glass: 0.52, blur: 28, radius: 18, glassFx: { saturate: 140, border: 1, shadow: 1 } } },
  { id: "crystal", name: "Cristal", desc: "Très transparent, reflets vifs", v: { glass: 0.3, blur: 40, radius: 22, glassFx: { saturate: 180, border: 1.4, shadow: 1.2 } } },
  { id: "soft", name: "Doux", desc: "Très arrondi, contours discrets", v: { glass: 0.45, blur: 24, radius: 32, glassFx: { saturate: 130, border: 0.6, shadow: 0.7 } } },
  { id: "matte", name: "Mat", desc: "Presque opaque, peu de flou", v: { glass: 0.85, blur: 6, radius: 14, glassFx: { saturate: 100, border: 0.8, shadow: 0.8 } } },
  { id: "flat", name: "Plat", desc: "Aucun flou ni ombre", v: { glass: 0.92, blur: 0, radius: 8, glassFx: { saturate: 100, border: 1, shadow: 0 } } },
];
const same = (a: number, b: number) => Math.abs(a - b) < 0.011;
const matches = (s: Settings, p: Preset) =>
  same(s.glass, p.v.glass) && s.blur === p.v.blur && s.radius === p.v.radius &&
  s.glassFx.saturate === p.v.glassFx.saturate && same(s.glassFx.border, p.v.glassFx.border) && same(s.glassFx.shadow, p.v.glassFx.shadow);

const FONTS: { value: FontChoice; label: string; desc: string }[] = [
  { value: "inter", label: "Inter", desc: "Par défaut" }, { value: "ubuntu", label: "Ubuntu Sans", desc: "Celle d'Ubuntu" }, { value: "system", label: "Segoe UI", desc: "Celle de Windows" },
  { value: "serif", label: "Georgia", desc: "Avec empattements" }, { value: "mono", label: "Cascadia", desc: "Chasse fixe" },
];

export default function AppearancePage() {
  const s = useSettings();
  const set = (p: Partial<Settings>) => updateSettings((x) => ({ ...x, ...p }));
  const setFx = (p: Partial<Settings["glassFx"]>) => updateSettings((x) => ({ ...x, glassFx: { ...x.glassFx, ...p } }));
  const setA11y = (p: Partial<Settings["a11y"]>) => updateSettings((x) => ({ ...x, a11y: { ...x.a11y, ...p } }));

  const dark = document.documentElement.dataset.theme !== "light";

  return (
    <>
      <PageHeader title="Apparence" desc="Thème, palette, couleur d'accent, police et matière du verre." onReset={() => resetKeys(RESET_GROUPS.appearance.keys)} modified={isModified(s, RESET_GROUPS.appearance.keys)} />

      <Section title="Thème">
        <Row label="Mode">
          <Segmented<ThemeMode> label="Thème" value={s.theme} onChange={(v) => set({ theme: v })} options={[
            { value: "dark", label: <><Moon size={13} />Sombre</> }, { value: "light", label: <><Sun size={13} />Clair</> }, { value: "auto", label: <><Monitor size={13} />Auto</> }]} />
        </Row>
        <Row label="Couleur d'accent" hint="Boutons actifs, curseurs, jour du calendrier, contour de la fenêtre active." stack>
          <Swatches label="Couleur d'accent" value={s.accent} colors={ACCENTS} onChange={(c) => set({ accent: c })} />
        </Row>
      </Section>

      <Section plain title="Palette" desc="Les fonds des panneaux et du texte, en version sombre et claire. Choisir une palette prend aussi sa couleur d'accent.">
        <div role="radiogroup" aria-label="Palette" className="grid grid-cols-3 gap-3 xl:grid-cols-4">
          {SCHEMES.map((c) => (
            <Choice key={c.id} on={s.scheme === c.id} onClick={() => set({ scheme: c.id, accent: c.accent })} title={c.name} desc={c.desc}>
              <div aria-hidden className="halo-theme flex h-[74px] gap-2 p-2.5" style={{ ...themeVars({ ...s, scheme: c.id, accent: c.accent }, dark), background: "var(--surface)" }}>
                <span className="w-1/4 rounded-md" style={{ background: "var(--surface-2)" }} />
                <span className="flex flex-1 flex-col justify-between rounded-md p-2" style={{ background: "var(--surface-2)" }}>
                  <span className="h-1.5 w-3/4 rounded-full" style={{ background: "var(--text)" }} />
                  <span className="h-1.5 w-1/2 rounded-full" style={{ background: "var(--text)", opacity: 0.4 }} />
                  <span className="flex gap-1.5"><i className="h-2.5 w-7 rounded-full" style={{ background: "var(--accent)" }} /><i className="h-2.5 w-4 rounded-full" style={{ background: "var(--surface-3)" }} /></span>
                </span>
              </div>
            </Choice>
          ))}
        </div>
      </Section>

      <Section plain title="Police" desc="Pour la barre, le dock, les widgets et ces réglages.">
        <div role="radiogroup" aria-label="Police" className="grid grid-cols-3 gap-3 xl:grid-cols-5">
          {FONTS.map((f) => (
            <Choice key={f.value} on={s.font === f.value} onClick={() => set({ font: f.value })} title={f.label} desc={f.desc}>
              <div aria-hidden className="flex h-[62px] items-center px-3 text-[30px] font-medium leading-none" style={{ fontFamily: FONT_STACKS[f.value], background: "var(--surface-3)" }}>Aàg</div>
            </Choice>
          ))}
        </div>
      </Section>

      <Section plain title="Matière" desc="Règle d'un coup l'opacité, le flou, l'arrondi et l'ombre ; affine ensuite plus bas.">
        <div role="radiogroup" aria-label="Matière" className="grid grid-cols-3 gap-3 xl:grid-cols-5">
          {PRESETS.map((p) => (
            <Choice key={p.id} on={matches(s, p)} onClick={() => set({ glass: p.v.glass, blur: p.v.blur, radius: p.v.radius, glassFx: p.v.glassFx })} title={p.name} desc={p.desc}>
              <div aria-hidden className="relative h-[74px]" style={{ background: "linear-gradient(120deg,#3b2a5c,var(--accent) 55%,#f5b400)" }}>
                <div className="absolute inset-3"
                  style={{
                    background: `rgb(var(--glass-rgb) / ${p.v.glass})`, backdropFilter: p.v.blur ? `blur(${Math.round(p.v.blur / 3)}px) saturate(${p.v.glassFx.saturate}%)` : undefined,
                    borderRadius: Math.min(p.v.radius * 0.7, 20), border: `1px solid rgb(var(--stroke-rgb) / ${0.12 * p.v.glassFx.border})`,
                    boxShadow: `0 6px 14px rgb(0 0 0 / ${0.3 * p.v.glassFx.shadow})`,
                  }} />
              </div>
            </Choice>
          ))}
        </div>
      </Section>

      <Section title="Verre et formes" desc="Barre du haut, dock, widgets et menus.">
        <Row label="Opacité du verre"><Slider label="Opacité du verre" def={Math.round(DEFAULTS.glass * 100)} value={Math.round(s.glass * 100)} min={10} max={95} onChange={(v) => set({ glass: v / 100 })} format={(v) => v + " %"} /></Row>
        <Row label="Flou d'arrière-plan" hint="Visible sur les widgets. Windows ne permet pas de flouter derrière la barre et le dock. Plafonné à 10 px en mode économie."><Slider label="Flou d'arrière-plan" def={DEFAULTS.blur} value={s.blur} min={0} max={60} onChange={(v) => set({ blur: v })} format={(v) => v + " px"} /></Row>
        <Row label="Arrondi des cartes"><Slider label="Arrondi des cartes" def={DEFAULTS.radius} value={s.radius} min={4} max={36} onChange={(v) => set({ radius: v })} format={(v) => v + " px"} /></Row>
        <Row label="Saturation des couleurs" hint="Intensité des couleurs du fond vues à travers le verre."><Slider label="Saturation du verre" def={DEFAULTS.glassFx.saturate} value={s.glassFx.saturate} min={100} max={220} step={5} onChange={(v) => setFx({ saturate: v })} format={(v) => v + " %"} /></Row>
        <Row label="Contour" hint="Épaisseur visuelle du liseré autour des cartes, de la barre et du dock."><Slider label="Contour" def={DEFAULTS.glassFx.border} value={Math.round(s.glassFx.border * 100)} min={0} max={250} step={10} onChange={(v) => setFx({ border: v / 100 })} format={(v) => v + " %"} /></Row>
        <Row label="Ombre portée" hint="Profondeur sous les cartes ; 0 % = à plat."><Slider label="Ombre portée" def={DEFAULTS.glassFx.shadow} value={Math.round(s.glassFx.shadow * 100)} min={0} max={200} step={10} onChange={(v) => setFx({ shadow: v / 100 })} format={(v) => v + " %"} /></Row>
      </Section>

      <Section title="Accessibilité">
        <SwitchRow label="Contraste renforcé" hint="Textes secondaires plus lisibles et contours plus marqués." value={s.a11y.contrast} onChange={(v) => setA11y({ contrast: v })} />
        <SwitchRow label="Réduire la transparence" hint="Barre, dock, widgets et menus deviennent presque opaques, sans flou." value={s.a11y.solid} onChange={(v) => setA11y({ solid: v })} />
      </Section>
    </>
  );
}
