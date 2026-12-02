let context: AudioContext | null = null

// One AudioContext shared by sound effects and music. Returns null when audio is unavailable.
export const getAudioContext = (): AudioContext | null => {
  try {
    context ??= new AudioContext()
    return context
  } catch {
    return null
  }
}

// Browsers start audio suspended until a user gesture. Call this from input handlers.
export const resumeAudio = (): void => {
  const audio = getAudioContext()
  if (audio?.state === 'suspended') void audio.resume().catch(() => undefined)
}
