import LoginForm from "@/components/LoginForm"
import { fetchBrandServer } from "@/lib/brand-server"
import { BRAND_DEFAULTS } from "@/lib/master"
import { TextoAnimado } from "@/components/ui/motion"
import { LogoMarca } from "@/components/logo-marca"

// Página server-side: a logo da marca sai NO HTML (zero dependência de JS/hidratação).
export default async function LoginPage() {
  const brand = await fetchBrandServer().catch(() => BRAND_DEFAULTS)
  const logo = brand.logo_url || "/logo-colucci.png"

  return (
    <main className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* Painel de marca: elevação de uma fachada em traço de tinta, como numa planta. O vermelho aparece só no telhado. */}
      <aside aria-hidden className="relative hidden overflow-hidden bg-[#161513] lg:block">
        <svg viewBox="0 0 640 760" className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" fill="none" strokeLinecap="square">
          {/* linhas de cota */}
          <g stroke="#f5f4f1" strokeOpacity="0.16" strokeWidth="1">
            <path d="M592 236V640M580 236H604M580 640H604" pathLength={1} className="traco" style={{ ["--d" as string]: "1600ms" }} />
          </g>
          {/* terreno */}
          <path d="M40 640H600" stroke="#f5f4f1" strokeOpacity="0.55" strokeWidth="1.5" pathLength={1} className="traco" style={{ ["--d" as string]: "0ms" }} />
          <path d="M40 648H600" stroke="#f5f4f1" strokeOpacity="0.14" strokeWidth="1" strokeDasharray="2 6" />
          {/* corpo: dois pavimentos, pilastras e esquadrias */}
          <g stroke="#f5f4f1" strokeOpacity="0.85" strokeWidth="1.25">
            <path d="M112 640V312H528V640" pathLength={1} className="traco" style={{ ["--d" as string]: "250ms" }} />
            <path d="M112 476H528" strokeOpacity="0.4" pathLength={1} className="traco" style={{ ["--d" as string]: "550ms" }} />
            <path d="M112 312H528" pathLength={1} className="traco" style={{ ["--d" as string]: "500ms" }} />
            <path d="M112 640V312M200 640V340M440 640V340M528 640V312" strokeOpacity="0.25" pathLength={1} className="traco" style={{ ["--d" as string]: "700ms" }} />
            <path d="M232 356H296V440H232ZM344 356H408V440H344Z" pathLength={1} className="traco" style={{ ["--d" as string]: "850ms" }} />
            <path d="M216 506H280V588H216ZM360 506H424V588H360Z" pathLength={1} className="traco" style={{ ["--d" as string]: "950ms" }} />
            <path d="M264 356V440M232 398H296M376 356V440M344 398H408M248 506V588M216 547H280M392 506V588M360 547H424" strokeOpacity="0.4" pathLength={1} className="traco" style={{ ["--d" as string]: "1150ms" }} />
            <path d="M300 640V556H340V640" pathLength={1} className="traco" style={{ ["--d" as string]: "1050ms" }} />
            <path d="M292 556H348" pathLength={1} className="traco" style={{ ["--d" as string]: "1250ms" }} />
          </g>
          {/* telhado: único momento de cor */}
          <path d="M96 312L320 224L544 312Z" fill="#b22222" className="surgir" style={{ ["--d" as string]: "1300ms" }} />
          <path d="M96 312L320 224L544 312" stroke="#f5f4f1" strokeOpacity="0.18" strokeWidth="1" className="surgir" style={{ ["--d" as string]: "1300ms" }} />
        </svg>
        <div className="relative flex h-full flex-col justify-between p-12">
          <p className="surgir font-mono text-xs text-[#f5f4f1]/50" style={{ ["--d" as string]: "200ms" }}>Araçatuba, SP</p>
          <p className="max-w-sm text-balance text-[28px] font-medium leading-[1.15] tracking-[-0.02em] text-[#f5f4f1]">
            <TextoAnimado texto="Leads, visitas e propostas em um só lugar" atraso={900} />
          </p>
        </div>
      </aside>

      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <LogoMarca src={logo} alt={brand.brand_name} prioridade largura={224} altura={88} className="reveal mb-10 h-14 w-auto" />
          <h1 className="text-[28px] font-medium leading-[1.15] tracking-[-0.02em]"><TextoAnimado texto="Entrar" atraso={150} /></h1>
          <p className="reveal mb-8 mt-1 text-sm text-muted-foreground" style={{ ["--d" as string]: "350ms" }}>Acesse sua conta para continuar</p>
          <div className="reveal" style={{ ["--d" as string]: "450ms" }}><LoginForm /></div>
        </div>
      </section>
    </main>
  )
}
