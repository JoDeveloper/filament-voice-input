/** Feature checks only. No permissions, inference or network activity. */
export declare class BrowserCompatibility {
    static issue(): string | null;
}
export declare function matchesShortcut(shortcut: string, event: KeyboardEvent): boolean;
