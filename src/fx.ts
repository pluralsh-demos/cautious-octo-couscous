import { getAudioContext } from './audio'

export interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  color: string
}

const SEMITONE = 2 ** (1 / 12)

export const pegHitPitch = (hitCount: number, baseHz: number, maxSteps: number): number =>
  baseHz * SEMITONE ** Math.min(Math.max(hitCount - 1, 0), maxSteps)

export class Fx {
  particles: Particle[] = []
  shake = 0

  burst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 1 + Math.random() * 3
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color })
    }
  }

  kick(amount: number): void {
    this.shake = Math.min(12, this.shake + amount)
  }

  update(): void {
    this.shake *= 0.88
    this.particles = this.particles
      .map((p) => ({ ...p, x: p.x + p.vx, y: p.y + p.vy, vy: p.vy + 0.08, life: p.life - 0.03 }))
      .filter((p) => p.life > 0)
  }

  beep(frequency: number, durationSec = 0.08): void {
    const audio = getAudioContext()
    if (!audio) return
    try {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.frequency.value = frequency
      osc.type = 'triangle'
      gain.gain.setValueAtTime(0.08, audio.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + durationSec)
      osc.connect(gain).connect(audio.destination)
      osc.start()
      osc.stop(audio.currentTime + durationSec)
    } catch {
      // Audio is optional. Ignore blocked or missing AudioContext.
    }
  }
}
