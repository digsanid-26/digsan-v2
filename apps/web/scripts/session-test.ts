import { jwtExpiry, tokenExpiringSoon } from '../src/lib/session';

function makeJwt(expSec: number): string {
  const payload = Buffer.from(JSON.stringify({ exp: expSec })).toString('base64url');
  return `x.${payload}.y`;
}

(global as any).atob = (s: string) => Buffer.from(s, 'base64').toString('binary');

const valid = makeJwt(Math.floor(Date.now() / 1000) + 3600);
const soon = makeJwt(Math.floor(Date.now() / 1000) + 30);
const bogus = 'bukan-jwt';

let pass = 0, total = 0;
function check(name: string, cond: boolean) {
  total++;
  if (cond) { pass++; console.log('PASS', name); } else console.log('FAIL', name);
}
check('jwtExpiry valid mendeteksi ~1 jam', Math.abs((jwtExpiry(valid) ?? 0) - (Date.now() + 3600_000)) < 5000);
check('jwtExpiry bogus = null', jwtExpiry(bogus) === null);
check('tokenExpiringSoon 1 jam = false', tokenExpiringSoon(valid) === false);
check('tokenExpiringSoon 30 dtk = true', tokenExpiringSoon(soon) === true);
check('tokenExpiringSoon bogus = false (server menilai)', tokenExpiringSoon(bogus) === false);
console.log(`${pass}/${total} PASS`);
