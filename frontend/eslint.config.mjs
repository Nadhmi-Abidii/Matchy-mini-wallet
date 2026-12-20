// Ces règles couvrent React, les bonnes pratiques de Next.js et le typage TypeScript.
import { defineConfig } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default defineConfig([...nextVitals, ...nextTypeScript]);
