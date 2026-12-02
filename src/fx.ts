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

// Climbs a semitone per hit. Pass direction -1 to fall instead (foe balls).
export const pegHitPitch = (hitCount: number, baseHz: number, maxSteps: number, direction: 1 | -1 = 1): number =>
  baseHz * SEMITONE ** (direction * Math.min(Math.max(hitCount - 1, 0), maxSteps))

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

  // Foe-ball bounce: two sawtooths a semitone apart, through a resonant low-pass,
  // sliding down in pitch. Darker and more dissonant than the hero's beep.
  growl(frequency: number, durationSec = 0.1): void {
    const audio = getAudioContext()
    if (!audio) return
    try {
      const now = audio.currentTime
      const end = now + durationSec
      const filter = audio.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = frequency * 4
      filter.Q.value = 6
      const gain = audio.createGain()
      gain.gain.setValueAtTime(0.06, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, end)
      filter.connect(gain).connect(audio.destination)
      for (const ratio of [1, SEMITONE]) {
        const osc = audio.createOscillator()
        osc.type = 'sawtooth'
        osc.frequency.setValueAtTime(frequency * ratio, now)
        osc.frequency.exponentialRampToValueAtTime(frequency * ratio * 0.8, end)
        osc.connect(filter)
        osc.start(now)
        osc.stop(end)
      }
    } catch {
      // Audio is optional. Ignore blocked or missing AudioContext.
    }
  }
}
