import { test } from 'node:test'
import assert from 'node:assert/strict'
import { citedIds } from '../server/article.ts'

test('sources keep only the ids that were handed over', () => {
  const known = ['F1', 'F2', 'F9', 'F12', 'V5', 'F2']
  assert.deepEqual(citedIds(['facts: F2, F9', 'voice: V5'], known), ['F2', 'F9', 'V5'])
  assert.deepEqual(citedIds(['F12', 'F99'], known), ['F12'])
  assert.deepEqual(citedIds(undefined, known), [])
})
