import { type VoiceField } from './parser';
import { type Proposal } from './targets';
export declare const liveForms: WeakMap<HTMLElement, LiveFields>;
/** A recording owns only the empty controls it found at the start. */
export declare class LiveFields {
    private host;
    private fields;
    finalText?: string;
    private readonly lifetime;
    private readonly initial;
    private readonly shown;
    constructor(host: HTMLElement, fields: VoiceField[], onEdit?: (key: string) => void);
    owns(item: Proposal): boolean;
    update(text: string): void;
    show(selected: Proposal[]): void;
    private render;
    dispose(): void;
}
