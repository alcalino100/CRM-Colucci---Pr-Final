"use client"
import { useCallback, useEffect, useState } from "react"
import { Search } from "lucide-react"
import { Badge, Card, Input } from "@/components/ui/primitives"
import { Button } from "@/components/ui/button"

type Resumo = { id: string; instanceName: string; nome: string; telefone: string; leadStatus: string | null; origem: string | null; mensagens: number; daPessoa: number; ultimaEm: string; aguardandoResposta: boolean; comecouCom: string; ultimaMensagem: string; resumoIa: string | null }

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

/** Um cartão por pessoa: como a conversa começou, o último recado e o que a IA registrou. */
export function Resumos({ onAbrir }: { onAbrir: (resumo: { id: string; instanceName: string }) => void }) {
  const [itens, setItens] = useState<Resumo[]>([])
  const [q, setQ] = useState("")
  const [estado, setEstado] = useState<"carregando" | "ok" | "erro">("carregando")
  const carregar = useCallback(async (busca: string) => {
    try {
      const r = await fetch(`/api/relacoes-publicas/resumos?q=${encodeURIComponent(busca)}`)
      const j = await r.json()
      if (!j.ok) throw new Error()
      setItens(j.resumos ?? []); setEstado("ok")
    } catch { setEstado("erro") }
  }, [])
  useEffect(() => { const t = setTimeout(() => void carregar(q), 250); return () => clearTimeout(t) }, [q, carregar])

  return (
    <div className="flex flex-col gap-4">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome, telefone ou assunto" aria-label="Buscar resumos" className="pl-9" />
      </div>
      {estado === "carregando" && <p className="text-sm text-muted-foreground">Carregando…</p>}
      {estado === "erro" && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">Não foi possível carregar os resumos. Tente de novo.</p>}
      {estado === "ok" && itens.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma conversa ainda no número oficial.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {itens.map((i) => (
          <Card key={i.id} className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{i.nome}</p>
                <p className="text-xs text-muted-foreground">{i.telefone} · última mensagem {quando(i.ultimaEm)}</p>
              </div>
              <div className="flex flex-wrap gap-1">
                {i.aguardandoResposta ? <Badge variant="amber">aguardando resposta</Badge> : <Badge variant="green">respondida</Badge>}
                {i.leadStatus && <Badge variant="gray">lead: {i.leadStatus.replace(/_/g, " ")}</Badge>}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">{i.mensagens} mensagens ({i.daPessoa} da pessoa)</p>
            {i.comecouCom && <p className="text-sm"><span className="font-medium">Começou com:</span> {i.comecouCom}</p>}
            <p className="text-sm"><span className="font-medium">Último recado —</span> {i.ultimaMensagem}</p>
            {i.resumoIa && <p className="rounded-lg bg-muted px-3 py-2 text-xs"><span className="font-medium">Registro da IA:</span> {i.resumoIa}</p>}
            <div className="flex justify-end"><Button type="button" variant="outline" size="sm" onClick={() => onAbrir({ id: i.id, instanceName: i.instanceName })}>Abrir conversa</Button></div>
          </Card>
        ))}
      </div>
    </div>
  )
}
