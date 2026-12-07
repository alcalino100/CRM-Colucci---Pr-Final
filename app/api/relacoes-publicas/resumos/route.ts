import { NextResponse } from "next/server"
import { exigirRelacoesPublicas, negarAcesso } from "@/lib/auth/sessao"
import { wsupabase } from "@/lib/whatsapp/server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

type Msg = { lead_id: string | null; telefone: string; nome_contato: string | null; corpo: string | null; de_mim: boolean; criado_em: string; instance_name: string }
const corta = (s: string | null | undefined, n: number) => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t }

/** Resumo por contato do(s) canal(is) oficial(is): quem é, como começou, o que foi dito por último e o que a IA já registrou no lead. */
export async function GET(request: Request) {
  const auth = exigirRelacoesPublicas(request)
  if (!auth.ok) return negarAcesso(auth)
  const q = new URL(request.url).searchParams.get("q")?.trim().toLowerCase() ?? ""

  const { data, error } = await wsupabase
    .from("whatsapp_mensagens")
    .select("lead_id, telefone, nome_contato, corpo, de_mim, criado_em, instance_name")
    .like("instance_name", "oficial:%")
    .order("criado_em", { ascending: false })
    .limit(1500)
  if (error) return NextResponse.json({ ok: false, erro: "Não foi possível carregar os resumos." }, { status: 500 })

  const porContato = new Map<string, Msg[]>()
  for (const m of (data ?? []) as Msg[]) {
    const k = `${m.instance_name}|${m.telefone}`
    const lista = porContato.get(k)
    if (lista) lista.push(m); else porContato.set(k, [m])
  }
  const leadIds = Array.from(new Set(Array.from(porContato.values()).map((l) => l.find((m) => m.lead_id)?.lead_id).filter(Boolean))) as string[]
  const leads = new Map<string, { nome: string | null; status: string | null; origem: string | null; observacoes: string | null }>()
  if (leadIds.length) {
    const { data: ls } = await wsupabase.from("leads").select("id, nome, status, origem, observacoes").in("id", leadIds)
    for (const l of (ls ?? []) as any[]) leads.set(l.id, l)
  }

  const itens = Array.from(porContato.entries()).map(([chave, desc]) => {
    const cron = [...desc].reverse() // do mais antigo para o mais novo
    const ultima = desc[0]
    const primeiraDoCliente = cron.find((m) => !m.de_mim)
    const leadId = desc.find((m) => m.lead_id)?.lead_id ?? null
    const lead = leadId ? leads.get(leadId) : undefined
    const linhasIa = (lead?.observacoes ?? "").split("\n").filter((l) => l.startsWith("[Atendimento IA]"))
    const nome = lead?.nome || desc.find((m) => m.nome_contato)?.nome_contato || ultima.telefone
    return {
      id: `real-${leadId || ultima.telefone}`,
      instanceName: ultima.instance_name,
      nome,
      telefone: ultima.telefone,
      leadId,
      leadStatus: lead?.status ?? null,
      origem: lead?.origem ?? null,
      mensagens: desc.length,
      daPessoa: desc.filter((m) => !m.de_mim).length,
      ultimaEm: ultima.criado_em,
      aguardandoResposta: !ultima.de_mim,
      comecouCom: corta(primeiraDoCliente?.corpo, 160),
      ultimaMensagem: `${ultima.de_mim ? "Nós" : "Cliente"}: ${corta(ultima.corpo, 200)}`,
      resumoIa: corta(linhasIa[linhasIa.length - 1], 500) || null,
      chave,
    }
  })
  const filtrados = (q ? itens.filter((i) => `${i.nome} ${i.telefone} ${i.ultimaMensagem}`.toLowerCase().includes(q)) : itens)
    .sort((a, b) => new Date(b.ultimaEm).getTime() - new Date(a.ultimaEm).getTime())
    .slice(0, 100)
  return NextResponse.json({ ok: true, resumos: filtrados })
}
