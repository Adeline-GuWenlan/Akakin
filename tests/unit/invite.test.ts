import { generateKeyPairSync } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { addGuest, addressesOf, message, readKey, removeGuests } from '../../scripts/invite.mjs';

/** Length and content of each part, as in RFC 4253. */
const pack = (...parts: (string | Buffer)[]) =>
  Buffer.concat(
    parts.map((part) => {
      const body = Buffer.from(part as string);
      const length = Buffer.alloc(4);
      length.writeUInt32BE(body.length);
      return Buffer.concat([length, body]);
    }),
  ).toString('base64');

const ed25519 = () => {
  const { x } = generateKeyPairSync('ed25519').publicKey.export({ format: 'jwk' });
  return `ssh-ed25519 ${pack('ssh-ed25519', Buffer.from(x!, 'base64url'))}`;
};
const KEY = ed25519();
const BLOB = KEY.split(' ')[1]!;
const OWN = `${ed25519()} me@home`;

describe('a pasted key', () => {
  test('is reduced to its type and its content', () => {
    expect(readKey(KEY)).toBe(KEY);
    expect(readKey(`  ${KEY} anna@laptop\r`)).toBe(KEY);
    expect(readKey(`command="rm -rf ~",no-pty ${KEY} "; evil`)).toBe(KEY);
  });

  test('may be of any type that OpenSSH still accepts', () => {
    const modulus = Buffer.alloc(257, 1);
    for (const key of [
      `ssh-rsa ${pack('ssh-rsa', Buffer.from([1, 0, 1]), modulus)}`,
      `ecdsa-sha2-nistp256 ${pack('ecdsa-sha2-nistp256', 'nistp256', Buffer.alloc(65, 4))}`,
      `sk-ssh-ed25519@openssh.com ${pack('sk-ssh-ed25519@openssh.com', Buffer.alloc(32, 7), 'ssh:')}`,
    ]) {
      expect(readKey(key)).toBe(key);
    }
  });

  test.each([
    ['nothing', ''],
    ['a type alone', 'ssh-ed25519'],
    ['words', 'here is my key'],
    ['a private key', '-----BEGIN OPENSSH PRIVATE KEY-----'],
    ['a key that lost its end', KEY.slice(0, -8)],
    ['a key with more behind its end', `ssh-ed25519 ${pack('ssh-ed25519', Buffer.alloc(32), 'x')}`],
    ['a key of another type than it says', `ssh-rsa ${BLOB}`],
    ['another type inside', `ssh-ed25519 ${pack('ssh-rsa', Buffer.alloc(32))}`],
    ['a short RSA key', `ssh-rsa ${pack('ssh-rsa', Buffer.from([1, 0, 1]), Buffer.alloc(129, 1))}`],
    ['a certificate', `ssh-ed25519-cert-v01@openssh.com ${BLOB}`],
    ['the outdated DSA', `ssh-dss ${pack('ssh-dss', Buffer.alloc(32))}`],
    ['characters that are not base64', `ssh-ed25519 ${BLOB.slice(0, 20)}"${BLOB.slice(21)}`],
  ])('is refused if it is %s', (_what, line) => {
    expect(readKey(line)).toBeNull();
  });
});

describe('the file of allowed keys', () => {
  const guest = `restrict,port-forwarding,permitopen="127.0.0.1:5170",permitlisten="none.invalid:1",command="echo This key only opens the Akakin table. Add -N to the ssh command." ${KEY} akakin-guest\n`;

  test('gets one line that opens nothing but the game', () => {
    expect(addGuest('', KEY, 5170)).toEqual({ status: 'added', text: guest });
    expect(addGuest(`${OWN}\n`, KEY, 5170).text).toBe(`${OWN}\n${guest}`);
  });

  test('keeps its last key whole if the last line has no end', () => {
    expect(addGuest(OWN, KEY, 5170).text).toBe(`${OWN}\n${guest}`);
  });

  test('does not get the same key twice, and follows a change of the port', () => {
    expect(addGuest(guest, KEY, 5170)).toEqual({ status: 'known', text: guest });
    const moved = addGuest(`${OWN}\n${guest}`, KEY, 8080);
    expect(moved).toEqual({ status: 'updated', text: `${OWN}\n${guest.replace('5170', '8080')}` });
  });

  test('is left alone if the key can log in already', () => {
    const text = `# mine\n${KEY} me@laptop\n`;
    expect(addGuest(text, KEY, 5170)).toEqual({ status: 'owner', text });
  });

  test('loses only the lines that were made here', () => {
    const own = `# akakin-guest\n${OWN}\n\nrestrict,command="backup" ${ed25519()} akakin-guest\n${ed25519()} akakin-guest`;
    const text = addGuest(addGuest(own, KEY, 5170).text, ed25519(), 8080).text;
    expect(removeGuests(text)).toEqual({ removed: 2, text: `${own}\n` });
    expect(removeGuests(own)).toEqual({ removed: 0, text: own });
    expect(removeGuests('')).toEqual({ removed: 0, text: '' });
  });
});

test('addresses are sorted by who can reach them', () => {
  const at = (address: string, family: 'IPv4' | 'IPv6' = 'IPv4', internal = false) =>
    ({ address, family, internal, netmask: '', mac: '', cidr: null, scopeid: 0 }) as never;
  expect(
    addressesOf({
      lo0: [at('127.0.0.1', 'IPv4', true)],
      en0: [at('fe80::1', 'IPv6'), at('192.168.1.23')],
      en1: [at('169.254.3.4')],
      docker0: [at('172.17.0.1')],
      utun4: [at('100.101.102.103')],
      eth0: [at('100.12.0.1'), at('203.0.113.5')],
    }),
  ).toEqual({ wifi: ['192.168.1.23'], tailscale: ['100.101.102.103'], other: ['100.12.0.1', '203.0.113.5'] });
});

test('the message has the whole command on one line', () => {
  expect(message('anna', '192.168.1.23', 8080).split('\n')).toContain(
    'cd ~; ssh -N -i akakin -o IdentitiesOnly=yes -L 8080:127.0.0.1:8080 anna@192.168.1.23',
  );
});
