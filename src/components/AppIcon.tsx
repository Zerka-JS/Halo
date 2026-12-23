import { useEffect, useState } from "react";

function hue(s: string) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }

/** Icône d'une application ; pastille colorée à initiale tant qu'elle n'est pas disponible */
export function AppIcon({ name, src, size = 36 }: { name: string; /** PNG en base64, ou adresse « data: » */ src?: string; size?: number }) {
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [src]);
  if (src && !bad) {
    return <img aria-hidden alt="" draggable={false} src={src.startsWith("data:") ? src : `data:image/png;base64,${src}`} onError={() => setBad(true)}
      className="shrink-0 object-contain" style={{ width: size, height: size, filter: "drop-shadow(0 1px 2px rgba(0,0,0,.35))" }} />;
  }
  const h = hue(name);
  return (
    <span aria-hidden className="flex shrink-0 items-center justify-center font-bold"
      style={{ width: size, height: size, borderRadius: size * 0.28, fontSize: size * 0.42, background: `hsl(${h} 45% 34%)`, color: `hsl(${h} 80% 90%)` }}>
      {(name.match(/[\p{L}\p{N}]/u)?.[0] ?? "?").toUpperCase()}
    </span>
  );
}
