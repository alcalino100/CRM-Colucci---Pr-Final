import { describe, it, expect } from "vitest"
import { lerTodasAsPaginas } from "@/lib/leads-store/paginar"

const fonte = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i }))
const buscar = (todas: { id: number }[], falharNaPagina?: number) => {
  let chamadas = 0
  return {
    fn: async (de: number, ate: number) => {
      const idx = chamadas++
      if (idx === falharNaPagina) return { data: null, error: new Error("falha") }
      return { data: todas.slice(de, ate + 1), error: null }
    },
    chamadas: () => chamadas,
  }
}

describe("lerTodasAsPaginas (limite de 1000 linhas do PostgREST)", () => {
  it("lê além de 1000 leads (2687 → 3 páginas)", async () => {
    const b = buscar(fonte(2687))
    const r = await lerTodasAsPaginas(b.fn, 1000)
    expect(r).toHaveLength(2687)
    expect(r![2686]).toEqual({ id: 2686 })
    expect(b.chamadas()).toBe(3)
  })
  it("para quando a página vem incompleta", async () => {
    const b = buscar(fonte(10))
    expect(await lerTodasAsPaginas(b.fn, 1000)).toHaveLength(10)
    expect(b.chamadas()).toBe(1)
  })
  it("tamanho exato de página consulta mais uma vez e termina vazio", async () => {
    const b = buscar(fonte(2000))
    expect(await lerTodasAsPaginas(b.fn, 1000)).toHaveLength(2000)
    expect(b.chamadas()).toBe(3)
  })
  it("devolve null se uma página falhar (não mostra lista incompleta)", async () => {
    const b = buscar(fonte(2500), 1)
    expect(await lerTodasAsPaginas(b.fn, 1000)).toBeNull()
  })
})
