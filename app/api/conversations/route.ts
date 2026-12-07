import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { SUPABASE_URL } from "@/lib/supabase/config"
import { SUPABASE_SERVER_KEY } from "@/lib/supabase/server-key"
import { CONVERSATIONS_IA_COLUMNS } from "@/lib/supabase/projections"
import { exigirSessao, negarAcesso } from "@/lib/auth/sessao"
import { ehConflitoUnico, novoIdConversa } from "@/lib/ai/inbox-common"

function db(){ return createClient(SUPABASE_URL, SUPABASE_SERVER_KEY) }

export async function POST(req: NextRequest){
  const auth = exigirSessao(req)
  if (!auth.ok) return negarAcesso(auth)

  const { aiId, contactId, channel, testMode } = await req.json()
  if(!aiId || !contactId) return NextResponse.json({ error:"aiId e contactId obrigatórios" }, {status:400})
  const id = novoIdConversa()
  const row: Record<string, unknown> = { id, ai_id: aiId, contact_id: contactId, channel: channel || (testMode ? "test" : "whatsapp"), status: testMode ? "test" : "active", ai_responding: true }
  // test_mode pode não existir em bancos antigos — tenta com, senão sem.
  let data, error
  const withFlag = await db().from("conversations_ia").insert({ ...row, test_mode: !!testMode }).select(CONVERSATIONS_IA_COLUMNS).single()
  if(withFlag.error && String(withFlag.error.message || "").includes("test_mode")){
    const fallback = await db().from("conversations_ia").insert(row).select(CONVERSATIONS_IA_COLUMNS).single()
    data = fallback.data; error = fallback.error
  } else { data = withFlag.data; error = withFlag.error }
  if(ehConflitoUnico(error)){
    const { data: existente } = await db().from("conversations_ia").select(CONVERSATIONS_IA_COLUMNS).eq("ai_id", aiId).eq("contact_id", contactId).maybeSingle()
    if(existente) return NextResponse.json(existente)
  }
  if(error) return NextResponse.json({ error:error.message }, {status:500})
  return NextResponse.json(data)
}

export async function GET(req: NextRequest){
  const auth = exigirSessao(req)
  if (!auth.ok) return negarAcesso(auth)

  const aiId = new URL(req.url).searchParams.get("aiId")
  const q = db().from("conversations_ia").select(CONVERSATIONS_IA_COLUMNS).order("last_message_at", {ascending:false}).limit(50)
  if(aiId) q.eq("ai_id", aiId)
  const { data } = await q
  return NextResponse.json(data||[])
}
