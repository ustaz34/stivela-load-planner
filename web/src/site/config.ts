// Where the site and the program stand on the internet.

// The pages are written by a program that runs in Node, where Vite's `env` is missing.
const set = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env

/** The site's address on the internet, "https://example.com"; empty as long as there is none.
 *  Search engines and previews in chats need it. */
export const ADDRESS: string = (import.meta.env?.VITE_SITE ?? set?.VITE_SITE ?? '').replace(/\/+$/, '')

/** Another address of the program. As a rule it stands on the site itself, below program/. */
export const APP: string = import.meta.env?.VITE_APP ?? set?.VITE_APP ?? ''
