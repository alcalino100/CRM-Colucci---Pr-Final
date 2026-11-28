"use client"

import { useEffect, useRef, useState } from "react"
import { cn } from "@/lib/utils"

/** Atraso em cascata para listas: 50 ms por item, no máximo 6 itens (o resto entra junto com o último). */
export const cascata = (i: number, passo = 50): React.CSSProperties => ({ ["--d" as string]: `${Math.min(i, 6) * passo}ms` })

/** Bloco que entra uma vez (fade + subida de 8 px). */
export function Reveal({ i = 0, className, style, children, ...p }: { i?: number } & React.ComponentProps<"div">) {
  return (
    <div className={cn("reveal", className)} style={{ ...cascata(i), ...style }} {...p}>
      {children}
    </div>
  )
}

/**
 * Texto que entra letra a letra (uma vez). Palavras ficam inteiras (sem quebra no meio) e o leitor de tela lê o texto normal.
 * O tempo total é limitado (~600 ms de cascata) para títulos longos não demorarem.
 */
export function TextoAnimado({ texto, className, atraso = 0 }: { texto: string; className?: string; atraso?: number }) {
  const total = texto.replace(/\s/g, "").length || 1
  const passo = Math.min(22, 600 / total)
  let n = 0
  return (
    <span className={className} aria-label={texto}>
      {texto.split(" ").map((palavra, w) => (
        <span key={w} aria-hidden className="inline-block whitespace-nowrap">
          {Array.from(palavra).map((c, k) => (
            <span key={k} className="letra" style={{ ["--d" as string]: `${atraso + n++ * passo}ms` }}>{c}</span>
          ))}
          {w < texto.split(" ").length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  )
}

/** Número que anima da posição anterior até o novo valor (700 ms). Sem animação com movimento reduzido. */
export function Contagem({ valor, formato = (n) => String(Math.round(n)), duracao = 700, className }: { valor: number; formato?: (n: number) => string; duracao?: number; className?: string }) {
  const [exibido, setExibido] = useState(valor)
  const de = useRef(0)
  const primeira = useRef(true)

  useEffect(() => {
    const reduz = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    const inicio = primeira.current ? 0 : de.current
    primeira.current = false
    if (reduz || inicio === valor) { setExibido(valor); de.current = valor; return }
    let raf = 0
    const t0 = performance.now()
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - t0) / duracao)
      const suave = 1 - Math.pow(1 - t, 3)
      const v = inicio + (valor - inicio) * suave
      setExibido(v); de.current = v
      if (t < 1) raf = requestAnimationFrame(passo)
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [valor, duracao])

  return <span className={cn("tabular-nums", className)}>{formato(exibido)}</span>
}
