import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Run a store command and return its output, failing setup if the command fails. */
export async function magerun(args: string[]): Promise<string> {
    const [executable, ...prefix] = (process.env.E2E_MAGERUN?.trim() || 'n98-magerun2').split(/\s+/);
    const { stdout } = await run(executable, [...prefix, ...args], { timeout: 60_000 });
    return stdout;
}
