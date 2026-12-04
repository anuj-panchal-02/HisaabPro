export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type TaxType = "none" | "cgst_sgst" | "igst";

export type InvoiceStatus =
  | "draft"
  | "sent"
  | "partially_paid"
  | "paid"
  | "cancelled";

export type EffectiveInvoiceStatus = InvoiceStatus | "overdue";

export type PaymentMethod =
  | "upi"
  | "bank_transfer"
  | "cash"
  | "cheque"
  | "card"
  | "other";

export type PaymentStatus = "valid" | "reversed";

export type ReminderType =
  | "invoice_share"
  | "gentle"
  | "due_today"
  | "overdue"
  | "final_notice";

export type ReminderChannel = "whatsapp";

export type ReminderStatus = "initiated";

export type PlanTier = "free" | "pro";

export type BillingInterval = "month" | "year";

export type SubscriptionStatus =
  | "active"
  | "trialing"
  | "past_due"
  | "canceled"
  | "incomplete"
  | "unpaid"
  | "incomplete_expired";

export type TaxPreferences = {
  default_tax_type?: TaxType;
  default_tax_rate_bps?: number;
  gst_enabled?: boolean;
};

export type InvoicePreferences = {
  default_due_days?: number;
  default_notes?: string;
  default_terms?: string;
  signature_url?: string | null;
};

export type PaymentInformation = {
  upi_id?: string;
  upi_name?: string;
  bank_name?: string;
  account_holder?: string;
  account_number?: string;
  ifsc_code?: string;
  branch?: string;
};

export type BusinessSnapshot = {
  id: string;
  business_name: string;
  owner_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  logo_url: string | null;
  currency: string;
  signature_url?: string | null;
  payment_information?: PaymentInformation;
};

export type CustomerSnapshot = {
  id: string;
  name: string;
  business_name: string | null;
  email: string | null;
  phone: string | null;
  billing_address: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
};

export type BusinessRow = {
  id: string;
  owner_id: string;
  business_name: string;
  owner_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  logo_url: string | null;
  currency: string;
  invoice_prefix: string;
  next_invoice_seq: number;
  created_at: string;
  updated_at: string;
};

export type BusinessSettingsRow = {
  id: string;
  business_id: string;
  tax_preferences: TaxPreferences;
  invoice_preferences: InvoicePreferences;
  payment_information: PaymentInformation;
  created_at: string;
  updated_at: string;
};

export type Business = BusinessRow;
export type BusinessSettings = BusinessSettingsRow;
export type Customer = CustomerRow;

export type CustomerRow = {
  id: string;
  business_id: string;
  name: string;
  business_name: string | null;
  email: string | null;
  phone: string | null;
  billing_address: string | null;
  state: string | null;
  pincode: string | null;
  gstin: string | null;
  notes: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type InvoiceRow = {
  id: string;
  business_id: string;
  customer_id: string | null;
  invoice_number: string | null;
  reference_number: string | null;
  invoice_date: string;
  due_date: string;
  tax_type: TaxType;
  subtotal_paise: number;
  discount_paise: number;
  additional_charges_paise: number;
  tax_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  notes: string | null;
  terms: string | null;
  status: InvoiceStatus;
  share_token: string | null;
  business_snapshot: BusinessSnapshot | null;
  customer_snapshot: CustomerSnapshot | null;
  finalized_at: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
};

export type InvoiceWithEffectiveStatusRow = InvoiceRow & {
  effective_status: EffectiveInvoiceStatus;
};

export type InvoiceItemRow = {
  id: string;
  invoice_id: string;
  sort_order: number;
  name: string;
  description: string | null;
  quantity: number;
  unit_price_paise: number;
  discount_paise: number;
  taxable_paise: number;
  tax_rate_bps: number;
  tax_paise: number;
  line_total_paise: number;
  created_at: string;
  updated_at: string;
};

export type PaymentRow = {
  id: string;
  business_id: string;
  invoice_id: string;
  amount_paise: number;
  payment_method: PaymentMethod;
  payment_date: string;
  transaction_reference: string | null;
  notes: string | null;
  status: PaymentStatus;
  reversal_reason: string | null;
  reversed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ReminderLogRow = {
  id: string;
  business_id: string;
  invoice_id: string;
  reminder_type: ReminderType;
  channel: ReminderChannel;
  message_preview: string;
  initiated_at: string;
  initiated_by: string;
  status: ReminderStatus;
};

export type SubscriptionRow = {
  id: string;
  business_id: string;
  razorpay_customer_id: string | null;
  razorpay_subscription_id: string | null;
  razorpay_plan_id: string | null;
  short_url: string | null;
  plan_tier: PlanTier;
  billing_interval: BillingInterval | null;
  status: SubscriptionStatus;
  cancel_at_period_end: boolean;
  current_period_start: string | null;
  current_period_end: string | null;
  created_at: string;
  updated_at: string;
};

export type BillingWebhookEventRow = {
  event_id: string;
  event_type: string;
  processed_at: string;
};

export type PublicInvoiceItem = {
  id: string;
  sort_order: number;
  name: string;
  description: string | null;
  quantity: number;
  unit_price_paise: number;
  discount_paise: number;
  taxable_paise: number;
  tax_rate_bps: number;
  tax_paise: number;
  line_total_paise: number;
};

export type PublicInvoice = {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  tax_type: TaxType;
  subtotal_paise: number;
  discount_paise: number;
  additional_charges_paise: number;
  tax_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
  amount_paid_paise: number;
  outstanding_paise: number;
  notes: string | null;
  terms: string | null;
  effective_status: Exclude<EffectiveInvoiceStatus, "draft">;
  business_snapshot: BusinessSnapshot;
  customer_snapshot: CustomerSnapshot;
  items: PublicInvoiceItem[];
  show_branding?: boolean;
};

export type Database = {
  public: {
    Tables: {
      businesses: {
        Row: BusinessRow;
        Insert: {
          id?: string;
          owner_id: string;
          business_name: string;
          owner_name: string;
          email?: string | null;
          phone?: string | null;
          address?: string | null;
          state?: string | null;
          pincode?: string | null;
          gstin?: string | null;
          logo_url?: string | null;
          currency?: string;
          invoice_prefix?: string;
          next_invoice_seq?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string;
          business_name?: string;
          owner_name?: string;
          email?: string | null;
          phone?: string | null;
          address?: string | null;
          state?: string | null;
          pincode?: string | null;
          gstin?: string | null;
          logo_url?: string | null;
          currency?: string;
          invoice_prefix?: string;
          next_invoice_seq?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      business_settings: {
        Row: BusinessSettingsRow;
        Insert: {
          id?: string;
          business_id: string;
          tax_preferences?: TaxPreferences;
          invoice_preferences?: InvoicePreferences;
          payment_information?: PaymentInformation;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          tax_preferences?: TaxPreferences;
          invoice_preferences?: InvoicePreferences;
          payment_information?: PaymentInformation;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "business_settings_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: CustomerRow;
        Insert: {
          id?: string;
          business_id: string;
          name: string;
          business_name?: string | null;
          email?: string | null;
          phone?: string | null;
          billing_address?: string | null;
          state?: string | null;
          pincode?: string | null;
          gstin?: string | null;
          notes?: string | null;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          name?: string;
          business_name?: string | null;
          email?: string | null;
          phone?: string | null;
          billing_address?: string | null;
          state?: string | null;
          pincode?: string | null;
          gstin?: string | null;
          notes?: string | null;
          archived_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: InvoiceRow;
        Insert: {
          id?: string;
          business_id: string;
          customer_id?: string | null;
          invoice_number?: string | null;
          reference_number?: string | null;
          invoice_date?: string;
          due_date: string;
          tax_type?: TaxType;
          subtotal_paise?: number;
          discount_paise?: number;
          additional_charges_paise?: number;
          tax_paise?: number;
          cgst_paise?: number;
          sgst_paise?: number;
          igst_paise?: number;
          total_paise?: number;
          amount_paid_paise?: number;
          outstanding_paise?: number;
          notes?: string | null;
          terms?: string | null;
          status?: InvoiceStatus;
          share_token?: string | null;
          business_snapshot?: BusinessSnapshot | null;
          customer_snapshot?: CustomerSnapshot | null;
          finalized_at?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          customer_id?: string | null;
          invoice_number?: string | null;
          reference_number?: string | null;
          invoice_date?: string;
          due_date?: string;
          tax_type?: TaxType;
          subtotal_paise?: number;
          discount_paise?: number;
          additional_charges_paise?: number;
          tax_paise?: number;
          cgst_paise?: number;
          sgst_paise?: number;
          igst_paise?: number;
          total_paise?: number;
          amount_paid_paise?: number;
          outstanding_paise?: number;
          notes?: string | null;
          terms?: string | null;
          status?: InvoiceStatus;
          share_token?: string | null;
          business_snapshot?: BusinessSnapshot | null;
          customer_snapshot?: CustomerSnapshot | null;
          finalized_at?: string | null;
          cancelled_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_items: {
        Row: InvoiceItemRow;
        Insert: {
          id?: string;
          invoice_id: string;
          sort_order?: number;
          name: string;
          description?: string | null;
          quantity?: number;
          unit_price_paise?: number;
          discount_paise?: number;
          taxable_paise?: number;
          tax_rate_bps?: number;
          tax_paise?: number;
          line_total_paise?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          invoice_id?: string;
          sort_order?: number;
          name?: string;
          description?: string | null;
          quantity?: number;
          unit_price_paise?: number;
          discount_paise?: number;
          taxable_paise?: number;
          tax_rate_bps?: number;
          tax_paise?: number;
          line_total_paise?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      payments: {
        Row: PaymentRow;
        Insert: {
          id?: string;
          business_id: string;
          invoice_id: string;
          amount_paise: number;
          payment_method: PaymentMethod;
          payment_date?: string;
          transaction_reference?: string | null;
          notes?: string | null;
          status?: PaymentStatus;
          reversal_reason?: string | null;
          reversed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          invoice_id?: string;
          amount_paise?: number;
          payment_method?: PaymentMethod;
          payment_date?: string;
          transaction_reference?: string | null;
          notes?: string | null;
          status?: PaymentStatus;
          reversal_reason?: string | null;
          reversed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "payments_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      reminder_logs: {
        Row: ReminderLogRow;
        Insert: {
          id?: string;
          business_id: string;
          invoice_id: string;
          reminder_type: ReminderType;
          channel?: ReminderChannel;
          message_preview: string;
          initiated_at?: string;
          initiated_by: string;
          status?: ReminderStatus;
        };
        Update: {
          id?: string;
          business_id?: string;
          invoice_id?: string;
          reminder_type?: ReminderType;
          channel?: ReminderChannel;
          message_preview?: string;
          initiated_at?: string;
          initiated_by?: string;
          status?: ReminderStatus;
        };
        Relationships: [
          {
            foreignKeyName: "reminder_logs_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reminder_logs_invoice_id_fkey";
            columns: ["invoice_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id"];
          },
        ];
      };
      subscriptions: {
        Row: SubscriptionRow;
        Insert: {
          id?: string;
          business_id: string;
          razorpay_customer_id?: string | null;
          razorpay_subscription_id?: string | null;
          razorpay_plan_id?: string | null;
          short_url?: string | null;
          plan_tier?: PlanTier;
          billing_interval?: BillingInterval | null;
          status?: SubscriptionStatus;
          cancel_at_period_end?: boolean;
          current_period_start?: string | null;
          current_period_end?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          business_id?: string;
          razorpay_customer_id?: string | null;
          razorpay_subscription_id?: string | null;
          razorpay_plan_id?: string | null;
          short_url?: string | null;
          plan_tier?: PlanTier;
          billing_interval?: BillingInterval | null;
          status?: SubscriptionStatus;
          cancel_at_period_end?: boolean;
          current_period_start?: string | null;
          current_period_end?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "subscriptions_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: true;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
        ];
      };
      billing_webhook_events: {
        Row: BillingWebhookEventRow;
        Insert: {
          event_id: string;
          event_type: string;
          processed_at?: string;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          processed_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      invoices_with_effective_status: {
        Row: InvoiceWithEffectiveStatusRow;
        Relationships: [
          {
            foreignKeyName: "invoices_business_id_fkey";
            columns: ["business_id"];
            isOneToOne: false;
            referencedRelation: "businesses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "invoices_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      finalize_invoice: {
        Args: {
          p_invoice_id: string;
          p_invoice_number?: string | null;
        };
        Returns: InvoiceRow;
      };
      cancel_invoice: {
        Args: {
          p_invoice_id: string;
        };
        Returns: InvoiceRow;
      };
      update_draft_invoice_with_items: {
        Args: {
          p_invoice_id: string;
          p_customer_id: string | null;
          p_reference_number: string | null;
          p_invoice_date: string;
          p_due_date: string;
          p_tax_type: TaxType;
          p_subtotal_paise: number;
          p_discount_paise: number;
          p_additional_charges_paise: number;
          p_tax_paise: number;
          p_cgst_paise: number;
          p_sgst_paise: number;
          p_igst_paise: number;
          p_total_paise: number;
          p_notes: string | null;
          p_terms: string | null;
          p_items: Json;
        };
        Returns: InvoiceRow;
      };
      regenerate_invoice_share_token: {
        Args: {
          p_invoice_id: string;
        };
        Returns: InvoiceRow;
      };
      record_payment: {
        Args: {
          p_invoice_id: string;
          p_amount_paise: number;
          p_payment_method: PaymentMethod;
          p_payment_date: string;
          p_transaction_reference?: string | null;
          p_notes?: string | null;
        };
        Returns: PaymentRow;
      };
      reverse_payment: {
        Args: {
          p_payment_id: string;
          p_reason: string;
        };
        Returns: PaymentRow;
      };
      get_public_invoice: {
        Args: {
          p_token: string;
        };
        Returns: PublicInvoice | null;
      };
    };
    Enums: {
      tax_type: TaxType;
      invoice_status: InvoiceStatus;
      effective_invoice_status: EffectiveInvoiceStatus;
      payment_method: PaymentMethod;
      payment_status: PaymentStatus;
      reminder_type: ReminderType;
      reminder_channel: ReminderChannel;
      reminder_status: ReminderStatus;
      plan_tier: PlanTier;
      billing_interval: BillingInterval;
      subscription_status: SubscriptionStatus;
    };
  };
}
