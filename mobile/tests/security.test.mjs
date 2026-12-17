import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../api.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});

function clientFor(url, platform='android', status=200) {
  const requests = [];
  const stored = new Map();
  const exports = {};
  const context = {
    exports,
    process: { env: { EXPO_PUBLIC_API_URL: url } },
    window: {location: {hostname: 'localhost'}},
    require(name) {
      if (name === 'react-native') return { Platform: {OS:platform} };
      if (name === 'expo-secure-store') return {
        getItemAsync: async key => stored.get(key),
        setItemAsync: async (key,value) => stored.set(key,value),
        deleteItemAsync: async key => stored.delete(key),
      };
      if (name === './previewStore') return {};
      throw Error(name);
    },
    fetch: async (path, init) => {
      requests.push([path,init]);
      return new Response(status===204 ? null : JSON.stringify({token:'replacement',user:{id:1}}),{status});
    },
    FormData, AbortController, setTimeout, clearTimeout,
  };
  vm.runInNewContext(outputText, context);
  return { ...exports, requests };
}

test('Remote HTTP is blocked before login, upload or image request', async () => {
  for (const platform of ['android','ios','web']) {
    const { Client, requests } = clientFor('http://192.0.2.5:18081', platform);
    const client = new Client('placeholder');
    await assert.rejects(client.auth('test@example.com','placeholder'), /HTTPS/);
    await assert.rejects(client.publish('sample','example'), /HTTPS/);
    await assert.rejects(client.photo(1), /HTTPS/);
    await assert.rejects(client.avatar(1,'sample'), /HTTPS/);
    assert.equal(requests.length,0);
  }
});

test('Native boot persists only the rotated token', async () => {
  const {Client, requests, restore} = clientFor('https://api.example.org');
  await new Client('initial').resume();
  assert.equal(requests[0][0], 'https://api.example.org/v2/auth/rotate');
  assert.equal(requests[0][1].method, 'POST');
  assert.equal(await restore(),'replacement');
});

test('Logout requires server response, actions and cursors use v2', async () => {
  const failure = clientFor('https://api.example.org','ios',503);
  await assert.rejects(new failure.Client('test').logout());
  const {Client,requests} = clientFor('https://api.example.org','ios',204);
  const client = new Client('test');
  await client.logout();
  await client.logoutAll();
  await client.people('',50,2);
  await client.comments(3,100);
  assert.deepEqual(requests.map(([url,init])=>[new URL(url).pathname+new URL(url).search,init.method]),[
    ['/v2/auth/session','DELETE'],['/v2/auth/sessions','DELETE'],
    ['/v2/people?q=&after=50&group=2','GET'],['/v2/posts/3/comments?after=100','GET']
  ]);
});
