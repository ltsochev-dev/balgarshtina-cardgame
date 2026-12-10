import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline/promises';

export const canPrompt = (): boolean => stdin.isTTY && stdout.isTTY;

export async function askLine(question: string): Promise<string> {
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

const ENTER = ['\r', '\n', '\u0004'];
const CTRL_C = '\u0003';
const BACKSPACE = ['\u007f', '\b'];

/** Reads a line without echoing it, so a password never shows on screen or in the scrollback. */
export function askHidden(question: string): Promise<string> {
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  let typed = '';
  return new Promise((resolve, reject) => {
    const finish = (settle: () => void) => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      settle();
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (ENTER.includes(char)) return finish(() => resolve(typed));
        if (char === CTRL_C) return finish(() => reject(new Error('Cancelled')));
        if (BACKSPACE.includes(char)) typed = typed.slice(0, -1);
        else typed += char;
      }
    };
    stdin.on('data', onData);
  });
}
