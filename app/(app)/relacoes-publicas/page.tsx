"use client"

import { useState } from "react"
import Link from "next/link"
import { BarChart3, Bot, FileText, Inbox, ListChecks, Megaphone, NotebookText, Send, Settings2 } from "lucide-react"
import { RequireRelacoesPublicas } from "@/components/RequireRelacoesPublicas"
import { PageHeading } from "@/components/ui/page-heading"
import { InboxClient } from "@/components/inbox/InboxClient"
import { Atendimentos } from "@/components/assistente/Atendimentos"
import { Indicadores } from "@/components/assistente/Indicadores"
import { Configuracoes } from "@/components/assistente/Configuracoes"
import { Resumos } from "@/components/relacoes-publicas/Resumos"
import { Disparos } from "@/components/relacoes-publicas/Disparos"
import { useInboxStore } from "@/lib/inbox-store"
import { useAuth } from "@/lib/auth-context"
import { isGestorNivel } from "@/lib/roles"

const ABAS = [
  { id: "atendimento", rotulo: "Atendimento", icone: Inbox, gestor: false },
  { id: "resumos", rotulo: "Resumos", icone: NotebookText, gestor: false },
  { id: "protocolos", rotulo: "Protocolos", icone: ListChecks, gestor: false },
  { id: "disparos", rotulo: "Disparos", icone: Megaphone, gestor: false },
  { id: "indicadores", rotulo: "Indicadores", icone: BarChart3, gestor: false },
  { id: "configuracao", rotulo: "IA e configuração", icone: Settings2, gestor: true },
] as const

type AbaId = (typeof ABAS)[number]["id"]

function Atalho({ href, icone: Icone, titulo, texto }: { href: string; icone: typeof Bot; titulo: string; texto: string }) {
  return (
    <Link href={href} className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 transition hover:border-primary/50">
      <Icone className="mt-0.5 size-5 shrink-0 text-primary" />
      <span><span className="block text-sm font-semibold">{titulo}</span><span className="text-xs text-muted-foreground">{texto}</span></span>
    </Link>
  )
}

export default function RelacoesPublicasPage() {
  const { user } = useAuth()
  const gestor = !!user && isGestorNivel(user.role)
  const [aba, setAba] = useState<AbaId>("atendimento")
  const abrirConversa = ({ id, instanceName }: { id: string; instanceName: string }) => {
    const st = useInboxStore.getState()
    st.setInstancia(instanceName)
    st.setSelected(id)
    setAba("atendimento")
  }
  const abas = ABAS.filter((a) => !a.gestor || gestor)
  return (
    <RequireRelacoesPublicas>
      <div className="flex flex-col gap-5">
        <PageHeading badge="Colucci Conecta 360°" title="Relações Públicas" subtitle="Atendimento do número oficial: conversas, protocolos, indicadores e a IA, tudo num lugar só." />

        <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-border">
          {abas.map(({ id, rotulo, icone: Icone }) => (
            <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)} className={`flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${aba === id ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
              <Icone className="size-4" /> {rotulo}
            </button>
          ))}
        </div>

        {aba === "atendimento" && <InboxClient somenteOficial />}
        {aba === "resumos" && <Resumos onAbrir={abrirConversa} />}
        {aba === "disparos" && <Disparos />}
        {aba === "protocolos" && <Atendimentos />}
        {aba === "indicadores" && <Indicadores />}
        {aba === "configuracao" && gestor && (
          <div className="flex flex-col gap-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Atalho href="/whatsapp-oficial" icone={Send} titulo="Número oficial e modelos" texto="Ligar/desligar a IA no número, modelos de mensagem, testes da Meta." />
              <Atalho href="/ai-agents" icone={Bot} titulo="Agente de IA" texto="Prompt, tom de voz, base de conhecimento e regras do agente." />
              <Atalho href="/assistente" icone={FileText} titulo="Simulador do assistente" texto="Teste as conversas de boleto, informe e contrato sem enviar nada." />
            </div>
            <Configuracoes />
          </div>
        )}
      </div>
    </RequireRelacoesPublicas>
  )
}
