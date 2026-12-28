const BAR_COUNT = 14
const MIN_LEVEL = 0.08
const MAX_LEVEL = 1
const ATTACK = 0.62
const RELEASE = 0.24

type FrameHandle = number

/**
 * A small level meter for an active local recording.
 *
 * The bars contain a short history of measured microphone levels. CSS eases
 * each update, while this class only schedules a frame when a real level
 * arrives. There is no background animation that could suggest audio when
 * the microphone is quiet or unavailable.
 */
export class VoiceWaveform {
    readonly element: HTMLDivElement
    private readonly bars: HTMLCollectionOf<HTMLElement>
    private readonly levels = new Float32Array(BAR_COUNT)
    private smoothedLevel = 0
    private active = false
    private reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    private frame: FrameHandle | null = null
    private frameUsesTimeout = false
    private readonly onVisibilityChange = () => {
        if (document.hidden) {
            this.cancelFrame()
            this.resetLevels()
            this.render()
            return
        }
        if (this.active) this.scheduleRender()
    }

    constructor() {
        this.element = document.createElement('div')
        this.element.className = 'fvi-wave'
        this.element.setAttribute('aria-hidden', 'true')
        this.element.setAttribute('role', 'presentation')
        this.element.dataset.active = 'false'

        for (let index = 0; index < BAR_COUNT; index++) {
            const bar = document.createElement('i')
            bar.className = 'fvi-wave-bar'
            this.element.append(bar)
        }

        this.bars = this.element.children as HTMLCollectionOf<HTMLElement>
        document.addEventListener('visibilitychange', this.onVisibilityChange)
        this.render()
    }

    start(): void {
        this.cancelFrame()
        this.active = true
        this.smoothedLevel = 0
        this.resetLevels()
        this.element.dataset.active = 'true'
        this.render()
    }

    /** Add one measured RMS value from the microphone worklet. */
    level(rms: number): void {
        if (!this.active || document.hidden || this.reducedMotion?.matches) return

        const measured = Number.isFinite(rms) ? Math.sqrt(Math.max(0, rms) * 5) : 0
        const target = Math.min(MAX_LEVEL, measured)
        const smoothing = target > this.smoothedLevel ? ATTACK : RELEASE
        this.smoothedLevel += (target - this.smoothedLevel) * smoothing
        this.smoothedLevel = Math.max(0, Math.min(MAX_LEVEL, this.smoothedLevel))

        this.levels.copyWithin(0, 1)
        this.levels[BAR_COUNT - 1] = Math.max(MIN_LEVEL, this.smoothedLevel)
        this.scheduleRender()
    }

    stop(): void {
        this.active = false
        this.cancelFrame()
        this.resetLevels()
        this.smoothedLevel = 0
        this.element.dataset.active = 'false'
        this.render()
    }

    dispose(): void {
        this.stop()
        document.removeEventListener('visibilitychange', this.onVisibilityChange)
        this.element.remove()
    }

    private resetLevels(): void {
        this.levels.fill(MIN_LEVEL)
    }

    private scheduleRender(): void {
        if (this.frame !== null || document.hidden) return
        if (typeof window.requestAnimationFrame === 'function') {
            this.frameUsesTimeout = false
            this.frame = window.requestAnimationFrame(() => {
                this.frame = null
                this.render()
            })
            return
        }
        this.frameUsesTimeout = true
        this.frame = window.setTimeout(() => {
            this.frame = null
            this.render()
        }, 16)
    }

    private cancelFrame(): void {
        if (this.frame === null) return
        if (this.frameUsesTimeout) window.clearTimeout(this.frame)
        else window.cancelAnimationFrame(this.frame)
        this.frame = null
    }

    private render(): void {
        for (let index = 0; index < this.bars.length; index++) {
            const bar = this.bars[index]
            const value = Math.max(MIN_LEVEL, Math.min(MAX_LEVEL, this.levels[index]))
            bar.style.transform = `scaleY(${value})`
        }
    }
}
