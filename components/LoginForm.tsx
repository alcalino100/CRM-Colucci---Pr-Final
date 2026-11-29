"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Lock, Mail } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { homeDaRole } from "@/lib/roles"
import { Button } from "@/components/ui/button"
import { Input, Label } from "@/components/ui/primitives"

export default function LoginForm() {
  const { login } = useAuth()
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [senha, setSenha] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)

  // Pré-carga em duas etapas, para nunca competir com a abertura da página:
  // 1) depois da animação (3,5 s) e com o navegador ocioso, baixa as telas de destino (só rede, sem executar);
  // 2) na primeira vez que a pessoa clica num campo, carrega também os blocos pesados (gráficos e kanban) enquanto ela digita.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    const baixarRotas = () => ["/painel-corretor", "/dashboard-gestao", "/inbox"].forEach((d) => router.prefetch(d))
    const t = setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(baixarRotas, { timeout: 4000 }) : baixarRotas()), 3500)
    return () => clearTimeout(t)
  }, [router])

  const [pesadosCarregados, setPesadosCarregados] = useState(false)
  function carregarPesados() {
    if (pesadosCarregados) return
    setPesadosCarregados(true)
    void import("@/components/dashboard/DashboardFunilCharts")
    void import("@/components/dashboard/DashboardTendenciaChart")
    void import("@/components/kanban-board")
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    if (!email || !senha) {
      setError("Preencha e-mail e senha.")
      return
    }
    setLoading(true)
    const res = await login(email, senha)
    setLoading(false)
    if (!res.ok) {
      setError("Credenciais inválidas. Verifique e-mail e senha.")
      return
    }
    router.push(res.role ? homeDaRole(res.role) : "/painel-corretor")
  }

  return (
    <form onSubmit={onSubmit} onFocusCapture={carregarPesados} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="email">E-mail</Label>
        <div className="relative">
          <Mail className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
          <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="nome@colucci.com" className="pl-9" aria-label="E-mail" autoComplete="email" />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="senha">Senha</Label>
        <div className="relative">
          <Lock className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" strokeWidth={1.5} />
          <Input id="senha" type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="••••••" className="pl-9" aria-label="Senha" autoComplete="current-password" />
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
      )}

      <Button type="submit" disabled={loading} className="mt-1 h-11 w-full text-sm font-medium">
        {loading && <Loader2 className="mr-2 size-4 animate-spin" />}
        Entrar
      </Button>
    </form>
  )
}
