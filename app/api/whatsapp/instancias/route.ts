import { NextResponse } from "next/server"
import { instanceNameFor, wsupabase } from "@/lib/whatsapp/server"
import { logger } from "@/lib/logger"
import { WHATSAPP_INSTANCIAS_COLUMNS } from "@/lib/supabase/projections"
import { exigirSessao, negarAcesso } from "@/lib/auth/sessao"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Lista todas as instâncias com o nome do corretor resolvido
export async function GET(request: Request) {
  const auth = exigirSessao(request)
  if (!auth.ok) return negarAcesso(auth)

  const soOficial = auth.sessao.role === "relacoes_publicas" // atendente de RP não vê as instâncias de corretores
  const { data: instancias, error } = soOficial ? { data: [], error: null } : await wsupabase
    .from("whatsapp_instancias")
    .select(WHATSAPP_INSTANCIAS_COLUMNS)
    .order("criado_em", { ascending: true })
  if (error) return NextResponse.json({ error: "Não foi possível carregar as instâncias." }, { status: 500 })

  const ids = Array.from(new Set((instancias ?? []).map((i) => i.corretor_id).filter(Boolean)))
  const nomes: Record<string, string> = {}
  if (ids.length) {
    const { data: users } = await wsupabase.from("usuarios").select("id, nome").in("id", ids)
    for (const u of users ?? []) nomes[u.id] = u.nome
  }

  const data: Record<string, unknown>[] = (instancias ?? []).map((i) => ({ ...i, corretorNome: nomes[i.corretor_id] ?? "—" }))

  // Canais da API oficial (Meta) aparecem como instâncias "oficial:<phone_number_id>" — o Inbox os trata igual.
  // Só quando pedido (?oficiais=1): as demais telas (status, relatórios) continuam vendo apenas instâncias Evolution.
  const incluirOficiais = new URL(request.url).searchParams.get("oficiais") === "1"
  const { data: canais } = incluirOficiais
    ? await (wsupabase as unknown as { from: (t: string) => any }).from("whatsapp_oficial_canais").select("id, nome, phone_number_id, numero, ativo").eq("ativo", true)
    : { data: [] }
  for (const c of (canais ?? []) as { id: string; nome: string; phone_number_id: string; numero: string | null }[]) {
    data.push({ id: c.id, instance_name: `oficial:${c.phone_number_id}`, numero: c.numero, status: "conectado", corretor_id: null, corretorNome: `${c.nome} (API oficial)`, oficial: true })
  }
  return NextResponse.json({ data })
}

// Garante a instância do corretor (upsert por corretor_id).
// NUNCA renomeia linha existente: nomes custom (ex. patricia2) são preservados —
// renomear quebra whitelist da IA, Evolution e roleta (tudo amarra por nome).
export async function POST(request: Request) {
  const auth = exigirSessao(request)
  if (!auth.ok) return negarAcesso(auth)
  if (auth.sessao.role === "relacoes_publicas") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 })

  let body: { corretorId?: string; corretorNome?: string }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Dados inválidos." }, { status: 400 })
  }
  if (!body.corretorId) return NextResponse.json({ error: "Corretor não informado." }, { status: 400 })

  const { data: existente } = await wsupabase
    .from("whatsapp_instancias")
    .select(WHATSAPP_INSTANCIAS_COLUMNS)
    .eq("corretor_id", body.corretorId)
    .maybeSingle()
  if (existente) return NextResponse.json({ data: existente })

  // Resolve o nome pelo banco quando não vier no corpo, para nomear a instância
  let nome = body.corretorNome
  if (!nome) {
    const { data: u } = await wsupabase.from("usuarios").select("nome").eq("id", body.corretorId).maybeSingle()
    nome = u?.nome ?? undefined
  }

  const instanceName = instanceNameFor(body.corretorId, nome)
  const { data, error } = await wsupabase
    .from("whatsapp_instancias")
    .upsert({ corretor_id: body.corretorId, instance_name: instanceName }, { onConflict: "corretor_id" })
    .select(WHATSAPP_INSTANCIAS_COLUMNS)
    .single()
  if (error) {
    logger.error("Erro no upsert da instância WhatsApp", { code: error.code, error: error.message })
    const detalhe = error.code === "42501" ? " Rode o script 007 no Supabase para desabilitar o RLS." : ""
    return NextResponse.json({ error: `Não foi possível criar a instância.${detalhe}` }, { status: 500 })
  }
  return NextResponse.json({ data })
}
