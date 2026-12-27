import { useCallback, useRef, useState, type RefObject } from 'react'
import type { SigningProps } from '../components/SignWithId'
import type { DigitalId } from '../core/digitalId'

/** Why an ID couldn't be opened, in words for the person. */
const openProblem = (error: unknown) =>
  error instanceof Error && error.name === 'DigitalIdError'
    ? error.message
    : error instanceof Error && error.message.startsWith('That file')
      ? error.message
      : 'That ID couldn’t be opened.'

/**
 * The digital ID the export signs with (#220, ADR 0053), and the reason and
 * place it gives: opened on the main thread into a non-extractable key, held
 * in memory only. `forget` drops all of it (Start over). An open still running
 * when it's removed, or when the document starts over (`generation` moves),
 * is dropped.
 */
export const useDigitalId = (generation: RefObject<number>) => {
  const [digitalId, setDigitalId] = useState<DigitalId | null>(null)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [place, setPlace] = useState('')
  // Bumped by Remove ID and Start over, so an open still running then is dropped.
  const ticket = useRef(0)

  const open = useCallback(
    async (file: File, secret: string) => {
      ticket.current += 1
      const mine = ticket.current
      const started = generation.current
      const stale = () => ticket.current !== mine || generation.current !== started
      setOpening(true)
      setError(null)
      try {
        // An ID is a few kilobytes; anything much bigger isn't one.
        if (file.size > 1_000_000) throw new Error('That file is too big to be a digital ID.')
        const bytes = new Uint8Array(await file.arrayBuffer())
        const { openDigitalId } = await import('../core/digitalId')
        const opened = await openDigitalId(bytes, secret)
        if (stale()) return
        setDigitalId(opened)
      } catch (problem) {
        if (stale()) return
        setError(openProblem(problem))
      } finally {
        if (!stale()) setOpening(false)
      }
    },
    [generation],
  )

  const remove = useCallback(() => {
    ticket.current += 1
    setDigitalId(null)
    setOpening(false)
    setError(null)
  }, [])

  /** The ID, its reason and its place, all gone. */
  const forget = useCallback(() => {
    remove()
    setReason('')
    setPlace('')
  }, [remove])

  const signing: SigningProps = {
    id: digitalId,
    opening,
    error,
    onOpen: (file, secret) => void open(file, secret),
    onRemove: remove,
    reason,
    onReason: setReason,
    place,
    onPlace: setPlace,
  }
  return { digitalId, reason, place, signing, forget }
}
