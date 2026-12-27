export interface CardSPEC {
  /**
   * status of [[1],[0]] -> would be side 0 is repeated with side 1, and side 1 is repeated with side 0
   */
  status: number[][];
  /**
   * qfields -> question only fields -> means a side won't be needed to type in, but keep a question
   */
  qfields?: number[];
  /**
   * Max interval, ms: the next rest of the card is never longer. Not set: no limit
   */
  maxInterval?: number;
  /**
   * Own growth of the rest after a right answer (a number above 0). Not set: GROWTH (2)
   */
  coef?: number;
  /**
   * The tip of the card, shown by /tip in ask. Not set: the answer with hidden letters
   */
  tip?: string;
  /**
   * Tags of the card, lower case, without the `#`: food, street. Not set: no tags
   */
  tags?: string[];
  /**
   * How many right answers the card had. Only a number, no log of when. Not set: 0
   */
  laps?: number;
  /**
   * How many times the card lost its rest down to zero (/nullify in ask). Not set: 0
   */
  fails?: number;
  /**
   * The longest rest the card ever had, ms. Never made smaller. Not set: 0
   */
  maxReached?: number;
  /**
   * The card is put aside: it is never in the queue (ask, queue) until it is taken back.
   * Set by a leech (see meta.ts) or by hand. Not set: the card is in the queue
   */
  suspended?: boolean;
  /**
   * The place of the card in the cycle of sides ask walks: pairs[round % pairs.length], see planRound.
   * Grows by 1 on a right answer (/same too), never on a wrong one, /postpone, /nullify or null. Not set: 0
   */
  round?: number;
  /**
   * How many times the card was repeated early, before its due date (`ask -r`). A plain integer, no
   * timestamps. Grows on a right answer of the auditor; back to 0 (not kept) on a fail and on a
   * right answer of the official `ask`. Not set: 0
   */
  review?: number;
  /**
   * The birth of the card: when it was created, unix ms (as Date.now(), like prev and next).
   * READ ONLY: set once by CoreService.touch and never changed by `edit`, `null`, `ask`, applyMeta,
   * tally or markLeech. Cards made before this field existed, and imported ones without it, have
   * none: it is never invented. It travels inside spec, so export and import carry it
   */
  born?: number;
}
