/**
 * Arrival time at each stop of a route, in visiting order.
 *
 * Stop i is reached after the drive time of legs 0..i plus the service time
 * of every stop before it: the van has to hand over the parcel (the
 * delivery's `serviceDuration`, in seconds) before it can drive on. A stop's
 * own service time does not delay its own arrival.
 *
 * `legs` comes from the optimizer and may hold one more leg than there are
 * stops (the drive back to the depot); that leg is ignored. A missing leg
 * counts as no drive time. Waiting for a stop's time window to open is not
 * modelled: a van that would arrive early gets the early ETA.
 */
export function stopEtas(
  startedAt: Date,
  legs: readonly { duration: number }[],
  serviceSeconds: readonly number[],
): Date[] {
  const etas: Date[] = [];
  let elapsedMs = 0;
  for (let i = 0; i < serviceSeconds.length; i++) {
    if (i > 0) elapsedMs += serviceSeconds[i - 1] * 1000;
    elapsedMs += (legs[i]?.duration ?? 0) * 1000;
    etas.push(new Date(startedAt.getTime() + elapsedMs));
  }
  return etas;
}
