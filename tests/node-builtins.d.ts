declare module 'node:fs' {
  const fs: {
    readFileSync(path: string, encoding: 'utf8'): string;
  };
  export default fs;
}

declare module 'node:path' {
  const path: {
    resolve(...paths: string[]): string;
  };
  export default path;
}

declare const process: {
  cwd(): string;
};
