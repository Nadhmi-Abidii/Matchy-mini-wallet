export interface Wallet {
  balanceMillimes: number;
  balancePoints: number;
}

export type ActionCode = "BOOST" | "UNLOCK" | "SUPER_CONNECT";
export type Payment = "cash" | "points";

export interface Purchase {
  actionCode: ActionCode;
  payWith: Payment;
  targetId?: string;
}

export interface PendingPurchase {
  key: string;
  request: Purchase;
}

export interface Receipt extends Wallet {
  actionCode: ActionCode;
  payWith: Payment;
  amount: number;
}

export interface Movement {
  id: string;
  type: "RECHARGE" | "CONVERSION" | "PURCHASE";
  amount: number;
  currency: "millimes" | "points";
  balanceAfter: number;
  createdAt: string;
  actionCode?: ActionCode;
  targetId?: string;
}

export type Operation =
  | { kind: "recharge" | "convert"; amount: number }
  | { kind: "purchase"; intent: PendingPurchase };

export type Notice = { kind: "success" | "error" | "warning"; text: string };
