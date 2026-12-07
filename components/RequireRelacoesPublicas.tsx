"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { useAuth } from "@/lib/auth-context"
import { podeRelacoesPublicas } from "@/lib/roles"
import { BootLoader } from "@/components/boot-loader"

// Trava de papel do setor Relações Públicas: atendente do setor + gestores.
export function RequireRelacoesPublicas({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  useEffect(() => {
    if (!loading && user && !podeRelacoesPublicas(user.role)) router.replace("/painel-corretor")
  }, [loading, user, router])
  if (loading || !user) return <BootLoader />
  if (!podeRelacoesPublicas(user.role)) return null
  return <>{children}</>
}
