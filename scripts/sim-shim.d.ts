declare const process: {
  exitCode: number;
  exit(code?: number): never;
  argv: string[];
  env: Record<string, string | undefined>;
};
