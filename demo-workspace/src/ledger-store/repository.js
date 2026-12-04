/**
 * Ledger Store — Immutable Append-Only Repository
 * Component: ledger-store (Data)
 */

export function createLedgerStore(initialEntries = []) {
  const entries = new Map();
  for (const item of initialEntries) {
    entries.set(item.orderId, Object.freeze({ ...item }));
  }

  return {
    append(entry) {
      if (entries.has(entry.orderId)) {
        return entries.get(entry.orderId);
      }
      const frozen = Object.freeze({ ...entry });
      entries.set(entry.orderId, frozen);
      return frozen;
    },

    findById(orderId) {
      return entries.get(orderId) ?? null;
    },

    list() {
      return Array.from(entries.values());
    },

    totalPostedCents() {
      return Array.from(entries.values()).reduce(
        (sum, entry) => sum + entry.amountCents,
        0
      );
    },
  };
}
