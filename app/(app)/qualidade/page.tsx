"use client"

import { RequireGestor } from "@/components/RequireGestor"
import { PageHeading } from "@/components/ui/page-heading"
import { QualidadePainel } from "@/components/qualidade/QualidadePainel"

export default function QualidadePage() {
  return (
    <RequireGestor>
      <div className="flex flex-col gap-5">
        <PageHeading title="Qualidade por setor" subtitle="Nota de cada setor, reclamações e alertas de queda de qualidade." />
        <QualidadePainel />
      </div>
    </RequireGestor>
  )
}
