import type { RecognitionEvent, Word } from './TinyAsrRuntime';
/**
 * Keeps committed and provisional TinyASR output separate.
 *
 * TinyASR may revise a partial hypothesis several times before it emits a
 * commit event.  Keeping the two buffers separate prevents a UI from
 * appending every partial result to a form field.
 */
export declare class TranscriptManager {
    private committed;
    private provisional;
    reset(): void;
    apply(event: RecognitionEvent): string;
    applyAll(events: readonly RecognitionEvent[]): string;
    get committedText(): string;
    get provisionalText(): string;
    /** Snapshot the current hypothesis without promoting provisional words. */
    get words(): readonly Word[];
    /** The text that may be shown in the review UI. */
    get text(): string;
    /** Final output after stop. Provisional hypotheses are never committed. */
    get finalText(): string;
    get originalText(): string | undefined;
    get committedWords(): readonly Word[];
    static wordsToText(words: readonly Word[]): string;
}
