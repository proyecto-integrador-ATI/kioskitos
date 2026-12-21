/** Unsigned JWT whose `exp` claim is `secondsFromNow` away; enough for the client, which only reads it. */
export const fakeJwt = (secondsFromNow: number) =>
  `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + secondsFromNow }))}.signature`;
