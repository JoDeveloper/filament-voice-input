import './voice-to-form/voice-to-form';
import { extensions } from './extensions';
declare global {
    interface Window {
        FilamentVoiceInput?: typeof extensions;
    }
}
