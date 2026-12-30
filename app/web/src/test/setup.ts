process.env.__NEXT_TRAILING_SLASH = 'true'

import { Blob as NodeBlob } from 'node:buffer'
import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

if (typeof Blob.prototype.stream !== 'function') {
  globalThis.Blob = NodeBlob as unknown as typeof Blob
}

afterEach(() => {
  cleanup()
})
