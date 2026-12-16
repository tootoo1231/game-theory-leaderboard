import { useEffect, useRef } from 'react'

type Particle = { x: number; y: number; radius: number; vx: number; vy: number; phase: number; color: string }
type MedalVariant = 'gold' | 'silver' | 'bronze'

const COLOR_SETS: Record<MedalVariant, string[]> = {
  gold: ['#ffe9a8', '#f5c451', '#ffb347', '#fff8e0', '#e9c26a'],
  silver: ['#f0f7ff', '#bac8d8', '#7dd3fc', '#d7e5f2', '#8fa9c2'],
  bronze: ['#ffd1a6', '#cd8f5a', '#fb923c', '#ffe0bd', '#b97b50'],
}

export default function ChampionEffects({ variant = 'gold' }: { variant?: MedalVariant }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const parent = canvas?.parentElement
    if (!canvas || !parent || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const context = canvas.getContext('2d')
    if (!context) return

    let width = 0
    let height = 0
    let frame = 0
    const colors = COLOR_SETS[variant]
    const particles: Particle[] = []
    const reset = (particle: Particle, initial = false) => {
      particle.x = Math.random() * width
      particle.y = initial ? Math.random() * height : height + 6
      particle.radius = 0.6 + Math.random() * 1.7
      particle.vx = (Math.random() - 0.5) * 0.35
      particle.vy = 0.55 + Math.random() * 1.35
      particle.phase = Math.random() * Math.PI * 2
      particle.color = colors[Math.floor(Math.random() * colors.length)]
    }
    const resize = () => {
      const rect = parent.getBoundingClientRect()
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = rect.width
      height = rect.height
      canvas.width = Math.max(1, width * ratio)
      canvas.height = Math.max(1, height * ratio)
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()
    const particleCount = variant === 'gold' ? 56 : 34
    for (let index = 0; index < particleCount; index += 1) {
      const particle: Particle = { x: 0, y: 0, radius: 1, vx: 0, vy: 0, phase: 0, color: colors[0] }
      reset(particle, true)
      particles.push(particle)
    }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
    observer?.observe(parent)

    const tick = () => {
      context.clearRect(0, 0, width, height)
      context.globalCompositeOperation = 'lighter'
      for (const particle of particles) {
        particle.y -= particle.vy
        particle.x += particle.vx + Math.sin(particle.phase) * 0.15
        particle.phase += 0.07
        if (particle.y < -12 || particle.x < -12 || particle.x > width + 12) reset(particle)
        context.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(particle.phase))
        context.strokeStyle = particle.color
        context.lineWidth = particle.radius * 0.8
        context.beginPath()
        context.moveTo(particle.x, particle.y)
        context.lineTo(particle.x - particle.vx * 5, particle.y + particle.vy * 5)
        context.stroke()
      }
      context.globalAlpha = 1
      context.globalCompositeOperation = 'source-over'
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
    }
  }, [variant])

  return <canvas ref={canvasRef} className={`fx ${variant}`} aria-hidden="true" />
}
