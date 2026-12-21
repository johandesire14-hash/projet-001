import React, { useEffect, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import {
  createWithdrawalRequest,
  MIN_WITHDRAWAL_AMOUNT_EUR,
  MIN_WITHDRAWAL_AMOUNT_XOF,
} from "../../utils/creatorFinancialEngine";
import { CurrencyCode } from "../../utils/currency";
import {
  CreatorFinancialBalance,
  PayoutMethodConfig,
  PayoutMethodType,
  WithdrawalRequest,
} from "../../types";
import { ModalOverlay } from "./ModalOverlay";
import { MansaBackButton } from "./MansaBackButton";

interface WithdrawalRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  creatorId: string;
  accountHolder: string;
  currency: CurrencyCode;
  balance: CreatorFinancialBalance;
  payoutMethods: PayoutMethodConfig[];
  preferredPayoutMethodId?: string;
  onPayoutMethodsChange: (methods: PayoutMethodConfig[]) => void;
  onConfigureMethod?: (method: { type: PayoutMethodType; label: string; country: string }) => void;
  onRequestCreated: (request: WithdrawalRequest) => void;
  onSuccessContinue?: () => void;
  successActionLabel?: string;
}

const MOBILE_OPERATORS: ReadonlyArray<{
  id: PayoutMethodType;
  label: string;
}> = [
  { id: "wave", label: "Wave" },
  { id: "orange_money", label: "Orange Money" },
  { id: "mtn_momo", label: "MTN Mobile Money" },
  { id: "moov_money", label: "Moov Money" },
];

const DEFAULT_OPERATOR: PayoutMethodType = "wave";
const FIELD_CLASS =
  "mt-2 w-full rounded-[16px] border border-[#222429] bg-[#050505] px-4 py-3 text-sm text-white outline-none transition-colors placeholder:text-[#6d7178] focus:border-[#00C805]";

export const WithdrawalRequestModal: React.FC<WithdrawalRequestModalProps> = ({
  isOpen,
  onClose,
  creatorId,
  accountHolder,
  currency,
  balance,
  payoutMethods: _payoutMethods,
  preferredPayoutMethodId: _preferredPayoutMethodId,
  onPayoutMethodsChange: _onPayoutMethodsChange,
  onConfigureMethod: _onConfigureMethod,
  onRequestCreated,
  onSuccessContinue,
  successActionLabel = "Fermer",
}) => {
  const activeCurrency = currency || "XOF";
  const minimumAmount =
    activeCurrency === "EUR" ? MIN_WITHDRAWAL_AMOUNT_EUR : MIN_WITHDRAWAL_AMOUNT_XOF;
  const [operator, setOperator] = useState<PayoutMethodType>(DEFAULT_OPERATOR);
  const [amount, setAmount] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<WithdrawalRequest | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setOperator(DEFAULT_OPERATOR);
    setAmount("");
    setPhoneNumber("");
    setError(null);
    setSuccess(null);
  }, [isOpen]);

  const resetForm = () => {
    setOperator(DEFAULT_OPERATOR);
    setAmount("");
    setPhoneNumber("");
    setError(null);
    setSuccess(null);
  };

  const closeDialog = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const numericAmount = Number.parseFloat(amount);
    const normalizedPhone = phoneNumber.replace(/\D/g, "");

    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError("Veuillez saisir un montant valide.");
      return;
    }
    if (numericAmount < minimumAmount) {
      setError("Le montant saisi est inférieur au minimum autorisé.");
      return;
    }
    if (numericAmount > balance.availableBalance) {
      setError("Le montant saisi dépasse le montant disponible.");
      return;
    }
    if (normalizedPhone.length < 8) {
      setError("Veuillez saisir un numéro Mobile Money valide.");
      return;
    }

    const selectedOperator = MOBILE_OPERATORS.find((item) => item.id === operator);
    const payoutMethod: PayoutMethodConfig = {
      id: `mobile-money-${Date.now()}`,
      type: operator,
      label: selectedOperator?.label ?? "Mobile Money",
      accountHolder,
      accountIdentifier: phoneNumber.trim(),
      country: "",
      isVerified: false,
      isDefault: false,
      createdAt: new Date().toISOString(),
    };

    const result = createWithdrawalRequest({
      creatorId,
      amount: numericAmount,
      currency: activeCurrency,
      payoutMethodId: payoutMethod.id,
      payoutMethod,
    });

    if (result.success && result.request) {
      setSuccess(result.request);
      onRequestCreated(result.request);
      return;
    }

    setError(result.error || "Impossible de confirmer le retrait.");
  };

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={closeDialog}
      contentClassName="mx-auto max-w-md"
      zIndex="z-[90]"
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-[16px] border border-[#222429] bg-[#111214] p-5 shadow-2xl sm:p-6">
        <div className="mb-6 flex items-center justify-between">
          <MansaBackButton onBack={closeDialog} ariaLabel="Retour" />
          <button
            type="button"
            aria-label="Fermer"
            onClick={closeDialog}
            className="flex size-9 items-center justify-center rounded-full text-[#a7abb2] transition-colors hover:bg-[#222429] hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        {success ? (
          <div className="space-y-5 py-5 text-center">
            <CheckCircle2 className="mx-auto size-12 text-[#00C805]" aria-hidden="true" />
            <div>
              <h2 className="text-xl font-semibold text-white">Retrait confirmé</h2>
              <p className="mt-2 text-sm text-[#a7abb2]">Votre demande a bien été enregistrée.</p>
            </div>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => {
                  if (onSuccessContinue) onSuccessContinue();
                  else closeDialog();
                }}
                className="w-full rounded-[16px] bg-[#00C805] px-4 py-3 text-sm font-semibold text-black transition-colors hover:bg-[#00a804]"
              >
                {successActionLabel}
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="w-full rounded-[16px] border border-[#222429] bg-[#111214] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#222429]"
              >
                Réinitialiser
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Informations de paiement mobile
            </h2>

            <div>
              <label htmlFor="withdrawal-operator" className="text-sm font-medium text-white">
                Opérateur Mobile Money
              </label>
              <select
                id="withdrawal-operator"
                value={operator}
                onChange={(event) => setOperator(event.target.value as PayoutMethodType)}
                className={FIELD_CLASS}
              >
                {MOBILE_OPERATORS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="withdrawal-amount" className="text-sm font-medium text-white">
                Montant
              </label>
              <input
                id="withdrawal-amount"
                type="number"
                inputMode="decimal"
                min={minimumAmount}
                max={balance.availableBalance}
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="Saisir un montant"
                className={FIELD_CLASS}
                required
              />
            </div>

            <div>
              <label htmlFor="withdrawal-phone" className="text-sm font-medium text-white">
                Numéro Mobile Money
              </label>
              <input
                id="withdrawal-phone"
                type="tel"
                inputMode="tel"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                placeholder="Saisir le numéro Mobile Money"
                className={FIELD_CLASS}
                required
              />
            </div>

            {error && (
              <p role="alert" className="rounded-[16px] border border-[#222429] px-4 py-3 text-sm text-red-300">
                {error}
              </p>
            )}

            <div className="flex flex-col gap-3 pt-1">
              <button
                type="submit"
                className="w-full rounded-[16px] bg-[#00C805] px-4 py-3 text-sm font-semibold text-black transition-colors hover:bg-[#00a804]"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="w-full rounded-[16px] border border-[#222429] bg-[#111214] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#222429]"
              >
                Réinitialiser
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalOverlay>
  );
};
