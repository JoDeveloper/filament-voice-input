import type { VoiceField } from './parser';
type Control = HTMLInputElement | HTMLTextAreaElement;
export interface Proposal {
    field: VoiceField;
    target: Control;
    owner: string;
    before: string;
    value: string;
}
export declare function propose(host: HTMLElement, field: VoiceField, value: string): Proposal | null;
export declare function applyChanges(host: HTMLElement, selected: Proposal[]): boolean;
export {};
