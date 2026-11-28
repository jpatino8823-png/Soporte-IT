import { useEffect, useState } from 'react';
import { DEFAULT_BANK_ACCOUNTS, type BankAcc } from './config';
import { client } from './data';

// Cuentas ACH vigentes (las que guarda el técnico). Si aún no hay ninguna guardada, o si no se pueden leer,
// se usan las predeterminadas de config.ts para que el pago por ACH nunca se quede sin cuentas.
export function useBankAccounts() {
  const [rows, setRows] = useState<BankAcc[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sub = client.models.BankAccount.observeQuery().subscribe({
      next: ({ items }) => {
        setFailed(false);
        setRows(
          [...items]
            .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''))
            .map((r) => ({ id: r.id, bank: r.bank, holder: r.holder, type: r.type, number: r.number, email: r.email })),
        );
      },
      error: (e: unknown) => {
        console.warn('No se pudieron leer las cuentas ACH', e);
        setFailed(true);
      },
    });
    return () => sub.unsubscribe();
  }, []);

  const loading = rows === null && !failed;
  const usingDefaults = !loading && (failed || !rows || rows.length === 0);
  const accounts: BankAcc[] = loading ? [] : usingDefaults ? DEFAULT_BANK_ACCOUNTS : (rows as BankAcc[]);
  return { accounts, loading, usingDefaults };
}

// Busca una cuenta por número, también entre las predeterminadas (cotizaciones viejas con una cuenta ya eliminada).
export const findBankAccount = (accounts: BankAcc[], number: string): BankAcc | null =>
  accounts.find((b) => b.number === number) ?? DEFAULT_BANK_ACCOUNTS.find((b) => b.number === number) ?? null;
