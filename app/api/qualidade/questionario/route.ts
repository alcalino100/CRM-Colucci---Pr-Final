import { NextResponse } from "next/server"
import { exigirGestor, negarAcesso } from "@/lib/auth/sessao"
import { criarChamadaIa, resolverCredencialClaude } from "@/lib/assistente/ia-claude"
import { gerarRespostas } from "@/lib/qualidade/agente-respostas"
import { montarTexto } from "@/lib/qualidade/questionario"
import { contextoParaQuestionario } from "@/lib/qualidade/servico"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 180

/** Agente que redige o rascunho das respostas do questionário (para o proprietário revisar). Só gestor. Não grava nada. */
export async function POST(request: Request) {
  const auth = exigirGestor(request)
  if (!auth.ok) return negarAcesso(auth)
  try {
    const cred = await resolverCredencialClaude().catch(() => null)
    const ctx = await contextoParaQuestionario().catch(() => ({}))
    const secoes = await gerarRespostas(ctx, cred ? criarChamadaIa(cred) : null)
    const texto = montarTexto(
      secoes.map((s) => ({ titulo: s.titulo, respostas: s.respostas })),
      "RASCUNHO do agente de IA (para revisão do proprietário)",
      new Date().toLocaleDateString("pt-BR"),
    )
    return NextResponse.json({ ok: true, comIa: secoes.some((s) => s.respostas.some((r) => r.origem === "ia")), secoes, texto })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Falha ao gerar." }, { status: 500 })
  }
}
