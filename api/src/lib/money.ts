const MAX_SAFE_MINOR_AMOUNT = BigInt(Number.MAX_SAFE_INTEGER);

export function monthlyEquivalent(
  amount: string | null,
  cycle: "monthly" | "yearly" | null,
): bigint {
  if (amount === null || cycle === null || !/^\d+$/.test(amount)) {
    throw new Error("Stored subscription pricing is inconsistent");
  }
  const minorAmount = BigInt(amount);
  if (minorAmount > MAX_SAFE_MINOR_AMOUNT) {
    throw new Error("Stored subscription amount is outside the safe integer range");
  }
  return cycle === "yearly" ? (minorAmount + 6n) / 12n : minorAmount;
}
