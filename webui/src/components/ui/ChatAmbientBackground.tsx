import { useRef, useEffect, useCallback } from 'react'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  opacity: number
  hue: number
  pulsePhase: number
}

interface ChatAmbientBackgroundProps {
  isStreaming?: boolean
}

export function ChatAmbientBackground({ isStreaming = false }: ChatAmbientBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<Particle[]>([])
  const animFrameRef = useRef<number>(0)
  const streamingRef = useRef(isStreaming)

  // Keep ref in sync
  useEffect(() => {
    streamingRef.current = isStreaming
  }, [isStreaming])

  const initParticles = useCallback((w: number, h: number) => {
    const count = Math.floor((w * h) / 18000) // ~40-60 particles on typical screens
    const particles: Particle[] = []
    for (let i = 0; i < count; i++) {
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.2,
        radius: Math.random() * 2 + 0.5,
        opacity: Math.random() * 0.3 + 0.05,
        hue: 210 + Math.random() * 40, // blue to purple range
        pulsePhase: Math.random() * Math.PI * 2,
      })
    }
    particlesRef.current = particles
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (!rect) return
      canvas.width = rect.width * dpr
      canvas.height = rect.height * dpr
      canvas.style.width = `${rect.width}px`
      canvas.style.height = `${rect.height}px`
      ctx.scale(dpr, dpr)
      initParticles(rect.width, rect.height)
    }

    resize()
    window.addEventListener('resize', resize)

    let time = 0
    const animate = () => {
      const rect = canvas.parentElement?.getBoundingClientRect()
      if (!rect) { animFrameRef.current = requestAnimationFrame(animate); return }

      const w = rect.width
      const h = rect.height
      const streaming = streamingRef.current
      const speedMult = streaming ? 2.5 : 1
      const glowMult = streaming ? 1.6 : 1

      ctx.clearRect(0, 0, w, h)
      time += 0.008

      for (const p of particlesRef.current) {
        // Move
        p.x += p.vx * speedMult
        p.y += p.vy * speedMult

        // Wrap around
        if (p.x < -10) p.x = w + 10
        if (p.x > w + 10) p.x = -10
        if (p.y < -10) p.y = h + 10
        if (p.y > h + 10) p.y = -10

        // Pulse
        const pulse = Math.sin(time * 2 + p.pulsePhase) * 0.5 + 0.5
        const currentOpacity = p.opacity * (0.6 + pulse * 0.4) * glowMult
        const currentRadius = p.radius * (0.8 + pulse * 0.4)

        // Draw glow
        const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, currentRadius * 4)
        gradient.addColorStop(0, `hsla(${p.hue}, 70%, 65%, ${currentOpacity})`)
        gradient.addColorStop(0.5, `hsla(${p.hue}, 60%, 55%, ${currentOpacity * 0.3})`)
        gradient.addColorStop(1, `hsla(${p.hue}, 50%, 45%, 0)`)

        ctx.beginPath()
        ctx.arc(p.x, p.y, currentRadius * 4, 0, Math.PI * 2)
        ctx.fillStyle = gradient
        ctx.fill()

        // Draw core
        ctx.beginPath()
        ctx.arc(p.x, p.y, currentRadius, 0, Math.PI * 2)
        ctx.fillStyle = `hsla(${p.hue}, 80%, 75%, ${currentOpacity * 1.5})`
        ctx.fill()
      }

      // Draw faint connection lines between nearby particles
      const maxDist = 120
      for (let i = 0; i < particlesRef.current.length; i++) {
        for (let j = i + 1; j < particlesRef.current.length; j++) {
          const a = particlesRef.current[i]
          const b = particlesRef.current[j]
          const dx = a.x - b.x
          const dy = a.y - b.y
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist < maxDist) {
            const lineOpacity = (1 - dist / maxDist) * 0.06 * glowMult
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.strokeStyle = `hsla(220, 60%, 60%, ${lineOpacity})`
            ctx.lineWidth = 0.5
            ctx.stroke()
          }
        }
      }

      animFrameRef.current = requestAnimationFrame(animate)
    }

    animFrameRef.current = requestAnimationFrame(animate)

    return () => {
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(animFrameRef.current)
    }
  }, [initParticles])

  return (
    <canvas
      ref={canvasRef}
      className="chat-ambient-canvas"
    />
  )
}
