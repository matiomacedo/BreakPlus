/* npm run users:create numa base de dados que já tem contas. */
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { promisify } = require('util');
const execFile = promisify(require('child_process').execFile);
const { startServer, stopServer, resetData } = require('./helpers');
const { User } = require('../src/models');
const { hash, verify } = require('../src/auth');

before(startServer);
after(stopServer);
beforeEach(resetData);

const run = () => execFile(process.execPath, [path.join(__dirname, '../src/create-users.js')], { env: process.env });

test('users:create cria as contas em falta e não repõe a password, o PIN nem o bloqueio das existentes', async () => {
  const email = 'matiomacedo@ipvc.pt';
  const lockUntil = new Date(Date.now() + 60000);
  await User.create({ name: 'Matio', email, passwordHash: hash('nova-password'), pinHash: hash('8642'), balance: 3, failCount: 2, lockUntil });

  await run();

  const u = await User.findOne({ email }).select('+passwordHash +pinHash +failCount +lockUntil');
  assert.ok(verify('nova-password', u.passwordHash));
  assert.ok(verify('8642', u.pinHash));
  assert.deepEqual([u.failCount, u.lockUntil.getTime(), u.balance], [2, lockUntil.getTime(), 3]);

  const created = await User.findOne({ email: 'tiagojacome@ipvc.pt' }).select('+passwordHash');
  assert.ok(created.passwordHash);
  assert.equal(created.balance, 10);
});
