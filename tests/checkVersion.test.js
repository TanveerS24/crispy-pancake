const test = require('node:test');
const assert = require('node:assert/strict');
const { checkTagMatchesPackageVersion } = require('../scripts/check-version');

test('checkTagMatchesPackageVersion compares tags with or without v', () => {
  assert.equal(checkTagMatchesPackageVersion('v1.0.0', '1.0.0').ok, true);
  assert.equal(checkTagMatchesPackageVersion('1.0.0', '1.0.0').ok, true);
  assert.equal(checkTagMatchesPackageVersion('refs/tags/v0.1.1', '0.1.1').ok, true);
  assert.equal(checkTagMatchesPackageVersion('v0.1.2', '0.1.1').ok, false);
  assert.equal(checkTagMatchesPackageVersion('', '0.1.1').ok, false);
});
