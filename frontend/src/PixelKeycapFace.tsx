import type { ReactNode } from 'react'
import './PixelKeycap.css'

export function PixelKeycapFace({ children }: { children: ReactNode }) {
  return <span className="pixel-keycap-face">{children}</span>
}
