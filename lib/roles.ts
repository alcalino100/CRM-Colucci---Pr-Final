import type { Modulo, Role } from "./mock-data"

export type Nivel = "corretor" | "gestor" | "master"

export const ROLE_LIST: Role[] = [
  "corretor",
  "gestor",
  "gestor_master",
  "corretor_vendas",
  "gestor_vendas",
  "corretor_locacao",
  "gestor_locacao",
  "visitante",
  "relacoes_publicas",
]

export const ROLE_LABEL: Record<Role, string> = {
  corretor: "Corretor (Vendas + Locação)",
  gestor: "Gestor (Vendas + Locação)",
  gestor_master: "Gestor Master",
  corretor_vendas: "Corretor de Vendas",
  gestor_vendas: "Gestor de Vendas",
  corretor_locacao: "Corretor de Locação",
  gestor_locacao: "Gestor de Locação",
  visitante: "Visitante (somente leitura)",
  relacoes_publicas: "Relações Públicas (atendimento)",
}

// Agrupamento para os selects de perfil (Gestão de Acessos / Admin)
export const ROLE_GROUPS: { label: string; roles: Role[] }[] = [
  { label: "Acesso completo", roles: ["gestor_master"] },
  { label: "Vendas + Locação", roles: ["corretor", "gestor"] },
  { label: "Somente Vendas", roles: ["corretor_vendas", "gestor_vendas"] },
  { label: "Somente Locação", roles: ["corretor_locacao", "gestor_locacao"] },
  { label: "Relações Públicas", roles: ["relacoes_publicas"] },
  { label: "Apresentação", roles: ["visitante"] },
]

export function nivelRole(role: Role): Nivel {
  if (role === "gestor_master") return "master"
  if (role === "visitante") return "gestor"
  if (role === "relacoes_publicas") return "corretor" // nunca passa nas travas de gestor; entra só pelas travas próprias de Relações Públicas
  if (role === "corretor" || role === "corretor_vendas" || role === "corretor_locacao") return "corretor"
  return "gestor"
}

export function isGestorNivel(role: Role): boolean {
  return nivelRole(role) !== "corretor"
}
export function isSomenteLeitura(role: Role | undefined | null): boolean {
  return role === "visitante"
}

export function isMaster(role: Role): boolean {
  return role === "gestor_master"
}

// Admin (gestão de equipe/acessos) fica restrito ao gestor legado ou master
export function isAdminRole(role: Role): boolean {
  return role === "gestor" || role === "gestor_master"
}

// Qualquer gestor (inclusive de módulo, ex.: gestor_locacao) gerencia a equipe
export function podeGerenciarEquipe(role: Role): boolean {
  return isGestorNivel(role)
}

export function modulosRole(role: Role): Modulo[] {
  switch (role) {
    case "relacoes_publicas":
      return [] // sem Vendas nem Locação: só o setor de Relações Públicas
    case "corretor_vendas":
    case "gestor_vendas":
      return ["vendas"]
    case "corretor_locacao":
    case "gestor_locacao":
      return ["locacao"]
    default:
      return ["vendas", "locacao"]
  }
}

export function podeModulo(role: Role, modulo: Modulo): boolean {
  return modulosRole(role).includes(modulo)
}

export function podeVendas(role: Role): boolean {
  return podeModulo(role, "vendas")
}

export function podeLocacao(role: Role): boolean {
  return podeModulo(role, "locacao")
}

// Corretores "de carteira" (atribuíveis a leads) dentro de um módulo
export function isCorretorDe(role: Role, modulo: Modulo): boolean {
  if (role === "corretor") return true
  if (modulo === "vendas") return role === "corretor_vendas"
  return role === "corretor_locacao"
}

// Página de gestão de um módulo exige nível gestor + acesso ao módulo
export function podeGerenciar(role: Role, modulo: Modulo): boolean {
  return isGestorNivel(role) && podeModulo(role, modulo)
}

/** Atendente do setor de Relações Públicas (acesso restrito ao canal oficial). */
export function isRelacoesPublicas(role: Role | string | undefined | null): boolean {
  return role === "relacoes_publicas"
}

/** Quem entra no setor Relações Públicas: o atendente do setor e todo gestor (nível gestor, inclusive master). */
export function podeRelacoesPublicas(role: Role): boolean {
  return isRelacoesPublicas(role) || isGestorNivel(role)
}

/** Atendente de RP só enxerga/usa o canal da API oficial ("oficial:<phone_number_id>"); os demais perfis não mudam. */
export function instanciaPermitidaParaRole(role: Role | string, instanceName: string): boolean {
  return role !== "relacoes_publicas" || instanceName.startsWith("oficial:")
}

// Rota inicial após login
export function homeDaRole(role: Role): string {
  if (role === "relacoes_publicas") return "/relacoes-publicas"
  const locacaoSo = podeLocacao(role) && !podeVendas(role)
  if (locacaoSo) return isGestorNivel(role) ? "/locacao/dashboard" : "/locacao"
  return isGestorNivel(role) ? "/dashboard-gestao" : "/painel-corretor"
}
