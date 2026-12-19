import commonjs from "@rollup/plugin-commonjs";
import nodeResolve from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";

const isDev = Boolean(process.env.ROLLUP_WATCH);

export default {
  input: "src/main.ts",
  output: {
    dir: ".",
    format: "cjs",
    sourcemap: isDev ? "inline" : false
  },
  external: [
    "obsidian",
    "electron",
    "fs",
    "module",
    "path",
    "node-pty",
    "@homebridge/node-pty-prebuilt-multiarch"
  ],
  plugins: [
    nodeResolve({ browser: true }),
    commonjs(),
    typescript({ tsconfig: "tsconfig.json", inlineSourceMap: false, sourceMap: isDev, inlineSources: isDev })
  ]
};
