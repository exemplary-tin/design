import { customAlphabet } from 'nanoid'

/** Short ids (no secure context needed, so they also work when testing over plain http on the LAN). */
export const newId: () => string = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)
