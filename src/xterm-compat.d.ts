// addon-fit uses the scoped package name for the terminal types.
declare module "@xterm/xterm" {
  export type { Terminal, ITerminalAddon } from "xterm";
}
