import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.js';

describe('password hashing', () => {
  it('accepts the right password and rejects a wrong one', async () => {
    const hash = await hashPassword('hunter2-but-longer', 1024);
    expect(await verifyPassword('hunter2-but-longer', hash)).toBe(true);
    expect(await verifyPassword('hunter2-but-longe', hash)).toBe(false);
  });

  it('never stores the password itself, and salts every hash', async () => {
    const a = await hashPassword('same password', 1024);
    const b = await hashPassword('same password', 1024);
    expect(a).not.toContain('same password');
    expect(a).not.toBe(b);
    expect(a.startsWith('scrypt$1024$8$1$')).toBe(true);
  });

  it('rejects malformed hashes instead of throwing', async () => {
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
    expect(await verifyPassword('x', 'bcrypt$1$2$3$4$5')).toBe(false);
  });
});
