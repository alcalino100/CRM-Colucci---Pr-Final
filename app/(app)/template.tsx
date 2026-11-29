// Cada navegação remonta este wrapper: a página entra com um fade curto (280 ms), sem loops.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-enter">{children}</div>
}
