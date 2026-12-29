/**
 * Asking questions in the terminal, for the admin scripts (create-admin, reset-password).
 * Passwords are hidden while typing.
 */
import * as readline from "node:readline";

// ── Reading answers ──────────────────────────────────────────────
// In a real terminal we read key by key, so the password can be hidden.
// When input is piped in (e.g. from another program) we just read lines.

async function* pipedLines() {
  const rl = readline.createInterface({ input: process.stdin });
  try {
    for await (const line of rl) yield line;
  } finally {
    rl.close();
  }
}
const piped = process.stdin.isTTY ? null : pipedLines();

function readFromTerminal(hidden: boolean): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    let value = "";
    const finish = (error?: Error) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return finish();
        if (ch === "\u0003" || ch === "\u0004") return finish(new Error("Cancelled")); // Ctrl+C / Ctrl+D
        if (ch === "\u007f" || ch === "\b") {
          if (value) {
            value = value.slice(0, -1);
            if (!hidden) process.stdout.write("\b \b");
          }
          continue;
        }
        if (ch < " ") continue; // ignore other control keys
        value += ch;
        if (!hidden) process.stdout.write(ch);
      }
    };
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

export async function ask(question: string, options: { hidden?: boolean } = {}): Promise<string> {
  process.stdout.write(question);
  if (!piped) return readFromTerminal(!!options.hidden);
  const { value, done } = await piped.next();
  if (done) throw new Error("No more input");
  process.stdout.write(options.hidden ? "\n" : `${value}\n`);
  return value;
}

/** Stop reading input, so the script can end. */
export async function closeInput(): Promise<void> {
  await piped?.return(undefined);
  process.stdin.pause();
}
