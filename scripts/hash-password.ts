// Reads a password from stdin and prints its hash.  printf %s "$PASSWORD" | npm run hash-password
import { hashPassword } from '../server/auth/passwords';

let input = '';
if (process.stdin.isTTY) process.stderr.write('Type the password, then Enter and Ctrl-D (it will be visible): ');
for await (const chunk of process.stdin) input += chunk;
const password = input.replace(/\r?\n$/, '');
if (password.length < 10 || password.includes('\n')) {
  console.error('Give one password of at least 10 characters.');
  process.exit(1);
}
console.log(await hashPassword(password));
