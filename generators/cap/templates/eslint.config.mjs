import capConfig from "@cbs-consulting/tools/eslint/cap/<%= features.typescript ? "ts" : "js" %>/eslint.config.mjs"

export default [
  { ignores: ["**/*.config.mjs", "**/*.config.js"] },
  ...(Array.isArray(capConfig) ? capConfig : [capConfig]),
]
