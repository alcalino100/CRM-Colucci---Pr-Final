"use client"

import { useState } from "react"
import { RequireGestor } from "@/components/RequireGestor"
import { PageHeading } from "@/components/ui/page-heading"
import { QualidadePainel } from "@/components/qualidade/QualidadePainel"
import { QuestionarioAgente } from "@/components/qualidade/QuestionarioAgente"

const ABAS = [{ id: "painel", rotulo: "Painel" }, { id: "questionario", rotulo: "Questionário (agente)" }] as const

export default function QualidadePage() {
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("painel")
  return (
    <RequireGestor>
      <div className="flex flex-col gap-5">
        <PageHeading title="Qualidade por setor" subtitle="Nota de cada setor, reclamações e alertas de queda de qualidade." />
        <div className="flex gap-2 border-b border-border">
          {ABAS.map((a) => (
            <button key={a.id} onClick={() => setAba(a.id)} className={`-mb-px border-b-2 px-3 py-2 text-sm ${aba === a.id ? "border-primary font-semibold text-primary" : "border-transparent text-muted-foreground"}`}>{a.rotulo}</button>
          ))}
        </div>
        {aba === "painel" ? <QualidadePainel /> : <QuestionarioAgente />}
      </div>
    </RequireGestor>
  )
}
