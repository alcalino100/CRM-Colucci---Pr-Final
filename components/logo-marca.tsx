import Image from "next/image"

// Só passa pelo otimizador de imagens do Next o que está liberado em next.config (arquivos locais e o storage do Supabase).
// Qualquer outro endereço continua como <img> comum, para nunca quebrar uma logo personalizada.
const otimizavel = (src: string) => src.startsWith("/") || /^https:\/\/[^/]+\.supabase\.co\//.test(src)

/** Logo da marca: redimensionada e convertida para WebP/AVIF pelo servidor (a logo padrão tem 1 MB), com tamanho reservado para não pular o layout. */
export function LogoMarca({ src, alt, className, prioridade = false, largura = 240, altura = 96 }: { src: string; alt: string; className?: string; prioridade?: boolean; largura?: number; altura?: number }) {
  if (otimizavel(src)) {
    return <Image src={src} alt={alt} width={largura} height={altura} priority={prioridade} sizes={`${largura}px`} quality={80} className={className} />
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} width={largura} height={altura} decoding="async" fetchPriority={prioridade ? "high" : "auto"} className={className} />
}
