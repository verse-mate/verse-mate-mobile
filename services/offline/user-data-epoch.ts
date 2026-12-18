let epoch = 0;

export function currentUserDataEpoch(): number {
  return epoch;
}

export function advanceUserDataEpoch(): void {
  epoch += 1;
}
