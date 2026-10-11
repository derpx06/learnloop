import { z } from 'zod'

// LearnLoop: kept apart from FocusedFontSize.ts so the server-side prompt code
// can use the schema without loading the tldraw runtime.
export const FocusedFontSize = z.number()
