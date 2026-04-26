/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PRISM_API: string;
  readonly VITE_PRISM_ADMIN_TOKEN: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
