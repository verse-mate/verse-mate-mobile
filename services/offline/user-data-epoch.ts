let epoch = 0;

export class StaleUserDataWriteError extends Error {
  constructor() {
    super('The account that made this change has signed out');
    this.name = 'StaleUserDataWriteError';
  }
}

export function currentUserDataEpoch(): number {
  return epoch;
}

export function advanceUserDataEpoch(): void {
  epoch += 1;
}
