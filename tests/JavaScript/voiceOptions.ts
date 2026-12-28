import type { VoiceOptions } from '../../resources/js/types'

export function options(overrides: Partial<VoiceOptions> = {}): VoiceOptions {
    return {
        language: 'ar',
        languages: ['ar'],
        engine: 'test-engine',
        offline: true,
        autoPunctuation: false,
        arabicNormalization: true,
        normalizeNumbers: false,
        numberStyle: 'arabic',
        commands: false,
        commandPrefix: 'يا ',
        dictionary: {},
        insertMode: 'append',
        maxDuration: 60,
        autoStopSilence: 2,
        showTimer: true,
        showWaveform: true,
        reviewBeforeInsert: true,
        confirmBeforeReplace: false,
        color: 'primary',
        debug: false,
        noiseSuppression: true,
        echoCancellation: true,
        autoGainControl: true,
        idleTimeout: 0,
        privacyMode: true,
        preload: false,
        ...overrides,
    }
}
