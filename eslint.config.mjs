import babelParser from "@babel/eslint-parser";

const TRANSITION_ALL_RE = /\btransition-all\b/;
const HEX_COLOR_RE = /#[0-9a-fA-F]{3,8}\b/;

/**
 * Local Anti-Slop ESLint plugin:
 * - anti-slop/no-transition-all: blocks `transition-all` in class strings
 * - anti-slop/no-hardcoded-hex: blocks raw `#hex` colors in React UI components
 */
const antiSlopPlugin = {
  rules: {
    "no-transition-all": {
      meta: {
        type: "problem",
        docs: { description: "Disallow transition-all; use targeted transition-colors or transition-transform." },
        schema: [],
      },
      create(context) {
        const check = (node, value) => {
          if (typeof value === "string" && TRANSITION_ALL_RE.test(value)) {
            context.report({
              node,
              message: "Avoid `transition-all`. Use `transition-colors`, `transition-transform`, or `transition-opacity`.",
            });
          }
        };
        return {
          Literal(node) {
            check(node, node.value);
          },
          TemplateElement(node) {
            check(node, node.value?.raw);
          },
        };
      },
    },
    "no-hardcoded-hex": {
      meta: {
        type: "problem",
        docs: { description: "Disallow hardcoded hex colors in UI components; use semantic CSS tokens." },
        schema: [],
      },
      create(context) {
        const check = (node, value) => {
          if (typeof value === "string" && HEX_COLOR_RE.test(value)) {
            context.report({
              node,
              message: "Avoid hardcoded hex colors in UI components. Use CSS semantic tokens (var(--...)) instead.",
            });
          }
        };
        return {
          Literal(node) {
            check(node, node.value);
          },
          TemplateElement(node) {
            check(node, node.value?.raw);
          },
        };
      },
    },
  },
};

export default [
  {
    ignores: ["dist/**", "node_modules/**", "playwright-report/**", "test-results/**"],
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        ecmaVersion: "latest",
        sourceType: "module",
        babelOptions: {
          presets: ["@babel/preset-typescript", "@babel/preset-react"],
        },
      },
    },
    plugins: {
      "anti-slop": antiSlopPlugin,
    },
    rules: {
      "anti-slop/no-transition-all": "error",
    },
  },
  {
    files: ["src/components/**/*.{ts,tsx}", "src/App.tsx"],
    rules: {
      "anti-slop/no-hardcoded-hex": "error",
    },
  },
  // Mermaid requires concrete hex strings in its themeVariables configuration object.
  {
    files: ["src/components/reader/MermaidBlock.tsx"],
    rules: {
      "anti-slop/no-hardcoded-hex": "off",
    },
  },
  // Temporary Pre-Phase 0 warning overrides for legacy files not yet refactored.
  // Remove each entry as Phase 4A cleans them up.
  {
    files: ["src/components/simulators/M1BoundedQueueSim.tsx"],
    rules: {
      "anti-slop/no-hardcoded-hex": "warn",
    },
  },
];
