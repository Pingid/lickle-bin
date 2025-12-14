/** A buffer with a position pointer and shared DataView. */
export type Cursor = { buf: Uint8Array; view: DataView; pos: number }

/** Writes bytes to a buffer. */
export type WriteCursor = Cursor & { maxBufferSize: number | undefined; boundsCheck: boolean; fixed: boolean }

/** Reads bytes from a buffer. */
export type ReadCursor = Cursor & { boundsCheck: boolean }

export interface Encoder<T> {
  encode(value: T, buffer: Uint8Array, byteOffset?: number): number
  measure(value: T): number
}

export interface Decoder<T> {
  decode(buffer: Uint8Array, offset?: number): { value: T; offset: number } | T
}
