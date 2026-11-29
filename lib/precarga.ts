/**
 * Pré-carga leve de dados: ao passar o mouse sobre um item do menu (150 ms de intenção), as telas pesadas começam a buscar
 * os dados antes do clique. As respostas ficam guardadas por pouco tempo e a mesma chamada feita pela tela reaproveita o resultado.
 * Falhas nunca ficam em cache. Qualquer alteração (POST/PATCH/DELETE) limpa tudo.
 */
type Entrada = { em: number; p: Promise<any> }
const cache = new Map<string, Entrada>()

export function buscarJson(url: string, ttl = 20_000): Promise<any> {
  const hit = cache.get(url)
  if (hit && Date.now() - hit.em < ttl) return hit.p
  const p = fetch(url)
    .then((r) => r.json())
    .then((j) => { if (!j || j.ok === false) cache.delete(url); return j })
    .catch((e) => { cache.delete(url); return { ok: false, erro: e instanceof Error ? e.message : "Falha de rede" } })
  cache.set(url, { em: Date.now(), p })
  return p
}

export function limparPrecarga() { cache.clear() }

const PRECARGAS: Record<string, () => void> = {
  "/relatorios-meta": () => {
    void buscarJson("/api/instagram/contas", 60_000).then((c) => {
      const id = c?.contas?.[0]?.igId
      if (c?.ok && id) void buscarJson(`/api/instagram/posts?conta=${encodeURIComponent(id)}&dias=30`, 120_000)
    })
  },
  "/whatsapp-oficial": () => { void buscarJson("/api/whatsapp/oficial/canais", 30_000) },
}

let timer: ReturnType<typeof setTimeout> | null = null
export function cancelarPrecarga() { if (timer) clearTimeout(timer); timer = null }
export function agendarPrecarga(href: string) {
  cancelarPrecarga()
  const fn = PRECARGAS[href.split("?")[0]]
  if (fn) timer = setTimeout(fn, 150)
}
