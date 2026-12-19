import { describe, expect, it } from 'vitest'
import { isRequestMessage, isRuntimeMessage } from '../src/shared/messages'

describe('message guards', () => {
  it('accepts the messages the page and the light windows send', () => {
    for (const type of ['enter', 'exit', 'stop', 'resync'])
      expect(isRuntimeMessage({ type })).toBe(true)
    for (const type of ['layout', 'shortcut', 'openShortcuts']) {
      expect(isRequestMessage({ type })).toBe(true)
    }
  })

  it('rejects anything else', () => {
    for (const value of [null, undefined, 'enter', 1, {}, { type: 'frame' }, { type: 'layout ' }]) {
      expect(isRuntimeMessage(value)).toBe(false)
      expect(isRequestMessage(value)).toBe(false)
    }
    expect(isRuntimeMessage({ type: 'layout' })).toBe(false)
    expect(isRequestMessage({ type: 'enter' })).toBe(false)
  })
})
