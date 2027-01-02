/** Runtime validation of client messages. Imported by the server only, so the browser bundle stays free of zod. */
import { z } from 'zod';
import { isTileId } from '../engine/tiles';
import { NAME_MAX, PROTOCOL_VERSION, TIME_RANGE } from './protocol';

const v = z.literal(PROTOCOL_VERSION);
const seat = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const roomId = z.string().regex(/^[a-z0-9]{12}$/);
const name = z
  .string()
  .trim()
  .min(1)
  .max(NAME_MAX)
  // No control, bidi-override or zero-width characters: names are shown to the other players.
  .regex(/^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u);

const seconds = ([least, most]: readonly [number, number]) => z.int().min(least).max(most);
const timeLimit = z.strictObject({ action: seconds(TIME_RANGE.action), reserve: seconds(TIME_RANGE.reserve) });

const tile = z.string().refine(isTileId);
const simple = z.enum(['tsumo', 'nine-terminals', 'ron', 'maneman', 'pass', 'continue']);
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('discard'), tile }),
  z.strictObject({ type: z.literal('riichi'), tile, open: z.boolean() }),
  z.strictObject({ type: z.literal('kakan'), tile }),
  z.strictObject({ type: z.enum(['ankan', 'chi', 'pon', 'kan']), tiles: z.array(tile).min(2).max(4) }),
  z.strictObject({ type: simple }),
]);

/**
 * Every message sent by a seated window carries this header.
 * - `seat` must be the seat this connection controls.
 * - `epoch` counts phase changes, so a message meant for an earlier phase is stale.
 * - `seq` increases by exactly one per message for the life of a credential, so a replay is never applied twice.
 */
const seated = { v, seat, epoch: z.int().nonnegative(), seq: z.int().positive() };

export const clientMessageSchema = z.discriminatedUnion('type', [
  z.strictObject({ v, type: z.literal('create_room'), name, extraRound: z.boolean(), timeLimit }),
  z.strictObject({ v, type: z.literal('watch_room'), roomId }),
  /** Nobody chooses a place: the server gives the next free one. */
  z.strictObject({ v, type: z.literal('join_room'), roomId, name }),
  z.strictObject({
    v,
    type: z.literal('resume_seat'),
    roomId,
    /** It names the seat too. A window does not, because the seat may have changed while it was away. */
    credential: z.string().min(1).max(128),
    /** Set only by an explicit click: move the seat here from the window that controls it now. */
    takeover: z.boolean(),
  }),
  /** The host makes a link for a seat without a window. It has no `seq`: the host may have lost their own seat. */
  z.strictObject({ v, type: z.literal('renew_seat'), seat }),
  /** Somebody has opened such a link. */
  z.strictObject({ v, type: z.literal('open_link'), roomId, seat, secret: z.string().min(1).max(128) }),
  z.strictObject({ ...seated, type: z.literal('set_ready'), ready: z.boolean() }),
  z.strictObject({ ...seated, type: z.literal('leave_seat') }),
  z.strictObject({ ...seated, type: z.literal('free_seat'), target: seat }),
  /** Only from the host. The new AI gets the next free place, as a person does. */
  z.strictObject({ ...seated, type: z.literal('add_ai') }),
  z.strictObject({ ...seated, type: z.literal('remove_ai'), target: seat }),
  z.strictObject({ ...seated, type: z.literal('start_match') }),
  /** Answer the decision with this number by taking one of the actions that the server offered. */
  z.strictObject({ ...seated, type: z.literal('play'), decision: z.int().positive(), action }),
]);
