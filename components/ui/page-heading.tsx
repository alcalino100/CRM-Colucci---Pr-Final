import { cn } from "@/lib/utils"
import { TextoAnimado } from "@/components/ui/motion"

// Cabeçalho de página: título (entra letra a letra uma vez) e subtítulo. O contexto vem do título e do menu, sem etiqueta decorativa.
export function PageHeading({
  title,
  subtitle,
  className,
}: {
  title: React.ReactNode
  subtitle?: React.ReactNode
  /** Mantido por compatibilidade com as páginas; não é mais exibido. */
  badge?: string
  className?: string
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <h1 className="font-display text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-foreground sm:text-[32px]">
        {typeof title === "string" ? <TextoAnimado texto={title} /> : title}
      </h1>
      {subtitle && <p className="reveal mt-1 max-w-xl text-sm text-muted-foreground text-pretty" style={{ ["--d" as string]: "280ms" }}>{subtitle}</p>}
    </div>
  )
}
