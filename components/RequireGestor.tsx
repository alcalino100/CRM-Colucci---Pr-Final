"use client"

import { useRouter } from "next/navigation"
import { useEffect } from "react"
import { useAuth } from "@/lib/auth-context"
import { isGestorNivel } from "@/lib/roles"
import { BootLoader } from "@/components/boot-loader"

// Trava de papel para páginas Server Component (sem hooks de auth no servidor).
export function RequireGestor({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth()
  const router = useRouter()
  useEffect(() => {
    if (!loading && user && !isGestorNivel(user.role)) router.replace("/painel-corretor")
  }, [loading, user, router])
  if (loading || !user) return <BootLoader />
  if (!isGestorNivel(user.role)) return null
  return <>{children}</>
}
