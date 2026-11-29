/** Tela de carregamento do app: o telhado da marca é traçado uma vez (sem loop) e o texto surge depois. */
export function BootLoader({ texto = "Carregando" }: { texto?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background">
      <svg viewBox="0 0 96 56" className="h-14 w-24" fill="none" aria-hidden>
        <path d="M6 50L48 8L90 50" pathLength={1} className="traco" stroke="#b22222" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" style={{ ["--d" as string]: "0ms" }} />
        <path d="M24 50L48 26L72 50" pathLength={1} className="traco" stroke="currentColor" strokeOpacity="0.45" strokeWidth="2" strokeLinecap="square" style={{ ["--d" as string]: "250ms" }} />
      </svg>
      <p className="surgir text-sm text-muted-foreground" style={{ ["--d" as string]: "500ms" }}>{texto}</p>
    </div>
  )
}
