"use client"
import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Card, Label, Select, Textarea, useToast } from "@/components/ui/primitives"
import { LIMITE_DISPARO, lerDestinatarios } from "@/lib/whatsapp-oficial/disparo"
import type { ModeloOficial } from "@/lib/whatsapp-oficial/modelo"
import { useCanaisOficiais } from "./use-canais-oficiais"

type Previa = { total: number; exemplo: string; ignorados: { telefone: string; motivo: string }[] }
type Resultado = { enviados: number; falhas: number; resultados: { telefone: string; ok: boolean; erro?: string }[] }

/** Disparo em 3 passos: escolher o modelo, colar a lista, conferir a prévia e só então enviar. */
export function Disparos() {
  const toast = useToast()
  const { canais, carregando } = useCanaisOficiais()
  const [canal, setCanal] = useState("")
  const [modelos, setModelos] = useState<ModeloOficial[]>([])
  const [erroModelos, setErroModelos] = useState("")
  const [escolhido, setEscolhido] = useState("")
  const [lista, setLista] = useState("")
  const [previa, setPrevia] = useState<Previa | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => { if (!canal && canais[0]) setCanal(canais[0].instanceName) }, [canais, canal])
  useEffect(() => {
    if (!canal) return
    setErroModelos(""); setModelos([]); setEscolhido("")
    fetch(`/api/whatsapp/oficial/modelos?instanceName=${encodeURIComponent(canal)}`).then((r) => r.json()).then((j) => {
      if (!j.ok) return setErroModelos(j.erro || "Não foi possível carregar os modelos.")
      setModelos(j.modelos ?? []); setEscolhido(j.modelos?.[0] ? `${j.modelos[0].nome}|${j.modelos[0].idioma}` : "")
    }).catch(() => setErroModelos("Não foi possível carregar os modelos."))
  }, [canal])

  const modelo = modelos.find((m) => `${m.nome}|${m.idioma}` === escolhido)
  const leitura = useMemo(() => lerDestinatarios(lista, modelo?.variaveis ?? 0), [lista, modelo?.variaveis])
  useEffect(() => { setPrevia(null); setResultado(null) }, [lista, escolhido, canal])

  async function chamar(confirmar: boolean) {
    if (!modelo) return
    setOcupado(true)
    try {
      const r = await fetch("/api/relacoes-publicas/disparos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ instanceName: canal, modelo: { nome: modelo.nome, idioma: modelo.idioma }, destinatarios: leitura.validos, confirmar }) })
      const j = await r.json()
      if (!j.ok) throw new Error(j.erro || "Falha no disparo")
      if (confirmar) { setResultado(j); setPrevia(null); toast(`${j.enviados} enviado(s), ${j.falhas} falha(s).`, j.falhas ? "error" : undefined) } else setPrevia(j.previa)
    } catch (e) {
      toast(e instanceof Error ? e.message : "Falha no disparo", "error")
    } finally { setOcupado(false) }
  }

  if (carregando) return <p className="text-sm text-muted-foreground">Carregando…</p>
  if (!canais.length) return <p className="text-sm text-muted-foreground">Nenhum número oficial ativo.</p>
  const excedeu = leitura.validos.length > LIMITE_DISPARO

  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-sm font-semibold">1. Escolha o modelo</p>
        {canais.length > 1 && (
          <div className="flex flex-col gap-1"><Label htmlFor="d-canal">Número</Label>
            <Select id="d-canal" value={canal} onChange={(e) => setCanal(e.target.value)}>{canais.map((c) => <option key={c.instanceName} value={c.instanceName}>{c.nome}</option>)}</Select></div>
        )}
        {erroModelos && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{erroModelos}</p>}
        {!erroModelos && modelos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum modelo aprovado pela Meta ainda.</p>}
        {modelos.length > 0 && (
          <>
            <Select aria-label="Modelo" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>{modelos.map((m) => <option key={`${m.nome}|${m.idioma}`} value={`${m.nome}|${m.idioma}`}>{m.nome} ({m.idioma})</option>)}</Select>
            {modelo && <p className="whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm">{modelo.corpo}</p>}
          </>
        )}
      </Card>

      <Card className="flex flex-col gap-3 p-4">
        <p className="text-sm font-semibold">2. Cole a lista (até {LIMITE_DISPARO} pessoas por vez)</p>
        <p className="text-xs text-muted-foreground">Uma pessoa por linha: <code>telefone</code>{modelo && modelo.variaveis > 0 ? <>; {Array.from({ length: modelo.variaveis }, (_, i) => `valor ${i + 1}`).join("; ")} (preenche {Array.from({ length: modelo.variaveis }, (_, i) => `{{${i + 1}}}`).join(", ")})</> : null}. Exemplo: <code>18 99664-7087{modelo && modelo.variaveis > 0 ? ";Maria" : ""}</code></p>
        <Textarea rows={6} value={lista} onChange={(e) => setLista(e.target.value)} aria-label="Lista de destinatários" placeholder="18996647087;Maria" />
        <p className="text-xs text-muted-foreground">{leitura.validos.length} válido(s){leitura.repetidos ? ` · ${leitura.repetidos} repetido(s) ignorado(s)` : ""}{leitura.invalidos.length ? ` · ${leitura.invalidos.length} com problema` : ""}</p>
        {leitura.invalidos.length > 0 && <ul className="list-disc pl-5 text-xs text-destructive">{leitura.invalidos.slice(0, 5).map((l) => <li key={l.linha}>Linha {l.linha}: {l.motivo}</li>)}</ul>}
        {excedeu && <p role="alert" className="text-xs text-destructive">Máximo de {LIMITE_DISPARO} por vez. Divida a lista.</p>}
        <p className="text-xs text-muted-foreground">Envie só para quem já aceitou receber mensagens da Colucci. Muitas denúncias derrubam a qualidade do número na Meta.</p>
        <div><Button type="button" variant="outline" disabled={ocupado || !modelo || !leitura.validos.length || excedeu} onClick={() => void chamar(false)}>{ocupado && !previa ? "Conferindo…" : "Ver prévia"}</Button></div>
      </Card>

      {previa && (
        <Card className="flex flex-col gap-3 border-primary/40 p-4">
          <p className="text-sm font-semibold">3. Confira e envie</p>
          <p className="text-sm">Serão enviadas <strong>{previa.total}</strong> mensagem(ns). Exemplo da primeira:</p>
          <p className="whitespace-pre-wrap rounded-lg bg-muted px-3 py-2 text-sm">{previa.exemplo}</p>
          {previa.ignorados.length > 0 && <p className="text-xs text-muted-foreground">Ignorados: {previa.ignorados.map((i) => `${i.telefone} (${i.motivo})`).join(", ")}</p>}
          <div><Button type="button" disabled={ocupado} onClick={() => void chamar(true)}>{ocupado ? "Enviando…" : `Enviar para ${previa.total} pessoa(s)`}</Button></div>
        </Card>
      )}

      {resultado && (
        <Card className="flex flex-col gap-2 p-4">
          <p className="text-sm font-semibold">Resultado: {resultado.enviados} enviado(s), {resultado.falhas} falha(s)</p>
          {resultado.resultados.filter((r) => !r.ok).map((r) => <p key={r.telefone} className="text-xs text-destructive">{r.telefone}: {r.erro}</p>)}
          {resultado.falhas === 0 && <p className="text-xs text-muted-foreground">Tudo enviado. As conversas aparecem em Atendimento.</p>}
        </Card>
      )}
    </div>
  )
}
