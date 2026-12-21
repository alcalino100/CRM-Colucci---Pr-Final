"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { BellRing, Building2, CalendarDays, KanbanSquare, LayoutDashboard, LogOut, Menu, KeyRound, Shield, ScrollText, BarChart3, ClipboardCheck, FileSignature, MessageCircle, MessagesSquare, UserCircle, UsersRound, X, Handshake, UserPlus, Zap, Workflow, Inbox, ChevronDown, Bot, Crown, Archive, HeartHandshake, Route, Gauge } from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import type { Role } from "@/lib/mock-data"
import { ROLE_LABEL, isAdminRole, isGestorNivel, isRelacoesPublicas, isSomenteLeitura, nivelRole, podeLocacao, podeRelacoesPublicas, podeVendas } from "@/lib/roles"
import { BRAND_DEFAULTS, applyBrand, getInitialBrand, isMasterEmail, loadBrand, type BrandSettings } from "@/lib/master"
import { ToastProvider } from "@/components/ui/primitives"
import { BRTClock } from "@/lib/timezone"
import { LeadsProvider, useLeads } from "@/lib/leads-store"
import { LocacaoProvider } from "@/lib/locacao-store"
import { AutomationProvider } from "@/lib/automation-store"
import { PresenceProvider } from "@/lib/presence"
import { EmergencyPauseButton } from "@/components/automation/EmergencyPauseButton"
import { ColucciLogo } from "@/components/colucci-logo"
import { NotificationBell } from "@/components/notification-bell"
import { CrmTicker } from "@/components/crm-ticker"
import { DailySummary } from "@/components/daily-summary"
import { SaleCelebrationProvider } from "@/components/sale-celebration"
import { BootLoader } from "@/components/boot-loader"
import { LogoMarca } from "@/components/logo-marca"
import { agendarPrecarga, cancelarPrecarga } from "@/lib/precarga"
import { WhatsAppStatusProvider } from "@/lib/whatsapp-status-context"
import { WhatsAppEmergencyBanner } from "@/components/whatsapp/WhatsAppEmergencyBanner"
import { WhatsAppStatusIndicator } from "@/components/whatsapp/WhatsAppStatusIndicator"
import { WhatsAppReconnectModal } from "@/components/whatsapp/WhatsAppReconnectModal"
import { SWRConfig } from "swr"
import { SWR_DEFAULT_CONFIG } from "@/lib/swr-config"
import { MobileBottomNav } from "@/components/mobile/MobileBottomNav"
import { cn } from "@/lib/utils"

// Mostra a foto de perfil (se houver) ou as iniciais. Precisa estar dentro do LeadsProvider.
function TopbarAvatar({ userId, initials }: { userId: string; initials: string }) {
  const { users } = useLeads()
  const avatar = users.find((u) => u.id === userId)?.avatar
  if (avatar) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatar || "/placeholder.svg"} alt="Foto de perfil" className="size-9 rounded-full object-cover" />
  }
  return <div className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{initials}</div>
}

const NAV: { href: string; label: string; icon: any; roles: Role[] }[] = [
  { href: "/inbox", label: "Inbox", icon: Inbox, roles: ["gestor"] },
  { href: "/contacts", label: "Contatos", icon: UsersRound, roles: ["gestor"] },
  { href: "/follow-ups", label: "Follow-ups", icon: Zap, roles: ["gestor"] },
  { href: "/painel-corretor", label: "Kanban", icon: KanbanSquare, roles: ["corretor", "gestor"] },
  { href: "/arquivados", label: "Arquivados", icon: Archive, roles: ["corretor", "gestor"] },
  { href: "/agenda", label: "Agenda", icon: CalendarDays, roles: ["corretor", "gestor"] },
  { href: "/dashboard-gestao", label: "Dashboard", icon: LayoutDashboard, roles: ["gestor"] },
  { href: "/cadastros", label: "Leads Cadastrados", icon: UserPlus, roles: ["gestor"] },
  { href: "/fechamento", label: "Fechamentos", icon: Handshake, roles: ["gestor"] },
  { href: "/jornada-cliente", label: "Funil da Patricia", icon: Route, roles: ["gestor"] },
  { href: "/auditoria", label: "Auditoria de Leads", icon: ClipboardCheck, roles: ["gestor"] },
  { href: "/auditoria/registros", label: "Registros de Auditoria", icon: ScrollText, roles: ["gestor"] },
  { href: "/meta-ads", label: "Meta Ads", icon: BarChart3, roles: ["gestor"] },
  { href: "/relatorios-meta", label: "Instagram e Relatórios", icon: BarChart3, roles: ["gestor"] },
  { href: "/configuracoes/whatsapp", label: "Conexões WhatsApp", icon: MessageCircle, roles: ["gestor"] },
  { href: "/whatsapp-oficial", label: "API Oficial WhatsApp", icon: Shield, roles: ["gestor"] },
  { href: "/perfil", label: "Meu Perfil", icon: UserCircle, roles: ["corretor", "gestor"] },
]

const NAV_LOCACAO: { href: string; label: string; icon: any; roles: Role[] }[] = [
  { href: "/locacao", label: "Kanban de Locação", icon: Building2, roles: ["corretor", "gestor"] },
  { href: "/locacao/leads", label: "Leads de Locação", icon: UsersRound, roles: ["corretor", "gestor"] },
  { href: "/locacao/agenda", label: "Agenda de Locação", icon: CalendarDays, roles: ["corretor", "gestor"] },
  { href: "/locacao/contratos", label: "Contratos", icon: FileSignature, roles: ["gestor"] },
  { href: "/locacao/dashboard", label: "Dashboard Locação", icon: BarChart3, roles: ["gestor"] },
  { href: "/locacao/auditoria", label: "Registros de Auditoria", icon: ScrollText, roles: ["gestor"] },
]

const NAV_AUTOMACOES: { href: string; label: string; icon: any; roles: Role[] }[] = [
  { href: "/automacoes", label: "Dashboard Automações", icon: LayoutDashboard, roles: ["gestor"] },
  { href: "/automacoes/fluxos", label: "Fluxos de Automação", icon: Workflow, roles: ["gestor"] },
  { href: "/automacoes/regras", label: "Regras de Automação", icon: Zap, roles: ["gestor"] },
  { href: "/automacoes/fila", label: "Fila de Envios", icon: ClipboardCheck, roles: ["gestor"] },
  { href: "/automacoes/logs", label: "Logs de Automação", icon: ScrollText, roles: ["gestor"] },
  { href: "/automacoes/relatorio", label: "Relatório Diário", icon: BarChart3, roles: ["gestor"] },
]

const NAV_RP: { href: string; label: string; icon: any; roles: Role[] }[] = [
  { href: "/relacoes-publicas", label: "Relações Públicas", icon: HeartHandshake, roles: ["gestor"] },
]

const NAV_IA: { href: string; label: string; icon: any; roles: Role[] }[] = [
  { href: "/ai-agents", label: "IA Conversacional", icon: Bot, roles: ["gestor"] },
  { href: "/assistente", label: "Assistente Virtual", icon: MessagesSquare, roles: ["gestor"] },
  { href: "/qualidade", label: "Qualidade por setor", icon: Gauge, roles: ["gestor"] },
]

const NAV2: { href: string; label: string; icon: any; roles: Role[] }[] = [
  { href: "/admin", label: "Administração", icon: Shield, roles: ["gestor"] },
  { href: "/admin/relatorios", label: "Relatórios WhatsApp", icon: MessageCircle, roles: ["gestor"] },
  { href: "/admin/notificacoes", label: "Disparador de Notificações", icon: BellRing, roles: ["gestor"] },
  { href: "/admin/logs", label: "Logs", icon: ScrollText, roles: ["gestor"] },
]

// Gestor de módulo (vendas/locação) gerencia a própria equipe pelo Gestão de Acessos
const ACESSOS_LINK: { href: string; label: string; icon: any; roles: Role[] } = {
  href: "/admin/acessos",
  label: "Gestão de Acessos",
  icon: KeyRound,
  roles: ["gestor"],
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [gestorQuery, setGestorQuery] = useState("")
  const [secVendas, setSecVendas] = useState(true)
  const [secLocacao, setSecLocacao] = useState(false)
  const [secAutomacoes, setSecAutomacoes] = useState(false)
  const [secIA, setSecIA] = useState(true)
  const [secAdmin, setSecAdmin] = useState(false)
  const [brand, setBrand] = useState<BrandSettings | null>(() => {
    const boot = getInitialBrand()
    return boot ? ({ ...BRAND_DEFAULTS, ...boot } as BrandSettings) : null
  })

  // White-label: aplica marca salva (cor + título); logo troca na sidebar.

  // Mantém link do Kanban/Dashboard com filtros salvos do gestor — contínuo para Voltar/Avançar e sidebar
  useEffect(() => {
    if (!user || !isGestorNivel(user.role) || typeof window === "undefined") { setGestorQuery(""); return }
    const read = () => {
      try {
        const s = window.localStorage.getItem(`crm-filtros:${user.id}`)
        setGestorQuery(s ? `?${s}` : "")
      } catch { setGestorQuery("") }
    }
    read()
    const onStorage = (e: StorageEvent | Event) => read()
    window.addEventListener("storage", onStorage)
    window.addEventListener("crm-filtros-change", onStorage as EventListener)
    // re-ler ao mudar de rota (sidebar, back/forward)
    return () => {
      window.removeEventListener("storage", onStorage)
      window.removeEventListener("crm-filtros-change", onStorage as EventListener)
    }
  }, [user, pathname])

  useEffect(() => {
    // Servidor já embutiu a marca (sem flash); aqui só confirma/atualiza.
    const boot = getInitialBrand()
    if (boot) { applyBrand({ ...BRAND_DEFAULTS, ...boot }); setBrand((b) => b ?? ({ ...BRAND_DEFAULTS, ...boot } as BrandSettings)); }
    else loadBrand().then((r) => { applyBrand(r.settings); setBrand(r.settings) }).catch(() => {})
    // Etapas editáveis no Master: aplica overrides do banco (rótulos, ordem, visibilidade).
    import("@/lib/pipeline-stages").then((m) => m.loadStagesOverride().catch(() => {})).catch(() => {})
  }, [])

  useEffect(() => {
    if (!loading && !user) router.replace("/login")
  }, [loading, user, router])

  // Atendente de Relações Públicas só usa o próprio setor (e o perfil): qualquer outra rota volta para ele.
  useEffect(() => {
    if (!loading && user && isRelacoesPublicas(user.role) && !pathname.startsWith("/relacoes-publicas") && !pathname.startsWith("/perfil")) {
      router.replace("/relacoes-publicas")
    }
  }, [loading, user, pathname, router])

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (pathname.startsWith("/locacao")) setSecLocacao(true)
    if (pathname.startsWith("/automacoes")) setSecAutomacoes(true)
    if (pathname.startsWith("/ai-agents") || pathname.startsWith("/assistente")) setSecIA(true)
    if (pathname.startsWith("/admin")) setSecAdmin(true)
    if (pathname.startsWith("/master")) setSecAdmin(true)
    if (pathname.startsWith("/inbox") || pathname.startsWith("/painel-corretor") || pathname.startsWith("/contacts") || pathname.startsWith("/follow-ups") || pathname.startsWith("/arquivados")) setSecVendas(true)
  }, [pathname])

  if (loading || !user) {
    return <BootLoader />
  }

  const nivel = nivelRole(user.role)
  const nivelName = nivel === "master" ? "gestor" : nivel
  const canNivel = (roles: Role[]) => roles.includes(nivelName as Role)
  const items = NAV.filter((n) => podeVendas(user.role) && canNivel(n.roles))
  const itemsLocacao = NAV_LOCACAO.filter((n) => podeLocacao(user.role) && canNivel(n.roles))
  const itemsAutomacoes = NAV_AUTOMACOES.filter((n) => isAdminRole(user.role))
  const itemsRP = NAV_RP.filter(() => podeRelacoesPublicas(user.role))
  const itemsIA = NAV_IA.filter((n) => isGestorNivel(user.role))
  const items2 = NAV2.filter((n) => isAdminRole(user.role) && !isSomenteLeitura(user.role))
  // Gestor de módulo (ex.: gestor_locacao) vê Gestão de Acessos na seção do seu módulo
  const isModuleGestor = isGestorNivel(user.role) && !isAdminRole(user.role)
  if (isModuleGestor) {
    if (podeVendas(user.role)) items.push(ACESSOS_LINK)
    if (podeLocacao(user.role)) itemsLocacao.push(ACESSOS_LINK)
  } else if (isAdminRole(user.role) && !isSomenteLeitura(user.role)) {
    // Admin legado e master gerenciam toda a equipe pela seção Administração
    items2.push(ACESSOS_LINK)
  }
  // Painel Master: SOMENTE o e-mail do proprietário (invisível aos demais)
  if (user && isMasterEmail(user.email)) {
    items2.push({ href: "/master", label: "Master", icon: Crown, roles: ["gestor"] })
  }
  const initials = user.nome.split(" ").map((n) => n[0]).slice(0, 2).join("")

  function handleLogout() {
    logout()
    router.replace("/login")
  }

  function renderItems(navItems: { href: string; label: string; icon: any }[]) {
    return navItems.map((item) => {
      const active = item.href === "/admin" || item.href === "/auditoria" || item.href === "/locacao" || item.href === "/automacoes"
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(item.href + "/")
      const href = (item.href === "/painel-corretor" || item.href === "/dashboard-gestao") && gestorQuery && !item.href.includes("?")
        ? `${item.href}${gestorQuery}` : item.href
      return (
        <Link key={item.href} href={href}
          onMouseEnter={() => agendarPrecarga(item.href)} onFocus={() => agendarPrecarga(item.href)} onMouseLeave={cancelarPrecarga}
          aria-current={active ? "page" : undefined}
          className={cn("relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150",
            active
              ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground before:absolute before:left-1 before:top-1/2 before:-translate-y-1/2 before:border-x-[4px] before:border-b-[7px] before:border-x-transparent before:border-b-primary"
              : "text-sidebar-foreground/85 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground")}>
          <item.icon className="size-4 shrink-0" strokeWidth={1.5} />
          {item.label}
        </Link>
      )
    })
  }

  const SidebarContent = (
    <>
      <div className="flex items-center px-5 py-5">
        {brand?.logo_url ? (
          <LogoMarca src={brand.logo_url} alt={brand.brand_name} prioridade largura={160} altura={64} className="h-10 w-auto rounded-lg bg-white px-3 py-2 shadow-sm" />
        ) : (
          <ColucciLogo />
        )}
      </div>
      <nav className="flex flex-1 flex-col overflow-y-auto px-3">
        {itemsRP.length > 0 && <div className="flex flex-col gap-0.5 pt-2">{renderItems(itemsRP)}</div>}
        {items.length > 0 && (
          <div>
            <button onClick={()=>setSecVendas(v=>!v)} className="flex w-full items-center justify-between px-3 pt-2 text-xs font-medium text-sidebar-foreground/60 transition-colors hover:text-sidebar-foreground">
              <span>Vendas</span><ChevronDown className={`size-3.5 transition ${secVendas ? "rotate-0" : "-rotate-90"}`} />
            </button>
            {secVendas && <div className="mt-2 flex flex-col gap-0.5">{renderItems(items)}</div>}
          </div>
        )}
        {itemsLocacao.length > 0 && (
          <div>
            <button onClick={()=>setSecLocacao(v=>!v)} className="flex w-full items-center justify-between px-3 pt-6 text-xs font-medium text-sidebar-foreground/60 transition-colors hover:text-sidebar-foreground">
              <span>Locação</span><ChevronDown className={`size-3.5 transition ${secLocacao ? "rotate-0" : "-rotate-90"}`} />
            </button>
            {secLocacao && <div className="mt-2 flex flex-col gap-0.5">{renderItems(itemsLocacao)}</div>}
          </div>
        )}
        {itemsAutomacoes.length > 0 && (
          <div>
            <button onClick={()=>setSecAutomacoes(v=>!v)} className="flex w-full items-center justify-between px-3 pt-6 text-xs font-medium text-sidebar-foreground/60 transition-colors hover:text-sidebar-foreground">
              <span>Automações</span><ChevronDown className={`size-3.5 transition ${secAutomacoes ? "rotate-0" : "-rotate-90"}`} />
            </button>
            {secAutomacoes && <div className="mt-2 flex flex-col gap-0.5">{renderItems(itemsAutomacoes)}</div>}
          </div>
        )}
        {itemsIA.length > 0 && (
          <div>
            <button onClick={()=>setSecIA(v=>!v)} className="flex w-full items-center justify-between px-3 pt-6 text-xs font-medium text-sidebar-foreground/60 transition-colors hover:text-sidebar-foreground">
              <span>IA Conversacional</span><ChevronDown className={`size-3.5 transition ${secIA ? "rotate-0" : "-rotate-90"}`} />
            </button>
            {secIA && <div className="mt-2 flex flex-col gap-0.5">{renderItems(itemsIA)}</div>}
          </div>
        )}
        {items2.length > 0 && (
          <div>
            <button onClick={()=>setSecAdmin(v=>!v)} className="flex w-full items-center justify-between px-3 pt-6 text-xs font-medium text-sidebar-foreground/60 transition-colors hover:text-sidebar-foreground">
              <span>Administração</span><ChevronDown className={`size-3.5 transition ${secAdmin ? "rotate-0" : "-rotate-90"}`} />
            </button>
            {secAdmin && <div className="mt-2 flex flex-col gap-0.5">{renderItems(items2)}</div>}
          </div>
        )}
      </nav>
      <div className="border-t border-sidebar-border px-3 py-4">
        {isAdminRole(user.role) && (
          <div className="mb-3">
            <EmergencyPauseButton compact />
          </div>
        )}
        <span className="px-3 text-xs text-sidebar-foreground/70">
          {ROLE_LABEL[user.role] ?? "Corretor"}
        </span>
      </div>
    </>
  )

  return (
    <SWRConfig value={SWR_DEFAULT_CONFIG}>
      <ToastProvider>
        <SaleCelebrationProvider>
        <LeadsProvider>
        <AutomationProvider>
        <LocacaoProvider>
        <PresenceProvider>
        <WhatsAppStatusProvider>
        <WhatsAppReconnectModal />
        <DailySummary />
        <div className="flex min-h-screen bg-background">
        {/* Sidebar desktop */}
        <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col bg-sidebar lg:flex">{SidebarContent}</aside>

        {/* Sidebar mobile */}
        {open && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-foreground/40" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-sidebar">
              <button onClick={() => setOpen(false)} aria-label="Fechar menu" className="absolute right-3 top-4 text-sidebar-foreground"><X className="size-5" /></button>
              {SidebarContent}
            </aside>
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden lg:pl-64">
          {/* Topbar */}
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-4 lg:px-6">
            <button onClick={() => setOpen(true)} aria-label="Abrir menu" className="rounded-md p-2 text-muted-foreground hover:bg-muted lg:hidden">
              <Menu className="size-5" />
            </button>
            <div className="ml-auto flex items-center gap-3">
              <BRTClock />
              <WhatsAppStatusIndicator />
              <NotificationBell />
              <div className="text-right">
                <p className="text-sm font-medium leading-tight">{user.nome}</p>
                <p className="text-xs text-muted-foreground">{user.email}</p>
              </div>
              <TopbarAvatar userId={user.id} initials={initials} />
              <button onClick={handleLogout} aria-label="Sair" className="rounded-md p-2 text-muted-foreground hover:bg-muted hover:text-destructive">
                <LogOut className="size-5" />
              </button>
            </div>
          </header>
          <WhatsAppEmergencyBanner />
          <CrmTicker />

          <main className="relative min-w-0 flex-1 overflow-x-hidden p-4 pb-24 lg:p-6 lg:pb-6">
            <div className="relative z-10">{children}</div>
          </main>
          <MobileBottomNav onOpenMenu={() => setOpen(true)} />
        </div>
      </div>
      </WhatsAppStatusProvider>
      </PresenceProvider>
      </LocacaoProvider>
      </AutomationProvider>
      </LeadsProvider>
      </SaleCelebrationProvider>
    </ToastProvider>
    </SWRConfig>
  )
}
