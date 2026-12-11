import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canModifyAdminTarget,
  createDefaultAdminPermissions,
  createFullOwnerPermissions,
  hasAdminPermission,
  isOwnerEmail,
  isSessionExpired,
  reorderArrayItems,
  resolveClientRole,
  resolveSessionMaxAgeSeconds,
  sanitizeHref,
  sanitizePermissionsForAdmin,
} from './rbac';
import { interpolateEmailTemplate, parseRichTextBlocks } from './richTextParser';
import { formatCurrency } from './smm';

test('Owner email match is case-insensitive and strict', () => {
  assert.equal(isOwnerEmail('647ghouri@gmail.com'), true);
  assert.equal(isOwnerEmail(' 647GHOURI@Gmail.Com '), true);
  assert.equal(isOwnerEmail('other@gmail.com'), false);
  assert.equal(isOwnerEmail(''), false);
});

test('Client role resolver detects owner, admins collection, suspended admin, default user, and logged out', () => {
  assert.deepEqual(resolveClientRole({ email: '647GHOURI@GMAIL.COM', adminDocExists: false }), {
    role: 'owner',
    source: 'hardcoded owner email',
    emailLower: '647ghouri@gmail.com',
  });
  assert.deepEqual(
    resolveClientRole({ email: 'Teammate@Gmail.com', adminDocExists: true, adminStatus: 'Active' }),
    {
      role: 'admin',
      source: 'admins collection',
      emailLower: 'teammate@gmail.com',
    }
  );
  assert.deepEqual(
    resolveClientRole({ email: 'teammate@gmail.com', adminDocExists: true, adminStatus: 'Suspended' }),
    {
      role: 'user',
      source: 'default',
      emailLower: 'teammate@gmail.com',
    }
  );
  assert.deepEqual(resolveClientRole({ email: 'customer@gmail.com', adminDocExists: false }), {
    role: 'user',
    source: 'default',
    emailLower: 'customer@gmail.com',
  });
  assert.deepEqual(resolveClientRole({ email: '' }), {
    role: 'user',
    source: 'logged out',
    emailLower: '',
  });
});

test('Permissions: owner always passes, admin cannot hold manageAdmins', () => {
  const sanitized = sanitizePermissionsForAdmin({
    manageServices: true,
    manageAdmins: true,
    manageProviders: true,
  });
  assert.equal(sanitized.manageServices, true);
  assert.equal(sanitized.manageProviders, true);
  assert.equal(sanitized.manageAdmins, false);

  assert.equal(hasAdminPermission('admin', sanitized, 'manageServices'), true);
  assert.equal(hasAdminPermission('admin', sanitized, 'manageAdmins'), false);
  assert.equal(hasAdminPermission('user', createFullOwnerPermissions(), 'manageServices'), false);
  assert.equal(hasAdminPermission('owner', {}, 'manageAdmins'), true);
});

test('Owner account cannot be suspended, modified, or removed', () => {
  const resOwnerSelf = canModifyAdminTarget({
    actorRole: 'owner',
    actorUid: 'owner_1',
    targetUid: 'owner_1',
    targetRole: 'owner',
    targetEmail: '647ghouri@gmail.com',
  });
  assert.equal(resOwnerSelf.allowed, false);

  const resAdminAttempt = canModifyAdminTarget({
    actorRole: 'admin',
    actorUid: 'adm_2',
    targetUid: 'adm_3',
    targetRole: 'admin',
    targetEmail: 'adm3@gmail.com',
  });
  assert.equal(resAdminAttempt.allowed, false);

  const resValid = canModifyAdminTarget({
    actorRole: 'owner',
    actorUid: 'owner_1',
    targetUid: 'adm_2',
    targetRole: 'admin',
    targetEmail: 'adm2@gmail.com',
  });
  assert.equal(resValid.allowed, true);
});

test('Admin session expiry handles 12h default and 7d owner preference', () => {
  assert.equal(resolveSessionMaxAgeSeconds('12h'), 43200);
  assert.equal(resolveSessionMaxAgeSeconds('7d'), 604800);
  assert.equal(isSessionExpired(1000, 1000 + 43201, '12h'), true);
  assert.equal(isSessionExpired(1000, 1000 + 43201, '7d'), false);
  assert.equal(isSessionExpired(1000, 1000 + 604801, '7d'), true);
});

test('Rich text parser blocks unsafe javascript: links and formats headings/lists cleanly', () => {
  const blocks = parseRichTextBlocks('# Terms\n**Read** [Click](javascript:alert(1)) and [Safe](https://example.com)\n- Item one\n- Item two');
  assert.equal(blocks[0].type, 'h1');
  assert.equal(blocks[1].type, 'p');
  if (blocks[1].type === 'p') {
    const linkRuns = blocks[1].runs.filter((r) => r.type === 'link');
    assert.equal(linkRuns.length, 1);
    assert.equal(linkRuns[0].type === 'link' ? linkRuns[0].href : '', 'https://example.com');
  }
  assert.equal(blocks[2].type, 'ul');
  assert.equal(sanitizeHref('javascript:alert(1)'), null);
  assert.equal(sanitizeHref('/terms'), '/terms');
});

test('Template interpolation & reorderArrayItems & currency symbol override', () => {
  assert.equal(
    interpolateEmailTemplate('Hello {{name}}, order #{{orderId}} ready.', { name: 'Ali', orderId: 49102 }),
    'Hello Ali, order #49102 ready.'
  );
  assert.deepEqual(reorderArrayItems(['a', 'b', 'c'], 0, 2), ['b', 'c', 'a']);
  assert.equal(formatCurrency(12.5, 2, 'PKR'), 'Rs 12.50');
  assert.equal(formatCurrency(12.5, 2, 'USD', '₵'), '₵12.50');
  assert.equal(createDefaultAdminPermissions().manageAdmins, false);
});
