import { NextResponse } from "next/server"
import { z } from "zod"
import { exigirGestor, negarAcesso } from "@/lib/auth/sessao"
import { parseBody } from "@/lib/api/validate"
import { resolverAlerta } from "@/lib/qualidade/servico"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Marca um alerta como resolvido (só gestor). */
export async function POST(request: Request) {
  const auth = exigirGestor(request)
  if (!auth.ok) return negarAcesso(auth)
  const parsed = await parseBody(request, z.object({ id: z.number().int().positive() }))
  if (!parsed.success) return parsed.response
  const ok = await resolverAlerta(parsed.data.id)
  return NextResponse.json({ ok }, { status: ok ? 200 : 500 })
}
