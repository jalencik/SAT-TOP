// @types/node (^20) predates node:sqlite, which shipped in Node 22.5+.
// Minimal ambient declaration covering only what scripts/*.ts actually use.
declare module "node:sqlite" {
  export class DatabaseSync {
    constructor(path: string);
    prepare(sql: string): {
      all(...params: unknown[]): unknown[];
      get(...params: unknown[]): unknown;
    };
    close(): void;
  }
}
