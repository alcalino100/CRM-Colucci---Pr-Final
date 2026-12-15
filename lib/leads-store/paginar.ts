// O Supabase/PostgREST devolve no máximo 1000 linhas por consulta. Com mais de 1000 leads
// o CRM só enxergava os 1000 mais recentes e os antigos "sumiam" (kanban, busca e checagem
// de telefone duplicado). Esta função lê TODAS as páginas.
export const TAMANHO_PAGINA = 1000

type Pagina<T> = { data: T[] | null; error: unknown }

/**
 * Lê todas as páginas de uma consulta. `buscar(de, ate)` deve aplicar `.range(de, ate)` e uma
 * ordenação ESTÁVEL (inclua um desempate único, ex.: id). Retorna null se qualquer página falhar,
 * para o chamador manter os dados anteriores em vez de mostrar uma lista incompleta.
 */
export async function lerTodasAsPaginas<T>(
  buscar: (de: number, ate: number) => PromiseLike<Pagina<T>>,
  tamanho = TAMANHO_PAGINA,
  maxPaginas = 100,
): Promise<T[] | null> {
  const todas: T[] = []
  for (let p = 0; p < maxPaginas; p++) {
    const { data, error } = await buscar(p * tamanho, p * tamanho + tamanho - 1)
    if (error || !data) return null
    todas.push(...data)
    if (data.length < tamanho) return todas
  }
  return todas
}
