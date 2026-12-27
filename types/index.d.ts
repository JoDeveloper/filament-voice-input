import { extensions } from './extensions';
declare global {
    interface Window {
        FilamentVoiceInput?: typeof extensions;
    }
}
