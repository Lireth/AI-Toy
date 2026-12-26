/// <reference types="vite/client" />

declare const __AI_TOY_WRITEBACK_TOKEN__: string;

interface ImportMetaEnv {
  readonly VITE_STATS_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
