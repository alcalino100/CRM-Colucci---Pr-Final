import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import { AuthProvider } from '@/lib/auth-context'
import { fetchBrandServer } from '@/lib/brand-server'
import { BRAND_DEFAULTS } from '@/lib/master'
import { SUPABASE_URL } from '@/lib/supabase/config'
import './globals.css'

// Os nomes das variáveis (--font-inter, --font-jakarta, --font-jetbrains) são mantidos porque o resto do código as referencia.
const sans = Geist({ subsets: ['latin'], variable: '--font-inter' })
const display = Geist({ subsets: ['latin'], variable: '--font-jakarta' })
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-jetbrains' })

export async function generateMetadata(): Promise<Metadata> {
  const brand = await fetchBrandServer().catch(() => BRAND_DEFAULTS)
  return {
    title: `${brand.brand_name} — CRM`,
    description: `CRM de leads, visitas e propostas — ${brand.brand_name}`,
    generator: 'v0.app',
    icons: brand.favicon_url ? { icon: brand.favicon_url } : undefined,
  }
}

export async function generateViewport(): Promise<Viewport> {
  const brand = await fetchBrandServer().catch(() => BRAND_DEFAULTS)
  return {
    colorScheme: 'light',
    themeColor: brand.cor_primaria,
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const brand = await fetchBrandServer().catch(() => BRAND_DEFAULTS)
  const bootStyle = [
    `--primary:${brand.cor_primaria}`,
    `--sidebar:${brand.sidebar_bg}`,
    `--sidebar-foreground:${brand.sidebar_fg}`,
    `--sidebar-accent:${brand.sidebar_accent}`,
    `--sidebar-border:${brand.sidebar_accent}`,
  ].join(";").replace(/[<>{}]/g, "")
  const bootJson = JSON.stringify({
    brand_name: brand.brand_name,
    logo_url: brand.logo_url,
    cor_primaria: brand.cor_primaria,
    fonte_titulo: brand.fonte_titulo,
    fonte_texto: brand.fonte_texto,
  }).replace(/</g, "\\u003c")
  return (
    <html lang="pt-BR" suppressHydrationWarning className={`${sans.variable} ${display.variable} ${mono.variable} bg-background`} style={{ ["--primary" as string]: brand.cor_primaria }}>
      <head>
        {/* A conexão com o banco já é aberta enquanto a página carrega (poupa ~100–300 ms na primeira consulta). */}
        <link rel="preconnect" href={new URL(SUPABASE_URL).origin} crossOrigin="" />
        <script dangerouslySetInnerHTML={{ __html: `try{var n=navigator;if((n.deviceMemory&&n.deviceMemory<=4)||(n.hardwareConcurrency&&n.hardwareConcurrency<=4))document.documentElement.classList.add('lite')}catch(e){}` }} />
        <style dangerouslySetInnerHTML={{ __html: `:root{${bootStyle}}` }} />
        <script dangerouslySetInnerHTML={{ __html: `window.__BRAND__=${bootJson}` }} />
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var d=document.documentElement;if(window.matchMedia('(prefers-color-scheme: dark)').matches){d.classList.add('dark')}window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',function(e){d.classList.toggle('dark',e.matches)})}catch(e){}})()` }} />
      </head>
      <body className="font-sans antialiased">
        <AuthProvider>{children}</AuthProvider>
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
