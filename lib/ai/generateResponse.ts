import { createClient } from "@supabase/supabase-js"
import { SUPABASE_URL } from "@/lib/supabase/config"
import { SUPABASE_SERVER_KEY } from "@/lib/supabase/server-key"
import { decryptToken } from "@/lib/encryption"
import { AI_AGENTS_COLUMNS } from "@/lib/supabase/projections"
import OpenAI from "openai"
import { REGRAS_SEGURANCA } from "./guardas"
import { chamarClaudeComFallback, custoClaudeUsd, CLAUDE_MODELO_PADRAO, CLAUDE_MODELOS_FALLBACK } from "./claude"

let _aiDb: any = null
function db(): any {
  if(!_aiDb) _aiDb = createClient(SUPABASE_URL, SUPABASE_SERVER_KEY, { auth: { persistSession: false } })
  return _aiDb
}

export type AITool = {
  name: string
  description: string
  input_schema: Record<string, unknown>
}

type Input = {
  aiId: string
  userMessage: string
  conversationHistory: { role:string; content:string }[]
  regrasSuplementares?: string
  /** Resumo das mensagens antigas da conversa (memória de longo prazo). */
  memoria?: string
  // Tools (function calling) — usado hoje pelo Claude (agenda). Demais
  // provedores ignoram. onToolUse executa e devolve texto para o modelo.
  tools?: AITool[]
  onToolUse?: (name: string, input: Record<string, unknown>) => Promise<string>
}

export function providerFromModel(model?: string){
  const m = (model||"").toLowerCase()
  if(m.includes("gemini")) return "gemini"
  if(m.includes("claude")) return "claude"
  return "openai"
}

export async function generateAIResponse({ aiId, userMessage, conversationHistory, regrasSuplementares, memoria, tools, onToolUse }: Input){
  const { data: ai } = await db().from("ai_agents").select(AI_AGENTS_COLUMNS).eq("id", aiId).single()
  if(!ai) throw new Error("AI not found")

  let context = ""
  const { data: kb } = await db().from("knowledge_bases").select("id").eq("ai_id", aiId).maybeSingle()
  if(kb?.id){
    // RAG semântico: top-3 chunks relevantes. Fallback: chunks FIFO indexados
    // (NUNCA o content inteiro — um doc gigante estoura o contexto do modelo).
    const MAX_CONTEXT_CHARS = 60_000  // teto seguro por chamada (~15k tokens)
    const capPart = (s: string)=> String(s||"").slice(0, MAX_CONTEXT_CHARS)
    let docParts: string[] = []
    // buscou === true: a busca funcionou; se nada é parecido o bastante, NÃO injeta trechos aleatórios (só atrapalham e custam tokens).
    let buscou = false
    try {
      const { buscarKBSemantico } = await import("./ragSearch")
      const hits = await buscarKBSemantico(kb.id, userMessage, 3)
      if(hits){ buscou = true; docParts = hits.map(h => capPart(h.chunk_text)) }
    } catch { /* fallback abaixo */ }
    if(!docParts.length && !buscou){
      // Fallback correto: usa os chunks já indexados em document_embeddings
      // (cortados em ~500 chars na indexação), nunca o documento bruto.
      const { data: docs } = await db().from("documents").select("id").eq("knowledge_base_id", kb.id).order("created_at", { ascending: true }).limit(3)
      const ids = (docs||[]).map((d:any)=> d.id)
      if(ids.length){
        const { data: embs } = await db().from("document_embeddings").select("chunk_text").in("document_id", ids).order("chunk_order", { ascending: true }).limit(9)
        docParts = (embs||[]).map((e:any)=> capPart(e.chunk_text)).filter(Boolean)
      }
    }
    const { data: faqs } = await db().from("faqs").select("question,answer").eq("knowledge_base_id", kb.id).limit(2)
    const parts = [
      ...docParts,
      ...(faqs||[]).map((f:any)=> `Q: ${f.question}\nA: ${f.answer}`)
    ]
    // Defesa final: soma total ainda limitada (nunca injetar KB gigante no prompt).
    let joined = parts.join("\n\n")
    if(joined.length > (MAX_CONTEXT_CHARS * 2)) joined = joined.slice(0, MAX_CONTEXT_CHARS * 2)
    if(joined.trim()) context = "\n\n# CONTEXTO RELEVANTE:\n" + joined
  }

  // Parte estável (cacheável) e parte variável (RAG + hora) separadas: o cache de prompt só funciona com prefixo idêntico.
  let systemPrompt = (ai.system_prompt || "") + "\n\n" + (ai.additional_instructions || "") + "\n\n" + REGRAS_SEGURANCA
  const brand = (ai as any).brand_voice || ""
  if(brand) systemPrompt += `\n\nTom de voz: ${brand}`
  if(regrasSuplementares) systemPrompt += `\n\n${regrasSuplementares}`
  const horaAgora = new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })
  const variavel = `${context}${memoria?.trim() ? `\n\n# RESUMO DA CONVERSA ATÉ AQUI (mensagens antigas):\n${memoria.trim()}` : ""}\n\nHora atual (Brasília): ${horaAgora}.`.trim()
  // Provedores sem cache de prompt recebem tudo junto.
  const systemCompleto = systemPrompt + "\n\n" + variavel

  let apiKey: string | undefined
  const rawToken = (ai as any).api_token
  if(rawToken){
    try{ apiKey = decryptToken(rawToken) }catch{ apiKey = rawToken }
  }
  const provider = providerFromModel((ai as any).model_name)
  if(provider==="gemini") apiKey = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY
  else if(provider==="claude") apiKey = apiKey || process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY
  else apiKey = apiKey || process.env.OPENAI_API_KEY

  if(!apiKey) throw new Error(`API key não configurada para ${provider}`)

  let model = (ai as any).model_name || (provider==="gemini" ? "gemini-2.5-flash" : provider==="claude" ? CLAUDE_MODELO_PADRAO : "gpt-4o-mini")
  // Teto mensal de gasto atingido: segue atendendo, mas com o modelo menor (mais barato).
  if(provider==="claude"){
    try{
      const { tetoMensalAtingido, MODELO_ECONOMICO_CLAUDE } = await import("./limites")
      if(await tetoMensalAtingido()) model = MODELO_ECONOMICO_CLAUDE
    }catch{ /* sem teto, segue com o modelo do agente */ }
  }
  const endpoint = (ai as any).api_endpoint || ""

  // Gemini: tenta o modelo configurado diretamente com fallback inteligente (economiza ~1s por resposta sem listar modelos a cada msg)
  if(provider==="gemini"){
    const tryModels = Array.from(new Set([model, "gemini-2.5-flash", "gemini-1.5-flash", "gemini-flash-latest", "gemini-2.5-pro"])).filter(Boolean)
    let lastErr:any = null
    for(const m of tryModels){
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${apiKey}`
      const historyText = conversationHistory.map(mm=> `${mm.role==="ai"?"assistant":mm.role}: ${mm.content}`).join("\n")
      const contents = [
        { role:"user", parts:[{ text: systemCompleto + "\n\nHistórico:\n" + historyText + `\n\nUsuário: ${userMessage}` }] }
      ]
      const r = await fetch(url, { method:"POST", headers:{"Content-Type":"application/json"}, body: JSON.stringify({ contents }) })
      const j = await r.json()
      if(r.ok){
        const text = j.candidates?.[0]?.content?.parts?.[0]?.text || ""
        return { message: text, tokensUsed: j.usageMetadata?.totalTokenCount || 0, model: m }
      }
      lastErr = j.error?.message || "Gemini falhou"
      const isModelErr = String(lastErr).toLowerCase().includes("not found") || String(lastErr).toLowerCase().includes("no longer available") || String(lastErr).toLowerCase().includes("not supported") || String(lastErr).toLowerCase().includes("not found for api version")
      const isQuotaErr = r.status === 429 || String(lastErr).toLowerCase().includes("quota")
      // 429 (cota) ou modelo não encontrado tenta o próximo modelo; demais erros param.
      if(!isModelErr && !isQuotaErr) break
    }
    throw new Error(lastErr || "Gemini falhou - nenhum modelo disponível para esta key. Verifique em https://aistudio.google.com/app/apikey e billing.")
  }

  // Claude: cliente compartilhado (lib/ai/claude.ts) com timeout, retry/backoff, cache de prompt,
  // loop de ferramentas (ex.: agenda de visitas) e fallback entre modelos.
  if(provider==="claude"){
    const r = await chamarClaudeComFallback({
      apiKey,
      modelos: [model, ...CLAUDE_MODELOS_FALLBACK],
      system: systemPrompt,
      systemVariavel: variavel,
      temperature: 0.4,
      messages: [
        ...conversationHistory.map(mm=> ({ role: (mm.role==="ai" ? "assistant" : mm.role) as "user"|"assistant", content: mm.content })),
        { role: "user", content: userMessage },
      ],
      tools,
      onToolUse,
      maxTokens: 500,
    })
    return { message: r.texto, tokensUsed: r.tokensTotal, model: r.modelo, uso: r.uso, custoUsd: custoClaudeUsd(r.modelo, r.uso) }
  }

  // OpenAI (default)
  const baseURL = endpoint && endpoint.includes("openai.com") ? endpoint : undefined
  const openai = new OpenAI({ apiKey, baseURL })
  const historyForOpenAI = conversationHistory.map(m=> ({ role: (m.role==="ai" ? "assistant" : m.role) as "user"|"assistant", content: m.content }))
  const resp = await openai.chat.completions.create({
    model,
    messages: [
      { role:"system", content: systemCompleto },
      ...historyForOpenAI,
      { role:"user", content: userMessage }
    ],
    temperature: 0.7,
    max_tokens: 500,
  })

  return {
    message: resp.choices[0]?.message?.content || "",
    tokensUsed: resp.usage?.total_tokens || 0,
    model,
  }
}
