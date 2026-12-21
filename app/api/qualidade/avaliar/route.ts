import { NextResponse } from "next/server"
import { exigirServicoOuGestor, negarAcesso } from "@/lib/auth/sessao"
import { executarAvaliacao } from "@/lib/qualidade/servico"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 300

/** Roda a avaliação de qualidade (cron com segredo de serviço ou gestor). Não faz nada se o motor estiver desligado. */
async function rodar(request: Request) {
  const auth = exigirServicoOuGestor(request)
  if (!auth.ok) return negarAcesso(auth)
  try {
    return NextResponse.json({ ok: true, ...(await executarAvaliacao()) })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Falha ao avaliar." }, { status: 500 })
  }
}
export const POST = rodar
export const GET = rodar
