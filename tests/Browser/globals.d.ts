import type { extensions } from '../../resources/js/extensions'

declare global {
    interface Window {
        FilamentVoiceInput?: typeof extensions
        Livewire: { navigate(url: string): void; find(id: string): { $refresh(): Promise<void> } }
        voiceTimes: Record<string, number>
        voiceFrames: number[]
        tracks: MediaStreamTrack[]
        nextVoiceLanguage: 'ar' | 'en' | 'mixed'
        detachSearch(): void
        endVoiceTrack(): void
        simulateIdleCrash(): void
        voiceMediaCalls: number
        voiceEventDetails: Array<{ name: string; detail: unknown }>
    }
}
