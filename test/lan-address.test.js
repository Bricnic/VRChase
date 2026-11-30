import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lanCandidates, pickLanAddress, rankLanAddresses } from '../scripts/lan-address.mjs';

function entry(address, { family = 'IPv4', internal = false } = {}) {
  return { address, family, internal };
}

describe('lanCandidates', () => {
  it('keeps only non-internal IPv4 entries', () => {
    const interfaces = {
      wifi: [entry('10.0.0.122'), entry('fe80::1', { family: 'IPv6' })],
      vpn: [entry('10.5.0.2', { internal: true })],
      loopback: [entry('127.0.0.1', { internal: true })],
    };
    assert.deepEqual(lanCandidates(interfaces), ['10.0.0.122']);
  });

  it('skips malformed entries', () => {
    const interfaces = { odd: [null, undefined, {}, entry('192.168.1.5')] };
    assert.deepEqual(lanCandidates(interfaces), ['192.168.1.5']);
  });
});

describe('rankLanAddresses', () => {
  it('prefers 192.168.* over 10.* over 172.16-31.* over the rest', () => {
    assert.deepEqual(
      rankLanAddresses(['10.5.0.2', '203.0.113.9', '172.20.4.1', '192.168.1.5']),
      ['192.168.1.5', '10.5.0.2', '172.20.4.1', '203.0.113.9'],
    );
  });

  it('treats only 172.16-31.* as the 172 private range', () => {
    assert.deepEqual(
      rankLanAddresses(['172.32.0.1', '172.31.255.255', '172.15.9.9', '172.16.0.1']),
      ['172.16.0.1', '172.31.255.255', '172.15.9.9', '172.32.0.1'],
    );
  });

  it('dedupes and orders ties deterministically', () => {
    assert.deepEqual(
      rankLanAddresses(['10.0.0.9', '10.0.0.122', '10.0.0.9']),
      ['10.0.0.122', '10.0.0.9'],
    );
  });
});

describe('pickLanAddress', () => {
  it('returns the best candidate', () => {
    assert.equal(pickLanAddress(['10.0.0.122', '192.168.1.5']), '192.168.1.5');
  });

  it('returns an empty string when nothing qualifies', () => {
    assert.equal(pickLanAddress([]), '');
  });
});
