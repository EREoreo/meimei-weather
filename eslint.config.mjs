import next from 'eslint-config-next';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...next,
  ...nextTs,
  { ignores: ['out/**', '.next/**', 'src/engine/**', 'next-env.d.ts'] },
];

export default config;
