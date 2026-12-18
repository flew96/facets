import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer, get } from 'node:http';
import { once } from 'node:events';

const freePort = async () => {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  s.close();
  return port;
};
const status = (port, path) => new Promise((resolve, reject) => {
  get({ host: '127.0.0.1', port, path }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject);
});

test('сервер отвечает 400 на кривой адрес и не падает', async (t) => {
  const port = await freePort();
  const srv = spawn(process.execPath, ['server.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
  t.after(() => srv.kill());
  await once(srv.stdout, 'data'); // строка «Грани: http://localhost:…» — сервер слушает
  assert.equal(await status(port, '/%E0%A4%A'), 400);
  assert.equal(await status(port, '/'), 200);
  assert.equal(await status(port, '/no-such-file.js'), 404);
});
