import type { Subscriptions } from "razorpay/dist/types/subscriptions";

export type RazorpaySubscriptionStatus =
  | "created"
  | "authenticated"
  | "active"
  | "pending"
  | "halted"
  | "cancelled"
  | "completed"
  | "expired"
  | "paused";

export type RazorpaySubscriptionEntity = Partial<
  Omit<
    Subscriptions.RazorpaySubscription,
    | "id"
    | "plan_id"
    | "status"
    | "notes"
    | "customer_id"
    | "short_url"
    | "current_start"
    | "current_end"
    | "charge_at"
  >
> & {
  id: string;
  plan_id?: string | null;
  status: RazorpaySubscriptionStatus;
  notes?: Record<string, string | number | null | undefined>;
  customer_id?: string | null;
  short_url?: string | null;
  current_start?: number | null;
  current_end?: number | null;
  charge_at?: number | null;
};

export interface RazorpayWebhookPayload {
  event: string;
  created_at?: number;
  contains?: string[];
  payload?: {
    subscription?: {
      entity: RazorpaySubscriptionEntity;
    };
    payment?: {
      entity: {
        id: string;
        subscription_id?: string | null;
        status?: string | null;
      };
    };
  };
}
