import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
export default defineConfig([...nextVitals, ...nextTs, { files: ["src/platform/**", "src/modules/maps/load.ts"], rules: {
  "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_" }],
} }, globalIgnores(["packages/**", "vendor/**", "build/**", ".cache/**", ".next/**", "public/firmware/**", "next-env.d.ts"])]);
