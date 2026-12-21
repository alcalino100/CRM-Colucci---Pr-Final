"use client"

import { useState } from "react"
import { Bot, ClipboardCopy, Loader2 } from "lucide-react"
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/primitives"
import { montarTexto } from "@/lib/qualidade/questionario"

type Resp = { pergunta: string; resposta: string; origem: "base" | "ia" }
type Secao = { id: string; titulo: string; respostas: Resp[] }

export function QuestionarioAgente() {
  const [secoes, setSecoes] = useState<Secao[] | null>(null)
  const [carregando, setCarregando] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function gerar() {
    setCarregando(true); setMsg(null)
    try {
      const r = await fetch("/api/qualidade/questionario", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })
      const j = await r.json()
      if (!j.ok) throw new Error(j.error || "Não foi possível gerar.")
      setSecoes(j.secoes)
      if (!j.comIa) setMsg("A IA não respondeu; mostrando as respostas-base das decisões já documentadas.")
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Não foi possível gerar.")
    } finally {
      setCarregando(false)
    }
  }

  function editar(si: number, ri: number, valor: string) {
    setSecoes((atual) => atual && atual.map((s, i) => (i !== si ? s : { ...s, respostas: s.respostas.map((r, j) => (j !== ri ? r : { ...r, resposta: valor })) })))
  }

  async function copiar() {
    if (!secoes) return
    const texto = montarTexto(secoes, "RASCUNHO do agente de IA (para revisão do proprietário)", new Date().toLocaleDateString("pt-BR"))
    try { await navigator.clipboard.writeText(texto); setMsg("Copiado. Pode mandar ao proprietário para ele revisar.") } catch { setMsg("Não consegui copiar sozinho; selecione e copie o texto dos campos.") }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold"><Bot className="size-4 text-primary" /> Agente do questionário</p>
            <p className="text-xs text-muted-foreground">Redige um rascunho das respostas com base nas decisões do dono e nos números do CRM. É uma proposta: o proprietário revisa antes de valer. Itens com “(a confirmar)” dependem dele.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={gerar} disabled={carregando} className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm text-primary-foreground disabled:opacity-50">
              {carregando ? <Loader2 className="size-4 animate-spin" /> : <Bot className="size-4" />} {secoes ? "Gerar de novo" : "Gerar rascunho"}
            </button>
            {secoes && <button onClick={copiar} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-muted"><ClipboardCopy className="size-4" /> Copiar tudo</button>}
          </div>
          {msg && <p className="w-full text-xs text-muted-foreground">{msg}</p>}
        </CardContent>
      </Card>

      {secoes?.map((s, si) => (
        <Card key={s.id}>
          <CardHeader><CardTitle className="text-base">{s.titulo}</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-4">
            {s.respostas.map((r, ri) => (
              <div key={ri} className="flex flex-col gap-1.5">
                <p className="text-sm font-medium">{r.pergunta} {r.origem === "ia" && <Badge variant="secondary">IA</Badge>}</p>
                <textarea value={r.resposta} onChange={(e) => editar(si, ri, e.target.value)} rows={4} className="w-full rounded-lg border border-border bg-background p-2.5 text-sm" />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
