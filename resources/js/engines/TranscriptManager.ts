import type { RecognitionEvent, Word } from './TinyAsrRuntime'

/**
 * Keeps committed and provisional TinyASR output separate.
 *
 * TinyASR may revise a partial hypothesis several times before it emits a
 * commit event.  Keeping the two buffers separate prevents a UI from
 * appending every partial result to a form field.
 */
export class TranscriptManager {
    private committed: Word[] = []
    private provisional: Word[] = []

    reset(): void {
        this.committed = []
        this.provisional = []
    }

    apply(event: RecognitionEvent): string {
        if (event.type === 'commit') {
            this.committed.push(...event.words)
            this.provisional = []
        } else if (event.type === 'replace') {
            this.committed = [...event.words]
            this.provisional = []
        } else if (event.type === 'partial') {
            this.provisional = [...event.open, ...event.tail]
        }

        return this.text
    }

    applyAll(events: readonly RecognitionEvent[]): string {
        for (const event of events) this.apply(event)
        return this.text
    }

    get committedText(): string {
        return TranscriptManager.wordsToText(this.committed)
    }

    get provisionalText(): string {
        return TranscriptManager.wordsToText(this.provisional)
    }

    /** Snapshot the current hypothesis without promoting provisional words. */
    get words(): readonly Word[] {
        return [...this.committed, ...this.provisional]
    }

    /** The text that may be shown in the review UI. */
    get text(): string {
        return TranscriptManager.wordsToText(this.words)
    }

    /** Final output after stop. Provisional hypotheses are never committed. */
    get finalText(): string {
        return this.committedText
    }

    get originalText(): string | undefined {
        if (!this.committed.some((word) => word.originalText !== undefined)) return undefined
        return TranscriptManager.wordsToText(
            this.committed.map((word) => ({ ...word, text: word.originalText ?? word.text })),
        )
    }

    get committedWords(): readonly Word[] {
        return this.committed
    }

    static wordsToText(words: readonly Word[]): string {
        let text = ''
        for (const [index, word] of words.entries()) {
            if (index > 0 && !word.join && !text.endsWith('\n') && !word.text.startsWith('\n')) {
                text += ' '
            }
            text += word.text
        }
        return text
    }
}
