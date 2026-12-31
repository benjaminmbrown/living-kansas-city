/** What Vite fills in when it builds the page. */
interface ImportMeta { readonly env: { readonly PROD: boolean }; glob(files: string, how: { eager: true; query: '?url'; import: 'default' }): Record<string, string> }
