import { NextResponse } from "next/server"
import { z } from "zod"
import { exigirGestor, negarAcesso } from "@/lib/auth/sessao"
import { parseBody } from "@/lib/api/validate"
import { painel, salvarConfig } from "@/lib/qualidade/servico"
import { SETORES } from "@/lib/qualidade/setores"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const auth = exigirGestor(request)
  if (!auth.ok) return negarAcesso(auth)
  try {
    return NextResponse.json({ ok: true, ...(await painel()) })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Falha ao carregar." }, { status: 500 })
  }
}

const Corpo = z.object({
  ativo: z.boolean().optional(),
  usarIa: z.boolean().optional(),
  metaNota: z.number().int().min(0).max(100).optional(),
  metasSetor: z.record(z.enum(SETORES), z.number().int().min(0).max(100)).optional(),
})

/** Liga/desliga o motor e ajusta as metas (só gestor). */
export async function PUT(request: Request) {
  const auth = exigirGestor(request)
  if (!auth.ok) return negarAcesso(auth)
  const parsed = await parseBody(request, Corpo)
  if (!parsed.success) return parsed.response
  try {
    return NextResponse.json({ ok: true, config: await salvarConfig(parsed.data) })
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : "Falha ao salvar." }, { status: 500 })
  }
}
