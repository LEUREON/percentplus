// Run by production-launch.sh only, after its protected backup.
import { readFileSync, writeFileSync, statSync, chmodSync, chownSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

const path = resolve(process.argv[2]);
const original = readFileSync(path, 'utf8');
const metadata = statSync(path);
let content = original;
for (const key of ['PUBLIC_LAUNCH_ENABLED', 'CONSULTATION_INTAKE_ENABLED']) {
  const matches = [...content.matchAll(new RegExp(`^${key}=(.*)$`, 'gm'))];
  if (matches.length > 1 || matches.some(match => !['true', 'false'].includes(match[1]))) {
    throw new Error(`Ambiguous configuration for ${key}`);
  }
  if (key === 'PUBLIC_LAUNCH_ENABLED' && (matches.length !== 1 || matches[0][1] !== 'false')) {
    throw new Error('Expected maintenance mode before initial launch');
  }
  content = matches.length ? content.replace(new RegExp(`^${key}=.*$`, 'm'), `${key}=true`)
    : `${content.trimEnd()}\n${key}=true\n`;
}
const temporary = `${path}.launch-${randomUUID()}`;
writeFileSync(temporary, content, { flag: 'wx', mode: 0o600 });
chmodSync(temporary, 0o600);
chownSync(temporary, metadata.uid, metadata.gid);
renameSync(temporary, path);
console.log('Public access and consultation intake enabled in configuration. Secrets unchanged.');
