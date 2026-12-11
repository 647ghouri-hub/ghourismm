import test from 'node:test';
import assert from 'node:assert/strict';
import { isIamPermissionError, parseServiceAccountEnv } from './firebaseAdmin.ts';

test('parseServiceAccountEnv parses raw JSON and unescapes private key newlines', () => {
  const raw = JSON.stringify({
    project_id: 'demo-proj',
    client_email: 'svc@demo-proj.iam.gserviceaccount.com',
    private_key: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n',
  });
  const parsed = parseServiceAccountEnv(raw);
  assert.ok(parsed);
  assert.equal(parsed.projectId, 'demo-proj');
  assert.equal(parsed.clientEmail, 'svc@demo-proj.iam.gserviceaccount.com');
  assert.equal(parsed.privateKey, '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----\n');
});

test('parseServiceAccountEnv parses base64 encoded JSON and returns null on invalid values', () => {
  const b64 = Buffer.from(
    JSON.stringify({
      project_id: 'b64-proj',
      client_email: 'bot@b64-proj.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\nXYZ\n-----END PRIVATE KEY-----\n',
    })
  ).toString('base64');
  const parsed = parseServiceAccountEnv(b64);
  assert.ok(parsed);
  assert.equal(parsed.projectId, 'b64-proj');
  assert.equal(parseServiceAccountEnv(''), null);
  assert.equal(parseServiceAccountEnv('not-valid-json'), null);
});

test('isIamPermissionError detects GCP IAM errors and non-GCP Hostinger ADC/metadata errors', () => {
  assert.equal(isIamPermissionError({ code: 7, message: '7 PERMISSION_DENIED' }), true);
  assert.equal(isIamPermissionError({ code: 'PERMISSION_DENIED' }), true);
  assert.equal(
    isIamPermissionError(new Error('Could not load the default credentials. Browse to ...')),
    true
  );
  assert.equal(
    isIamPermissionError(new Error('getaddrinfo ENOTFOUND metadata.google.internal')),
    true
  );
  assert.equal(isIamPermissionError(new Error('Unable to detect a Project Id in the current environment.')), true);
  assert.equal(isIamPermissionError(new Error('16 UNAUTHENTICATED: invalid metadata')), true);
  assert.equal(isIamPermissionError(new Error('Validation error: quantity out of range')), false);
});
