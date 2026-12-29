import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHostLink, parseHostOrigin } from '../js/net/host-link.js';

function makeMockEnv() {
  const posted = [];
  const listeners = new Map();
  const parentWindow = {
    postMessage(msg, origin) { posted.push({ msg, origin }); }
  };
  const targetWindow = {
    addEventListener(type, fn) { listeners.set(type, fn); },
    removeEventListener(type) { listeners.delete(type); }
  };
  const emitFromHost = (data, { origin = 'https://3miz.ir', source = parentWindow } = {}) => {
    listeners.get('message')?.({ data, origin, source });
  };
  return { posted, parentWindow, targetWindow, emitFromHost, listeners };
}

test('host-link stays dormant when ?host= is missing or invalid', () => {
  assert.equal(parseHostOrigin(null), null);
  assert.equal(parseHostOrigin(''), null);
  assert.equal(parseHostOrigin('javascript:alert(1)'), null);
  assert.equal(parseHostOrigin('https://3miz.ir/table/1'), 'https://3miz.ir');

  const env = makeMockEnv();
  const link = createHostLink({
    hostOrigin: null,
    targetWindow: env.targetWindow,
    parentWindow: env.parentWindow
  });
  assert.equal(link.active, false);
  assert.equal(link.cmd('move', { from: 'e2', to: 'e4' }), null);
  assert.equal(link.leave(), false);
  assert.equal(env.posted.length, 0);
  assert.equal(env.listeners.size, 0);
});

test('host-link enforces CS-20 origin/source checks and implements Contract 43 wire messages', () => {
  const env = makeMockEnv();
  const seen = [];
  const link = createHostLink({
    hostOrigin: 'https://3miz.ir',
    targetWindow: env.targetWindow,
    parentWindow: env.parentWindow,
    handlers: {
      onInit: (m) => seen.push(['init', m.locale, m.server_offset_ms, m.showcase]),
      onState: (e) => seen.push(['state', e]),
      onAck: (a) => seen.push(['ack', a.cid]),
      onCmdSent: (reqId, cid) => seen.push(['cmd_sent', reqId, cid]),
      onCmdFailed: (reqId, code) => seen.push(['cmd_failed', reqId, code]),
      onAudio: (a) => seen.push(['audio', a.duck]),
      onVisibility: (v) => seen.push(['vis', v]),
      onResize: (r) => seen.push(['resize', r.width, r.height]),
      onEndActions: (e) => seen.push(['end_actions', e.rematch, e.replay, e.new_game]),
      onVoice: (v) => seen.push(['voice', v.available, v.in_call, v.members])
    }
  });

  assert.equal(link.active, true);
  assert.deepEqual(env.posted[0], { msg: { m3: 1, type: 'loaded' }, origin: 'https://3miz.ir' });

  // Rejected messages (wrong origin, wrong source, missing m3:1)
  env.emitFromHost({ m3: 1, type: 'audio', duck: true }, { origin: 'https://evil.example' });
  env.emitFromHost({ m3: 1, type: 'audio', duck: true }, { source: {} });
  env.emitFromHost({ type: 'audio', duck: true });
  assert.equal(seen.length, 0);

  // Handshake: init -> ready { shows_end: true, end_ui: true }
  env.emitFromHost({
    m3: 1, type: 'init', table_id: 't1', game_version: '0.1.0',
    locale: 'fa', dir: 'rtl', theme: { accent: '#6c3df0' }, sound: true,
    reduced_motion: false, showcase: true, server_offset_ms: 420, packs: [], participants: []
  });
  assert.equal(link.serverOffsetMs, 420);
  assert.deepEqual(env.posted[1], {
    msg: { m3: 1, type: 'ready', shows_end: true, end_ui: true },
    origin: 'https://3miz.ir'
  });

  // Outgoing cmd uses cmd_type (NOT type)
  const reqId = link.cmd('move', { from: 'e2', to: 'e4' });
  assert.equal(reqId, 1);
  assert.deepEqual(env.posted[2].msg, {
    m3: 1, type: 'cmd', cmd_type: 'move', payload: { from: 'e2', to: 'e4' }, req_id: 1
  });

  // Host events including defensive cmd_failed and voice
  env.emitFromHost({ m3: 1, type: 'cmd_sent', req_id: 1, cid: 99 });
  env.emitFromHost({ m3: 1, type: 'cmd_failed', req_id: 1, code: 'gs.illegal' });
  env.emitFromHost({ m3: 1, type: 'state', env: { seq: 2 } });
  env.emitFromHost({ m3: 1, type: 'ack', cid: 99 });
  env.emitFromHost({ m3: 1, type: 'audio', duck: true });
  env.emitFromHost({ m3: 1, type: 'visibility', visible: false });
  env.emitFromHost({ m3: 1, type: 'resize', width: 347, height: 553 });
  env.emitFromHost({ m3: 1, type: 'end_actions', rematch: 'start', replay: true, new_game: false });
  env.emitFromHost({ m3: 1, type: 'voice', available: true, in_call: false, members: ['u1', 42] });

  link.endShown();
  link.endAction('rematch');
  link.leave();
  link.toast('خطا', 'Error', 'error');
  link.haptic('tap');
  link.requestFullscreen();
  link.voiceJoin();

  assert.deepEqual(seen, [
    ['init', 'fa', 420, true],
    ['cmd_sent', 1, 99],
    ['cmd_failed', 1, 'gs.illegal'],
    ['state', { seq: 2 }],
    ['ack', 99],
    ['audio', true],
    ['vis', false],
    ['resize', 347, 553],
    ['end_actions', 'start', true, false],
    ['voice', true, false, ['u1']]
  ]);

  assert.equal(env.posted.at(-1).msg.type, 'voice_join');
  link.destroy();
  assert.equal(env.listeners.size, 0);
});

// Minimal JSON Schema 2020-12 validator covering keywords used by 3miz manifest/bundle schemas.
function createValidator(schemasById) {
  function resolveRef(ref, currentSchema) {
    if (ref.startsWith('#/')) {
      const parts = ref.slice(2).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
      let node = currentSchema;
      for (const p of parts) node = node[p];
      return [node, currentSchema];
    }
    const [urlPart, frag] = ref.split('#');
    const targetDoc = schemasById.get(urlPart);
    assert.ok(targetDoc, `Missing referenced schema: ${urlPart}`);
    if (!frag) return [targetDoc, targetDoc];
    const parts = frag.slice(1).split('/').map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'));
    let node = targetDoc;
    for (const p of parts) node = node[p];
    return [node, targetDoc];
  }

  function validate(value, schema, rootSchema, at = '$') {
    const errors = [];
    if (!schema || typeof schema !== 'object') return errors;
    if (schema.$ref) {
      const [target, targetRoot] = resolveRef(schema.$ref, rootSchema);
      errors.push(...validate(value, target, targetRoot, at));
    }
    if (schema.allOf) {
      for (const sub of schema.allOf) errors.push(...validate(value, sub, rootSchema, at));
    }
    if (schema.if) {
      const condOk = validate(value, schema.if, rootSchema, at).length === 0;
      if (condOk && schema.then) errors.push(...validate(value, schema.then, rootSchema, at));
      if (!condOk && schema.else) errors.push(...validate(value, schema.else, rootSchema, at));
    }
    if (schema.oneOf) {
      const matches = schema.oneOf.filter((sub) => validate(value, sub, rootSchema, at).length === 0).length;
      if (matches !== 1) errors.push(`${at}: expected exactly 1 oneOf match, got ${matches}`);
    }
    if (schema.anyOf) {
      const ok = schema.anyOf.some((sub) => validate(value, sub, rootSchema, at).length === 0);
      if (!ok) errors.push(`${at}: matched no anyOf branch`);
    }
    if (schema.not) {
      if (validate(value, schema.not, rootSchema, at).length === 0) {
        errors.push(`${at}: must not match forbidden schema`);
      }
    }
    if ('const' in schema && value !== schema.const) {
      errors.push(`${at}: expected const ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
    }
    if (schema.enum && !schema.enum.includes(value)) {
      errors.push(`${at}: value ${JSON.stringify(value)} not in enum`);
    }
    if (schema.type) {
      const types = Array.isArray(schema.type) ? schema.type : [schema.type];
      const matchesType = types.some((t) => {
        if (t === 'null') return value === null;
        if (t === 'array') return Array.isArray(value);
        if (t === 'integer') return Number.isInteger(value);
        if (t === 'number') return typeof value === 'number' && Number.isFinite(value);
        if (t === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
        return typeof value === t;
      });
      if (!matchesType) {
        errors.push(`${at}: expected type ${types.join('|')}, got ${value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value}`);
        return errors;
      }
    }
    if (typeof value === 'string') {
      if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${at}: too short`);
      if (schema.maxLength !== undefined && value.length > schema.maxLength) errors.push(`${at}: too long`);
      if (schema.pattern && !(new RegExp(schema.pattern).test(value))) errors.push(`${at}: '${value}' fails /${schema.pattern}/`);
    }
    if (typeof value === 'number') {
      if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${at}: ${value} < ${schema.minimum}`);
      if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${at}: ${value} > ${schema.maximum}`);
    }
    if (Array.isArray(value)) {
      if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${at}: fewer than ${schema.minItems} items`);
      if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${at}: more than ${schema.maxItems} items`);
      if (schema.uniqueItems) {
        const seenItems = new Set(value.map((x) => JSON.stringify(x)));
        if (seenItems.size !== value.length) errors.push(`${at}: duplicate items`);
      }
      if (schema.items) {
        value.forEach((item, idx) => errors.push(...validate(item, schema.items, rootSchema, `${at}[${idx}]`)));
      }
    }
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      if (schema.required) {
        for (const req of schema.required) {
          if (!(req in value)) errors.push(`${at}: missing required property '${req}'`);
        }
      }
      const props = schema.properties ?? {};
      for (const [key, val] of Object.entries(value)) {
        if (key in props) {
          errors.push(...validate(val, props[key], rootSchema, `${at}.${key}`));
        } else if (schema.additionalProperties === false) {
          errors.push(`${at}: unexpected property '${key}'`);
        } else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
          errors.push(...validate(val, schema.additionalProperties, rootSchema, `${at}.${key}`));
        }
      }
    }
    return errors;
  }

  return { validate: (doc, schema) => validate(doc, schema, schema, '$') };
}

test('draft manifest.json and game.json validate against local 3miz JSON Schemas (when docs_pre exists)', (t) => {
  const schemaRoot = path.resolve('docs_pre/3miz_platform/3miz-platform-zip/contracts/schemas');
  if (!fs.existsSync(schemaRoot)) {
    t.skip('docs_pre schema snapshot not present in this checkout');
    return;
  }
  const common = JSON.parse(fs.readFileSync(path.join(schemaRoot, 'common.schema.json'), 'utf8'));
  const bundleSchema = JSON.parse(fs.readFileSync(path.join(schemaRoot, 'game/bundle.schema.json'), 'utf8'));
  const manifestSchema = JSON.parse(fs.readFileSync(path.join(schemaRoot, 'game/manifest.schema.json'), 'utf8'));

  const schemas = new Map([
    [common.$id, common],
    [bundleSchema.$id, bundleSchema],
    [manifestSchema.$id, manifestSchema]
  ]);
  const validator = createValidator(schemas);

  const gameJson = JSON.parse(fs.readFileSync('game.json', 'utf8'));
  const manifestJson = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));

  const bundleErrors = validator.validate(gameJson, bundleSchema);
  assert.deepEqual(bundleErrors, [], `game.json schema errors:\n${bundleErrors.join('\n')}`);

  const manifestErrors = validator.validate(manifestJson, manifestSchema);
  assert.deepEqual(manifestErrors, [], `manifest.json schema errors:\n${manifestErrors.join('\n')}`);
});
